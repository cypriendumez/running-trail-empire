"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Gauge, Loader2, CalendarPlus, X } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { TestVmaBanner } from "@/components/dashboard/TestVmaBanner";
import { formatDateCivile } from "@/lib/time/fuseau";
import type { Lang } from "@/lib/i18n/translations";

/**
 * REFAIRE SON TEST VMA, QUAND ON VEUT (Profil, 20/12/2026 ; `lib/coach/testVmaDemande`).
 *
 * « Programmer un test VMA » enregistre la demande (`/api/vma/programmer`) : le coach met le test à la place de la séance VMA
 * de la semaine. « J'ai fait mon test » ouvre la saisie de la distance (`TestVmaBanner`, mode « refaire »), ouverte
 * à toutes les offres. Le test est à éviter (avis médical, antécédent, marche-course, reprise, douleur, lecture
 * en panne : `testVmaAEviterDe(…, { course: false })`) : ni bouton ni saisie, une phrase qui le dit. Une course
 * proche ne cache pas le bouton (21/12/2026) : le coach pose le test après sa fenêtre.
 */
const T: Record<Lang, {
  aide: string; effacer: string; voulupasse: string;
  jourLabel: string; voulu: string; nonRetenu: string; jourInvalide: string;
  passe: string; titre: string; intro: string; programmer: string; demande: string; prevu: string; enAttente: string;
  annuler: string; saisir: string; exclu: string; erreur: string; refuse: string;
}> = {
  fr: {
    aide: "Si ce jour ne convient pas (séance dure ou sortie longue à côté, fatigue ou séance allégée ce jour-là, course proche, consignes de ton kiné, pas de séance VMA à échanger), ton coach met le test sur la prochaine séance VMA après ce jour.", effacer: "Effacer", voulupasse: "Le jour choisi est passé sans test possible : ton coach le placera au premier jour qui convient.",
    jourLabel: "Le jour de ton choix (facultatif)", voulu: "Jour choisi : {d}.", nonRetenu: "Ce jour ne convenait pas (séance dure ou sortie longue à côté, fatigue ou séance allégée ce jour-là, course trop proche, ou consignes de ton kiné, en cours ou tout juste finies) : ton coach a pris le premier jour possible après.", jourInvalide: "Choisis un jour dans les 3 semaines à venir.",
    passe: "Ton test était prévu le {d} : saisis ta distance ci-dessous. Tu ne l'as pas fait ? Annule, puis programme-en un autre.", titre: "Refaire un test VMA", intro: "Un test par an (ou à chaque début de saison) dit où tu en es. Ton coach le met à la place d'une séance dure de ta semaine, en général la VMA.",
    programmer: "Programmer un test VMA", demande: "Test demandé le {d}.", prevu: "Prévu le {d} dans ton calendrier.",
    enAttente: "Ton coach le placera dès qu'une semaine prévoit une séance VMA (ni juste avant une course, ni dans les jours qui suivent une course ou une sortie longue, ni le lendemain d'une séance dure, ni un jour de fatigue ou de séance allégée, ni dans la semaine qui suit la fin de certaines consignes de ton kiné).",
    annuler: "Annuler", saisir: "J'ai fait mon test", exclu: "Pas de test à fond pour l'instant. Raisons possibles : débuts encore récents, sortie de 20 km ou plus à récupérer, douleur, reprise, avis médical attendu ou consignes de santé.",
    erreur: "Une erreur est survenue. Réessaie.", refuse: "Un test à fond n'est pas possible en ce moment.",
  },
  en: {
    aide: "If that day doesn't fit (hard session or long run next to it, fatigue or an eased session that day, race nearby, your physio's instructions, no VO2max session to swap), your coach puts the test on the next VO2max session after that day.", effacer: "Clear", voulupasse: "Your chosen day has passed without a possible test: your coach will place it on the first suitable day.",
    jourLabel: "A day of your choice (optional)", voulu: "Chosen day: {d}.", nonRetenu: "That day didn't fit (hard session or long run next to it, fatigue or an eased session that day, race too close, or your physio's instructions, current or just ended): your coach took the first possible day after.", jourInvalide: "Pick a day within the next 3 weeks.",
    passe: "Your test was planned on {d}: enter your distance below. Didn't do it? Cancel, then schedule another one.", titre: "Redo a vVO2max test", intro: "One test a year (or each new season) shows where you stand. Your coach puts it in place of one of this week's hard sessions, usually the VO2max one.",
    programmer: "Schedule a vVO2max test", demande: "Test requested on {d}.", prevu: "Planned on {d} in your calendar.",
    enAttente: "Your coach will place it as soon as a week includes a VO2max session (not just before a race, nor in the days after a race or a long run, nor the day after a hard session, nor on a day of fatigue or with an eased session, nor in the week after certain instructions from your physio end).",
    annuler: "Cancel", saisir: "I did my test", exclu: "No all-out test for now. Possible reasons: you only started running recently, a run of 20 km or more to recover from, pain, a return after a break, medical advice pending or health instructions.",
    erreur: "Something went wrong. Try again.", refuse: "An all-out test isn't possible right now.",
  },
  de: {
    aide: "Passt der Tag nicht (harte Einheit oder langer Lauf daneben, Müdigkeit oder reduzierte Einheit an diesem Tag, Wettkampf in der Nähe, Vorgaben deiner Physiotherapie, keine VMA-Einheit zum Tauschen), legt dein Coach den Test auf die nächste VMA-Einheit nach diesem Tag.", effacer: "Löschen", voulupasse: "Dein gewählter Tag ist ohne möglichen Test vorbei: Dein Coach legt ihn auf den ersten passenden Tag.",
    jourLabel: "Ein Tag deiner Wahl (optional)", voulu: "Gewählter Tag: {d}.", nonRetenu: "Dieser Tag passte nicht (harte Einheit oder langer Lauf daneben, Müdigkeit oder reduzierte Einheit an diesem Tag, Wettkampf zu nah oder Vorgaben deiner Physiotherapie, noch gültig oder gerade abgelaufen): Dein Coach hat den ersten möglichen Tag danach genommen.", jourInvalide: "Wähle einen Tag in den nächsten 3 Wochen.",
    passe: "Dein Test war für {d} geplant: Trag unten deine Distanz ein. Nicht gemacht? Abbrechen und einen neuen planen.", titre: "vVO2max-Test wiederholen", intro: "Ein Test pro Jahr (oder zu jedem Saisonstart) zeigt, wo du stehst. Dein Coach setzt ihn an die Stelle einer harten Einheit der Woche, meist der VMA-Einheit.",
    programmer: "vVO2max-Test planen", demande: "Test angefragt am {d}.", prevu: "Geplant am {d} in deinem Kalender.",
    enAttente: "Dein Coach legt ihn, sobald eine Woche eine VMA-Einheit vorsieht (nicht kurz vor einem Wettkampf, nicht in den Tagen nach einem Wettkampf oder langen Lauf, nicht am Tag nach einer harten Einheit, nicht an einem Tag mit Müdigkeit oder reduzierter Einheit, und nicht in der Woche nach dem Ende bestimmter Vorgaben deiner Physiotherapie).",
    annuler: "Abbrechen", saisir: "Ich habe meinen Test gemacht", exclu: "Im Moment kein Test am Limit. Mögliche Gründe: Du läufst erst seit Kurzem, Erholung nach einem Lauf ab 20 km, Schmerzen, Wiedereinstieg, ausstehender ärztlicher Rat oder Gesundheitsvorgaben.",
    erreur: "Ein Fehler ist aufgetreten. Versuch es erneut.", refuse: "Ein Test am Limit ist gerade nicht möglich.",
  },
  es: {
    aide: "Si ese día no encaja (sesión dura o tirada larga al lado, fatiga o sesión aligerada ese día, carrera cerca, indicaciones de tu fisio, sin sesión de VMA que cambiar), tu coach pone el test en la próxima sesión de VMA después de ese día.", effacer: "Borrar", voulupasse: "El día elegido ha pasado sin test posible: tu coach lo colocará el primer día que encaje.",
    jourLabel: "El día que prefieras (opcional)", voulu: "Día elegido: {d}.", nonRetenu: "Ese día no encajaba (sesión dura o tirada larga al lado, fatiga o sesión aligerada ese día, carrera demasiado cerca o indicaciones de tu fisio, vigentes o recién terminadas): tu coach ha tomado el primer día posible después.", jourInvalide: "Elige un día dentro de las próximas 3 semanas.",
    passe: "Tu test estaba previsto el {d}: introduce tu distancia abajo. ¿No lo hiciste? Cancela y programa otro.", titre: "Repetir un test de VAM", intro: "Un test al año (o al inicio de cada temporada) dice dónde estás. Tu coach lo pone en lugar de una sesión dura de la semana, normalmente la de VMA.",
    programmer: "Programar un test de VAM", demande: "Test pedido el {d}.", prevu: "Previsto el {d} en tu calendario.",
    enAttente: "Tu coach lo colocará en cuanto una semana prevea una sesión de VMA (ni justo antes de una carrera, ni en los días después de una carrera o una tirada larga, ni al día siguiente de una sesión dura, ni un día de fatiga o de sesión aligerada, ni en la semana posterior al fin de ciertas indicaciones de tu fisio).",
    annuler: "Cancelar", saisir: "He hecho mi test", exclu: "Por ahora, sin test a tope. Motivos posibles: llevas poco tiempo corriendo, recuperación tras correr 20 km o más, dolor, vuelta tras una pausa, consejo médico pendiente o indicaciones de salud.",
    erreur: "Ha ocurrido un error. Inténtalo de nuevo.", refuse: "Un test a tope no es posible ahora mismo.",
  },
  pt: {
    aide: "Se esse dia não servir (sessão dura ou treino longo ao lado, fadiga ou sessão aliviada nesse dia, prova perto, indicações do teu fisio, sem sessão de VMA para trocar), o teu coach põe o teste na próxima sessão de VMA depois desse dia.", effacer: "Apagar", voulupasse: "O dia escolhido passou sem teste possível: o teu coach coloca-o no primeiro dia que sirva.",
    jourLabel: "O dia à tua escolha (opcional)", voulu: "Dia escolhido: {d}.", nonRetenu: "Esse dia não servia (sessão dura ou treino longo ao lado, fadiga ou sessão aliviada nesse dia, prova demasiado perto ou indicações do teu fisio, em vigor ou acabadas há pouco): o teu coach escolheu o primeiro dia possível depois.", jourInvalide: "Escolhe um dia nas próximas 3 semanas.",
    passe: "O teu teste estava previsto a {d}: introduz a tua distância abaixo. Não o fizeste? Cancela e programa outro.", titre: "Repetir um teste de VAM", intro: "Um teste por ano (ou no início de cada época) mostra onde estás. O teu coach coloca-o no lugar de uma sessão dura da semana, em geral a de VMA.",
    programmer: "Programar um teste de VAM", demande: "Teste pedido a {d}.", prevu: "Previsto a {d} no teu calendário.",
    enAttente: "O teu coach coloca-o assim que uma semana preveja uma sessão de VMA (nem logo antes de uma prova, nem nos dias a seguir a uma prova ou a um treino longo, nem no dia a seguir a uma sessão dura, nem num dia de fadiga ou de sessão aliviada, nem na semana a seguir ao fim de certas indicações do teu fisio).",
    annuler: "Cancelar", saisir: "Fiz o meu teste", exclu: "Por agora, sem teste no máximo. Motivos possíveis: corres há pouco tempo, recuperação após uma corrida de 20 km ou mais, dor, regresso após uma pausa, parecer médico pendente ou indicações de saúde.",
    erreur: "Ocorreu um erro. Tenta de novo.", refuse: "Um teste no máximo não é possível neste momento.",
  },
};

export function TestVmaALaDemande({ exclu, demandeLe, prevuLe, passeLe = null, jourVoulu = null, aujourdhui = null }: { exclu: boolean; demandeLe: string | null; prevuLe: string | null; passeLe?: string | null; jourVoulu?: string | null; aujourdhui?: string | null }) {
  const { lang } = useT();
  const t = T[lang] ?? T.fr;
  const router = useRouter();
  const [envoi, setEnvoi] = useState(false);
  // Le jour choisi (facultatif) : vide = le coach choisit. Bornes : aujourd'hui → 20 jours (durée d'une demande).
  const [jour, setJour] = useState("");
  const borne = (n: number) => { if (!aujourdhui) return undefined; const d = new Date(`${aujourdhui}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const [erreur, setErreur] = useState<string | null>(null);
  // Jour du test passé sans saisie : la saisie est ouverte d'emblée.
  const [saisie, setSaisie] = useState(!!passeLe);
  const date = (d: string) => formatDateCivile(d, lang, { weekday: "long", day: "numeric", month: "long" });

  async function demander(methode: "POST" | "DELETE") {
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch("/api/vma/programmer", methode === "POST"
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jour: jour || null }) }
        : { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { setErreur(r.status === 409 ? t.refuse : r.status === 400 ? t.jourInvalide : t.erreur); return; }
      // Le plan vient d'être rebâti côté serveur (test posé ou retiré) : on relit la page.
      router.refresh();
    } catch { setErreur(t.erreur); } finally { setEnvoi(false); }
  }

  return (
    <div className="rounded-2xl border border-zinc-200/80 bg-white p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700"><Gauge className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-zinc-900">{t.titre}</div>
          {exclu ? (
            <>
              <p className="mt-1 text-xs leading-relaxed text-zinc-500">{t.exclu}</p>
              {/* Une demande faite avant (douleur apparue depuis…) : elle reste annulable. */}
              {demandeLe && (
                <button type="button" onClick={() => demander("DELETE")} disabled={envoi}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-zinc-700 ring-1 ring-inset ring-zinc-200 hover:bg-zinc-50 disabled:opacity-50">
                  {envoi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}{t.annuler}
                </button>
              )}
              {erreur && <p className="mt-2 text-xs font-medium text-red-600">{erreur}</p>}
            </>
          ) : (
            <>
              <p className="mt-1 text-xs leading-relaxed text-zinc-500">{t.intro}</p>
              {demandeLe && (
                <p className="mt-2 text-xs font-medium text-emerald-800">
                  {t.demande.replace("{d}", date(demandeLe))} {jourVoulu ? `${t.voulu.replace("{d}", date(jourVoulu))} ` : ""}{passeLe && !prevuLe ? t.passe.replace("{d}", date(passeLe)) : prevuLe ? t.prevu.replace("{d}", date(prevuLe)) : t.enAttente}
                  {/* Posé ailleurs que le jour choisi : on dit pourquoi. */}
                  {jourVoulu && prevuLe && prevuLe !== jourVoulu ? ` ${t.nonRetenu}` : ""}
                  {jourVoulu && !prevuLe && !passeLe && aujourdhui && jourVoulu < aujourdhui ? ` ${t.voulupasse}` : ""}
                </p>
              )}
              {!demandeLe && (
                <div className="mt-3">
                  <label className="flex flex-wrap items-center gap-2 text-xs text-zinc-600">
                    {t.jourLabel}
                    {/* 16 px : en dessous, iOS zoome la page à la prise de focus. */}
                    <input type="date" value={jour} min={borne(0)} max={borne(20)} onChange={(e) => setJour(e.target.value)}
                      className="rounded-lg border border-zinc-200 px-2 py-1.5 text-base text-zinc-900 sm:text-xs" />
                    {jour && (
                      <button type="button" onClick={() => setJour("")} className="rounded-full px-2 py-1 text-xs font-semibold text-zinc-500 hover:bg-zinc-50">{t.effacer}</button>
                    )}
                  </label>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">{t.aide}</p>
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {demandeLe ? (
                  <button type="button" onClick={() => demander("DELETE")} disabled={envoi}
                    className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-zinc-700 ring-1 ring-inset ring-zinc-200 hover:bg-zinc-50 disabled:opacity-50">
                    {envoi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}{t.annuler}
                  </button>
                ) : (
                  <button type="button" onClick={() => demander("POST")} disabled={envoi}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                    {envoi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarPlus className="h-3.5 w-3.5" />}{t.programmer}
                  </button>
                )}
                {!saisie && (
                  <button type="button" onClick={() => setSaisie(true)}
                    className="rounded-full px-4 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">{t.saisir}</button>
                )}
              </div>
              {erreur && <p className="mt-2 text-xs font-medium text-red-600">{erreur}</p>}
            </>
          )}
        </div>
      </div>
      {!exclu && saisie && <div className="mt-4"><TestVmaBanner measured={false} refaire /></div>}
    </div>
  );
}
