/**
 * APPLE SANTÉ (iPhone) ET HEALTH CONNECT (Android) VUS DE LA PAGE (01/01/2027). Les modules natifs `AppleSante` et
 * `HealthConnect` n'existent que dans les applis construites après cette date : partout ailleurs,
 * `santeDuTelephone()` rend `null` et rien ne s'affiche.
 *
 * L'accord de lecture vit dans le téléphone ; ici, on retient seulement pour quel compte Pacevo il a été donné.
 */
import { moduleNatif } from "./appli";

type Module = {
  /** Android : `aInstaller` (l'appli Health Connect manque), `historique` (plus de 30 jours en arrière permis). */
  disponible: () => Promise<{ disponible: boolean; aInstaller?: boolean; historique?: boolean }>;
  autoriser: () => Promise<{ demandee: boolean }>;
  /** Android : `limite`, la période demandée a été raccourcie faute de la permission « historique »
   *  (`limiteOuvrable` : ce téléphone la propose). `suite` : il reste des séances avant cet instant. */
  seances: (o: { jours: number; avant?: string }) => Promise<{ seances: unknown[]; suite?: string; limite?: boolean; limiteOuvrable?: boolean }>;
};
export type Carnet = "apple" | "healthConnect";
const MODULES: Record<Carnet, { nom: string; url: string }> = {
  apple: { nom: "AppleSante", url: "/api/apple-sante/seances" },
  healthConnect: { nom: "HealthConnect", url: "/api/health-connect/seances" },
};
function natif(): { m: Module; carnet: Carnet } | null {
  for (const carnet of ["apple", "healthConnect"] as const) {
    const m = moduleNatif<Module>(MODULES[carnet].nom);
    if (m) return { m, carnet };
  }
  return null;
}
const CLE = "pacevo_apple_sante";
/** Le dernier compte relié sur ce téléphone. Survit à l'arrêt : il ne redemandera rien au compte suivant. */
const CLE_DERNIER = "pacevo_apple_sante_dernier";
/** Début de la dernière lecture entièrement rangée : la suivante repart de là, même après trois semaines d'absence. */
const CLE_LUE = "pacevo_apple_sante_lue";
/** Dernière lecture raccourcie à 30 jours (Android) : tout le passé se relit dès que l'accès est donné. */
const CLE_COURTE = "pacevo_apple_sante_courte";
/** À la liaison, le passé utile au coach (et le plafond ensuite) ; à chaque passage, au moins deux semaines. */
export const JOURS_PREMIERE = 90, JOURS_SUITE = 14;

/** Plus de 10 lots, c'est 3 000 séances en 90 jours : ce n'est plus un coureur. Sous la limite du serveur (20 par quart d'heure). */
const LOTS_MAX = 10;
/** Android s'est arrêté à 30 jours : « ouvrable » si le coureur peut autoriser davantage, « fixe » sinon. */
export type Limite = "ouvrable" | "fixe" | null;
export type Resultat = { etat: "ok"; fresh: number; refus: number; illisibles: number; lues: number; limite: Limite } | { etat: "pause" | "autreCompte" | "accord" | "illisible" | "refuse" | "erreur" };

export const compteRelie = (): string | null => { try { return localStorage.getItem(CLE); } catch { return null; } };
/** Seulement la liaison de `moi` : un autre compte ne coupe pas celle du propriétaire du téléphone. */
export const oublierAppleSante = (moi: string): void => { try { if (localStorage.getItem(CLE) === moi) localStorage.removeItem(CLE); } catch { /* stockage fermé : rien à oublier */ } };

/** Depuis la dernière lecture complète, avec deux jours de marge. Inconnue ou illisible : tout le passé utile. */
function joursALire(maintenant: number): number {
  let lue = NaN;
  try { lue = Date.parse(localStorage.getItem(CLE_LUE) ?? ""); } catch { /* stockage fermé */ }
  return Number.isFinite(lue) ? Math.min(JOURS_PREMIERE, Math.max(JOURS_SUITE, Math.ceil((maintenant - lue) / 86_400_000) + 2)) : JOURS_PREMIERE;
}

/** Android : la dernière lecture s'arrêtait à 30 jours, et l'accès à l'historique vient d'être donné. */
async function historiqueOuvert(m: Module): Promise<boolean> {
  try { if (localStorage.getItem(CLE_COURTE) === null) return false; } catch { return false; }
  return m.disponible().then((r) => r.historique === true, () => false);
}

/** Ce téléphone a-t-il été relié par un AUTRE compte Pacevo ? Ses séances sont alors celles d'une autre personne. */
export const relieParUnAutre = (moi: string): boolean => { try { const d = localStorage.getItem(CLE_DERNIER); return d !== null && d !== moi; } catch { return false; } };
/** Compte supprimé : son identifiant ne reste pas, mais on sait encore que le téléphone a servi à quelqu'un. */
export const compteSupprimeAppleSante = (moi: string): void => {
  oublierAppleSante(moi);
  try { if (localStorage.getItem(CLE_DERNIER) === moi) localStorage.setItem(CLE_DERNIER, "supprime"); } catch { /* stockage fermé */ }
};

/** Le carnet de santé de CE téléphone, ou `null` : navigateur, appli ancienne, téléphone trop ancien. */
export async function santeDuTelephone(): Promise<{ carnet: Carnet; aInstaller: boolean } | null> {
  const n = natif();
  if (!n) return null;
  const r = await n.m.disponible().catch(() => null);
  if (!r || (r.disponible !== true && r.aInstaller !== true)) return null;
  return { carnet: n.carnet, aInstaller: r.disponible !== true };
}
/** Android dit quand la lecture est refusée ; iOS, jamais. */
const refusee = (e: unknown): boolean => (e as { code?: unknown } | null)?.code === "REFUS";

/**
 * `premiere` : le coureur vient d'appuyer sur « Relier ». Sinon, rien n'est lu si le téléphone n'est pas relié pour `moi`.
 * La liaison ne s'écrit qu'à ce premier geste : un passage en cours ne doit pas annuler un « Arrêter la lecture ».
 */
export async function lireAppleSante(moi: string, premiere: boolean): Promise<Resultat> {
  const n = natif(), m = n?.m;
  if (!n || !m || !moi || (!premiere && compteRelie() !== moi)) return { etat: "erreur" };
  const depart = Date.now();
  if (premiere) {
    try { await m.autoriser(); } catch (e) { return { etat: refusee(e) ? "refuse" : "erreur" }; }
    // Dès l'accord du téléphone, même si la suite échoue : il vaut pour l'appli entière, donc pour le compte suivant aussi.
    try { localStorage.setItem(CLE_DERNIER, moi); localStorage.removeItem(CLE_LUE); localStorage.removeItem(CLE_COURTE); } catch { /* stockage fermé */ }
  }
  const jours = premiere || (await historiqueOuvert(m)) ? JOURS_PREMIERE : joursALire(depart);
  const total = { fresh: 0, refus: 0, illisibles: 0, lues: 0 };
  let limite: Limite = null, avant: string | undefined, lot = 0;
  // Le téléphone rend ses séances par lots de 300 : chacun part avant de lire le suivant.
  for (; ;) {
    let seances: unknown[], suite: string | undefined;
    try {
      const l = await m.seances(avant ? { jours, avant } : { jours });
      seances = l.seances; suite = l.suite; limite = l.limite === true ? (l.limiteOuvrable === false ? "fixe" : "ouvrable") : null;
    } catch (e) { return { etat: refusee(e) ? "refuse" : "illisible" }; }
    // « Arrêter la lecture » pressé pendant que Santé répondait : rien ne part.
    if ((!premiere || lot > 0) && compteRelie() !== moi) return { etat: "erreur" };
    try {
      const r = await fetch(MODULES[n.carnet].url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seances, compte: moi }) });
      if (r.status === 403) return { etat: "accord" };
      if (!r.ok) return { etat: "erreur" };
      const j = await r.json();
      // Relié à Intervals.icu, le serveur jette tout : on ne lit plus Santé pour rien.
      if (j.etat === "pause") { oublierAppleSante(moi); return { etat: "pause" }; }
      if (j.etat !== "ok") return { etat: j.etat === "autreCompte" ? "autreCompte" : "erreur" };
      if (premiere && lot === 0) { try { localStorage.setItem(CLE, moi); } catch { /* stockage fermé : à relier à la prochaine ouverture */ } }
      total.fresh += j.fresh; total.refus += j.refus; total.illisibles += j.illisibles; total.lues += seances.length;
    } catch { return { etat: "erreur" }; }
    lot++;
    if (!suite) break;
    // Un lot qui n'avance pas, ou trop de lots : la date de lecture ne bouge pas, tout sera relu.
    if (suite === avant || lot >= LOTS_MAX) return { etat: "ok", ...total, limite };
    avant = suite;
  }
  // Une séance refusée par la base sera relue : la date n'avance que si tout est rangé.
  // Une lecture vide ne prouve rien : lecture refusée, iOS rend une liste vide sans le dire. Autorisée plus tard, tout le passé entre.
  if (total.lues > 0 && total.refus === 0 && compteRelie() === moi) {
    try {
      localStorage.setItem(CLE_LUE, new Date(depart).toISOString());
      // Seule une lecture de tout le passé lève ce repère : les deux dernières semaines ne prouvent rien.
      if (limite) localStorage.setItem(CLE_COURTE, "1"); else if (jours === JOURS_PREMIERE) localStorage.removeItem(CLE_COURTE);
    } catch { /* stockage fermé */ }
  }
  return { etat: "ok", ...total, limite };
}
