/**
 * TEXTE DES SÉANCES — ce que le calendrier montre, et ce qu'il replie.
 *
 * Sorti du composant pour être crash-testable : ces deux fonctions décident de ce que
 * l'athlète LIT dans une case de calendrier ou sous un avertissement. Une erreur ici ne
 * plante rien — elle affiche une phrase coupée, ou la mauvaise moitié d'une séance.
 */

// Extrait le CORPS d'une séance : retire un éventuel échauffement en tête et un retour au calme en queue
// (séparés par →), en recollant les fragments de simple progression de zone (« … FC Z1 → Z2 »).
export function stripBodyLabel(s: string): string {
  return (s || "").replace(/^(?:corps(?:\s+de\s+s[ée]ance)?|main\s*set|hauptteil|parte\s+principal)\s*[:：]?\s*/i, "").trim();
}
export function extractBody(raw: string): string {
  let segs = raw.split("→").map((x) => x.trim()).filter(Boolean);
  // Recolle « Z1 → Z2 » (progression interne d'une phase) au segment précédent — ce n'est pas une étape à part.
  const merged: string[] = [];
  for (const seg of segs) {
    if (merged.length && /^z\d(?:\s*[-–]\s*z?\d)?$/i.test(seg)) merged[merged.length - 1] += ` → ${seg}`;
    else merged.push(seg);
  }
  segs = merged;
  if (segs.length <= 1) return stripBodyLabel(segs[0] ?? raw);
  const isWarm = (x: string) => /échauff|warm[- ]?up|aufwärm|calent|aquec/i.test(x);
  const isCool = (x: string) => /retour au calme|cool[- ]?down|auslauf|vuelta a la calma|retorno|à la calma|\bcalma\b/i.test(x);
  let lo = 0, hi = segs.length - 1;
  if (isWarm(segs[lo])) {
    lo++;
    while (lo < hi && /^z\d/i.test(segs[lo])) lo++; // absorbe la suite de l'échauffement (« Z2 + lignes droites »)
  }
  if (hi > lo && isCool(segs[hi])) hi--;
  const mid = segs.slice(lo, hi + 1);
  return stripBodyLabel((mid.length ? mid : segs).join(" → "));
}

/**
 * Les lignes de météo ajoutées sous la séance (« -3 °C : échauffement de 20 min minimum… », `weatherFor` dans
 * `autoPlan.ts`) ne sont pas la séance. Lues comme telles, elles changeaient l'affichage avec le thermomètre : sous 5 °C,
 * la veille de course passait en texte seul, et l'écran annonçait « ≈ 20 min » d'échauffement en anglais, pas en français.
 */
export function sansNoteMeteo(texte: string): string {
  return (texte || "").split("\n").filter((l) => !/^\s*[-−]?\d{1,2}\s?°C/.test(l)).join("\n").trimEnd();
}

/**
 * Les minutes d'échauffement et de retour au calme ÉCRITES dans la séance (`null` si elle ne les dit pas). L'écran
 * affichait le réglage du profil : « ≈ 15 min » là où la séance et la montre en demandent 8 (22/12/2026).
 */
export function minutesAutour(raw: string): { warm: number | null; cool: number | null } {
  // Durée COLLÉE au mot, comme la montre la lit : « Échauffement + 6×800 m (récup 2 min) » ne dit pas deux minutes d'échauffement.
  // « mot N min » d'abord, dans tout le texte : dans « récup 2 min retour au calme 10 min », les 2 min sont à la récup.
  const lire = (mot: string) => {
    const t = sansNoteMeteo(raw);
    const m = t.match(new RegExp(`(?:${mot})\\p{L}*\\s*:?\\s*(\\d{1,2})\\s*min`, "iu")) ?? t.match(new RegExp(`(\\d{1,2})\\s*min\\s+(?:d['’]|de |of )?(?:${mot})`, "iu"));
    return m ? Number(m[1]) : null;
  };
  return { warm: lire("échauff|warm[- ]?up|aufwärm|calent|aquec"), cool: lire("retour au calme|cool[- ]?down|auslauf|(?:locker )?ausroll|vuelta a la calma|retorno à calma") };
}

/**
 * Le corps dit-il lui-même comment s'échauffer ? (« échauffe-toi 10 min, puis… », « Échauffement 15 à 20 min », le test
 * VMA, un jour de course.) L'écran l'encadrait quand même des minutes du profil : « ≈ 15 min » au-dessus d'un texte qui
 * en demande 10 (relecture du 23/12/2026). Le texte s'affiche alors seul, tel qu'il est écrit.
 */
export function corpsDitSonEchauffement(corps: string): boolean {
  return /échauff|warm(?:[- ]?up|\s+up)|aufw[äa]rm|einlauf|calent|calient|aquec|aquece/i.test(sansNoteMeteo(corps));
}

/**
 * La séance donne-t-elle sa durée ENTIÈRE, sans échauffement ni retour au calme à ajouter autour ? La veille de course
 * (« 20 min de footing très facile… Rien de plus »), l'avant-veille, la récupération d'après-course, la séance sans impact
 * et la marche-course s'écrivent d'un bloc : la durée écrite est celle de toute la séance. L'écran les encadrait pourtant
 * des minutes du profil : 15 + 20 + 10 min la veille d'une course (23/12/2026). La montre suit pour la veille, l'avant-veille
 * et la marche-course ; elle dépasse encore la durée écrite pour la récupération d'après-course (35 min pour « 20 à 30 »)
 * et pour une séance sans impact de moins de 40 min : écart connu, côté montre, non traité ici.
 * Une récupération ou une sortie à vélo écrite « échauffement → corps → retour au calme » garde son encadrement.
 */
export function dureeEntiere(type: string, detail: string): boolean {
  const t = (type || "").toLowerCase();
  if (/marche\/course/.test(t)) return true;
  return /récup|recup|vélo|velo/.test(t) && !sansNoteMeteo(detail).includes("→");
}

/**
 * Une semaine sans séance dont le plan n'est pas encore écrit jusqu'au dimanche : elle n'est pas « libre ». `seances` ne
 * compte pas les repos ; `dernierJour` : dernier jour posé à partir d'aujourd'hui (`null` sans plan).
 */
export function semainePasEcrite(seances: number, dimanche: string, dernierJour: string | null): boolean {
  return seances === 0 && dernierJour != null && dimanche > dernierJour;
}

/** Première phrase d'un avertissement — ce qui doit rester lisible sans déplier.
 *  On coupe au premier point SUIVI D'UNE MAJUSCULE : couper au premier point tout court
 *  casserait sur « catégorie Espoir / U23. » ou sur une abréviation. Si aucune coupure
 *  propre n'existe, on rend un extrait borné plutôt que rien — un avertissement muet
 *  serait pire qu'un avertissement tronqué. */
export function premierePhrase(texte: string): string {
  const brut = String(texte ?? "").trim();
  if (!brut) return "";
  // ⚠️ LA FENÊTRE ÉTAIT TROP COURTE. Bornée à 200 caractères, elle ne trouvait aucune
  //    fin de phrase dans l'avertissement réel (la première tombe au 270ᵉ) et retombait
  //    sur la troncature : l'athlète lisait « … mais c'est l'effort le p… ». Un
  //    avertissement coupé en plein élan avertit mal. On cherche donc jusqu'à 320
  //    caractères une VRAIE fin de phrase, et la troncature ne sert que de dernier
  //    recours — un avertissement tronqué reste préférable à pas d'avertissement.
  const m = brut.match(/^([\s\S]{20,320}?[.!?])\s+[A-ZÀ-Þ«]/);
  if (m) return m[1];
  return brut.length <= 320 ? brut : brut.slice(0, 317).replace(/\s+\S*$/, "") + "…";
}
