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
 * « Programmer un test VMA » enregistre la demande (`/api/vma/programmer`) : le coach pose le test sur un jour calme
 * de la semaine. « J'ai fait mon test » ouvre la saisie de la distance (`TestVmaBanner`, mode « refaire »), ouverte
 * à toutes les offres. Le test est à éviter (avis médical, antécédent, marche-course, reprise, douleur, course
 * proche, lecture en panne : `testVmaAEviterDe`) : ni bouton ni saisie, une phrase qui le dit.
 */
const T: Record<Lang, {
  titre: string; intro: string; programmer: string; demande: string; prevu: string; enAttente: string;
  annuler: string; saisir: string; exclu: string; erreur: string; refuse: string;
}> = {
  fr: {
    titre: "Refaire un test VMA", intro: "Un test par an (ou à chaque début de saison) dit où tu en es. Ton coach le place sur un jour calme de ta semaine, sans séance dure la veille ni le lendemain.",
    programmer: "Programmer un test VMA", demande: "Test demandé le {d}.", prevu: "Prévu le {d} dans ton calendrier.",
    enAttente: "Ton coach le placera dès qu'un jour calme se libère (pas à l'approche d'une course).",
    annuler: "Annuler", saisir: "J'ai fait mon test", exclu: "Un test à fond n'est pas proposé pour l'instant (douleur, reprise, course proche ou avis médical attendu).",
    erreur: "Une erreur est survenue. Réessaie.", refuse: "Un test à fond n'est pas possible en ce moment.",
  },
  en: {
    titre: "Redo a vVO2max test", intro: "One test a year (or each new season) shows where you stand. Your coach puts it on a calm day of your week, with no hard session the day before or after.",
    programmer: "Schedule a vVO2max test", demande: "Test requested on {d}.", prevu: "Planned on {d} in your calendar.",
    enAttente: "Your coach will place it as soon as a calm day is free (not close to a race).",
    annuler: "Cancel", saisir: "I did my test", exclu: "An all-out test isn't offered for now (pain, comeback, race nearby or medical advice pending).",
    erreur: "Something went wrong. Try again.", refuse: "An all-out test isn't possible right now.",
  },
  de: {
    titre: "vVO2max-Test wiederholen", intro: "Ein Test pro Jahr (oder zu jedem Saisonstart) zeigt, wo du stehst. Dein Coach legt ihn auf einen ruhigen Tag, ohne harte Einheit am Vortag oder danach.",
    programmer: "vVO2max-Test planen", demande: "Test angefragt am {d}.", prevu: "Geplant am {d} in deinem Kalender.",
    enAttente: "Dein Coach legt ihn, sobald ein ruhiger Tag frei ist (nicht kurz vor einem Wettkampf).",
    annuler: "Abbrechen", saisir: "Ich habe meinen Test gemacht", exclu: "Ein Test am Limit wird gerade nicht angeboten (Schmerz, Wiedereinstieg, Wettkampf in Sicht oder ärztlicher Rat ausstehend).",
    erreur: "Ein Fehler ist aufgetreten. Versuch es erneut.", refuse: "Ein Test am Limit ist gerade nicht möglich.",
  },
  es: {
    titre: "Repetir un test de VAM", intro: "Un test al año (o al inicio de cada temporada) dice dónde estás. Tu coach lo pone en un día tranquilo, sin sesión dura el día antes ni el día después.",
    programmer: "Programar un test de VAM", demande: "Test pedido el {d}.", prevu: "Previsto el {d} en tu calendario.",
    enAttente: "Tu coach lo colocará en cuanto haya un día tranquilo (no cerca de una carrera).",
    annuler: "Cancelar", saisir: "He hecho mi test", exclu: "Ahora no se propone un test a tope (dolor, regreso, carrera cercana o consejo médico pendiente).",
    erreur: "Ha ocurrido un error. Inténtalo de nuevo.", refuse: "Un test a tope no es posible ahora mismo.",
  },
  pt: {
    titre: "Repetir um teste de VAM", intro: "Um teste por ano (ou no início de cada época) mostra onde estás. O teu coach coloca-o num dia calmo, sem sessão dura na véspera nem no dia seguinte.",
    programmer: "Programar um teste de VAM", demande: "Teste pedido a {d}.", prevu: "Previsto a {d} no teu calendário.",
    enAttente: "O teu coach coloca-o assim que houver um dia calmo (não perto de uma prova).",
    annuler: "Cancelar", saisir: "Fiz o meu teste", exclu: "Um teste no máximo não é proposto por agora (dor, regresso, prova próxima ou parecer médico pendente).",
    erreur: "Ocorreu um erro. Tenta de novo.", refuse: "Um teste no máximo não é possível neste momento.",
  },
};

export function TestVmaALaDemande({ exclu, demandeLe, prevuLe }: { exclu: boolean; demandeLe: string | null; prevuLe: string | null }) {
  const { lang } = useT();
  const t = T[lang] ?? T.fr;
  const router = useRouter();
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [saisie, setSaisie] = useState(false);
  const date = (d: string) => formatDateCivile(d, lang, { weekday: "long", day: "numeric", month: "long" });

  async function demander(methode: "POST" | "DELETE") {
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch("/api/vma/programmer", { method: methode });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { setErreur(r.status === 409 ? t.refuse : t.erreur); return; }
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
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">{t.exclu}</p>
          ) : (
            <>
              <p className="mt-1 text-xs leading-relaxed text-zinc-500">{t.intro}</p>
              {demandeLe && (
                <p className="mt-2 text-xs font-medium text-emerald-800">
                  {t.demande.replace("{d}", date(demandeLe))} {prevuLe ? t.prevu.replace("{d}", date(prevuLe)) : t.enAttente}
                </p>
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
