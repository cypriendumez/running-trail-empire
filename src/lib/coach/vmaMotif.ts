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
//  Ce qui remesure la VMA « à remesurer » (et ce qu'on en dit selon le cadre de santé) : lib/coach/remesureVma.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/translations";
import { tr, type I18nText } from "@/lib/i18n/multi";
import { formatDateCivile } from "@/lib/time/fuseau";
import { JOURS_TEST_VMA, type TestPerime } from "@/lib/running/fitness";
import { REMESURE_T, type ModeRemesure } from "@/lib/coach/remesureVma";

type Raison = TestPerime["raison"];
export type TestVmaPermis = "propose" | "apres-reprise" | "apres-douleur" | "apres-course" | "non";
type Textes = {
  raison: Record<Raison, string>;
  perime: (date: string, raison: string) => string;
  refais: string;
  apresReprise: string;
  apresDouleur: string;
  apresCourse: string;
  aRemesurer: string;
};

const N = JOURS_TEST_VMA;

export const VMA_T: Record<Lang, Textes> = {
  fr: {
    raison: { age: `il a plus de ${N} jours`, arret: "il date d'avant ta dernière coupure", blessure: "il date d'avant ta dernière douleur déclarée", "sans-date": "il n'a pas de date" },
    perime: (d, r) => `ton test VMA${d ? ` du ${d}` : ""} ne règle plus tes allures (${r})`,
    refais: " : refais un test VMA pour les recaler",
    apresReprise: " : un nouveau test te sera proposé une fois la reprise passée",
    apresDouleur: " : un nouveau test te sera proposé quand la douleur sera passée",
    apresCourse: " : un nouveau test te sera proposé une fois passés ta course et les jours qui la suivent",
    aRemesurer: "VMA à remesurer depuis ta reprise : aucune allure n'est chiffrée",
  },
  en: {
    raison: { age: `it is more than ${N} days old`, arret: "it predates your last break", blessure: "it predates your last reported pain", "sans-date": "it has no date" },
    perime: (d, r) => `your MAS test${d ? ` of ${d}` : ""} no longer sets your paces (${r})`,
    refais: ": take a new MAS test to reset them",
    apresReprise: ": a new test will be offered once your comeback is over",
    apresDouleur: ": a new test will be offered once the pain has gone",
    apresCourse: ": a new test will be offered once your race and the days after it are over",
    aRemesurer: "MAS to be measured again since your comeback: no pace is set",
  },
  de: {
    raison: { age: `er ist älter als ${N} Tage`, arret: "er liegt vor deiner letzten Pause", blessure: "er liegt vor deinem zuletzt gemeldeten Schmerz", "sans-date": "er hat kein Datum" },
    perime: (d, r) => `dein vVO2max-Test${d ? ` vom ${d}` : ""} bestimmt deine Tempi nicht mehr (${r})`,
    refais: ": mach einen neuen vVO2max-Test, um sie neu einzustellen",
    apresReprise: ": ein neuer Test wird dir nach dem Wiedereinstieg vorgeschlagen",
    apresDouleur: ": ein neuer Test wird dir vorgeschlagen, sobald der Schmerz vorbei ist",
    apresCourse: ": ein neuer Test wird dir vorgeschlagen, sobald dein Wettkampf und die Tage danach vorbei sind",
    aRemesurer: "vVO2max seit deinem Wiedereinstieg neu zu messen: kein Tempo wird beziffert",
  },
  es: {
    raison: { age: `tiene más de ${N} días`, arret: "es anterior a tu último parón", blessure: "es anterior a tu último dolor declarado", "sans-date": "no tiene fecha" },
    perime: (d, r) => `tu test de VAM${d ? ` del ${d}` : ""} ya no marca tus ritmos (${r})`,
    refais: ": haz un nuevo test de VAM para ajustarlos",
    apresReprise: ": se te propondrá un nuevo test cuando termine la vuelta",
    apresDouleur: ": se te propondrá un nuevo test cuando el dolor haya pasado",
    apresCourse: ": se te propondrá un nuevo test cuando hayan pasado tu carrera y los días siguientes",
    aRemesurer: "VAM por volver a medir desde tu vuelta: ningún ritmo se cifra",
  },
  pt: {
    raison: { age: `tem mais de ${N} dias`, arret: "é anterior à tua última paragem", blessure: "é anterior à tua última dor declarada", "sans-date": "não tem data" },
    perime: (d, r) => `o teu teste de VAM${d ? ` de ${d}` : ""} já não define os teus ritmos (${r})`,
    refais: ": faz um novo teste de VAM para os acertar",
    apresReprise: ": um novo teste ser-te-á proposto quando o regresso terminar",
    apresDouleur: ": um novo teste ser-te-á proposto quando a dor tiver passado",
    apresCourse: ": um novo teste ser-te-á proposto quando a tua prova e os dias seguintes tiverem passado",
    aRemesurer: "VAM por voltar a medir desde o teu regresso: nenhum ritmo é cifrado",
  },
};

/** Ce que le coureur lit après « ne règle plus tes allures » / « à remesurer », selon ce qui est permis. */
function suite(l: Lang, test: TestVmaPermis): string {
  return test === "propose" ? VMA_T[l].refais : test === "apres-reprise" ? VMA_T[l].apresReprise : test === "apres-douleur" ? VMA_T[l].apresDouleur : test === "apres-course" ? VMA_T[l].apresCourse : "";
}

/**
 * Ce qui est permis pour le test VMA (6 minutes à fond), dans cet ordre : pas permis du tout (effort maximal
 * interdit, marche-course, avis médical attendu), une douleur ACTIVE, une reprise en cours, une COURSE proche
 * ou tout juste courue (`testVmaAttendLaCourse`, 17/12/2026 : le motif disait « refais un test VMA » deux jours
 * avant une course), sinon proposé.
 */
export function testVmaPermis(i: { interdit: boolean; douleurActive: boolean; enReprise: boolean; courseProche?: boolean }): TestVmaPermis {
  return i.interdit ? "non" : i.douleurActive ? "apres-douleur" : i.enReprise ? "apres-reprise" : i.courseProche ? "apres-course" : "propose";
}

/** Le motif du plan, ou `null`. */
/** Sans mode explicite (appelants qui n'en savent pas plus), il se déduit du seul `test` — jamais un effort décrit à qui le test n'est pas permis. */
const MODE_PAR_TEST: Record<TestVmaPermis, ModeRemesure> = { propose: "effort-test", "apres-reprise": "reprise", "apres-douleur": "douleur", "apres-course": "course", non: "plus-tard" };

export function motifVma(i: { testPerime: TestPerime | null; aRemesurer: boolean; test: TestVmaPermis; remesure?: ModeRemesure }): I18nText | null {
  const morceaux: ((l: Lang) => string)[] = [];
  const t = i.testPerime;
  if (t) {
    // À remesurer en plus : la suite (refais / après…) est dite une seule fois, à la fin.
    morceaux.push((l) => VMA_T[l].perime(t.date ? formatDateCivile(t.date, l, { day: "numeric", month: "long", year: "numeric" }) : "", VMA_T[l].raison[t.raison])
      + (i.aRemesurer ? "" : suite(l, i.test)));
  }
  // « À remesurer » : ce qui la remesurera suit la décision du test (lib/coach/remesureVma) ; aucun effort intense
  // n'est décrit sur une douleur active, à qui l'effort maximal est interdit, ni en marche-course.
  const mode = i.remesure ?? MODE_PAR_TEST[i.test];
  if (i.aRemesurer) morceaux.push((l) => `${VMA_T[l].aRemesurer}. ${REMESURE_T[l][mode]}`);
  if (!morceaux.length) return null;
  return tr((l) => morceaux.map((m) => m(l)).join(" ; "));
}
