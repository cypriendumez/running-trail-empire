// ─────────────────────────────────────────────────────────────────────────────
//  CE QUE LE PLAN DIT DE LA VMA QUAND ELLE NE TIENT PLUS (règle validée par Cyprien le 16/12/2026).
//
//  Deux faits, affichés dans le « pourquoi » du plan (bandeau, cinq langues) :
//   · le test enregistré est PÉRIMÉ (plus de 120 jours, ou une coupure / une douleur déclarée depuis) :
//     il ne règle plus les allures ;
//   · la VMA est À REMESURER : après une coupure ou une blessure, aucune mesure depuis. Aucune allure
//     n'est chiffrée (« au ressenti », `lib/coach/allureInconnue`) ; on ne suppose pas la VMA d'avant.
//
//  ⚠️ LE TEST À FOND N'EST JAMAIS PROPOSÉ SUR UNE DOULEUR ACTIVE (relecture du 16/12/2026) : un test
//  périmé « pour blessure » invitait à refaire 6 minutes à fond pendant que la douleur était encore là.
//  `test` dit ce qui est permis : « propose », « apres-reprise » (le test viendra après la reprise),
//  « apres-douleur » (il viendra quand la douleur sera passée), « non » (pas permis : on n'en parle pas).
//
//  Ce qui remesure la VMA, c'est ce que `meilleurEffort` retient VRAIMENT : une course ou un effort continu
//  d'au moins EFFORT_MIN_KM km avec la FC (moyenne d'au moins 85 % de la FC max), ou un test VMA. « Une
//  séance dure » ne suffit pas : un fractionné, en moyenne, reste sous ce seuil.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/translations";
import { tr, type I18nText } from "@/lib/i18n/multi";
import { formatDateCivile } from "@/lib/time/fuseau";
import { EFFORT_MIN_KM, EFFORT_PART_FC_MAX, JOURS_TEST_VMA, type TestPerime } from "@/lib/running/fitness";

type Raison = TestPerime["raison"];
export type TestVmaPermis = "propose" | "apres-reprise" | "apres-douleur" | "non";
type Textes = {
  raison: Record<Raison, string>;
  perime: (date: string, raison: string) => string;
  refais: string;
  apresReprise: string;
  apresDouleur: string;
  aRemesurer: string;
  /** Ce qui la remesure, avec ou sans le test (selon `test`). */
  mesure: (avecTest: boolean) => string;
};

const N = JOURS_TEST_VMA, K = EFFORT_MIN_KM, P = Math.round(EFFORT_PART_FC_MAX * 100);

export const VMA_T: Record<Lang, Textes> = {
  fr: {
    raison: { age: `il a plus de ${N} jours`, arret: "il date d'avant ta dernière coupure", blessure: "il date d'avant ta dernière douleur déclarée", "sans-date": "il n'a pas de date" },
    perime: (d, r) => `ton test VMA${d ? ` du ${d}` : ""} ne règle plus tes allures (${r})`,
    refais: " : refais un test VMA pour les recaler",
    apresReprise: " : un nouveau test te sera proposé une fois la reprise passée",
    apresDouleur: " : un nouveau test te sera proposé quand la douleur sera passée",
    aRemesurer: "VMA à remesurer depuis ta reprise : aucune allure n'est chiffrée",
    mesure: (t) => ` tant qu'une course ou un effort continu d'au moins ${K} km à fond (fréquence cardiaque moyenne d'au moins ${P} % de ta FC max)${t ? ", ou un test VMA," : ""} ne l'a pas mesurée`,
  },
  en: {
    raison: { age: `it is more than ${N} days old`, arret: "it predates your last break", blessure: "it predates your last reported pain", "sans-date": "it has no date" },
    perime: (d, r) => `your MAS test${d ? ` of ${d}` : ""} no longer sets your paces (${r})`,
    refais: ": take a new MAS test to reset them",
    apresReprise: ": a new test will be offered once your comeback is over",
    apresDouleur: ": a new test will be offered once the pain has gone",
    aRemesurer: "MAS to be measured again since your comeback: no pace is set",
    mesure: (t) => ` until a race or a continuous effort of at least ${K} km run hard (average heart rate at least ${P}% of your max)${t ? ", or a MAS test," : ""} has measured it`,
  },
  de: {
    raison: { age: `er ist älter als ${N} Tage`, arret: "er liegt vor deiner letzten Pause", blessure: "er liegt vor deinem zuletzt gemeldeten Schmerz", "sans-date": "er hat kein Datum" },
    perime: (d, r) => `dein vVO₂max-Test${d ? ` vom ${d}` : ""} bestimmt deine Tempi nicht mehr (${r})`,
    refais: ": mach einen neuen vVO₂max-Test, um sie neu einzustellen",
    apresReprise: ": ein neuer Test wird dir nach dem Wiedereinstieg vorgeschlagen",
    apresDouleur: ": ein neuer Test wird dir vorgeschlagen, sobald der Schmerz vorbei ist",
    aRemesurer: "vVO₂max seit deinem Wiedereinstieg neu zu messen: kein Tempo wird beziffert",
    mesure: (t) => `, bis ein Wettkampf oder eine durchgehende Belastung von mindestens ${K} km mit voller Kraft (Durchschnittspuls mindestens ${P} % deiner maximalen Herzfrequenz)${t ? " oder ein vVO₂max-Test" : ""} sie gemessen hat`,
  },
  es: {
    raison: { age: `tiene más de ${N} días`, arret: "es anterior a tu último parón", blessure: "es anterior a tu último dolor declarado", "sans-date": "no tiene fecha" },
    perime: (d, r) => `tu test de VAM${d ? ` del ${d}` : ""} ya no marca tus ritmos (${r})`,
    refais: ": haz un nuevo test de VAM para ajustarlos",
    apresReprise: ": se te propondrá un nuevo test cuando termine la vuelta",
    apresDouleur: ": se te propondrá un nuevo test cuando el dolor haya pasado",
    aRemesurer: "VAM por volver a medir desde tu vuelta: ningún ritmo se cifra",
    mesure: (t) => ` hasta que una carrera o un esfuerzo continuo de al menos ${K} km a tope (frecuencia cardiaca media de al menos el ${P} % de tu FC máxima)${t ? ", o un test de VAM," : ""} la haya medido`,
  },
  pt: {
    raison: { age: `tem mais de ${N} dias`, arret: "é anterior à tua última paragem", blessure: "é anterior à tua última dor declarada", "sans-date": "não tem data" },
    perime: (d, r) => `o teu teste de VAM${d ? ` de ${d}` : ""} já não define os teus ritmos (${r})`,
    refais: ": faz um novo teste de VAM para os acertar",
    apresReprise: ": um novo teste ser-te-á proposto quando o regresso terminar",
    apresDouleur: ": um novo teste ser-te-á proposto quando a dor tiver passado",
    aRemesurer: "VAM por voltar a medir desde o teu regresso: nenhum ritmo é cifrado",
    mesure: (t) => ` até uma prova ou um esforço contínuo de pelo menos ${K} km a fundo (frequência cardíaca média de pelo menos ${P} % da tua FC máxima)${t ? ", ou um teste de VAM," : ""} a ter medido`,
  },
};

/** Ce que le coureur lit après « ne règle plus tes allures » / « à remesurer », selon ce qui est permis. */
function suite(l: Lang, test: TestVmaPermis): string {
  return test === "propose" ? VMA_T[l].refais : test === "apres-reprise" ? VMA_T[l].apresReprise : test === "apres-douleur" ? VMA_T[l].apresDouleur : "";
}

/**
 * Ce qui est permis pour le test VMA (6 minutes à fond), dans cet ordre : pas permis du tout (effort maximal
 * interdit, marche-course, avis médical attendu), une douleur ACTIVE, une reprise en cours, sinon proposé.
 */
export function testVmaPermis(i: { interdit: boolean; douleurActive: boolean; enReprise: boolean }): TestVmaPermis {
  return i.interdit ? "non" : i.douleurActive ? "apres-douleur" : i.enReprise ? "apres-reprise" : "propose";
}

/** Le motif du plan, ou `null`. */
export function motifVma(i: { testPerime: TestPerime | null; aRemesurer: boolean; test: TestVmaPermis }): I18nText | null {
  const morceaux: ((l: Lang) => string)[] = [];
  const t = i.testPerime;
  if (t) {
    // À remesurer en plus : la suite (refais / après…) est dite une seule fois, à la fin.
    morceaux.push((l) => VMA_T[l].perime(t.date ? formatDateCivile(t.date, l, { day: "numeric", month: "long", year: "numeric" }) : "", VMA_T[l].raison[t.raison])
      + (i.aRemesurer ? "" : suite(l, i.test)));
  }
  // « À remesurer » : le test n'est cité comme moyen que s'il est proposé MAINTENANT (jamais sur une douleur active).
  if (i.aRemesurer) morceaux.push((l) => VMA_T[l].aRemesurer + VMA_T[l].mesure(i.test === "propose") + (i.test === "propose" ? "" : suite(l, i.test)));
  if (!morceaux.length) return null;
  return tr((l) => morceaux.map((m) => m(l)).join(" ; "));
}
