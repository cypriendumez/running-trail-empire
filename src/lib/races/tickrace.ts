/**
 * COURSES REPRISES DE TICKRACE (accord écrit de Nicolas Izard, TickRace, le 14/12/2026).
 *
 * ESSAI DE 6 MOIS : du 14/12/2026 au 14/06/2027 (`FIN_ESSAI_TICKRACE`). Passé cette date, la
 * relecture quotidienne n'AJOUTE plus rien et le signale dans le journal : elle continue seulement
 * de retirer ce que TickRace a retiré. Pour prolonger, mettre à jour la date ici avec le nouvel
 * accord écrit.
 *
 * Les cinq conditions de l'accord (preuve hors dépôt, partenariats/accords/) et où elles tiennent :
 *   1. UNE SEULE SOURCE : la liste officielle `URL_LISTE_TICKRACE` (llms-full.txt), relue CHAQUE
 *      JOUR (`.github/workflows/tickrace.yml` → `/api/cron/tickrace`). Aucune autre page TickRace
 *      n'est lue : `tickrace.com` est dans `SITES_EXCLUS` (lib/races/robot), si bien qu'aucun robot
 *      de Pacevo (veille, contrôle des liens, sites officiels) n'ouvre la page d'une course chez eux ;
 *      la liste se lit par `lireListeTickRace`, sans suivre de redirection.
 *   2. UNE COURSE QUI N'EST PLUS DANS LA LISTE DISPARAÎT du calendrier Pacevo (lib/races/tickraceSynchro),
 *      mais JAMAIS sur une lecture ratée, un fichier vide ou tronqué (`lireCatalogue` le refuse), ni
 *      au-delà d'un seuil de retraits (garde-fou, même principe que scripts/garde-fous.ts).
 *   3. LE BOUTON « S'INSCRIRE » mène à la page de la course chez TickRace avec `utm_source=pacevo`
 *      (`avecUtmPacevo`, qui respecte une query existante).
 *   4. NI PRIX, NI TEXTES, NI PHOTOS : seuls le nom, la date, l'heure, le lieu, la distance et le
 *      dénivelé sont repris (le parseur ne garde même pas le prix). Mention « Source : TickRace »
 *      avec un lien vers tickrace.com sur la fiche (`LIEN_MENTION_TICKRACE`). Une course qu'un
 *      organisateur demande à retirer va dans `TICKRACE_EXCLUES` : elle disparaît au passage suivant.
 *   5. ESSAI de 6 mois, fin le 14/06/2027 (ci-dessus).
 *
 * L'adresse de la course chez TickRace vit dans `source_id` :
 * `tickrace:<identifiant de /courses/>:<km>:<format>` (ex. `tickrace:trail-tana-quest-almont-les-junies-2026:42:42-km-trail-marathon-de-conques`).
 * Module pur, sans dépendance serveur : il sert aussi à la fiche publique.
 */

export const URL_LISTE_TICKRACE = "https://www.tickrace.com/llms-full.txt";
/** Le lien de la mention « Source : TickRace » (condition 4 : vers tickrace.com). */
export const LIEN_MENTION_TICKRACE = "https://www.tickrace.com/";
export const CREATEUR_TICKRACE = "TickRace";
/** Accord du 14/12/2026, essai de 6 mois : dernier jour inclus. */
export const DEBUT_ESSAI_TICKRACE = "2026-12-14";
export const FIN_ESSAI_TICKRACE = "2027-06-14";

const PREFIXE = "tickrace:";

/**
 * COURSES RETIRÉES À LA DEMANDE DE LEUR ORGANISATEUR (condition 4). Une ligne par demande, avec sa
 * date en commentaire : l'identifiant de la page chez TickRace (`/courses/<identifiant>`), SANS
 * l'année finale, pour couvrir aussi les éditions suivantes (« trail-de-najac-najac »). Au passage
 * suivant de la relecture quotidienne, la course n'est plus ajoutée, et celle déjà au catalogue est retirée.
 */
export const TICKRACE_EXCLUES: readonly string[] = [
  // (aucune demande à ce jour)
];

export const essaiTickRaceEnCours = (jour: string): boolean => jour >= DEBUT_ESSAI_TICKRACE && jour <= FIN_ESSAI_TICKRACE;

/** Un identifiant de page TickRace : minuscules, chiffres et tirets simples, rien d'autre. */
const IDENTIFIANT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const estSourceTickRace = (sourceId: unknown): boolean =>
  typeof sourceId === "string" && sourceId.startsWith(PREFIXE);

/** L'identifiant de la page sans l'année finale : la clé de la liste d'exclusion. */
export const baseIdentifiant = (identifiant: string) => identifiant.replace(/-20\d{2}$/, "");

export function courseExclue(identifiant: string, liste: readonly string[] = TICKRACE_EXCLUES): boolean {
  const b = baseIdentifiant(identifiant);
  return liste.some((x) => baseIdentifiant(x.trim().toLowerCase()) === b);
}

/**
 * Ajoute `utm_source=pacevo` à une adresse, proprement : la query existante est gardée, un
 * `utm_source` déjà présent est remplacé (jamais doublé), l'ancre reste à la fin. `null` si
 * l'adresse n'est pas une adresse web.
 */
export function avecUtmPacevo(url: unknown): string | null {
  if (typeof url !== "string") return null;
  let u: URL;
  try { u = new URL(url.trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  u.searchParams.set("utm_source", "pacevo");
  return u.toString();
}

/** La page de la course chez TickRace, avec `utm_source=pacevo`, ou `null` si l'identifiant est illisible. */
export function lienCourseTickRace(identifiant: unknown): string | null {
  if (typeof identifiant !== "string" || identifiant.length > 160 || !IDENTIFIANT.test(identifiant)) return null;
  return avecUtmPacevo(`https://www.tickrace.com/courses/${identifiant}`);
}

/** L'identifiant de la page TickRace porté par un `source_id`, ou `null`. */
export function identifiantDeSource(sourceId: unknown): string | null {
  if (!estSourceTickRace(sourceId)) return null;
  const id = String(sourceId).slice(PREFIXE.length).split(":")[0];
  return id.length <= 160 && IDENTIFIANT.test(id) ? id : null;
}

/** Leur hôte : « tickrace.com » ou « www.tickrace.com », rien d'autre (jamais « tickrace.com.evil.fr »). */
export const estHoteTickRace = (hostname: string): boolean => /^(www\.)?tickrace\.com$/i.test(hostname);

/** L'identifiant de la page TickRace d'une adresse `https://www.tickrace.com/courses/<id>`, ou `null`. */
export function identifiantDeLien(url: unknown): string | null {
  if (typeof url !== "string") return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:" || !estHoteTickRace(u.hostname)) return null;
  const m = /^\/(?:[a-z]{2}\/)?courses\/([a-z0-9-]+)\/?$/.exec(u.pathname);
  return m && IDENTIFIANT.test(m[1]) ? m[1] : null;
}

/** Un lien d'inscription posé PAR CETTE INTÉGRATION (TickRace + `utm_source=pacevo`). */
export function estLienTickRacePacevo(url: unknown): boolean {
  if (!identifiantDeLien(url)) return false;
  try { return new URL(String(url)).searchParams.get("utm_source") === "pacevo"; } catch { return false; }
}

/**
 * La mention « Source : TickRace » d'une fiche : pour une course reprise de TickRace, ou une course
 * déjà au catalogue dont le lien d'inscription a été complété par TickRace. `null` sinon.
 */
export function mentionTickRace(c: { source_id?: unknown; inscription_url?: unknown } | null | undefined): { lien: string } | null {
  if (!c) return null;
  if (identifiantDeSource(c.source_id) || estLienTickRacePacevo(c.inscription_url)) return { lien: LIEN_MENTION_TICKRACE };
  return null;
}

// ── Lecture de la liste ─────────────────────────────────────────────────────────────────────────

export type FormatTickRace = { nom: string; km: number | null; dplus: number | null; date: string | null; heure: string | null };
export type EvenementTickRace = {
  identifiant: string; titre: string; lieu: string; codePostal: string | null; sport: string; formats: FormatTickRace[];
};
export type Catalogue = { annonce: number; evenements: EvenementTickRace[] };

const MOIS: Record<string, number> = {
  janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12,
};
export const sansAccent = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** « 13 décembre 2026 », « 1er mai 2027 » → « 2026-12-13 » ; `null` si ce n'est pas une date réelle. */
export function dateFrancaise(s: string): string | null {
  const m = /^(\d{1,2})(?:er)?\s+([a-zà-ÿ]+)\s+(\d{4})$/i.exec(s.trim());
  if (!m) return null;
  const mois = MOIS[sansAccent(m[2].toLowerCase())];
  if (!mois) return null;
  const iso = `${m[3]}-${String(mois).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/**
 * Une ligne de format : « - <nom> — 42 km — 1900 m D+ — 19 décembre 2026 — départ 12:00 — 40 € ».
 * Le nom peut lui-même contenir « — » (« Ekiden — marathon en relais à 6 ») : on lit les champs
 * connus par leur FORME, le nom est ce qui précède le premier d'entre eux. Le prix n'est pas gardé.
 */
export function lireFormat(ligne: string): FormatTickRace | null {
  const brut = ligne.replace(/^\s*-\s*/, "");
  const morceaux = brut.split(" — ").map((x) => x.trim());
  let nom: string[] = []; let km: number | null = null; let dplus: number | null = null;
  let date: string | null = null; let heure: string | null = null; let champ = false;
  for (const m of morceaux) {
    const k = /^(\d+(?:[.,]\d+)?)\s*km$/i.exec(m);
    const d = /^(\d+)\s*m D\+$/i.exec(m);
    const h = /^départ\s+(\d{2}):(\d{2})$/i.exec(m);
    const j = dateFrancaise(m);
    if (k) { km = Number(k[1].replace(",", ".")); champ = true; continue; }
    if (d) { dplus = Number(d[1]); champ = true; continue; }
    if (j) { date = j; champ = true; continue; }
    if (h) { heure = Number(h[1]) < 24 && Number(h[2]) < 60 ? `${h[1]}:${h[2]}` : null; champ = true; continue; }
    if (/€\s*$/.test(m)) { champ = true; continue; } // le prix : jamais repris (condition 4)
    if (!champ) nom.push(m);
  }
  nom = nom.filter(Boolean);
  if (!nom.length && km == null && !date) return null;
  return { nom: nom.join(" — "), km: km != null && Number.isFinite(km) && km > 0 ? km : null, dplus: dplus != null && dplus > 0 ? dplus : null, date, heure };
}

export type LectureCatalogue = { ok: true; catalogue: Catalogue } | { ok: false; raison: string };

/**
 * Lit la liste. ⚠️ REFUSE un fichier vide, tronqué ou de forme inconnue (condition 2 : une lecture
 * ratée ne retire rien) : il faut l'en-tête « # Catalogue des courses ouvertes (N) », exactement N
 * courses avec leur adresse, et la section qui suit le catalogue (« ## Index… » ou « ## À propos… »),
 * preuve que le fichier est arrivé jusqu'au bout.
 */
export function lireCatalogue(texte: unknown): LectureCatalogue {
  if (typeof texte !== "string" || texte.length < 200) return { ok: false, raison: "fichier vide ou trop court" };
  const tete = /^# Catalogue des courses ouvertes \((\d+)\)\s*$/m.exec(texte);
  if (!tete) return { ok: false, raison: "en-tête « Catalogue des courses ouvertes (N) » introuvable : forme changée ?" };
  const annonce = Number(tete[1]);
  const apres = texte.slice(tete.index + tete[0].length);
  const fin = /^## (Index par discipline|À propos de TickRace)/m.exec(apres);
  if (!fin) return { ok: false, raison: "fin du catalogue introuvable : fichier tronqué ?" };
  const corps = apres.slice(0, fin.index);
  const blocs = corps.split(/^## /m).slice(1);
  const evenements: EvenementTickRace[] = [];
  for (const b of blocs) {
    const lignes = b.split("\n");
    const titre = lignes[0].trim();
    const champ = (nom: string) => lignes.find((l) => l.startsWith(`${nom} : `))?.slice(nom.length + 3).trim() ?? "";
    const identifiant = identifiantDeLien(champ("URL"));
    if (!identifiant) return { ok: false, raison: `course sans adresse lisible : « ${titre.slice(0, 60)} »` };
    const lieu = champ("Lieu");
    const cp = /,\s*(\d{5})\s*,/.exec(lieu)?.[1] ?? null;
    const formats = lignes.filter((l) => /^\s+-\s/.test(l)).map(lireFormat).filter((f): f is FormatTickRace => !!f);
    evenements.push({ identifiant, titre, lieu, codePostal: cp, sport: champ("Sport"), formats });
  }
  if (!annonce || evenements.length !== annonce) {
    return { ok: false, raison: `${evenements.length} course(s) lue(s) pour ${annonce} annoncée(s) : fichier incomplet ou forme changée` };
  }
  return { ok: true, catalogue: { annonce, evenements } };
}

// ── Ce que Pacevo garde ─────────────────────────────────────────────────────────────────────────

/** Les sports de la liste qui sont de la course à pied. VTT, raid multisport… : écartés. */
const SPORTS_COURSE = new Set(["trail", "course a pied"]);
/**
 * Formats écartés : pas une épreuve qu'un coureur prépare seul (relais, équipes, randonnée, marche,
 * courses d'enfants, VTT). Comme pour Top Chrono (marches et courses d'enfants écartées).
 * ⚠️ Les formats À DURÉE (backyard, « 24h », « 6 heures ») aussi : la liste n'y donne que la longueur
 * d'UNE boucle (Monastrail : 6,706 km pour 24 h), qui s'afficherait comme la distance de l'épreuve.
 * Le modèle n'a pas de champ « durée » : les écarter est plus sûr qu'une distance trompeuse.
 */
const FORMAT_ECARTE = /\b(rando\w*|marche\w*|relais|ekiden|duo|trio|quatuor|equipe|equipes|enfants?|kids?|benjamins?|minimes?|poussins?|eveil|pitchou\w*|lutins?|vtt|vetathlon|velo|orientation|joker|backyard|last ?man|heures?|\d+ ?h)\b/;
/** Sous 3 km : des courses d'enfants ou des épreuves annexes. */
const KM_MIN = 3;

/** Le nom de l'événement, sans le slogan : « Trail de Najac 2026 - 1ère édition… » → « Trail de Najac ». */
export function nomEvenement(titre: string): string {
  const coupe = titre.split(/\s+[-–—|:]\s+/)[0];
  return coupe.replace(/\s+20\d{2}\s*$/, "").replace(/\s+/g, " ").trim();
}

const slugifier = (s: string) => sansAccent(s.toLowerCase()).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
/** Un nom de format qui ne dit que la distance (« 20km », « 10 km ») n'ajoute rien au nom de l'événement. */
const nomDeDistance = (s: string) => /^\d+(?:[.,]\d+)?\s*k(?:m)?$/i.test(s.trim());

export type Ecart = "passee" | "sport" | "format" | "sansDistance" | "sansDate" | "exclue";
export type EpreuveTickRace = {
  identifiant: string; sourceId: string; nom: string; date: string; heure: string | null; km: number; dplus: number | null;
  trail: boolean; lieu: string; codePostal: string | null; lien: string;
};

const mots = (s: string) => sansAccent(s.toLowerCase()).split(/[^a-z0-9]+/).filter((m) => m.length >= 3);

/** Le nom d'une épreuve : l'événement, précisé par le format quand il apporte quelque chose. */
export function nomEpreuve(evenement: string, format: string): string {
  const f = format.replace(/\s+/g, " ").trim();
  if (!f || nomDeDistance(f)) return evenement;
  const mf = new Set(mots(f));
  // Le format reprend déjà tous les mots de l'événement (« Entrainement Hivernal du Marvejols-Mende ») : il suffit.
  if (mots(evenement).length && mots(evenement).every((m) => mf.has(m))) return f;
  // L'événement dit déjà tout le format : inutile de le répéter.
  const me = new Set(mots(evenement));
  if (mf.size && [...mf].every((m) => me.has(m))) return evenement;
  return `${evenement} – ${f}`;
}

/**
 * Les épreuves de course à pied d'un événement, une par format gardé, et ce qui a été écarté.
 * `depuis` (AAAA-MM-JJ) : un format plus ancien est compté « passée » et n'est pas gardé.
 */
export function epreuvesDe(e: EvenementTickRace, exclues: readonly string[] = TICKRACE_EXCLUES, depuis = ""):
  { epreuves: EpreuveTickRace[]; ecarts: Record<Ecart, number> } {
  const ecarts: Record<Ecart, number> = { passee: 0, sport: 0, format: 0, sansDistance: 0, sansDate: 0, exclue: 0 };
  const aVenir = e.formats.filter((f) => !f.date || f.date >= depuis);
  ecarts.passee = e.formats.length - aVenir.length;
  const lien = lienCourseTickRace(e.identifiant);
  if (!lien || courseExclue(e.identifiant, exclues)) { ecarts.exclue += aVenir.length; return { epreuves: [], ecarts }; }
  if (!SPORTS_COURSE.has(sansAccent(e.sport.toLowerCase()))) { ecarts.sport += aVenir.length; return { epreuves: [], ecarts }; }
  const evenement = nomEvenement(e.titre);
  const vus = new Set<string>();
  const epreuves: EpreuveTickRace[] = [];
  for (const f of aVenir) {
    if (FORMAT_ECARTE.test(sansAccent(f.nom.toLowerCase()))) { ecarts.format++; continue; }
    if (f.km == null || f.km < KM_MIN) { ecarts.sansDistance++; continue; }
    if (!f.date) { ecarts.sansDate++; continue; }
    const fmt = slugifier(f.nom) || "format";
    const sourceId = `${PREFIXE}${e.identifiant}:${f.km}:${fmt}`;
    if (vus.has(sourceId)) continue;
    vus.add(sourceId);
    const nom = nomEpreuve(evenement, f.nom);
    epreuves.push({
      identifiant: e.identifiant, sourceId, nom: nom.slice(0, 200), date: f.date, heure: f.heure, km: f.km, dplus: f.dplus,
      trail: sansAccent(e.sport.toLowerCase()) === "trail", lieu: e.lieu, codePostal: e.codePostal, lien,
    });
  }
  return { epreuves, ecarts };
}
