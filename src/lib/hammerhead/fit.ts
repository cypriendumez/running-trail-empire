/**
 * LE RÉSUMÉ D'UN FICHIER FIT, sans dépendance. On ne lit que deux messages : la séance (`session`, n° 18) et
 * l'activité (`activity`, n° 34, pour l'heure locale). Les points GPS et la FC seconde par seconde ne sont pas gardés.
 *
 * Pourquoi le fichier et pas la liste de Hammerhead : sa documentation ne donne ni l'unité de la durée et de la
 * distance, ni l'heure de départ, ni la FC. Dans un FIT, unités et valeurs « absentes » sont fixées par le format.
 * Fichier abîmé, tronqué, ou dont le contrôle ne tombe pas juste : `null`, jamais un chiffre approché.
 */
export type ResumeFit = {
  /** Secondes UTC. */
  debut: number;
  /** Écart entre l'heure du compteur et l'heure universelle, en secondes ; `null` si le fichier ne le dit pas. */
  decalage: number | null;
  duree: number | null; metres: number | null;
  fcMoy: number | null; fcMax: number | null; wattsMoy: number | null; wattsMax: number | null;
  montee: number | null; descente: number | null;
  sport: number | null; sousSport: number | null;
};

/** Le format compte les secondes depuis le 31/12/1989. */
const EPOQUE = 631_065_600;
const TABLE = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
export function controle(o: Uint8Array, de: number, a: number): number {
  let crc = 0;
  for (let i = de; i < a; i++) {
    crc = ((crc >> 4) & 0x0fff) ^ TABLE[crc & 0xf] ^ TABLE[o[i] & 0xf];
    crc = ((crc >> 4) & 0x0fff) ^ TABLE[crc & 0xf] ^ TABLE[(o[i] >> 4) & 0xf];
  }
  return crc;
}

type Definition = { petit: boolean; message: number; champs: { n: number; taille: number }[]; total: number };
type Champs = Map<number, number>;

export function lireFit(o: Uint8Array): ResumeFit | null {
  if (o.length < 14) return null;
  const v = new DataView(o.buffer, o.byteOffset, o.byteLength);
  const tete = o[0], fin = tete + v.getUint32(4, true);
  if ((tete !== 12 && tete !== 14) || String.fromCharCode(o[8], o[9], o[10], o[11]) !== ".FIT" || fin + 2 > o.length) return null;
  if (controle(o, 0, fin) !== v.getUint16(fin, true)) return null;

  const defs = new Map<number, Definition>();
  const sessions: Champs[] = [], activites: Champs[] = [];
  let i = tete;
  while (i < fin) {
    const h = o[i++];
    const compresse = (h & 0x80) !== 0, local = compresse ? (h >> 5) & 3 : h & 0xf;
    if (!compresse && h & 0x40) {
      if (i + 5 > fin) return null;
      const petit = o[i + 1] === 0, message = v.getUint16(i + 2, petit), n = o[i + 4];
      i += 5;
      const champs: Definition["champs"] = [];
      let total = 0;
      if (i + n * 3 > fin) return null;
      for (let k = 0; k < n; k++, i += 3) { champs.push({ n: o[i], taille: o[i + 1] }); total += o[i + 1]; }
      if (h & 0x20) {
        const nd = o[i++];
        if (i + nd * 3 > fin) return null;
        for (let k = 0; k < nd; k++, i += 3) total += o[i + 1];
      }
      defs.set(local, { petit, message, champs, total });
      continue;
    }
    const d = defs.get(local);
    if (!d || i + d.total > fin) return null;
    if (d.message === 18 || d.message === 34) {
      const m: Champs = new Map();
      let p = i;
      for (const c of d.champs) {
        // Tous les champs lus ici sont des entiers non signés ; « tous les bits à 1 » veut dire absent.
        const x = c.taille === 1 ? o[p] : c.taille === 2 ? v.getUint16(p, d.petit) : c.taille === 4 ? v.getUint32(p, d.petit) : null;
        if (x != null && x !== 2 ** (8 * c.taille) - 1) m.set(c.n, x);
        p += c.taille;
      }
      (d.message === 18 ? sessions : activites).push(m);
    }
    i += d.total;
  }
  // Une sortie, une séance. Plusieurs : on ne sait pas laquelle ranger.
  if (sessions.length !== 1) return null;
  const s = sessions[0], debut = s.get(2);
  if (debut == null) return null;
  const val = (n: number, diviseur = 1): number | null => { const x = s.get(n); return x == null ? null : x / diviseur; };
  const a = activites.at(-1), utc = a?.get(253), locale = a?.get(5);
  const ecart = utc != null && locale != null ? Math.round((locale - utc) / 900) * 900 : null;
  return {
    debut: debut + EPOQUE,
    // De UTC-12 à UTC+14 ; au-delà, l'horloge du compteur n'était pas réglée.
    decalage: ecart != null && ecart >= -43_200 && ecart <= 50_400 ? ecart : null,
    duree: val(8, 1000) ?? val(7, 1000), metres: val(9, 100),
    fcMoy: val(16), fcMax: val(17), wattsMoy: val(20), wattsMax: val(21), montee: val(22), descente: val(23),
    sport: val(5), sousSport: val(6),
  };
}
