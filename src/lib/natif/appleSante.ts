/**
 * APPLE SANTÉ VU DE LA PAGE (01/01/2027). Le module natif `AppleSante` n'existe que dans l'appli iPhone
 * construite après cette date : partout ailleurs, `appleSantePresente()` est faux et rien ne s'affiche.
 *
 * L'accord de lecture vit dans l'iPhone ; ici, on retient seulement pour quel compte Pacevo il a été donné.
 */
import { moduleNatif } from "./appli";

type Module = {
  disponible: () => Promise<{ disponible: boolean }>;
  autoriser: () => Promise<{ demandee: boolean }>;
  seances: (o: { jours: number }) => Promise<{ seances: unknown[] }>;
};
const natif = () => moduleNatif<Module>("AppleSante");
const CLE = "pacevo_apple_sante";
/** Le dernier compte relié sur cet iPhone. Survit à l'arrêt : iOS ne redemandera rien au compte suivant. */
const CLE_DERNIER = "pacevo_apple_sante_dernier";
/** Début de la dernière lecture entièrement rangée : la suivante repart de là, même après trois semaines d'absence. */
const CLE_LUE = "pacevo_apple_sante_lue";
/** À la liaison, le passé utile au coach (et le plafond ensuite) ; à chaque passage, au moins deux semaines. */
export const JOURS_PREMIERE = 90, JOURS_SUITE = 14;

export type Resultat = { etat: "ok"; fresh: number; refus: number; illisibles: number; lues: number } | { etat: "pause" | "autreCompte" | "accord" | "illisible" | "erreur" };

export const compteRelie = (): string | null => { try { return localStorage.getItem(CLE); } catch { return null; } };
/** Seulement la liaison de `moi` : un autre compte ne coupe pas celle du propriétaire de l'iPhone. */
export const oublierAppleSante = (moi: string): void => { try { if (localStorage.getItem(CLE) === moi) localStorage.removeItem(CLE); } catch { /* stockage fermé : rien à oublier */ } };

/** Depuis la dernière lecture complète, avec deux jours de marge. Inconnue ou illisible : tout le passé utile. */
function joursALire(maintenant: number): number {
  let lue = NaN;
  try { lue = Date.parse(localStorage.getItem(CLE_LUE) ?? ""); } catch { /* stockage fermé */ }
  return Number.isFinite(lue) ? Math.min(JOURS_PREMIERE, Math.max(JOURS_SUITE, Math.ceil((maintenant - lue) / 86_400_000) + 2)) : JOURS_PREMIERE;
}

/** Cet iPhone a-t-il été relié par un AUTRE compte Pacevo ? Ses séances sont alors celles d'une autre personne. */
export const relieParUnAutre = (moi: string): boolean => { try { const d = localStorage.getItem(CLE_DERNIER); return d !== null && d !== moi; } catch { return false; } };
/** Compte supprimé : son identifiant ne reste pas, mais on sait encore que l'iPhone a servi à quelqu'un. */
export const compteSupprimeAppleSante = (moi: string): void => {
  oublierAppleSante(moi);
  try { if (localStorage.getItem(CLE_DERNIER) === moi) localStorage.setItem(CLE_DERNIER, "supprime"); } catch { /* stockage fermé */ }
};

export async function appleSantePresente(): Promise<boolean> {
  const m = natif();
  if (!m) return false;
  return m.disponible().then((r) => r.disponible === true, () => false);
}

/**
 * `premiere` : le coureur vient d'appuyer sur « Relier ». Sinon, rien n'est lu si l'iPhone n'est pas relié pour `moi`.
 * La liaison ne s'écrit qu'à ce premier geste : un passage en cours ne doit pas annuler un « Arrêter la lecture ».
 */
export async function lireAppleSante(moi: string, premiere: boolean): Promise<Resultat> {
  const m = natif();
  if (!m || !moi || (!premiere && compteRelie() !== moi)) return { etat: "erreur" };
  const depart = Date.now();
  if (premiere) {
    try { await m.autoriser(); } catch { return { etat: "erreur" }; }
    // Dès l'accord d'iOS, même si la suite échoue : il vaut pour l'appli entière, donc pour le compte suivant aussi.
    try { localStorage.setItem(CLE_DERNIER, moi); localStorage.removeItem(CLE_LUE); } catch { /* stockage fermé */ }
  }
  let seances: unknown[];
  try { seances = (await m.seances({ jours: premiere ? JOURS_PREMIERE : joursALire(depart) })).seances; }
  catch { return { etat: "illisible" }; }
  // « Arrêter la lecture » pressé pendant que Santé répondait : rien ne part.
  if (!premiere && compteRelie() !== moi) return { etat: "erreur" };
  try {
    const r = await fetch("/api/apple-sante/seances", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seances, compte: moi }) });
    if (r.status === 403) return { etat: "accord" };
    if (!r.ok) return { etat: "erreur" };
    const j = await r.json();
    // Relié à Intervals.icu, le serveur jette tout : on ne lit plus Santé pour rien.
    if (j.etat === "pause") { oublierAppleSante(moi); return { etat: "pause" }; }
    if (j.etat !== "ok") return { etat: j.etat === "autreCompte" ? "autreCompte" : "erreur" };
    if (premiere) { try { localStorage.setItem(CLE, moi); } catch { /* stockage fermé : à relier à la prochaine ouverture */ } }
    // Une séance refusée par la base sera relue : la date n'avance que si tout est rangé.
    // Une lecture vide ne prouve rien : lecture refusée, iOS rend une liste vide sans le dire. Autorisée plus tard, tout le passé entre.
    if (seances.length > 0 && j.refus === 0 && compteRelie() === moi) { try { localStorage.setItem(CLE_LUE, new Date(depart).toISOString()); } catch { /* stockage fermé */ } }
    return { etat: "ok", fresh: j.fresh, refus: j.refus, illisibles: j.illisibles, lues: seances.length };
  } catch { return { etat: "erreur" }; }
}
