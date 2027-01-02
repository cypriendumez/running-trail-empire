/**
 * VIE PRIVÉE — RELECTURE DU 17/12/2026 (aucune donnée de coureur lue).
 *
 * Chaque bloc fige une fuite trouvée en relisant le code :
 *  · Photos : l'EXIF (position GPS de la prise de vue, souvent le domicile) partait avec la photo
 *    de profil (seau PUBLIC) et les photos du Club et des messages.
 *  · Avis sur un parcours : route publique en `select("*")` (identifiant du compte, nom complet).
 *  · Parcours partagés : liste publique avec le tracé complet et le point lat/lng.
 *  · Ligues : sans réglage choisi, le nom complet d'un membre s'affichait à des inconnus.
 *  · E-mail au coach : nom (ou adresse) du coureur, RPE et « douleur » dans l'OBJET.
 *  · Journal : seules les adresses étaient masquées (ni `?key=`, ni `Bearer`, ni `oauth:`, ni JWT),
 *    et la clé Gemini voyageait dans l'URL.
 *  · Inscription : le message brut de Postgres (qui recopie la valeur saisie) partait au journal.
 *
 *   npx tsx tests/vie-privee.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { jpegSansMetadonnees, pngSansMetadonnees, webpSansMetadonnees, sansMetadonnees, orientationTiff, app1Orientation } from "../src/lib/images/sansMetadonnees";
import { nomDansLigue } from "../src/lib/social/visibilite";
import { sansAdresse } from "../src/lib/journal/sansAdresse";
import { causeSansValeur } from "../src/lib/journal/causeSansValeur";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
/** Le code sans ses commentaires (sans couper `://`). */
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const corpsDe = (src: string, methode: string): string => {
  const i = src.indexOf(`export async function ${methode}(`);
  if (i < 0) return "";
  const j = src.indexOf("\nexport async function", i + 1);
  return src.slice(i, j < 0 ? undefined : j);
};

// ── OCTETS FABRIQUÉS ────────────────────────────────────────────────────────
const txt = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u8 = (...parts: (number[] | Uint8Array)[]) => Uint8Array.from(parts.flatMap((p) => [...p]));
const contient = (b: Uint8Array, s: string) => Buffer.from(b).includes(Buffer.from(s, "latin1"));
/** Un segment JPEG : FF, marqueur, longueur sur 2 octets (comptée avec elle-même), données. */
const seg = (m: number, data: number[]) => [0xff, m, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data];

const SOI = [0xff, 0xd8], EOI = [0xff, 0xd9];
const APP0 = seg(0xe0, [...txt("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const ICC = seg(0xe2, [...txt("ICC_PROFILE\0"), 1, 1, ...txt("profil-couleur")]);
const DQT = seg(0xdb, [0, ...new Array(64).fill(1)]);
const SOF = seg(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const SOS = seg(0xda, [1, 1, 0, 0, 0x3f, 0]);
// Données compressées avec un octet échappé (FF00) et un redémarrage (FFD0) : à garder tels quels.
const SCAN = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];
const JPEG_PROPRE = u8(SOI, APP0, ICC, DQT, SOF, SOS, SCAN, EOI);

test("photo JPEG : l'EXIF (GPS), le XMP, l'IPTC, le MPF, les commentaires et la queue partent ; l'image reste un JPEG", () => {
  const sale = u8(SOI, APP0,
    seg(0xe1, [...txt("Exif\0\0"), ...txt("GPSLatitude 45.1234 GPSLongitude 3.5678")]),
    seg(0xe1, [...txt("http://ns.adobe.com/xap/1.0/\0"), ...txt("<exif:GPSLatitude>45</exif:GPSLatitude>")]),
    ICC,
    seg(0xe2, [...txt("MPF\0"), ...txt("vignette-cachee")]),
    seg(0xed, [...txt("Photoshop 3.0\0"), ...txt("IPTC-ville-domicile")]),
    seg(0xfe, txt("commentaire-perso")),
    DQT, SOF, SOS, SCAN, EOI, txt("QUEUE-VIDEO-GPS"));
  const net = jpegSansMetadonnees(sale);
  assert.ok(net, "un JPEG valide est refusé");
  for (const m of ["GPS", "Exif", "xap", "MPF", "IPTC", "commentaire-perso", "QUEUE"]) assert.ok(!contient(net!, m), `« ${m} » reste dans la photo`);
  assert.deepEqual([...net!.subarray(0, 2)], SOI, "le JPEG ne commence plus par SOI");
  assert.deepEqual([...net!.subarray(-2)], EOI, "le JPEG ne finit plus par EOI");
  assert.deepEqual([...net!], [...JPEG_PROPRE], "APP0, ICC, tables ou données de l'image ont été abîmées");
  assert.ok(contient(net!, "ICC_PROFILE"), "le profil couleur ICC a été retiré");
});

test("photo JPEG sans métadonnées : ressort identique ; JPEG tronqué : refusé (null), jamais envoyé tel quel", () => {
  assert.equal(jpegSansMetadonnees(JPEG_PROPRE), JPEG_PROPRE, "une image propre est réécrite");
  // Sans aucune métadonnée, ce qui suit la fin d'image (vidéo d'une « photo animée ») part quand même.
  assert.deepEqual([...jpegSansMetadonnees(u8(JPEG_PROPRE, txt("QUEUE-VIDEO-GPS")))!], [...JPEG_PROPRE], "la queue d'un JPEG propre reste");
  assert.equal(jpegSansMetadonnees(u8(SOI, APP0, seg(0xe1, txt("Exif\0\0GPS")), DQT, SOF, SOS, SCAN)), null, "un JPEG sans fin passe");
  assert.equal(jpegSansMetadonnees(u8(SOI, [0xff, 0xe1, 0xff, 0xff], txt("Exif"))), null, "une longueur de segment hors fichier passe");
  assert.equal(sansMetadonnees(u8(SOI, [0x00, 0x00]), "image/jpeg"), null);
});

/** Un EXIF réaliste : IFD0 avec l'orientation, puis un pointeur GPS et le texte du GPS. */
function exifAvecOrientation(o: number, petitBoutiste: boolean): number[] {
  const u16 = (v: number) => (petitBoutiste ? [v & 0xff, v >> 8] : [v >> 8, v & 0xff]);
  const u32 = (v: number) => (petitBoutiste ? [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24] : [v >>> 24, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]);
  const entree = (tag: number, type: number, n: number, val: number[]) => [...u16(tag), ...u16(type), ...u32(n), ...val];
  const tiff = [...(petitBoutiste ? txt("II") : txt("MM")), ...u16(42), ...u32(8), ...u16(2),
    ...entree(0x0112, 3, 1, [...u16(o), 0, 0]), ...entree(0x8825, 4, 1, u32(38)), ...u32(0), ...txt("GPSLatitude=45.1234;GPSLongitude=3.5678")];
  return [...txt("Exif\0\0"), ...tiff];
}

test("photo JPEG d'un téléphone : l'orientation reste (sinon la photo s'affiche couchée), le GPS part", () => {
  for (const le of [false, true]) {
    const sale = u8(SOI, APP0, seg(0xe1, exifAvecOrientation(6, le)), ICC, DQT, SOF, SOS, SCAN, EOI);
    const net = jpegSansMetadonnees(sale)!;
    assert.ok(net && !contient(net, "GPS"), `GPS restant (${le ? "II" : "MM"})`);
    assert.deepEqual([...net], [...u8(SOI, APP0, app1Orientation(6), ICC, DQT, SOF, SOS, SCAN, EOI)], `orientation perdue ou mal placée (${le ? "II" : "MM"})`);
    assert.equal(orientationTiff(app1Orientation(6).subarray(10)), 6, "l'EXIF minimal ne se relit pas");
  }
  // Orientation normale (1) : aucun EXIF reconstruit.
  assert.deepEqual([...jpegSansMetadonnees(u8(SOI, APP0, seg(0xe1, exifAvecOrientation(1, false)), DQT, SOF, SOS, SCAN, EOI))!], [...u8(SOI, APP0, DQT, SOF, SOS, SCAN, EOI)]);
});

const crc = () => [0, 0, 0, 0]; // le CRC n'est pas recalculé : les blocs gardés sont recopiés à l'identique
const chunk = (type: string, data: number[]) => [(data.length >>> 24) & 0xff, (data.length >>> 16) & 0xff, (data.length >>> 8) & 0xff, data.length & 0xff, ...txt(type), ...data, ...crc()];
const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR = chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
const IDAT = chunk("IDAT", [1, 2, 3, 4]);
const IEND = chunk("IEND", []);
const PNG_PROPRE = u8(SIG, IHDR, IDAT, IEND);

test("photo PNG : eXIf, tEXt, iTXt, zTXt et la queue partent ; une PNG propre ressort identique", () => {
  const sale = u8(SIG, IHDR, chunk("eXIf", txt("MM\0*GPS-45.12")), chunk("tEXt", txt("Comment\0chez-moi")),
    chunk("iTXt", txt("XML:com.adobe.xmp\0\0\0\0\0GPSLatitude")), chunk("zTXt", txt("Raw\0\0zzz")), IDAT, IEND, txt("APRES-GPS"));
  const net = pngSansMetadonnees(sale);
  assert.ok(net);
  for (const m of ["eXIf", "tEXt", "iTXt", "zTXt", "GPS", "chez-moi"]) assert.ok(!contient(net!, m), `« ${m} » reste dans la PNG`);
  assert.deepEqual([...net!], [...PNG_PROPRE], "IHDR, IDAT ou IEND ont été abîmés");
  assert.equal(pngSansMetadonnees(PNG_PROPRE), PNG_PROPRE, "une PNG propre est réécrite");
  assert.deepEqual([...pngSansMetadonnees(u8(PNG_PROPRE, txt("APRES-GPS")))!], [...PNG_PROPRE], "la queue d'une PNG propre reste");
  assert.equal(pngSansMetadonnees(u8(SIG, IHDR, IDAT)), null, "une PNG sans IEND passe");
});

const le32 = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
const bloc = (fourcc: string, data: number[]) => [...txt(fourcc), ...le32(data.length), ...data, ...(data.length & 1 ? [0] : [])];
const riff = (corps: number[]) => u8(txt("RIFF"), le32(corps.length + 4), txt("WEBP"), corps);

test("photo WebP : EXIF et XMP partent, la taille RIFF est recalculée, les drapeaux VP8X éteints (ICC gardé)", () => {
  const ICC_F = 0x20, EXIF_F = 0x08, XMP_F = 0x04;
  const vp8x = (f: number) => bloc("VP8X", [f, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const iccp = bloc("ICCP", txt("profil"));
  const vp8l = bloc("VP8L", [0x2f, 0, 0, 0, 0x10]);
  const sale = riff([...vp8x(ICC_F | EXIF_F | XMP_F), ...iccp, ...vp8l, ...bloc("EXIF", txt("MM\0*GPS45")), ...bloc("XMP ", txt("<x:GPSLatitude/>"))]);
  const net = webpSansMetadonnees(sale);
  assert.ok(net);
  assert.ok(!contient(net!, "EXIF") && !contient(net!, "XMP ") && !contient(net!, "GPS"), "EXIF ou XMP reste dans la WebP");
  assert.deepEqual([...net!], [...riff([...vp8x(ICC_F), ...iccp, ...vp8l])], "taille RIFF, drapeaux ou blocs image faux");
  const propre = riff([...vp8x(ICC_F), ...iccp, ...vp8l]);
  assert.equal(webpSansMetadonnees(propre), propre, "une WebP propre est réécrite");
  assert.equal(webpSansMetadonnees(u8(txt("RIFF"), le32(999), txt("WEBP"))), null, "une taille RIFF hors fichier passe");
});

test("photo : liste blanche — APP3 à APP13 (C2PA en APP11), APP15 partent, APP14 Adobe reste ; PNG : tIME et blocs inconnus partent", () => {
  const ADOBE = seg(0xee, [...txt("Adobe"), 0, 100, 0, 0, 0, 0, 1]);
  const sale = u8(SOI, APP0, seg(0xe3, txt("app3-perso")), seg(0xeb, txt("JUMBF-c2pa-auteur")), seg(0xef, txt("app15-perso")), ADOBE, ICC, DQT, SOF, SOS, SCAN, EOI);
  assert.deepEqual([...jpegSansMetadonnees(sale)!], [...u8(SOI, APP0, ADOBE, ICC, DQT, SOF, SOS, SCAN, EOI)], "un segment hors liste blanche reste, ou APP14 part");
  const png = u8(SIG, IHDR, chunk("tIME", [7, 234, 12, 17, 1, 2, 3]), chunk("prVt", txt("chez-moi")), chunk("pHYs", [0, 0, 11, 19, 0, 0, 11, 19, 1]), IDAT, IEND);
  assert.deepEqual([...pngSansMetadonnees(png)!], [...u8(SIG, IHDR, chunk("pHYs", [0, 0, 11, 19, 0, 0, 11, 19, 1]), IDAT, IEND)], "tIME ou un bloc inconnu reste, ou pHYs part");
});

test("photo : un fichier piégé de 10 Mo (un marqueur tous les 2 octets) se nettoie vite et en peu de morceaux", () => {
  const n = 10 * 1024 * 1024;
  // JPEG : SOI, puis des `FF 01` (marqueur sans longueur), un APP1 à retirer, EOI.
  const exif = seg(0xe1, txt("Exif\0\0GPS"));
  const j = new Uint8Array(n); j.set(SOI, 0);
  for (let k = 2; k < n - 2 - exif.length; k += 2) { j[k] = 0xff; j[k + 1] = 0x01; }
  j.set(exif, n - 2 - exif.length); j.set(EOI, n - 2);
  // JPEG bis : des segments DRI de 6 octets (avec longueur, donc gardés un à un sans les plages).
  const dri = seg(0xdd, [0, 0]);
  const j2 = new Uint8Array(n); j2.set(SOI, 0);
  let q = 2; for (; q + dri.length <= n - 2 - exif.length; q += dri.length) j2.set(dri, q);
  j2.set(exif, q); q += exif.length; j2.set(EOI, q);
  const j2net = j2.subarray(0, q + 2);
  // PNG : des blocs IDAT vides (12 octets) gardés, un tEXt à retirer, IEND.
  const vide = chunk("IDAT", []), texte = chunk("tEXt", txt("a\0b"));
  const nb = Math.floor((n - 8 - IHDR.length - texte.length - IEND.length) / vide.length);
  const p = new Uint8Array(8 + IHDR.length + nb * vide.length + texte.length + IEND.length);
  let o = 0; for (const part of [SIG, IHDR]) { p.set(part, o); o += part.length; }
  for (let k = 0; k < nb; k++) { p.set(vide, o); o += vide.length; }
  p.set(texte, o); o += texte.length; p.set(IEND, o);
  // WebP : des blocs « ALPH » vides (8 octets) gardés, un EXIF à retirer.
  const alph = bloc("ALPH", []), ex = bloc("EXIF", txt("GPS1"));
  const nw = Math.floor((n - 12 - ex.length) / alph.length);
  const corps = new Uint8Array(nw * alph.length + ex.length);
  for (let k = 0; k < nw; k++) corps.set(alph, k * alph.length);
  corps.set(ex, nw * alph.length);
  const w = riff([...corps]);
  for (const [nom, f, octets] of [["JPEG", jpegSansMetadonnees, j], ["JPEG à segments", jpegSansMetadonnees, j2net], ["PNG", pngSansMetadonnees, p], ["WebP", webpSansMetadonnees, w]] as const) {
    const stats = { morceaux: 0 };
    const t = performance.now();
    const net = f(octets, stats);
    const ms = performance.now() - t;
    assert.ok(net && !contient(net, "GPS") && !contient(net, "tEXt"), `${nom} : métadonnée restante`);
    // Un morceau par segment RETIRÉ (+ la fin), jamais un par segment lu : 1 retrait ici.
    assert.ok(stats.morceaux <= 3, `${nom} : ${stats.morceaux} morceaux (un par segment lu : mémoire de la fonction épuisée)`);
    assert.ok(ms < 600, `${nom} : ${Math.round(ms)} ms pour 10 Mo`);
  }
});

test("photo : la photo de profil et les photos du Club et des messages sont nettoyées AVANT l'envoi, ou refusées", () => {
  const av = code("src/app/api/profile/upload-avatar/route.ts");
  assert.match(av, /const propre = sansMetadonnees\(buffer, contentType\);\s*if \(!propre\) \{\s*return NextResponse\.json\([\s\S]{0,160}status: 415/, "l'avatar ne passe plus par le nettoyage");
  assert.match(av, /deposerPhotoProfil\(admin, user\.id, Buffer\.from\(propre\), contentType\)/, "l'avatar envoie de nouveau les octets bruts (EXIF compris)");
  assert.ok(!/\.upload\(|deposerPhotoProfil\([^)]*\bbuffer\b/.test(av), "l'avatar envoie de nouveau le fichier brut");
  const up = code("src/app/api/upload/route.ts");
  assert.match(up, /const propre = sansMetadonnees\(buf, contentType\);\s*if \(!propre\) \{\s*return NextResponse\.json\([\s\S]{0,160}status: 415/, "/api/upload ne passe plus par le nettoyage");
  assert.match(up, /\.upload\(path, Buffer\.from\(propre\), \{ contentType, upsert: false \}\)/, "/api/upload envoie de nouveau les octets bruts");
  assert.ok(up.indexOf("sansMetadonnees(buf") < up.indexOf(".upload(path"), "le nettoyage arrive après l'envoi");
});

// ── AVIS ET PARCOURS PARTAGÉS ───────────────────────────────────────────────
test("avis sur un parcours : ni identifiant de compte ni nom complet, à la lecture comme dans la réponse", () => {
  const src = code("src/app/api/community/reviews/route.ts");
  assert.ok(!/\.select\("\*"\)/.test(src), "la route publique renvoie de nouveau toutes les colonnes");
  assert.ok(!/\.select\(\)/.test(src), "la réponse du POST renvoie de nouveau toute la ligne (user_id compris)");
  const cols = src.match(/const COLONNES_PUBLIQUES = "([^"]+)"/)?.[1] ?? "";
  assert.ok(cols && !/user_id|\bid\b/.test(cols), `colonnes publiques : « ${cols} »`);
  const get = corpsDe(src, "GET");
  assert.match(get, /\.select\(COLONNES_PUBLIQUES\)\s*\.eq\("route_ref", ref\)/, "le détail ne lit plus les colonnes nommées");
  assert.match(get, /const reviews = \(\(data \?\? \[\]\) as AvisPublic\[\]\)\.map\(avisPublic\);/, "les noms complets déjà enregistrés repartent tels quels");
  assert.match(src, /const avisPublic = \(a: AvisPublic\): AvisPublic => \(\{ \.\.\.a, author_name: prenomSeul\(a\.author_name\) \?\? "Coureur" \}\);/, "le nom n'est plus coupé au prénom");
  const post = corpsDe(src, "POST");
  assert.match(post, /author = prenomSeul\(String\(prof\.full_name\)\) \?\? author;/, "le nom complet est de nouveau enregistré");
  assert.match(post, /\.select\(COLONNES_PUBLIQUES\)\s*\.single\(\)/);
  assert.match(post, /review: avisPublic\(data as AvisPublic\)/);
});

test("parcours partagés : liste réservée aux connectés, sans tracé ni position", () => {
  const get = corpsDe(code("src/app/api/community/routes/route.ts"), "GET");
  assert.match(get, /auth\.getUser\(\)[\s\S]{0,80}if \(!user\) return NextResponse\.json\([\s\S]{0,60}status: 401/, "la liste est de nouveau lisible sans compte");
  const sel = get.match(/\.select\("([^"]+)"\)/)?.[1] ?? "";
  assert.ok(sel, "colonnes introuvables");
  for (const c of ["coordinates", "lat", "lng", "user_id"]) assert.ok(!new RegExp(`\\b${c}\\b`).test(sel), `la liste renvoie de nouveau « ${c} »`);
});

// ── LIGUES ──────────────────────────────────────────────────────────────────
test("ligues : sans réglage choisi, un inconnu ne voit que le prénom ; un ami ou un « visible » choisi, le nom complet", () => {
  const nom = "Camille Martin-Durand";
  const reglages = new Map<string, Record<string, unknown>>([["choisi", { leaguePublic: true }], ["rien", { communityVisible: true }]]);
  const amis = new Set(["ami"]);
  assert.equal(nomDansLigue({ id: "rien", nom, reglages, amis }), "Camille", "le nom complet s'affiche à des inconnus sans choix du membre");
  assert.equal(nomDansLigue({ id: "absent", nom, reglages, amis }), "Camille");
  assert.equal(nomDansLigue({ id: "absent", nom, reglages: null, amis }), "Camille", "réglages illisibles : nom complet exposé");
  assert.equal(nomDansLigue({ id: "choisi", nom, reglages, amis: new Set() }), nom, "un « visible » choisi perd son nom");
  assert.equal(nomDansLigue({ id: "ami", nom, reglages, amis }), nom, "un ami perd le nom complet");
  assert.equal(nomDansLigue({ id: "rien", nom: null, reglages, amis }), null);
  const p = code("src/app/dashboard/leagues/page.tsx");
  assert.match(p, /return cache \? \{ \.\.\.m, user_id: `anonyme-\$\{i\}`, profiles: \{ full_name: null, avatar_url: null \} \} : avecNomVu\(m, id\);/, "un membre non anonyme garde de nouveau son nom complet");
  assert.match(p, /full_name: nomDansLigue\(\{ id, nom: fiche\.full_name, reglages, amis \}\)/);
  assert.match(p, /const amis = new Set\(eLiens \? \[\] : amisMutuels\(user\.id, \(liens \?\? \[\]\) as Lien\[\]\)\);/, "des liens illisibles font de nouveau de tout le monde un ami");
});

// ── E-MAIL AU COACH ─────────────────────────────────────────────────────────
test("e-mail au coach : l'objet ne porte ni nom, ni adresse, ni RPE, ni douleur", () => {
  const src = code("src/app/api/feedback/route.ts");
  const objet = src.match(/subject: ([^\n]+),\n/)?.[1] ?? "";
  assert.ok(objet, "objet introuvable");
  // Le verdict anonyme reste (tri d'un coup d'œil, tests/chiffres.test.ts) ; rien d'autre n'est interpolé.
  assert.equal(objet, '`${alerte ? "À regarder" : "RAS"} · nouveau ressenti de séance`', `objet nominatif ou de santé : ${objet}`);
  assert.ok(!/name|email|RPE|douleur|title|\br\}/i.test(objet), `objet nominatif ou de santé : ${objet}`);
  assert.match(src, /text: `\$\{name\} vient de noter sa séance/, "le détail a disparu du corps");
});

// ── JOURNAL ET CLÉ GEMINI ───────────────────────────────────────────────────
test("journal : clés d'URL, Bearer, Basic, oauth: et JWT sont masqués, comme les adresses", () => {
  const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJl";
  const brut = `fetch https://generativelanguage.googleapis.com/v1beta/models/x:generateContent?key=AIzaSyFAUSSE123&alt=json `
    + `Authorization: Bearer abcdefgh12345678 · Basic QVBJX0tFWTpzZWNyZXQ= · jeton oauth:tok_9f8e7d6c · ${jwt} · a@b.fr`;
  const net = sansAdresse(brut);
  for (const s of ["AIzaSyFAUSSE123", "abcdefgh12345678", "QVBJX0tFWTpzZWNyZXQ", "tok_9f8e7d6c", "eyJhbGci", "a@b.fr"]) assert.ok(!net.includes(s), `« ${s} » reste dans le journal : ${net}`);
  assert.match(net, /\?key=\[secret\]&alt=json/, "le reste de l'URL est abîmé");
  const meta = sansAdresse({ headers: { authorization: "Token xyz", Accept: "json" }, intervals_api_key: "oauth:abc", etape: "synchro" });
  assert.deepEqual(meta, { headers: { authorization: "[secret]", Accept: "json" }, intervals_api_key: "[secret]", etape: "synchro" });
  assert.equal(sansAdresse("synchro intervals-oauth: refus 403"), "synchro intervals-oauth: refus 403", "un texte ordinaire est abîmé");
});

test("Gemini : la clé passe dans l'en-tête x-goog-api-key, plus jamais dans l'URL", () => {
  const fichiers = ["src/lib/ai/gemini.ts", "src/app/api/admin/coach-analyze/route.ts", "src/app/api/admin/generate-plan/route.ts", "src/app/api/admin/analyze-session/route.ts"];
  for (const f of fichiers) {
    const src = code(f);
    assert.ok(!/generateContent\?key=/.test(src), `${f} : la clé repart dans l'URL`);
    assert.match(src, /"x-goog-api-key": /, `${f} : la clé n'est plus envoyée`);
  }
});

// ── INSCRIPTION ─────────────────────────────────────────────────────────────
test("inscription : le journal reçoit le code et la colonne, jamais la valeur citée par Postgres", () => {
  assert.equal(causeSansValeur({ code: "22P02", message: 'invalid input syntax for type integer: "Camille 42"' }), "code 22P02");
  assert.equal(causeSansValeur({ code: "23514", message: 'new row violates check constraint, Failing row contains (asthme, 180)' }), "code 23514");
  assert.equal(causeSansValeur({ code: "PGRST204", message: "Could not find the 'target_weekly_km' column of 'profiles' in the schema cache" }), "code PGRST204 · colonne target_weekly_km");
  assert.equal(causeSansValeur({ code: "42703", message: 'column "max_hr" of relation "profiles" does not exist' }), "code 42703 · colonne max_hr");
  assert.equal(causeSansValeur({ message: "x" }), "code ?");
  assert.equal(causeSansValeur(null), "code ?");
  const src = code("src/app/onboarding/page.tsx");
  assert.ok(!/profileError\.message/.test(src), "le message brut du profil repart au journal");
  assert.ok(!/\b(e|eFc|eVol|e30)\.message\b/.test(src), "un message brut de Postgres repart au journal");
  assert.match(src, /echecs\.unshift\(`profil: \$\{causeSansValeur\(profileError\)\}`\)/);
  assert.match(src, /echecs\.push\(`\$\{quoi\}: \$\{causeSansValeur\(e\)\}`\)/);
});

console.log(`\n${passed} test(s) vie privée passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
