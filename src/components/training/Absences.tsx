"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CalendarOff, Loader2, X } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { messageApi } from "@/lib/i18n/erreurServeur";
import { formatDateCivile } from "@/lib/time/fuseau";
import { decaleJour } from "@/lib/streak/compute";
import { effetAbsence, lireAbsence, MOTIFS_ABSENCE, type Absence, type MotifAbsence } from "@/lib/coach/absences";
import { ABSENCE_T } from "@/components/training/absencesI18n";

type Course = { nom: string; date: string };

/** Ce que l'absence change : le retour, la reprise, et la course préparée qui la suit. */
function Effet({ du, au, courses, absences }: { du: string; au: string; courses: Course[]; absences: Absence[] }) {
  const { lang } = useT();
  const t = ABSENCE_T[lang];
  const jour = (d: string) => formatDateCivile(d, lang, { day: "numeric", month: "long" });
  const e = effetAbsence({ du, au }, courses.find((c) => c.date >= du) ?? null, absences), c = e.course;
  return (
    <div className="space-y-1 text-sm leading-relaxed text-zinc-600">
      <p>{e.repriseJusquAu ? t.reprise(e.jours, jour(e.retour), jour(e.repriseJusquAu)) : t.court(e.jours, jour(e.retour))}</p>
      {c && (
        <p className={c.etat === "prete" ? "" : "font-medium text-amber-800"}>
          {c.etat === "pendant" ? t.coursePendant(c.nom, jour(c.date)) : c.etat === "reprise" ? t.courseReprise(c.nom, jour(c.date)) : t.coursePrete(c.nom, jour(c.date), c.joursApresRetour)}
        </p>
      )}
    </div>
  );
}

/** Les absences déclarées, pas encore finies. */
export function BandeauAbsences({ aujourdhui, absences, courses, busy, onAnnuler }: { aujourdhui: string; absences: Absence[]; courses: Course[]; busy: boolean; onAnnuler: (id: string) => void }) {
  const { lang } = useT();
  const t = ABSENCE_T[lang];
  if (!absences.length) return null;
  const jour = (d: string) => formatDateCivile(d, lang, { day: "numeric", month: "long" });
  return (
    <ul className="mb-4 divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white">
      {absences.map((a) => (
        <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
          <div className="min-w-0 flex-1 basis-64">
            <p className="flex items-center gap-2 text-sm font-semibold text-zinc-900"><CalendarOff className="h-4 w-4 flex-shrink-0 text-zinc-400" />{t.motifs[a.motif]} {t.periode(jour(a.du), jour(a.au))}</p>
            <Effet du={a.du} au={a.au} courses={courses} absences={absences} />
          </div>
          <button type="button" data-reseau disabled={busy} onClick={() => onAnnuler(a.id)} className="rounded-xl border border-zinc-200 px-3 py-1.5 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50">{a.du < aujourdhui ? t.rentre : t.annuler}</button>
        </li>
      ))}
    </ul>
  );
}

/** Déclarer une absence : deux dates, un motif, et l'effet affiché avant d'enregistrer. */
export function FormAbsence({ ouvert, du: duInitial, aujourdhui, courses, absences, onFermer, onAjoutee }: {
  /** Formule payante ou essai ; sinon, le formulaire dit ce qui l'ouvre. */
  ouvert: boolean; du: string; aujourdhui: string; courses: Course[]; absences: Absence[]; onFermer: () => void; onAjoutee: (a: Absence, replanifie: boolean) => void;
}) {
  const { lang, t: tG } = useT();
  const t = ABSENCE_T[lang];
  const [du, setDu] = useState(duInitial);
  const [au, setAu] = useState(decaleJour(duInitial, 6));
  const [motif, setMotif] = useState<MotifAbsence>("vacances");
  const [busy, setBusy] = useState(false);
  const lue = lireAbsence({ du, au, motif }, aujourdhui);
  const valide = !("code" in lue);

  const enregistrer = async () => {
    if (busy || !valide) return;
    setBusy(true);
    try {
      const r = await fetch("/api/calendar-entry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: du, kind: "absence", au, motif }) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 402) { toast.error(t.verrou); return; }
      if (!r.ok || !j.ok) { toast.error(messageApi(j, lang, tG("cal.toast.failed"))); return; }
      onAjoutee(j.absence as Absence, j.replanifie !== false);
    } catch { toast.error(tG("cal.toast.failed")); }
    finally { setBusy(false); }
  };

  const champ = "mt-1 block w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 sm:text-sm";
  return (
    <section aria-label={t.titre} className="mb-4 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">{t.titre}</h2>
          <p className="mt-0.5 text-sm text-zinc-500">{ouvert ? t.intro : t.verrou}</p>
        </div>
        <button type="button" onClick={onFermer} aria-label={t.fermer} className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-zinc-50 hover:text-zinc-700"><X className="h-4 w-4" /></button>
      </div>
      {!ouvert ? (
        <Link href="/pricing" className="mt-3 inline-block text-sm font-semibold text-emerald-700 underline-offset-2 hover:underline">{t.verrouCta}</Link>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium text-zinc-700">{t.du}
              {/* Changer le début garde une fin cohérente : elle ne reste jamais avant lui. */}
              <input type="date" value={du} min={aujourdhui} onChange={(e) => { const v = e.target.value; setDu(v); if (v && au < v) setAu(v); }} className={champ} />
            </label>
            <label className="text-sm font-medium text-zinc-700">{t.au}
              <input type="date" value={au} min={du || aujourdhui} onChange={(e) => setAu(e.target.value)} className={champ} />
            </label>
          </div>
          <div>
            <div className="text-sm font-medium text-zinc-700">{t.pourquoi}</div>
            <div role="radiogroup" aria-label={t.pourquoi} className="mt-1.5 flex flex-wrap gap-2">
              {MOTIFS_ABSENCE.map((m) => (
                <button key={m} type="button" role="radio" aria-checked={motif === m} onClick={() => setMotif(m)}
                  className={`rounded-xl px-3.5 py-2 text-sm font-semibold ring-1 transition-colors ${motif === m ? "bg-zinc-900 text-white ring-zinc-900" : "bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50"}`}>{m === "autre" ? t.autre : t.motifs[m]}</button>
              ))}
            </div>
          </div>
          <div aria-live="polite" className="rounded-xl bg-zinc-50 px-4 py-3">
            {valide ? <Effet du={du} au={au} courses={courses} absences={absences} /> : <p className="text-sm text-amber-800">{messageApi(lue, lang, tG("cal.toast.failed"))}</p>}
          </div>
          <button type="button" data-reseau onClick={enregistrer} disabled={busy || !valide} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t.enregistrer}</button>
        </div>
      )}
    </section>
  );
}
