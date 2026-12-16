// ─────────────────────────────────────────────────────────────────────────────
//  CE QUE LE PLAN DIT DE LA VMA QUAND ELLE NE TIENT PLUS (règle validée par Cyprien le 16/12/2026).
//
//  Deux faits, affichés dans le « pourquoi » du plan (bandeau, cinq langues) :
//   · le test enregistré est PÉRIMÉ (plus de 120 jours, ou une coupure / une douleur déclarée depuis) :
//     il ne règle plus les allures, et le coach propose d'en refaire un — sauf quand le test n'est pas
//     permis (reprise en cours : il viendra après ; effort maximal interdit, marche-course, avis médical
//     attendu : on ne le propose pas) ;
//   · la VMA est À REMESURER : après une coupure ou une blessure, aucune mesure depuis. Aucune allure
//     n'est chiffrée (« au ressenti », `lib/coach/allureInconnue`) ; on ne suppose pas la VMA d'avant.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/translations";
import { tr, type I18nText } from "@/lib/i18n/multi";
import { formatDateCivile } from "@/lib/time/fuseau";
import type { TestPerime } from "@/lib/running/fitness";

type Raison = TestPerime["raison"];
type Textes = {
  raison: Record<Raison, string>;
  perime: (date: string, raison: string) => string;
  refais: string;
  apresReprise: string;
  aRemesurer: string;
};

export const VMA_T: Record<Lang, Textes> = {
  fr: {
    raison: { age: "il a plus de 120 jours", arret: "il date d'avant ta dernière coupure", blessure: "il date d'avant ta dernière douleur déclarée", "sans-date": "il n'a pas de date" },
    perime: (d, r) => `ton test VMA${d ? ` du ${d}` : ""} ne règle plus tes allures (${r})`,
    refais: " : refais un test VMA pour les recaler",
    apresReprise: " : un nouveau test te sera proposé une fois la reprise passée",
    aRemesurer: "VMA à remesurer depuis ta reprise : aucune allure n'est chiffrée tant qu'une course ou une séance dure, avec la fréquence cardiaque, ne l'a pas mesurée",
  },
  en: {
    raison: { age: "it is more than 120 days old", arret: "it predates your last break", blessure: "it predates your last reported pain", "sans-date": "it has no date" },
    perime: (d, r) => `your vVO₂max test${d ? ` of ${d}` : ""} no longer sets your paces (${r})`,
    refais: ": take a new vVO₂max test to reset them",
    apresReprise: ": a new test will be offered once your comeback is over",
    aRemesurer: "vVO₂max to be measured again since your comeback: no pace is set until a race or a hard session, with heart rate, has measured it",
  },
  de: {
    raison: { age: "er ist älter als 120 Tage", arret: "er liegt vor deiner letzten Pause", blessure: "er liegt vor deinem zuletzt gemeldeten Schmerz", "sans-date": "er hat kein Datum" },
    perime: (d, r) => `dein vVO₂max-Test${d ? ` vom ${d}` : ""} bestimmt deine Tempi nicht mehr (${r})`,
    refais: ": mach einen neuen vVO₂max-Test, um sie neu einzustellen",
    apresReprise: ": ein neuer Test wird dir nach dem Wiedereinstieg vorgeschlagen",
    aRemesurer: "vVO₂max seit deinem Wiedereinstieg neu zu messen: kein Tempo wird beziffert, bis ein Wettkampf oder eine harte Einheit mit Herzfrequenz sie gemessen hat",
  },
  es: {
    raison: { age: "tiene más de 120 días", arret: "es anterior a tu último parón", blessure: "es anterior a tu último dolor declarado", "sans-date": "no tiene fecha" },
    perime: (d, r) => `tu test de VAM${d ? ` del ${d}` : ""} ya no marca tus ritmos (${r})`,
    refais: ": haz un nuevo test de VAM para ajustarlos",
    apresReprise: ": se te propondrá un nuevo test cuando termine la vuelta",
    aRemesurer: "VAM por volver a medir desde tu vuelta: ningún ritmo se cifra hasta que una carrera o una sesión dura, con frecuencia cardiaca, la haya medido",
  },
  pt: {
    raison: { age: "tem mais de 120 dias", arret: "é anterior à tua última paragem", blessure: "é anterior à tua última dor declarada", "sans-date": "não tem data" },
    perime: (d, r) => `o teu teste de VAM${d ? ` de ${d}` : ""} já não define os teus ritmos (${r})`,
    refais: ": faz um novo teste de VAM para os acertar",
    apresReprise: ": um novo teste ser-te-á proposto quando o regresso terminar",
    aRemesurer: "VAM por voltar a medir desde o teu regresso: nenhum ritmo é cifrado até uma prova ou uma sessão dura, com frequência cardíaca, a ter medido",
  },
};

/**
 * Le motif du plan, ou `null`. `test` : « propose » (refais un test), « apres-reprise » (il viendra après
 * la reprise) ou « non » (le test n'est pas permis à ce coureur : on n'en parle pas).
 */
export function motifVma(i: { testPerime: TestPerime | null; aRemesurer: boolean; test: "propose" | "apres-reprise" | "non" }): I18nText | null {
  const morceaux: ((l: Lang) => string)[] = [];
  const t = i.testPerime;
  if (t) {
    morceaux.push((l) => VMA_T[l].perime(t.date ? formatDateCivile(t.date, l, { day: "numeric", month: "long", year: "numeric" }) : "", VMA_T[l].raison[t.raison])
      + (i.test === "propose" ? VMA_T[l].refais : i.test === "apres-reprise" ? VMA_T[l].apresReprise : ""));
  }
  if (i.aRemesurer) morceaux.push((l) => VMA_T[l].aRemesurer);
  if (!morceaux.length) return null;
  return tr((l) => morceaux.map((m) => m(l)).join(" ; "));
}
