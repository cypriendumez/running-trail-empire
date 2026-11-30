/**
 * « AJOUTER MA COURSE » — les courses déclarées par leurs organisateurs (30/11/2026).
 *
 * Pourquoi : les grands calendriers (finishers, RaceUp, FollowMySport…) refusent qu'on reprenne leurs
 * données (droit des bases de données, CPI L342-1). La voie propre, c'est l'organisateur qui déclare
 * lui-même sa course ET autorise Pacevo à la publier : il est le producteur de ces faits.
 *
 * ⚠️ RIEN N'EST PUBLIÉ AUTOMATIQUEMENT. Une proposition arrive dans /admin (notification de l'éditeur,
 * statut « en_attente ») ; Cyprien la vérifie (site officiel, date, lieu) et la publie ou la refuse.
 * Décision de Cyprien du 30/11/2026 : « des personnes pourraient envoyer de fausses courses ».
 *
 * Ce module est PUR (aucun accès réseau ni base) : la route publique et la route admin l'appellent, les
 * tests le vérifient.
 */
import { departementDuCodePostal } from "@/lib/races/departements";
import { typeDe } from "@/lib/races/majFinishers";

export const TYPE_PROPOSITION = "course_proposee";

/**
 * Version du texte d'autorisation que l'organisateur coche. Une modification du texte (dans les cinq
 * langues de `ajoutCourseI18n`) change la version : chaque proposition garde celle qu'elle a acceptée.
 */
export const VERSION_AUTORISATION = "2026-11-30";

export type StatutProposition = "en_attente" | "publiee" | "refusee";

export type Proposition = {
  nom: string;
  date: string;            // AAAA-MM-JJ
  ville: string;
  codePostal: string;
  discipline: "route" | "trail";
  distances: number[];     // km, triées, sans doublon
  denivele: number | null; // m, inconnu = null (jamais 0 par défaut)
  siteOfficiel: string;
  inscriptionUrl: string | null;
  organisateur: string;
  contactNom: string;
  contactEmail: string;
  contactTel: string | null;
  message: string | null;
  langue: string;
  autorisation: { version: string; acceptee_le: string };
  recue_le: string;
  statut: StatutProposition;
  decision?: { le: string; motif?: string | null; courses?: number };
};

export type RefusProposition =
  | "pot_de_miel" | "nom" | "date" | "date_passee" | "date_lointaine" | "ville" | "code_postal"
  | "discipline" | "distances" | "denivele" | "site" | "inscription" | "organisateur"
  | "contact_nom" | "contact_email" | "contact_tel" | "message" | "autorisation";

/** Adresse prudente : elle part en `reply_to` ; virgule, guillemet ou point-virgule y glisseraient un 2e destinataire. */
const EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/i;
const texte = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** Une adresse web publique en http(s), sans identifiants ni espace ; sinon `null`. */
export function urlPublique(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s || s.length > 300) return null;
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || !u.hostname.includes(".")) return null;
    if (/^(localhost|127\.|10\.|192\.168\.|0\.)/.test(u.hostname)) return null;
    return u.toString();
  } catch { return null; }
}

/** Le jour d'aujourd'hui + n jours, au format AAAA-MM-JJ (UTC : une date de course n'a pas d'heure). */
const jourPlus = (aujourdhui: string, n: number) => {
  const d = new Date(`${aujourdhui}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Valide et NORMALISE un envoi du formulaire. Rien de ce que le navigateur envoie n'est gardé tel quel :
 * chaque champ est borné, nettoyé, et le statut, les dates de réception et la version d'autorisation sont
 * écrits ICI. `aujourdhui` (AAAA-MM-JJ) est passé par l'appelant : les tests le figent.
 */
export function lireProposition(
  brut: Record<string, unknown>, aujourdhui: string, maintenant: string,
): { ok: true; proposition: Proposition } | { ok: false; refus: RefusProposition } {
  // Le champ piège est invisible pour un humain : rempli, c'est un robot. On ne dit pas pourquoi.
  if (texte(brut.site_web, 200)) return { ok: false, refus: "pot_de_miel" };

  const nom = texte(brut.nom, 120);
  if (nom.length < 3) return { ok: false, refus: "nom" };

  const date = String(brut.date ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T12:00:00Z`).getTime())
    || new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date) return { ok: false, refus: "date" };
  if (date < aujourdhui) return { ok: false, refus: "date_passee" };
  if (date > jourPlus(aujourdhui, 2 * 366)) return { ok: false, refus: "date_lointaine" };

  const ville = texte(brut.ville, 80);
  if (ville.length < 2) return { ok: false, refus: "ville" };
  const codePostal = String(brut.codePostal ?? "").trim();
  if (!departementDuCodePostal(codePostal)) return { ok: false, refus: "code_postal" };

  const discipline = brut.discipline === "trail" ? "trail" : brut.discipline === "route" ? "route" : null;
  if (!discipline) return { ok: false, refus: "discipline" };

  // ⚠️ LA VIRGULE EST AUSSI LE SÉPARATEUR DÉCIMAL FRANÇAIS : « 10, 21,1 » = 10 et 21,1 km. On coupe sur
  // « ; », « / », « et », une virgule SUIVIE D'UNE ESPACE ou une espace ; une virgule collée entre deux
  // chiffres reste décimale. (Couper sur toute virgule donnait 21 et 1 km : vu en test le 30/11.)
  const listeBrute = Array.isArray(brut.distances) ? brut.distances
    : String(brut.distances ?? "").replace(/\s*km\b/gi, " ").split(/[;/]|\s+et\s+|,\s+|\s+/);
  const distances = [...new Set(listeBrute
    .map((d) => String(d).trim())
    .filter((d) => d !== "")
    // Seulement des chiffres et UN séparateur décimal : `Number()` lirait aussi « 0x15 » (21) ou « 1e1 » (10).
    .map((d) => (/^\d+([.,]\d+)?$/.test(d) ? Number(d.replace(",", ".")) : NaN))
    .filter((d) => Number.isFinite(d))
    .map((d) => Math.round(d * 1000) / 1000))].sort((a, b) => a - b);
  if (!distances.length || distances.length > 8 || distances.some((d) => d < 1 || d > 400)) return { ok: false, refus: "distances" };

  const denBrut = String(brut.denivele ?? "").trim();
  const denivele = denBrut === "" ? null : Number(denBrut.replace(/\s/g, ""));
  if (denivele !== null && (!Number.isInteger(denivele) || denivele < 0 || denivele > 20000)) return { ok: false, refus: "denivele" };

  const siteOfficiel = urlPublique(brut.siteOfficiel);
  if (!siteOfficiel) return { ok: false, refus: "site" };
  const inscriptionBrute = String(brut.inscriptionUrl ?? "").trim();
  const inscriptionUrl = inscriptionBrute ? urlPublique(inscriptionBrute) : null;
  if (inscriptionBrute && !inscriptionUrl) return { ok: false, refus: "inscription" };

  const organisateur = texte(brut.organisateur, 120);
  if (organisateur.length < 2) return { ok: false, refus: "organisateur" };
  const contactNom = texte(brut.contactNom, 80);
  if (contactNom.length < 2) return { ok: false, refus: "contact_nom" };
  const contactEmail = String(brut.contactEmail ?? "").trim().toLowerCase();
  if (!EMAIL.test(contactEmail) || contactEmail.length > 200) return { ok: false, refus: "contact_email" };
  const telBrut = texte(brut.contactTel, 30);
  const contactTel = telBrut ? telBrut : null;
  if (contactTel && !/^\+?[\d\s.()-]{8,25}$/.test(contactTel)) return { ok: false, refus: "contact_tel" };
  const messageBrut = String(brut.message ?? "");
  if (messageBrut.length > 1500) return { ok: false, refus: "message" };
  const message = texte(messageBrut, 1500) || null;

  // L'autorisation de publier est la base juridique de tout le dispositif : sans case cochée, rien.
  if (brut.autorisation !== true) return { ok: false, refus: "autorisation" };

  const langue = ["fr", "en", "de", "es", "pt"].includes(String(brut.langue)) ? String(brut.langue) : "fr";
  return {
    ok: true,
    proposition: {
      nom, date, ville, codePostal, discipline, distances, denivele, siteOfficiel, inscriptionUrl,
      organisateur, contactNom, contactEmail, contactTel, message, langue,
      autorisation: { version: VERSION_AUTORISATION, acceptee_le: maintenant },
      recue_le: maintenant, statut: "en_attente",
    },
  };
}

/** Relit une proposition stockée (`notifications.data`) ; `null` si elle ne ressemble à rien. */
export function litProposition(data: unknown): Proposition | null {
  if (!data || typeof data !== "object") return null;
  const p = data as Proposition;
  if (typeof p.nom !== "string" || typeof p.date !== "string" || !Array.isArray(p.distances) || !p.autorisation) return null;
  if (!["en_attente", "publiee", "refusee"].includes(p.statut)) return null;
  return p;
}

/**
 * Les lignes de `races` d'une proposition VALIDÉE PAR L'ADMIN : une par distance (c'est le modèle du
 * catalogue). `source_id` = `org:<id de la proposition>:<km>` : publier deux fois ne double rien.
 * Le dénivelé inconnu reste `null` (jamais « 0 m » inventé) ; la position vient de l'appelant
 * (`centre` de la commune, API Géo), ou reste vide si elle n'a pas pu être lue.
 */
export function lignesCourse(
  p: Proposition, idProposition: string, maintenant: string,
  centre: { latitude: number; longitude: number } | null,
): Record<string, unknown>[] {
  const dep = departementDuCodePostal(p.codePostal);
  if (!dep) return [];
  return p.distances.map((km) => ({
    name: p.nom,
    type: typeDe(p.discipline === "trail" ? "trail" : null, km),
    city: p.ville,
    department: dep.nom,
    region: dep.region,
    date: p.date,
    date_confirmee: true,
    distance_km: km,
    elevation_gain_m: p.denivele,
    organization: p.organisateur,
    site_officiel: p.siteOfficiel,
    inscription_url: p.inscriptionUrl,
    registration_url: p.inscriptionUrl ?? p.siteOfficiel,
    latitude: centre?.latitude ?? null,
    longitude: centre?.longitude ?? null,
    source_id: `org:${idProposition}:${km}`,
    source_maj_at: maintenant,
    source_createur: p.organisateur,
    source_date_maj: maintenant.slice(0, 10),
  }));
}
