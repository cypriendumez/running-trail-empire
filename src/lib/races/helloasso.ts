/**
 * HELLOASSO — les événements d'une association qui nous confie SES clés d'API (30/11/2026).
 *
 * Pourquoi : HelloAsso refuse un accès global à son catalogue, mais une association peut générer ses
 * propres clés (back office › Mon compte › Intégrations et API) et les donner à Pacevo. Seuls SES
 * événements publics remontent. Conditions de HelloAsso : sur chaque course venue d'eux, leur logo et un
 * lien vers la page d'inscription (`InscriptionHelloAsso`, fiche course).
 *
 * ⚠️ RIEN N'EST PUBLIÉ AUTOMATIQUEMENT. Les clés arrivent « en_attente » ; Cyprien lit les événements en
 * direct dans /admin/courses-proposees et clique « Activer ». Ensuite seulement, la synchronisation
 * nocturne tient les courses à jour.
 *
 * ⚠️ AUCUNE DISTANCE INVENTÉE. Une ligne de `races` naît d'une distance LUE dans le libellé d'un tarif
 * (« Trail 10 km », « 21,1 km », « semi-marathon »). Un tarif « Inscription adulte » ne donne rien :
 * l'événement est montré « distance à confirmer » à l'admin, et n'est pas publié.
 *
 * Ce module : partie PURE (conversion, testée sans réseau) + petit client (jeton, lecture). Il ne lit
 * AUCUNE base et n'écrit nulle part. Le stockage des clés est dans `helloassoConnexions.ts`.
 */
import { departementDuCodePostal } from "@/lib/races/departements";
import { typeDe } from "@/lib/races/majFinishers";
import { createHash } from "node:crypto";
import { estErreurTransitoire } from "@/lib/cron/transitoire";

/**
 * Les deux seules adresses d'API admises. `HELLOASSO_API_BASE` choisit entre elles (défaut : production) ;
 * une autre valeur est REFUSÉE : les clés d'une association ne partent jamais vers un hôte inconnu.
 */
export const BASES_HELLOASSO = {
  prod: "https://api.helloasso.com",
  sandbox: "https://api.helloasso-sandbox.com",
} as const;

export function baseHelloAsso(valeur: string | undefined = process.env.HELLOASSO_API_BASE): string {
  const v = String(valeur ?? "").trim().replace(/\/+$/, "");
  if (!v) return BASES_HELLOASSO.prod;
  if (v === BASES_HELLOASSO.prod || v === BASES_HELLOASSO.sandbox) return v;
  throw new Error("HELLOASSO_API_BASE inconnue : seules l'API HelloAsso de production et celle du bac à sable sont admises.");
}

export const PREFIXE_SOURCE = "helloasso:";
export const estSourceHelloAsso = (sourceId: unknown) => typeof sourceId === "string" && sourceId.startsWith(PREFIXE_SOURCE);
export const sourceIdHelloAsso = (org: string, formSlug: string, km: number) => `${PREFIXE_SOURCE}${org}:${formSlug}:${km}`;
/** Le motif `like` de toutes les courses d'une association (le slug n'a ni `%` ni `_` : voir `SLUG`). */
export const motifSourceOrg = (org: string) => `${PREFIXE_SOURCE}${org}:%`;

/** Slug d'association HelloAsso : minuscules, chiffres, tirets. Ni `%` ni `_` (motif `like`). */
export const SLUG = /^[a-z0-9][a-z0-9-]{1,99}$/;

/** Le slug tapé par l'association, ou l'adresse de sa page (« helloasso.com/associations/<slug>/… »). */
export function slugAssociation(v: unknown): string | null {
  const s = String(v ?? "").trim().toLowerCase();
  const m = s.match(/helloasso(?:-sandbox)?\.com\/associations\/([a-z0-9-]+)/);
  const slug = m ? m[1] : s;
  return SLUG.test(slug) ? slug : null;
}

const arrondi = (d: number) => Math.round(d * 1000) / 1000;

/**
 * Les distances LISIBLES dans le libellé d'un tarif, en km. Rien de lisible → `[]` (jamais une valeur
 * plausible). « 10 km », « 21,1 km », « 42.195km », « 10K » ; à défaut de nombre, « semi » (21,1) et
 * « marathon » (42,195) — sauf relais / ekiden / duo, dont la distance par coureur est inconnue.
 */
export function distancesDuLibelle(libelle: unknown): number[] {
  const s = String(libelle ?? "").toLowerCase();
  const nombres = [...s.matchAll(/(?<![\d.,])(\d{1,3}(?:[.,]\d{1,3})?)\s*(?:kms?|k)\b/g)]
    .map((m) => Number(m[1].replace(",", ".")))
    .filter((d) => Number.isFinite(d) && d >= 1 && d <= 400)
    .map(arrondi);
  if (nombres.length) return [...new Set(nombres)].sort((a, b) => a - b);
  if (/relais|ekiden|duo|équipe|equipe/.test(s)) return [];
  if (/semi[\s-]?marathon|\bsemi\b/.test(s)) return [21.1];
  if (/\bmarathon\b/.test(s)) return [42.195];
  return [];
}

// ─── Ce que renvoie l'API (champs lus seulement) ───────────────────────────────

export type FormulaireListe = {
  title?: string; formSlug?: string; startDate?: string | null; endDate?: string | null;
  url?: string; state?: string; formType?: string;
};
export type DetailEvenement = {
  organizationName?: string; title?: string; startDate?: string | null; url?: string; state?: string;
  activityType?: string | null;
  place?: { name?: string | null; address?: string | null; city?: string | null; zipCode?: string | null; country?: string | null;
    geoLocation?: { latitude?: number | null; longitude?: number | null } | null } | null;
  tiers?: { label?: string | null; tierType?: string | null; price?: number | null }[] | null;
};

/** Pourquoi un événement n'est pas (encore) publiable : l'admin le voit, rien n'est inventé. */
export type AConfirmer = "distance" | "lieu" | "date" | "non_public" | "passe";

export type EvenementHelloAsso = {
  formSlug: string;
  titre: string;
  organisation: string | null;      // nom de l'association (détail public)
  date: string | null;             // AAAA-MM-JJ (date locale annoncée par HelloAsso)
  url: string | null;               // page d'inscription HelloAsso
  etat: string;
  lieu: { nom: string | null; ville: string | null; codePostal: string | null; latitude: number | null; longitude: number | null };
  distances: number[];              // lues dans les tarifs
  tarifsSansDistance: string[];     // libellés d'où aucune distance n'a pu être lue
  discipline: string;               // texte passé à `typeDe` (titre + libellés)
  aConfirmer: AConfirmer[];
};

const texte = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
/** Seulement une page HelloAsso en https : c'est elle qu'on affiche avec leur logo. */
const urlHelloAsso = (v: unknown): string | null => {
  try {
    const u = new URL(String(v ?? ""));
    return u.protocol === "https:" && /(^|\.)helloasso(-sandbox)?\.com$/.test(u.hostname) ? u.toString() : null;
  } catch { return null; }
};
const coord = (v: unknown, max: number): number | null => {
  const n = typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n !== 0 && Math.abs(n) <= max ? n : null;
};
/** Seuls les tarifs d'INSCRIPTION portent une distance (un don, une adhésion, un repas : non). */
const TARIF_INSCRIPTION = new Set(["Registration", "Payment"]);

/** Assemble un événement à partir de la liste et du détail public. `aujourdhui` : AAAA-MM-JJ (France). */
export function evenementDepuisApi(liste: FormulaireListe, detail: DetailEvenement | null, aujourdhui: string): EvenementHelloAsso | null {
  const formSlug = String(liste.formSlug ?? "").trim();
  if (!/^[a-z0-9][a-z0-9-]{0,199}$/.test(formSlug)) return null;
  const titre = texte(detail?.title ?? liste.title, 120);
  const debut = String(detail?.startDate ?? liste.startDate ?? "");
  const date = /^\d{4}-\d{2}-\d{2}/.test(debut) ? debut.slice(0, 10) : null;
  const etat = String(detail?.state ?? liste.state ?? "");
  const p = detail?.place ?? null;
  const tarifs = (detail?.tiers ?? []).filter((t) => !t?.tierType || TARIF_INSCRIPTION.has(String(t.tierType)));
  const distances: number[] = [];
  const tarifsSansDistance: string[] = [];
  for (const t of tarifs) {
    const d = distancesDuLibelle(t.label);
    if (d.length) distances.push(...d); else tarifsSansDistance.push(texte(t.label, 80));
  }
  const uniques = [...new Set(distances)].sort((a, b) => a - b).slice(0, 8);
  const lieu = {
    nom: texte(p?.name, 120) || null,
    ville: texte(p?.city, 80) || null,
    codePostal: /^\d{5}$/.test(String(p?.zipCode ?? "").trim()) ? String(p?.zipCode).trim() : null,
    latitude: coord(p?.geoLocation?.latitude, 90),
    longitude: coord(p?.geoLocation?.longitude, 180),
  };
  const aConfirmer: AConfirmer[] = [];
  if (etat !== "Public") aConfirmer.push("non_public");
  if (!date) aConfirmer.push("date"); else if (date < aujourdhui) aConfirmer.push("passe");
  if (!lieu.ville || !departementDuCodePostal(lieu.codePostal)) aConfirmer.push("lieu");
  if (!uniques.length) aConfirmer.push("distance");
  const url = urlHelloAsso(detail?.url ?? liste.url);
  // Sans page HelloAsso, pas de lien d'inscription à afficher : la condition de HelloAsso n'est pas tenable.
  if (!url && !aConfirmer.includes("non_public")) aConfirmer.push("non_public");
  return {
    formSlug, titre: titre || formSlug, organisation: texte(detail?.organizationName, 120) || null,
    date, url, etat, lieu, distances: uniques, tarifsSansDistance,
    discipline: `${titre} ${detail?.activityType ?? ""} ${tarifs.map((t) => t.label ?? "").join(" ")}`,
    aConfirmer,
  };
}

/**
 * Les lignes de `races` d'un événement PUBLIABLE (public, daté, à venir, lieu français, distance lue) :
 * une par distance, comme le reste du catalogue. Sinon `[]` — l'admin voit pourquoi (`aConfirmer`).
 */
export function lignesHelloAsso(ev: EvenementHelloAsso, org: string, maintenant: string): Record<string, unknown>[] {
  const orgNom = ev.organisation ?? org;
  if (ev.aConfirmer.length || !ev.date || !ev.url) return [];
  const dep = departementDuCodePostal(ev.lieu.codePostal);
  if (!dep) return [];
  return ev.distances.map((km) => ({
    name: ev.titre,
    type: typeDe(ev.discipline, km),
    city: ev.lieu.ville,
    department: dep.nom,
    region: dep.region,
    date: ev.date,
    date_confirmee: true,
    distance_km: km,
    elevation_gain_m: null,          // HelloAsso ne le donne pas : inconnu, jamais 0
    organization: orgNom,
    site_officiel: null,
    inscription_url: ev.url,
    registration_url: ev.url,
    latitude: ev.lieu.latitude,
    longitude: ev.lieu.longitude,
    source_id: sourceIdHelloAsso(org, ev.formSlug, km),
    source_maj_at: maintenant,
    source_createur: "HelloAsso",
    source_date_maj: maintenant.slice(0, 10),
  }));
}

// ─── Client ────────────────────────────────────────────────────────────────────

export type EtapeHelloAsso = "jeton" | "organisations" | "liste" | "detail";

/** Un échec d'appel à HelloAsso, avec ce qu'il faut pour décider : réessayer ou s'arrêter. */
export class ErreurHelloAsso extends Error {
  constructor(public etape: EtapeHelloAsso, public statut: number | null, cause: string) {
    super(`HelloAsso (${etape}) : ${statut ?? "réseau"} ${cause}`.slice(0, 300));
    this.name = "ErreurHelloAsso";
  }
  /** Passager (délai, 429, 5xx, coupure) → on réessaiera ; sinon refus durable (clé retirée, 401, 404). */
  get transitoire(): boolean { return estErreurTransitoire(this.message, this.statut); }
}

export type Cles = { base: string; clientId: string; clientSecret: string };
type Fetch = typeof fetch;

/**
 * Jetons en mémoire (≈ 30 min chez HelloAsso) : on n'en redemande pas un à chaque appel.
 * ⚠️ INDEXÉS PAR UN CONDENSÉ DE L'ID ET DU SECRET (relecture du 30/11) : indexés par l'ID seul, un client
 * ID valide accompagné d'un secret FAUX réutilisait le jeton en cache et passait la vérification.
 */
const JETONS = new Map<string, { jeton: string; expire: number }>();
export const viderJetons = () => JETONS.clear();
const cleCache = (c: Cles) => createHash("sha256").update(`${c.base}\n${c.clientId}\n${c.clientSecret}`).digest("hex");

/** `frais` : ignore le cache et redemande un jeton (vérification des clés d'un formulaire public). */
export async function obtenirJeton(c: Cles, f: Fetch = fetch, maintenant = Date.now(), frais = false): Promise<string> {
  const cle = cleCache(c);
  const connu = JETONS.get(cle);
  if (!frais && connu && connu.expire > maintenant) return connu.jeton;
  let r: Response;
  try {
    r = await f(`${c.base}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: c.clientId, client_secret: c.clientSecret }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) { throw new ErreurHelloAsso("jeton", null, e instanceof Error ? e.message : "fetch failed"); }
  // Le corps d'un refus ne part jamais dans un message : il pourrait citer l'identifiant envoyé.
  if (!r.ok) { JETONS.delete(cle); throw new ErreurHelloAsso("jeton", r.status, r.status === 400 || r.status === 401 ? "clés refusées" : "jeton refusé"); }
  const j = (await r.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!j?.access_token) throw new ErreurHelloAsso("jeton", r.status, "réponse sans jeton");
  const duree = Number.isFinite(j.expires_in) ? Number(j.expires_in) : 1800;
  JETONS.set(cle, { jeton: j.access_token, expire: maintenant + Math.max(60, duree - 60) * 1000 });
  return j.access_token;
}

async function lireJson<T>(c: Cles, chemin: string, etape: EtapeHelloAsso, f: Fetch, jetonImpose?: string): Promise<T> {
  const jeton = jetonImpose ?? await obtenirJeton(c, f);
  let r: Response;
  try {
    r = await f(`${c.base}${chemin}`, { headers: { Authorization: `Bearer ${jeton}`, Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  } catch (e) { throw new ErreurHelloAsso(etape, null, e instanceof Error ? e.message : "fetch failed"); }
  if (r.status === 401) JETONS.delete(cleCache(c));
  if (!r.ok) throw new ErreurHelloAsso(etape, r.status, "lecture refusée");
  const j = await r.json().catch(() => null);
  if (j === null) throw new ErreurHelloAsso(etape, r.status, "réponse illisible");
  return j as T;
}

/**
 * Les clés appartiennent-elles bien à CETTE association ? Une clé quelconque lit la fiche publique de
 * n'importe quelle association (constaté dans le bac à sable le 30/11) : seule la liste « mes
 * organisations » du jeton prouve le lien.
 * ⚠️ TOUJOURS UN JETON FRAIS : la vérification ne s'appuie jamais sur le cache.
 */
export async function verifierCles(c: Cles, org: string, f: Fetch = fetch):
  Promise<{ ok: true; nom: string; evenements: number } | { ok: false; raison: "cles_refusees" | "pas_votre_association" | "indisponible" }> {
  try {
    const jeton = await obtenirJeton(c, f, Date.now(), true);
    const orgs = await lireJson<{ organizationSlug?: string; name?: string }[]>(c, "/v5/users/me/organizations", "organisations", f, jeton);
    const la = Array.isArray(orgs) ? orgs.find((o) => o?.organizationSlug === org) : undefined;
    if (!la) return { ok: false, raison: "pas_votre_association" };
    const liste = await lireJson<{ data?: unknown[] }>(c, `/v5/organizations/${org}/forms?formTypes=Event&pageSize=20`, "liste", f, jeton);
    return { ok: true, nom: texte(la.name, 120) || org, evenements: Array.isArray(liste?.data) ? liste.data.length : 0 };
  } catch (e) {
    if (e instanceof ErreurHelloAsso && !e.transitoire && (e.statut === 400 || e.statut === 401 || e.statut === 403)) return { ok: false, raison: "cles_refusees" };
    return { ok: false, raison: "indisponible" };
  }
}

export const PAGES_MAX = 5;
export const DETAILS_MAX = 40;

/**
 * Une lecture des événements. `complete: false` si elle a été TRONQUÉE (plus de pages ou d'événements que
 * les plafonds) ou si un détail d'événement a manqué (404) : l'appelant ne doit alors RIEN retirer du
 * calendrier, puisque l'absence d'un événement dans cette lecture ne prouve pas qu'il a disparu.
 */
export type LectureEvenements = { evenements: EvenementHelloAsso[]; complete: boolean; tronquee: boolean; detailsManquants: string[] };

/** Les événements de l'association, détail public compris (lieu, tarifs). Lève `ErreurHelloAsso`. */
export async function lireEvenements(c: Cles, org: string, aujourdhui: string, f: Fetch = fetch): Promise<LectureEvenements> {
  const formulaires: FormulaireListe[] = [];
  let tronquee = false;
  for (let page = 1; page <= PAGES_MAX; page++) {
    const j = await lireJson<{ data?: FormulaireListe[]; pagination?: { totalPages?: number } }>(
      c, `/v5/organizations/${org}/forms?formTypes=Event&pageSize=50&pageIndex=${page}`, "liste", f);
    formulaires.push(...(Array.isArray(j?.data) ? j.data : []));
    const total = Number(j?.pagination?.totalPages ?? 0);
    if (!total || page >= total) break;
    if (page === PAGES_MAX) tronquee = true;
  }
  // Seuls les événements publics et pas encore passés valent un appel de détail.
  const utiles = formulaires.filter((x) => x?.state === "Public" && String(x.endDate ?? x.startDate ?? "9999").slice(0, 10) >= aujourdhui);
  if (utiles.length > DETAILS_MAX) tronquee = true;
  const evenements: EvenementHelloAsso[] = [];
  const detailsManquants: string[] = [];
  for (const x of utiles.slice(0, DETAILS_MAX)) {
    const slug = String(x.formSlug ?? "");
    if (!/^[a-z0-9][a-z0-9-]{0,199}$/.test(slug)) continue;
    let d: DetailEvenement;
    try { d = await lireJson<DetailEvenement>(c, `/v5/organizations/${org}/forms/Event/${slug}/public`, "detail", f); }
    catch (e) {
      // Un détail introuvable (événement retiré entre la liste et le détail) n'arrête pas la lecture des autres.
      if (e instanceof ErreurHelloAsso && e.statut === 404) { detailsManquants.push(slug); continue; }
      throw e;
    }
    const ev = evenementDepuisApi(x, d, aujourdhui);
    if (ev) evenements.push(ev);
  }
  return { evenements, tronquee, detailsManquants, complete: !tronquee && detailsManquants.length === 0 };
}

// ─── Formulaire public « Vos inscriptions sont sur HelloAsso ? » ───────────────

/** Version du texte d'autorisation HelloAsso (5 langues, `helloassoI18n`) : le changer change la version. */
export const VERSION_AUTORISATION_HELLOASSO = "2026-11-30";
export const TYPE_NOTIF_HELLOASSO = "helloasso_connexion";

export type RefusConnexion = "pot_de_miel" | "organisation" | "client_id" | "client_secret" | "contact_email" | "autorisation";
export type DemandeConnexion = { org: string; clientId: string; clientSecret: string; contactEmail: string; langue: string };

const EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/i;

/** Valide un envoi du formulaire HelloAsso. Le secret n'est ni nettoyé ni tronqué : il est refusé s'il est hors forme. */
export function lireDemandeConnexion(brut: Record<string, unknown>):
  { ok: true; demande: DemandeConnexion } | { ok: false; refus: RefusConnexion } {
  if (String(brut.site_web ?? "").trim()) return { ok: false, refus: "pot_de_miel" };
  const org = slugAssociation(brut.organisation);
  if (!org) return { ok: false, refus: "organisation" };
  const clientId = String(brut.clientId ?? "").trim();
  if (!/^[A-Za-z0-9._-]{8,200}$/.test(clientId)) return { ok: false, refus: "client_id" };
  const clientSecret = String(brut.clientSecret ?? "").trim();
  if (!/^[\x21-\x7e]{8,300}$/.test(clientSecret)) return { ok: false, refus: "client_secret" };
  const contactEmail = String(brut.contactEmail ?? "").trim().toLowerCase();
  if (!EMAIL.test(contactEmail) || contactEmail.length > 200) return { ok: false, refus: "contact_email" };
  if (brut.autorisation !== true) return { ok: false, refus: "autorisation" };
  const langue = ["fr", "en", "de", "es", "pt"].includes(String(brut.langue)) ? String(brut.langue) : "fr";
  return { ok: true, demande: { org, clientId, clientSecret, contactEmail, langue } };
}
