/*
 * SERVICE WORKER PACEVO — PRUDENT PAR CONCEPTION.
 *
 * ⚠️ UN SERVICE WORKER MAL RÉGLÉ EST PIRE QUE PAS DE SERVICE WORKER. S'il met en cache une
 * page qui dépend de la session, il peut servir les données d'un athlète à un autre, ou une
 * session périmée qui « déconnecte » sans raison. Ce fichier ne met donc JAMAIS en cache :
 *   - les routes /api/ et /auth/ (réponses liées à la session, à l'utilisateur, aux jetons) ;
 *   - les requêtes vers d'autres domaines (Supabase, Resend…), SAUF le plan d'OpenFreeMap ;
 *   - les écritures (tout ce qui n'est pas GET).
 *
 * ── SANS RÉSEAU (Cyprien, 21/12/2026 : « il faut qu'ils puissent courir sans 4G ») ──
 * Trois pages sont GARDÉES sur le téléphone : Accueil, Calendrier, Enregistrer.
 * ⚠️ CE QUI NE MARCHAIT PAS : seule « Enregistrer » l'était, et seulement après un chargement
 * COMPLET de son adresse. Toucher l'onglet ne charge pas la page (Next la compose sur place),
 * donc elle n'était presque jamais gardée ; et l'appli s'ouvre sur l'Accueil, jamais gardé.
 * Désormais la page (`SansReseau`, dans le tableau de bord) demande au worker de les garder.
 *   - Une page n'est gardée qu'APRÈS tous ses fichiers : jamais une page sans son JavaScript.
 *   - Elle ne sert que si le réseau manque, ou ne répond pas en DELAI_RESEAU_MS.
 *   - Elles vivent à part (PAGES), effacées à la déconnexion, au changement de compte, et dès que
 *     le serveur renvoie ailleurs (session expirée).
 *
 * Le nom de cache est versionné ; à chaque activation, les anciens caches sont supprimés,
 * donc un mauvais cache ne peut pas rester coincé après une mise à jour.
 */
const VERSION = "pacevo-v3";
const CACHE = `${VERSION}-statique`;
const PAGES = `${VERSION}-pages`;
const CARTE = `${VERSION}-carte`;
/** La carte gardée d'un geste autour du coureur (lib/carte/carteHorsLigne) : jamais bornée par `TUILES_MAX`. */
const CARTE_GARDEE = `${VERSION}-carte-gardee`;
const PAGE_HORS_LIGNE = "/offline";
const PAGES_GARDEES = ["/dashboard/ghost-runner", "/dashboard", "/dashboard/calendrier"];
/** Une barre de réseau peut ne jamais répondre : au-delà, on ouvre la page gardée. */
const DELAI_RESEAU_MS = 8000;
/** Un onglet touché avec un réseau mort : Next attendrait la réponse une minute sur iPhone. */
const DELAI_ONGLET_MS = 5000;
/** Une page demandée juste après un onglet resté sans réponse n'attend pas encore 8 s. */
const DELAI_RESEAU_MUET_MS = 1000;
let muetDepuis = 0;
const FICHIERS_MAX = 700;
const TUILES_MAX = 600;
/** Les fichiers que rien ne cite dans la page : le moteur de la carte. */
const TOUJOURS = ["/maplibre-gl-worker.mjs"];

const enCache = (nom, cle) => caches.open(nom).then((c) => c.match(cle, { ignoreVary: true }));

/**
 * Les fichiers de Next cités dans un texte (page, script ou feuille de style).
 * ⚠️ LE RANGEMENT N'EST PAS LE MÊME EN LIGNE (21/12/2026) : `static/chunks/…` sur le Mac,
 * `static/immutable/chunks/…` sur Vercel. La liste des dossiers était écrite en dur : en ligne,
 * AUCUN fichier n'était gardé et l'appli s'ouvrait sans style, sans logo et sans boutons, après
 * avoir annoncé « C'est prêt ». On accepte donc tout sous-dossier de `static/`.
 */
function fichiersCites(texte) {
  const out = new Set();
  for (const m of texte.matchAll(/(?:\/_next\/)?static\/[\w.~\/-]+\.(?:js|css|woff2?)(?!\w)/g)) {
    out.add(m[0].startsWith("/_next/") ? m[0] : `/_next/${m[0]}`);
  }
  return out;
}

/** Les images du site citées par la page (le logo). Pas les photos redimensionnées (`?w=…`). */
function imagesCitees(html) {
  return new Set([...html.matchAll(/\ssrc="(\/[\w.~\/-]+\.(?:png|svg|webp|jpe?g))"/g)].map((m) => m[1]));
}

/** Met un fichier en cache s'il n'y est pas ; rend son texte si c'est un script ou un style. */
async function garderFichier(c, chemin) {
  let r = await c.match(chemin);
  if (!r) {
    r = await fetch(chemin);
    if (!r.ok) throw new Error(`${chemin} ${r.status}`);
    await c.put(chemin, r.clone());
  }
  return /\.(?:js|css)$/.test(chemin) ? r.text() : "";
}

/** Garde une page ET tout ce qu'il lui faut (code chargé à la demande compris : la carte). */
async function garderPage(chemin, res) {
  const html = await res.clone().text();
  const c = await caches.open(CACHE);
  for (const f of TOUJOURS) await garderFichier(c, f);
  const vus = new Set();
  let vague = [...fichiersCites(html)];
  // Une page de Next cite TOUJOURS son code. Zéro : on ne sait plus lire la page, donc on ne la dit pas prête.
  if (!vague.some((f) => f.endsWith(".js"))) throw new Error(`${chemin} : aucun script reconnu`);
  for (const i of imagesCitees(html)) { vus.add(i); await garderFichier(c, i).catch(() => ""); }
  // Deux niveaux : les fichiers de la page, ceux qu'ils chargent à la demande, et les leurs.
  for (let niveau = 0; niveau < 3 && vague.length; niveau++) {
    const suivants = new Set();
    for (let i = 0; i < vague.length; i += 6) {
      const textes = await Promise.all(vague.slice(i, i + 6).map(async (f) => {
        vus.add(f);
        // Les fichiers de la page sont obligatoires ; un fichier à la demande peut manquer.
        try { return await garderFichier(c, f); } catch (e) { if (niveau === 0) throw e; return ""; }
      }));
      for (const t of textes) for (const f of fichiersCites(t)) if (!vus.has(f)) suivants.add(f);
    }
    vague = [...suivants].filter((f) => !vus.has(f));
  }
  await (await caches.open(chemin === PAGE_HORS_LIGNE ? CACHE : PAGES)).put(chemin, res);
  return vus;
}

/** Un cache borné : au-delà de `max`, les plus anciens partent (sauf ceux dont on a besoin). */
async function borner(nom, max, utiles = new Set()) {
  const c = await caches.open(nom);
  const cles = await c.keys();
  for (const k of cles.slice(0, Math.max(0, cles.length - max))) {
    const p = new URL(k.url).pathname;
    if (!utiles.has(p) && p !== PAGE_HORS_LIGNE && !TOUJOURS.includes(p)) await c.delete(k);
  }
}

/** Efface les pages gardées ; une garde en cours s'arrête (elle les remettrait). */
let generation = 0;
const effacer = async (lesquels) => { for (const n of await caches.keys()) if (lesquels(n)) await caches.delete(n); };
/** Les caches d'une autre version. ⚠️ Un ancien worker encore occupé peut les RÉÉCRIRE après l'activation. */
const menage = () => effacer((n) => !n.startsWith(VERSION));
// Toutes versions confondues : ces pages montrent un compte.
const oublierPages = () => { generation++; generationCarte++; deconnexions++; return effacer((n) => n.endsWith("-pages") || n.includes("-carte-gardee")); };

let gardeEnCours = null;
function garderPages() {
  gardeEnCours ??= (async () => {
    const g = generation;
    const utiles = new Set();
    let n = 0;
    for (const chemin of [PAGE_HORS_LIGNE, ...PAGES_GARDEES]) {
      try {
        const res = await fetch(chemin, { credentials: "same-origin" });
        // Renvoyé ailleurs (connexion, consentement) : ce n'est pas la page, on ne garde rien.
        if (res.redirected && new URL(res.url).pathname === "/login") { await oublierPages(); return 0; }
        if (!res.ok || res.redirected) continue;
        if (g !== generation) return 0;
        for (const f of await garderPage(chemin, res)) utiles.add(f);
        if (g !== generation) { await caches.delete(PAGES); return 0; }
        if (chemin !== PAGE_HORS_LIGNE) n++;
      } catch { /* réseau coupé en route : l'ancienne version reste */ }
    }
    // Garde partielle : l'ancienne page reste, ses fichiers aussi.
    if (n === PAGES_GARDEES.length) { await menage(); await borner(CACHE, FICHIERS_MAX, utiles); }
    return n;
  })().finally(() => { gardeEnCours = null; });
  return gardeEnCours;
}

/**
 * GARDER LA CARTE AUTOUR DU COUREUR (21/12/2026) : les adresses viennent de la page (lib/carte/carteHorsLigne).
 * Les conditions d'OpenFreeMap sont tenues ici, où elles ne peuvent pas être contournées : OpenFreeMap seulement,
 * 3 000 adresses et 50 Mo au plus, 4 demandes à la fois. La nouvelle carte remplace la précédente. Une
 * déconnexion pendant le téléchargement l'arrête (`generationCarte`) : la carte dit où l'on court.
 */
const CARTE_MAX_ADRESSES = 3000;
const CARTE_MAX_OCTETS = 50 * 1024 * 1024;
/** On n'entame plus d'adresse passé ce seuil : celles déjà en route finissent sous les 50 Mo (4 tuiles de ~1 Mo au pire). */
const CARTE_SEUIL_OCTETS = 45 * 1024 * 1024;
/** Écrite EN DERNIER dans une carte gardée : sans elle, la carte n'est pas finie et n'est jamais servie. */
const CARTE_FINIE = "https://pacevo.fr/__carte-gardee-finie";
/** Deux emplacements fixes : la carte en service, et celui où se range la suivante (jamais de copie, jamais d'orphelin). */
const EMPLACEMENTS = [`${CARTE_GARDEE}-a`, `${CARTE_GARDEE}-b`];
let generationCarte = 0;
/** Comptées par la déconnexion seule : un téléchargement en file derrière elle ne démarre pas. */
let deconnexions = 0;
let carteEnCours = null;
/** Quand la carte d'un emplacement a été finie (0 : pas finie, ou vide). */
async function finieLe(nom) {
  if (!(await caches.keys()).includes(nom)) return 0;
  const m = await (await caches.open(nom)).match(CARTE_FINIE);
  return m ? Number(await m.text()) || 0 : 0;
}
/** La carte gardée en service : l'emplacement fini le plus récent. */
async function nomCarteGardee() {
  let meilleur = null, quand = 0;
  for (const n of EMPLACEMENTS) { const q = await finieLe(n); if (q > quand) { meilleur = n; quand = q; } }
  return meilleur;
}
/** Au réveil d'un nouveau worker : un emplacement jamais fini (worker arrêté en route) ne reste pas sur le disque. */
async function ranger() {
  for (const n of EMPLACEMENTS) if (!(await finieLe(n))) await caches.delete(n);
}
async function dansCarteGardee(url) {
  const nom = await nomCarteGardee();
  return nom ? enCache(nom, url) : null;
}
/**
 * Les adresses arrivent rangées du centre vers le bord (lib/carte/carteHorsLigne) : quand la zone est trop lourde
 * (Paris : plus de 50 Mo sur 8 km, mesuré le 21/12/2026), on garde le cœur et on dit combien d'adresses ont été
 * gardées (`gardees`) ; la page en déduit le rayon réel. La nouvelle carte se range dans l'AUTRE emplacement et ne
 * devient la carte en service qu'à sa marque « finie » : un échec, un stockage plein ou un worker arrêté en route
 * ne font jamais perdre la carte d'avant, ni servir une carte à moitié rangée.
 */
async function garderCarte(adresses, dire, deconnexionsAuDepart) {
  if (deconnexionsAuDepart !== deconnexions) return { issue: "partiel" };
  const liste = (Array.isArray(adresses) ? adresses : []).filter((a) => typeof a === "string" && a.startsWith("https://tiles.openfreemap.org/"));
  if (!liste.length) return { issue: "sans-style" };
  if (liste.length > CARTE_MAX_ADRESSES) return { issue: "trop" };
  const g = ++generationCarte;
  const enService = await nomCarteGardee();
  // Ménage : tout emplacement qui n'est pas la carte en service (brouillon d'un worker arrêté en route) part.
  for (const n of EMPLACEMENTS) if (n !== enService) await caches.delete(n);
  const nom = EMPLACEMENTS.find((n) => n !== enService);
  const c = await caches.open(nom);
  let suivante = 0, faites = 0, octets = 0, rates = 0, plein = false, horsBudget = Infinity;
  async function ouvrier() {
    while (suivante < liste.length && !plein && g === generationCarte) {
      const i = suivante++;
      const a = liste[i];
      try {
        const res = await fetch(a, { mode: "cors", credentials: "omit" });
        if (!res.ok) rates++;
        else {
          const corps = await res.arrayBuffer();
          if (octets + corps.byteLength > CARTE_MAX_OCTETS) { plein = true; horsBudget = Math.min(horsBudget, i); }
          else {
            // Stockage plein (Safari) : on s'arrête là, comme pour une zone trop lourde.
            try { await c.put(a, new Response(corps, { status: 200, headers: res.headers })); octets += corps.byteLength; }
            catch { plein = true; horsBudget = Math.min(horsBudget, i); }
          }
          if (octets > CARTE_SEUIL_OCTETS) plein = true;
        }
      } catch { rates++; }
      faites++;
      if (faites % 10 === 0) dire({ part: faites / liste.length });
    }
  }
  await Promise.all(Array.from({ length: 4 }, ouvrier));
  if (g !== generationCarte || deconnexionsAuDepart !== deconnexions) { await caches.delete(nom); return { issue: "partiel" }; }
  const gardees = Math.min(suivante, horsBudget);
  // Des trous (réseau perdu en route, refus) : une carte déjà gardée et finie vaut mieux qu'une carte trouée,
  // elle reste. Sans carte d'avant, la partie gardée vaut mieux que rien.
  if (gardees === 0 || (rates > 0 && (rates >= gardees || enService))) { await caches.delete(nom); return { issue: "partiel" }; }
  try { await c.put(CARTE_FINIE, new Response(String(Date.now()))); }
  catch { await caches.delete(nom); return { issue: "partiel" }; }
  // Une déconnexion arrivée pendant l'écriture de la marque : la carte part quand même.
  if (deconnexionsAuDepart !== deconnexions) { await caches.delete(nom); return { issue: "partiel" }; }
  if (enService) await caches.delete(enService);
  dire({ part: 1 });
  return { issue: rates > 0 ? "partiel" : plein ? "borne" : "ok", gardees };
}

self.addEventListener("message", (e) => {
  const type = e.data && e.data.type;
  if (type === "garder-carte") {
    const port = e.ports[0];
    const dire = (m) => { try { if (port) port.postMessage(m); } catch { /* page fermée */ } };
    const d0 = deconnexions;
    carteEnCours = (carteEnCours ?? Promise.resolve()).then(() => garderCarte(e.data.adresses, dire, d0)).catch(() => "partiel")
      .then((r) => dire(typeof r === "string" ? { issue: r } : r));
    e.waitUntil(carteEnCours);
  }
  // On répond si tout est gardé : la page ne note la date qu'à ce moment-là, sinon elle redemandera.
  if (type === "garder-pages") e.waitUntil(garderPages().then((n) => { if (e.ports[0]) e.ports[0].postMessage(n === PAGES_GARDEES.length ? `ok ${VERSION}` : "partiel"); }));
  if (type === "oublier-pages") e.waitUntil(oublierPages().then(() => { if (e.ports[0]) e.ports[0].postMessage("ok"); }));
});

self.addEventListener("install", (e) => {
  // On précharge la page hors-ligne. `catch` : si le réseau tousse pendant l'installation,
  // le SW s'installe quand même (une page hors-ligne manquante vaut mieux qu'un SW mort).
  e.waitUntil(
    fetch(PAGE_HORS_LIGNE)
      .then((r) => (r.ok ? garderPage(PAGE_HORS_LIGNE, r) : null)).catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  // Ménage : on jette tout cache d'une version précédente, puis on prend la main.
  e.waitUntil(
    menage().then(ranger).then(() => self.clients.claim()),
  );
});

const IMMUABLE = /\.(?:png|jpe?g|svg|webp|gif|ico|woff2?|css|js)$/;

/**
 * LE PLAN D'OPENFREEMAP : les zones DÉJÀ VUES restent lisibles sans réseau. Les tuiles, polices et
 * icônes ont une adresse datée (cache d'abord) ; le style et sa description changent (réseau
 * d'abord). Borné, et effacé à la déconnexion : la liste des tuiles dit où l'on court.
 */
async function planDeCarte(req, url) {
  const change = /^\/(?:styles\/|planet$)/.test(url.pathname);
  // Hors réseau, le style et la description des tuiles de la carte GARDÉE passent d'abord : ils citent le chemin
  // daté (`/planet/2026…/`) de ses tuiles, alors qu'une visite en ligne plus récente en citerait un autre.
  const garde = change
    ? (await dansCarteGardee(req.url)) ?? (await enCache(CARTE, req.url))
    : (await enCache(CARTE, req.url)) ?? (await dansCarteGardee(req.url));
  if (garde && !change) return garde;
  try {
    const res = await fetch(req);
    if (res.ok) {
      const clone = res.clone();
      caches.open(CARTE).then((c) => c.put(req.url, clone)).then(() => { if (Math.random() < 0.02) return borner(CARTE, TUILES_MAX); }).catch(() => {});
    }
    return res;
  } catch (err) {
    if (garde) return garde;
    throw err;
  }
}

/** La page demandée : le réseau d'abord ; à défaut la version gardée ; à défaut « hors ligne ». */
async function naviguer(e, req, url) {
  const garder = PAGES_GARDEES.includes(url.pathname);
  const secours = async () => (garder && (await enCache(PAGES, url.pathname))) || null;
  const reseau = fetch(req).then((res) => {
    if (garder && res.ok && !res.redirected) {
      const clone = res.clone(), g = generation;
      e.waitUntil(garderPage(url.pathname, clone).then(() => { if (g !== generation) return caches.delete(PAGES); }).catch(() => {}));
    }
    // Le serveur renvoie ailleurs (session expirée, compte supprimé) : plus rien à montrer d'ici.
    if (garder && res.type === "opaqueredirect") e.waitUntil(oublierPages());
    return res;
  });
  try {
    const gardee = await secours();
    if (!gardee) return await reseau;
    let minuterie;
    const trop = new Promise((ok) => { minuterie = setTimeout(() => ok(gardee), Date.now() - muetDepuis < 30_000 ? DELAI_RESEAU_MUET_MS : DELAI_RESEAU_MS); });
    reseau.catch(() => {}); // si le délai gagne, l'échec tardif n'est pas une erreur non gérée
    return await Promise.race([reseau, trop]).finally(() => clearTimeout(minuterie));
  } catch {
    return (await secours()) || (await enCache(CACHE, PAGE_HORS_LIGNE))
      || new Response("Hors-ligne", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

/**
 * TOUCHER UN ONGLET (Accueil, Calendrier, Enregistrer) QUAND LE RÉSEAU NE RÉPOND PAS. Next demande la
 * page par morceaux (`_rsc`) ; un échec le fait ouvrir la page entière, que l'on a gardée. On fait donc
 * échouer vite, mais seulement pour CHANGER de page : relire la page ouverte la rechargerait.
 */
async function changerDOnglet(e, req, url) {
  const reseau = fetch(req);
  const [client, gardee] = await Promise.all([self.clients.get(e.clientId), enCache(PAGES, url.pathname)]);
  if (!gardee || !client || new URL(client.url).pathname === url.pathname) return reseau;
  let minuterie;
  reseau.catch(() => {});
  const trop = new Promise((ok) => { minuterie = setTimeout(() => { muetDepuis = Date.now(); ok(Response.error()); }, DELAI_ONGLET_MS); });
  return Promise.race([reseau, trop]).finally(() => clearTimeout(minuterie));
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return; // jamais les écritures
  const url = new URL(req.url);
  if (url.origin === "https://tiles.openfreemap.org") { e.respondWith(planDeCarte(req, url)); return; }
  if (url.origin !== self.location.origin) return; // jamais les autres tiers

  // ⚠️ JAMAIS l'auth ni les API : ces réponses dépendent de la session.
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  if (req.mode === "navigate") { e.respondWith(naviguer(e, req, url)); return; }

  if (url.searchParams.has("_rsc") && PAGES_GARDEES.includes(url.pathname) && !req.headers.get("next-router-prefetch")) {
    e.respondWith(changerDOnglet(e, req, url)); return;
  }

  // Le moteur de la carte n'a pas d'adresse datée : réseau d'abord, version gardée à défaut.
  if (TOUJOURS.includes(url.pathname)) {
    e.respondWith(fetch(req).catch(async () => (await enCache(CACHE, url.pathname)) || Response.error()));
    return;
  }

  // Assets immuables : cache d'abord, réseau en secours (et on garnit le cache au passage).
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || IMMUABLE.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(req, clone));
          }
          return res;
        }),
      ),
    );
    return;
  }
  // Tout le reste : réseau normal.
});

/*
 * NOTIFICATIONS PUSH.
 *
 * ⚠️ `userVisibleOnly` est imposé par le navigateur : chaque push DOIT afficher une
 * notification, sinon l'abonnement est révoqué. On affiche donc toujours quelque chose,
 * même si la charge utile est vide ou illisible.
 */
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  const titre = d.title || "Pacevo";
  e.waitUntil(
    self.registration.showNotification(titre, {
      body: d.body || "",
      icon: "/icons/icon-192x192.png",
      badge: "/icons/icon-96x96.png",
      tag: d.tag,
      data: { url: d.url || "/dashboard" },
    }),
  );
});

// Au clic : on ramène la fenêtre déjà ouverte sur la bonne page, ou on en ouvre une.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const cible = (e.notification.data && e.notification.data.url) || "/dashboard";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((fenetres) => {
      for (const f of fenetres) {
        if (f.url.includes(cible) && "focus" in f) return f.focus();
      }
      return self.clients.openWindow(cible);
    }),
  );
});
