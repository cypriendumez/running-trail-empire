/**
 * SAUVEGARDE PRIVÉE : LES DONNÉES DES COUREURS, CHIFFRÉES, HORS DU DÉPÔT.
 *
 * ⚠️ POURQUOI (08/11/2026). Le projet Supabase est sur l'offre gratuite : AUCUNE
 * sauvegarde automatique. La sauvegarde hebdomadaire existante (`tables.ts`) ne couvre
 * que les tables PUBLIQUES, parce qu'elle part chez GitHub et que le dépôt est public.
 * Profils, séances, journal, santé, messages : rien n'était sauvegardé nulle part.
 *
 * ⚠️ TROIS RÈGLES, CHACUNE TENUE PAR UN TEST (`tests/sauvegarde-privee.test.ts`) :
 *  1. L'archive n'est JAMAIS écrite dans le dépôt (`dossierAutorise`) : un `git add -A`
 *     distrait la publierait.
 *  2. Elle est CHIFFRÉE (AES-256-GCM, clé de 32 octets rangée dans le Trousseau du Mac).
 *     Et elle reste HORS de tout dossier synchronisé (`dossierSynchronise`, 03/12/2026) : rangée
 *     jusque-là sur le Bureau, elle partait chez Apple (iCloud), qui garde en plus 30 jours un fichier
 *     effacé, et la politique de confidentialité ne le disait pas.
 *  3. Une archive qu'on ne sait pas relire n'est pas une sauvegarde : le déchiffrement
 *     vérifie l'intégrité (étiquette GCM), puis chaque table est recomptée contre le
 *     manifeste (`verifierArchive`).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/** En-tête du fichier : reconnaître une archive (et sa version de format) avant de la déchiffrer. */
export const MAGIE = Buffer.from("PCVS1");
export const EXTENSION = ".pacevo-sauvegarde";
/** Nombre d'archives gardées : 8 semaines. */
export const RETENTION = 8;

export type ArchivePrivee = {
  manifeste: {
    faite: string;
    /** Par table : lignes RÉELLEMENT écrites. */
    lignes: Record<string, number>;
    /** Empreinte du contenu de chaque table, pour détecter une archive amputée. */
    empreintes: Record<string, string>;
  };
  tables: Record<string, unknown[]>;
};

export const empreinte = (contenu: string) =>
  crypto.createHash("sha256").update(contenu).digest("hex").slice(0, 32);

function cleValide(cleHex: string): Buffer {
  const cle = Buffer.from(String(cleHex ?? "").trim(), "hex");
  if (cle.length !== 32) throw new Error("clé de chiffrement invalide (64 caractères hexadécimaux attendus)");
  return cle;
}

/** Compresse puis chiffre. Format : MAGIE | iv (12) | étiquette (16) | données chiffrées. */
export function chiffrer(archive: ArchivePrivee, cleHex: string): Buffer {
  const cle = cleValide(cleHex);
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", cle, iv);
  const clair = zlib.gzipSync(Buffer.from(JSON.stringify(archive)));
  const chiffre = Buffer.concat([c.update(clair), c.final()]);
  return Buffer.concat([MAGIE, iv, c.getAuthTag(), chiffre]);
}

/**
 * Déchiffre et décompresse. Lève une erreur si le fichier n'est pas une archive Pacevo,
 * si la clé est fausse ou si un seul octet a été modifié (l'étiquette GCM le refuse).
 */
export function dechiffrer(fichier: Buffer, cleHex: string): ArchivePrivee {
  const cle = cleValide(cleHex);
  if (fichier.length < MAGIE.length + 28 || !fichier.subarray(0, MAGIE.length).equals(MAGIE)) {
    throw new Error("ce fichier n'est pas une archive Pacevo");
  }
  const iv = fichier.subarray(MAGIE.length, MAGIE.length + 12);
  const tag = fichier.subarray(MAGIE.length + 12, MAGIE.length + 28);
  const d = crypto.createDecipheriv("aes-256-gcm", cle, iv);
  d.setAuthTag(tag);
  const clair = Buffer.concat([d.update(fichier.subarray(MAGIE.length + 28)), d.final()]);
  return JSON.parse(zlib.gunzipSync(clair).toString("utf8")) as ArchivePrivee;
}

/**
 * Le dossier de destination est-il hors du dépôt ?
 * ⚠️ Comparaison sur des chemins RÉSOLUS : `./.sauvegardes`, `../repo/x` ou un chemin
 * relatif lancé depuis le dépôt doivent tous être refusés.
 */
export function dossierAutorise(dossier: string, racineDepot: string): boolean {
  const d = path.resolve(dossier);
  const r = path.resolve(racineDepot);
  return d !== r && !d.startsWith(r + path.sep);
}

/**
 * HORS D'ICLOUD (03/12/2026, décision de Cyprien : « sors-les d'iCloud »). La politique (§ 7) dit les
 * sauvegardes gardées sur le matériel de l'éditeur, hors de tout service en ligne, et effacées au plus
 * 3 mois après une suppression de compte. Un dossier synchronisé (Bureau et Documents par iCloud, le
 * lecteur iCloud, Dropbox, Google Drive, OneDrive…) les enverrait chez un tiers, qui garde en plus un
 * fichier effacé dans sa corbeille : les deux promesses tomberaient.
 */
export const DOSSIER_PAR_DEFAUT = ["Pacevo-donnees", "sauvegardes"] as const;

/**
 * Chemin réel : suit les liens symboliques du plus proche parent qui existe (le dossier des archives
 * n'existe pas forcément encore). Sans lui, un lien `~/Pacevo-donnees` → Bureau passait le contrôle
 * (4e verdict de @Trésorier, 03/12/2026).
 */
export function cheminReel(p: string): string {
  let courant = path.resolve(p);
  const reste: string[] = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync.native(courant), ...reste);
    } catch {
      const parent = path.dirname(courant);
      if (parent === courant) return path.join(courant, ...reste);
      reste.unshift(path.basename(courant));
      courant = parent;
    }
  }
}

/**
 * La comparaison ignore la CASSE : le disque du Mac (APFS) aussi, et `~/desktop` EST le Bureau
 * (4e verdict de @Trésorier). Refuser à tort un dossier « desktop » sur Linux ne coûte rien.
 */
export function dossierSynchronise(dossier: string, maison: string): boolean {
  const d = cheminReel(dossier).toLowerCase();
  const m = cheminReel(maison).toLowerCase();
  return ["Desktop", "Documents", path.join("Library", "Mobile Documents"), path.join("Library", "CloudStorage")]
    .map((s) => path.join(m, s.toLowerCase()))
    .some((s) => d === s || d.startsWith(s + path.sep));
}

/** Recompte chaque table de l'archive contre son manifeste. */
export function verifierArchive(a: Partial<ArchivePrivee> | null): { ok: boolean; problemes: string[] } {
  const problemes: string[] = [];
  if (!a || typeof a !== "object" || !a.manifeste || !a.tables) {
    return { ok: false, problemes: ["archive vide ou illisible"] };
  }
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(a.manifeste.faite ?? ""))) problemes.push("date d'export absente");
  const annoncees = Object.keys(a.manifeste.lignes ?? {});
  if (annoncees.length === 0) problemes.push("aucune table annoncée");
  for (const t of annoncees) {
    const lignes = a.tables[t];
    if (!Array.isArray(lignes)) { problemes.push(`${t} : absente de l'archive`); continue; }
    if (lignes.length !== a.manifeste.lignes[t]) {
      problemes.push(`${t} : ${lignes.length} ligne(s) pour ${a.manifeste.lignes[t]} annoncée(s)`);
    }
    const attendue = a.manifeste.empreintes?.[t];
    if (attendue && attendue !== empreinte(JSON.stringify(lignes))) {
      problemes.push(`${t} : contenu différent de l'empreinte`);
    }
  }
  return { ok: problemes.length === 0, problemes };
}

/** Nom de l'archive du jour : trié par ordre alphabétique = trié par date. */
export function nomArchive(date: Date): string {
  return `pacevo-${date.toISOString().slice(0, 10)}${EXTENSION}`;
}

/**
 * ÂGE MAXIMAL D'UNE ARCHIVE (03/12/2026, décision de Cyprien : « garder 8 »).
 *
 * La politique de confidentialité (§ 7) et la page /suppression-compte promettent qu'un compte supprimé
 * ne reste dans les sauvegardes que 3 mois au plus. Garder 8 archives ne suffit pas à le tenir : les
 * sauvegardes ne tombent pas toutes les semaines (08, 19, 23 et 29/11/2026), et un dimanche manqué
 * vieillit la plus ancienne. D'où un âge plafond, en plus du nombre : 52 jours laisse passer les 8
 * archives d'une semaine régulière (la plus vieille a 49 jours). Cette rotation ne tourne qu'après une
 * sauvegarde réussie : la tâche quotidienne du disque Intenso (`~/Library/Scripts/sauvegarde-pacevo.sh`,
 * hors du dépôt) applique le MÊME âge chaque jour, réussite ou non, sur le Mac et sur le disque. Les
 * archives ne sont plus dans iCloud : 52 jours laissent 38 jours de marge (Mac éteint, disque débranché,
 * que la tâche signale) avant les 90 jours promis (`tests/legalite.test.ts` tient le compte).
 */
export const AGE_MAX_JOURS = 52;

const JOUR_MS = 24 * 3600 * 1000;

/**
 * Les archives à supprimer : au-delà des `garder` plus récentes, toute archive de plus de
 * `AGE_MAX_JOURS` jours (date lue dans le nom), la plus récente comprise : la promesse des 3 mois passe
 * avant tout. Après 52 jours sans sauvegarde réussie, il n'en reste aucune ; la tâche hebdomadaire le
 * signale bien avant. Et TOUT reste d'écriture interrompue (`<archive>.partiel`, 3e verdict de
 * @Trésorier) : la rotation ne tourne qu'après une écriture réussie, un `.partiel` encore là n'est donc
 * qu'un débris, chiffré mais en partie lisible avec la clé.
 */
export function archivesASupprimer(noms: string[], garder = RETENTION, aujourdhui: Date = new Date()): string[] {
  const archives = noms.filter((n) => /^pacevo-\d{4}-\d{2}-\d{2}/.test(n) && n.endsWith(EXTENSION)).sort();
  const debris = noms.filter((n) => /^pacevo-\d{4}-\d{2}-\d{2}/.test(n) && n.endsWith(`${EXTENSION}.partiel`)).sort();
  const enTrop = new Set(archives.slice(0, Math.max(0, archives.length - garder)));
  for (const n of archives) {
    const faite = Date.parse(`${n.slice(7, 17)}T00:00:00Z`);
    if (aujourdhui.getTime() - faite > AGE_MAX_JOURS * JOUR_MS) enTrop.add(n);
  }
  return [...archives.filter((n) => enTrop.has(n)), ...debris];
}
