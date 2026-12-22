"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CalendarOff, Loader2, X } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { messageApi } from "@/lib/i18n/erreurServeur";
import { decaleJour } from "@/lib/streak/compute";
import { dateAbsence, effetAbsence, joursDeLAbsence, lireAbsence, MOTIFS_ABSENCE, type Absence, type MotifAbsence } from "@/lib/coach/absences";
import { ABSENCE_T } from "@/components/training/absencesI18n";

/** `preparee` : l'objectif ou une course A, celle que le coach prépare. */
type Course = { nom: string; date: string; preparee: boolean };
/** Ce que le coach sait et que l'écran doit savoir aussi : toutes les absences (finies comprises), les jours bloqués un
 *  par un, les jours courus (nul : illisibles) et ses jours de course. */
export type VuParLeCoach = { aujourdhui: string; toutes: Absence[]; joursSeuls: string[]; courus: string[] | null; dispo: number[] | null };

/** Ce que l'absence change : le retour, la reprise, et la course préparée qui la suit. */
function Effet({ du, au, id, courses, vu }: { du: string; au: string; id?: string; courses: Course[]; vu: VuParLeCoach }) {
  const { lang } = useT();
  const t = ABSENCE_T[lang];
  const jour = (d: string) => dateAbsence(d, lang, vu.aujourdhui);
  const autres = vu.toutes.filter((a) => a.id !== id);
  const pendant = courses.filter((c) => c.date >= du && c.date <= au);
  const e = effetAbsence({ du, au }, courses.find((c) => c.preparee && c.date > au) ?? null, [...autres, ...vu.joursSeuls.map((d) => ({ du: d, au: d }))],
    { aujourdhui: vu.aujourdhui, courus: vu.courus, dispo: vu.dispo, absents: autres.flatMap(joursDeLAbsence) }), c = e.course;
  return (
    <div className="space-y-1 text-sm leading-relaxed text-zinc-600">
      <p>{e.repriseJusquAu ? t.reprise(e.jours, jour(e.retour), jour(e.repriseJusquAu)) : t.court(e.jours, jour(e.retour), e.nuance)}</p>
      {/* TOUTE course de la période, préparée ou non : aucune ne sera courue. */}
      {pendant.map((x) => <p key={`${x.date}:${x.nom}`} className="font-medium text-amber-800">{t.coursePendant(x.nom, jour(x.date))}</p>)}
      {/* « pendant » : elle tombe dans une AUTRE absence accolée, qui la signale elle-même (« il te restera -4 jours », 22/12/2026). */}
      {c && c.etat !== "pendant" && (
        <p className={c.etat === "prete" ? "" : "font-medium text-amber-800"}>
          {c.etat === "reprise" ? t.courseReprise(c.nom, jour(c.date)) : t.coursePrete(c.nom, jour(c.date), c.joursApresRetour)}
        </p>
      )}
    </div>
  );
}

/** Les absences déclarées, pas encore finies. */
export function BandeauAbsences({ aujourdhui, absences, vu, courses, busy, onAnnuler }: { aujourdhui: string; absences: Absence[]; vu: VuParLeCoach; courses: Course[]; busy: boolean; onAnnuler: (id: string) => void }) {
  const { lang } = useT();
  const t = ABSENCE_T[lang];
  if (!absences.length) return null;
  const jour = (d: string) => dateAbsence(d, lang, aujourdhui);
  return (
    <ul className="mb-4 divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white">
      {absences.map((a) => (
        <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
          <div className="min-w-0 flex-1 basis-64">
            <p className="flex items-center gap-2 text-sm font-semibold text-zinc-900"><CalendarOff className="h-4 w-4 flex-shrink-0 text-zinc-500" aria-hidden />{t.motifs[a.motif]} {t.periode(jour(a.du), a.au === a.du ? null : jour(a.au))}</p>
            <Effet id={a.id} du={a.du} au={a.au} courses={courses} vu={vu} />
          </div>
          <button type="button" data-reseau disabled={busy} onClick={() => onAnnuler(a.id)} className="min-h-11 rounded-xl border border-zinc-200 px-3 py-1.5 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50">{a.du < aujourdhui ? t.rentre : t.annuler}</button>
        </li>
      ))}
    </ul>
  );
}

/** Déclarer une absence : deux dates, un motif, et l'effet affiché avant d'enregistrer. */
export function FormAbsence({ ouvert, du: duInitial, aujourdhui, courses, absences, vu, onFermer, onAjoutee, onConflit }: {
  /** Formule payante ou essai ; sinon, le formulaire dit ce qui l'ouvre. */
  ouvert: boolean; du: string; aujourdhui: string; courses: Course[]; absences: Absence[]; vu: VuParLeCoach; onFermer: () => void; onAjoutee: (a: Absence, replanifie: boolean) => void;
  /** L'écran n'est plus sûr d'être à jour (absence posée ailleurs, réseau coupé en route) : relire. */
  onConflit: () => void;
}) {
  const { lang, t: tG } = useT();
  const t = ABSENCE_T[lang];
  const [du, setDu] = useState(duInitial);
  const [au, setAu] = useState(decaleJour(duInitial, 6));
  const [motif, setMotif] = useState<MotifAbsence>("vacances");
  const [busy, setBusy] = useState(false);
  const lue = lireAbsence({ du, au, motif }, aujourdhui);
  // Le serveur refuserait : le dire avant le clic.
  const chevauche = !("code" in lue) && absences.some((a) => a.du <= lue.au && a.au >= lue.du);
  const code = "code" in lue ? lue : chevauche ? { code: "absence_chevauche" } : null;
  const valide = !code;
  // Le formulaire s'ouvre loin du bouton touché dans la fiche du jour : le lecteur d'écran et le clavier l'y suivent.
  const titreRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => { titreRef.current?.focus({ preventScroll: true }); }, []);

  const enregistrer = async () => {
    if (busy || !valide) return;
    setBusy(true);
    try {
      const r = await fetch("/api/calendar-entry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: du, kind: "absence", au, motif }) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 402) { toast.error(t.verrou); return; }
      if (!r.ok || !j.ok) { toast.error(messageApi(j, lang, tG("cal.toast.failed"))); if (r.status === 409) onConflit(); return; }
      onAjoutee(j.absence as Absence, j.replanifie !== false);
    } catch { toast.error(tG("cal.toast.failed")); onConflit(); }
    finally { setBusy(false); }
  };

  const champ = "mt-1 block w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 sm:text-sm";
  return (
    <section aria-label={t.titre} className="mb-4 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 ref={titreRef} tabIndex={-1} className="text-base font-semibold text-zinc-900 outline-none">{t.titre}</h2>
          <p className="mt-0.5 text-sm text-zinc-500">{ouvert ? t.intro : t.verrou}</p>
        </div>
        <button type="button" onClick={onFermer} aria-label={t.fermer} className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-700"><X className="h-4 w-4" /></button>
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
            <div role="group" aria-label={t.pourquoi} className="mt-1.5 flex flex-wrap gap-2">
              {MOTIFS_ABSENCE.map((m) => (
                <button key={m} type="button" aria-pressed={motif === m} onClick={() => setMotif(m)}
                  className={`min-h-11 rounded-xl px-3.5 py-2 text-sm font-semibold ring-1 transition-colors ${motif === m ? "bg-zinc-900 text-white ring-zinc-900" : "bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50"}`}>{m === "autre" ? t.autre : t.motifs[m]}</button>
              ))}
            </div>
          </div>
          <div aria-live="polite" className="rounded-xl bg-zinc-50 px-4 py-3">
            {!code ? <Effet du={du} au={au} courses={courses} vu={vu} /> : <p className="text-sm text-amber-800">{messageApi(code, lang, tG("cal.toast.failed"))}</p>}
          </div>
          <button type="button" data-reseau onClick={enregistrer} disabled={busy || !valide} className="inline-flex items-center min-h-11 gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t.enregistrer}</button>
        </div>
      )}
    </section>
  );
}
