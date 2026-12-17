// ─────────────────────────────────────────────────────────────────────────────
//  UNE PHOTO ENVOYÉE NE PORTE PLUS LA POSITION DE CELUI QUI L'A PRISE.
//
//  Constaté le 17/12/2026 (relecture vie privée) : la photo de profil (seau `avatars`, PUBLIC)
//  et les photos du Club et des messages partaient telles quelles. Une photo de téléphone porte
//  dans ses métadonnées EXIF la position GPS de la prise de vue : souvent le domicile. N'importe
//  qui ayant l'adresse publique de l'avatar pouvait la lire.
//
//  Fonction PURE, sans dépendance, appliquée aux octets AVANT l'envoi au stockage :
//   · JPEG : retire APP1 (Exif et XMP), APP13 (Photoshop/IPTC), les commentaires (COM) et les
//     APP2 autres que le profil couleur ICC (MPF décrit des images cachées APRÈS la fin de
//     l'image principale, chacune avec son propre EXIF) ; tout ce qui suit la fin d'image
//     (EOI) est coupé (vidéo des « photos animées », vignettes, MPF). APP0 (JFIF), ICC et
//     les données de l'image restent intactes.
//   · PNG : retire les blocs eXIf, tEXt, iTXt, zTXt ; coupe ce qui suit IEND.
//   · WebP : retire les blocs EXIF et « XMP », recalcule la taille RIFF et éteint les
//     drapeaux correspondants de VP8X.
//  Une image sans métadonnées ressort IDENTIQUE (mêmes octets).
//
//  ⚠️ L'ORIENTATION EST GARDÉE, ET ELLE SEULE : un téléphone enregistre souvent ses pixels « couchés »
//  et dit dans l'EXIF de les tourner (balise 0x0112). Retirer l'EXIF entier afficherait la photo de
//  travers. Un EXIF MINIMAL, reconstruit ici, ne porte que cette balise : ni GPS, ni appareil, ni date.
//
//  `null` = fichier annoncé JPEG/PNG/WebP mais illisible : l'appelant REFUSE, il n'envoie
//  jamais l'original faute de pouvoir le nettoyer.
// ─────────────────────────────────────────────────────────────────────────────

import type { SniffedType } from "@/lib/upload/sniff";

const ascii = (b: Uint8Array, from: number, len: number) => String.fromCharCode(...b.subarray(from, from + len));

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Segments JPEG à retirer : APP1 (Exif, XMP), APP13 (IPTC), COM, et APP2 hors ICC. */
function segmentJpegARetirer(marqueur: number, b: Uint8Array, debutDonnees: number, longueur: number): boolean {
  if (marqueur === 0xe1 || marqueur === 0xed || marqueur === 0xfe) return true;
  if (marqueur === 0xe2) return !(longueur >= 12 && ascii(b, debutDonnees, 12) === "ICC_PROFILE\0");
  return false;
}

/** L'orientation (2 à 8) lue dans un bloc TIFF d'EXIF, `null` si absente, normale (1) ou illisible. */
export function orientationTiff(t: Uint8Array): number | null {
  if (t.length < 8) return null;
  const le = t[0] === 0x49 && t[1] === 0x49;
  if (!le && !(t[0] === 0x4d && t[1] === 0x4d)) return null;
  const u16 = (i: number) => (le ? t[i] | (t[i + 1] << 8) : (t[i] << 8) | t[i + 1]);
  const u32 = (i: number) => (le ? lireU32le(t, i) : ((t[i] << 24) >>> 0) + (t[i + 1] << 16) + (t[i + 2] << 8) + t[i + 3]);
  if (u16(2) !== 42) return null;
  const ifd = u32(4);
  if (ifd + 2 > t.length) return null;
  const n = u16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > t.length) return null;
    if (u16(e) === 0x0112 && u16(e + 2) === 3) {
      const v = u16(e + 8);
      return v >= 2 && v <= 8 ? v : null;
    }
  }
  return null;
}

/** Un segment APP1 Exif qui ne contient QUE l'orientation (TIFF gros-boutiste, une entrée). */
export function app1Orientation(o: number): Uint8Array {
  const tiff = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0];
  const donnees = [...[0x45, 0x78, 0x69, 0x66, 0, 0], ...tiff];
  const l = donnees.length + 2;
  return Uint8Array.from([0xff, 0xe1, l >> 8, l & 0xff, ...donnees]);
}

export function jpegSansMetadonnees(b: Uint8Array): Uint8Array | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const garde: Uint8Array[] = [b.subarray(0, 2)];
  let retire = false;
  let orientation: number | null = null;
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    // Octets de remplissage 0xFF autorisés avant un marqueur.
    let j = i;
    while (j < b.length && b[j] === 0xff) j++;
    if (j >= b.length) return null;
    const m = b[j];
    const debut = i;
    i = j + 1;
    if (m === 0xd9) { // EOI : fin de l'image, la suite est coupée.
      garde.push(b.subarray(debut, i));
      if (i < b.length) retire = true;
      if (!retire) return b;
      // L'EXIF minimal juste après SOI, ou après APP0 (JFIF) qui doit rester en tête.
      if (orientation !== null) garde.splice(garde[1]?.[1] === 0xe0 ? 2 : 1, 0, app1Orientation(orientation));
      return concat(garde);
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { garde.push(b.subarray(debut, i)); continue; }
    if (i + 2 > b.length) return null;
    const longueur = (b[i] << 8) | b[i + 1];
    if (longueur < 2 || i + longueur > b.length) return null;
    const fin = i + longueur;
    if (segmentJpegARetirer(m, b, i + 2, longueur - 2)) {
      if (m === 0xe1 && orientation === null && longueur >= 8 && ascii(b, i + 2, 6) === "Exif\0\0") orientation = orientationTiff(b.subarray(i + 8, fin));
      retire = true; i = fin; continue;
    }
    if (m !== 0xda) { garde.push(b.subarray(debut, fin)); i = fin; continue; }
    // SOS : en-tête puis données compressées jusqu'au prochain vrai marqueur
    // (0xFF00 = octet échappé, 0xFFD0-D7 = redémarrage, 0xFFFF = remplissage).
    let k = fin;
    while (k < b.length) {
      if (b[k] === 0xff && k + 1 < b.length) {
        const n = b[k + 1];
        if (n === 0x00 || (n >= 0xd0 && n <= 0xd7)) { k += 2; continue; }
        if (n === 0xff) { k += 1; continue; }
        break;
      }
      k++;
    }
    if (k >= b.length) return null; // pas de EOI : image tronquée
    garde.push(b.subarray(debut, k));
    i = k;
  }
  return null;
}

const SIGNATURE_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const BLOCS_PNG_RETIRES = new Set(["eXIf", "tEXt", "iTXt", "zTXt"]);

export function pngSansMetadonnees(b: Uint8Array): Uint8Array | null {
  if (b.length < 8 || SIGNATURE_PNG.some((v, k) => b[k] !== v)) return null;
  const garde: Uint8Array[] = [b.subarray(0, 8)];
  let retire = false;
  let i = 8;
  while (i + 12 <= b.length) {
    const longueur = ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
    const fin = i + 12 + longueur;
    if (fin > b.length) return null;
    const type = ascii(b, i + 4, 4);
    if (BLOCS_PNG_RETIRES.has(type)) retire = true;
    else garde.push(b.subarray(i, fin));
    i = fin;
    if (type === "IEND") {
      if (i < b.length) retire = true;
      return retire ? concat(garde) : b;
    }
  }
  return null; // pas de IEND
}

const lireU32le = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const DRAPEAU_EXIF = 0x08;
const DRAPEAU_XMP = 0x04;

export function webpSansMetadonnees(b: Uint8Array): Uint8Array | null {
  if (b.length < 12 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") return null;
  const tailleRiff = lireU32le(b, 4);
  const finRiff = 8 + tailleRiff;
  if (finRiff > b.length || tailleRiff < 4) return null;
  const garde: Uint8Array[] = [];
  let retire = finRiff < b.length; // octets après le RIFF : coupés
  let vp8x: Uint8Array | null = null;
  let i = 12;
  while (i < finRiff) {
    if (i + 8 > finRiff) return null;
    const fourcc = ascii(b, i, 4);
    const taille = lireU32le(b, i + 4);
    const fin = i + 8 + taille + (taille & 1);
    if (i + 8 + taille > finRiff) return null;
    const bloc = b.subarray(i, Math.min(fin, finRiff));
    if (fourcc === "EXIF" || fourcc === "XMP ") retire = true;
    else if (fourcc === "VP8X" && taille >= 1) { vp8x = bloc.slice(); garde.push(vp8x); }
    else garde.push(bloc);
    i = fin;
  }
  if (vp8x && (vp8x[8] & (DRAPEAU_EXIF | DRAPEAU_XMP))) { vp8x[8] &= ~(DRAPEAU_EXIF | DRAPEAU_XMP) & 0xff; retire = true; }
  if (!retire) return b;
  const corps = concat(garde);
  const entete = new Uint8Array(12);
  entete.set(b.subarray(0, 4), 0);
  const t = corps.length + 4;
  entete[4] = t & 0xff; entete[5] = (t >>> 8) & 0xff; entete[6] = (t >>> 16) & 0xff; entete[7] = (t >>> 24) & 0xff;
  entete.set(b.subarray(8, 12), 8);
  return concat([entete, corps]);
}

/**
 * Les octets à STOCKER pour un fichier dont le type a été reniflé (`sniffType`).
 * JPEG, PNG, WebP : nettoyés, ou `null` s'ils sont illisibles (à refuser).
 * GIF et PDF : inchangés (le GIF n'a pas d'EXIF ; le PDF n'est pas une photo).
 */
export function sansMetadonnees(b: Uint8Array, type: SniffedType): Uint8Array | null {
  if (type === "image/jpeg") return jpegSansMetadonnees(b);
  if (type === "image/png") return pngSansMetadonnees(b);
  if (type === "image/webp") return webpSansMetadonnees(b);
  return b;
}
