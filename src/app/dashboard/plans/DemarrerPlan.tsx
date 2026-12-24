"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Check, Loader2, Play, TriangleAlert } from "lucide-react";
import { btnClass } from "@/components/ui/Button";
import { formatDateCivile } from "@/lib/time/fuseau";
import type { Lang } from "@/lib/i18n/translations";
import type { CleProgramme } from "@/lib/plans/catalogue";
import { PROGRAMMES } from "@/lib/plans/catalogue";
import {
  chronoEnParties, corpsObjectif, dateCibleParDefaut, decalerJour, partiesEnSecondes, textesFormule, verifierDemarrage,
  type FormulePlan,
} from "@/lib/plans/demarrer";
import type { SansChrono } from "@/lib/health/testVmaAEviter";
import type { PlansDict } from "./plansI18n";

/**
 * CE QUE FAIT LA FORMULE DU COUREUR, en une phrase, et ce que l'abonnement ajoute
 * (15/12/2026). Rien si le profil n'a pas pu être lu : mieux vaut se taire qu'annoncer
 * la mauvaise formule.
 */
function LigneFormule({ formule, t, lang }: { formule: FormulePlan | null; t: PlansDict; lang: Lang }) {
  if (!formule) return null;
  const { lit, ajout } = textesFormule(formule, t, lang);
  const ajoutAppli = textesFormule(formule, t, lang, false).ajout;
  return (
    <div className="mt-3 rounded-xl bg-zinc-50 px-3 py-2.5 text-[13px] leading-relaxed text-zinc-700 ring-1 ring-inset ring-zinc-200">
      <p>{lit}</p>
      {ajout && (
        <p className="mt-1.5 text-zinc-600">
          <span data-hors-appli>{ajout}</span><span data-seul-appli>{ajoutAppli}</span>{" "}
          <Link href="/pricing" className="font-medium text-[#047857] underline underline-offset-2">{t.voirFormules}</Link>
        </p>
      )}
    </div>
  );
}

/** L'objectif à venir du coureur, lu au serveur ; « illisible » si la lecture a échoué. */
export type ObjectifActuel = { race: string; raceDate: string; distanceKm: number | null } | "illisible" | null;

const champCls = "w-full rounded-lg bg-white px-3 py-2.5 text-sm text-zinc-900 ring-1 ring-inset ring-zinc-200 outline-none transition-shadow placeholder:text-zinc-400 focus:ring-2 focus:ring-[#059669]";
const libelleCls = "mb-1.5 block text-[13px] font-medium text-zinc-700";
const aideCls = "mt-1.5 block text-[12px] leading-snug text-zinc-500";
const caseChrono = "w-full min-w-0 bg-transparent p-0 text-center text-lg font-semibold tabular-nums text-zinc-900 outline-none placeholder:text-zinc-300 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

const remplir = (gabarit: string, v: Record<string, string>) => gabarit.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

/**
 * « DÉMARRER CE PLAN » — le seul bouton de la page qui écrit quelque chose.
 *
 * Il pose l'objectif de course par `POST /api/objective`, la route de la carte Objectif du
 * tableau de bord (→ `setRaceObjective` : écriture de `race_objective`, puis reconstruction
 * du plan glissant par `autoCoachForUser`, qui remplace lui-même les séances à venir). Distance = celle du plan ; date proposée =
 * aujourd'hui + durée choisie ; chrono = estimation VMA affichée comme telle, ou vide.
 */
export function DemarrerPlan({
  cle, semaines, t, lang, aujourdhui, objectifActuel, chronoEstime, sansChrono = null, vma, ouvertAuDepart, formule,
}: {
  cle: CleProgramme; semaines: number; t: PlansDict; lang: Lang; aujourdhui: string;
  objectifActuel: ObjectifActuel; chronoEstime: number | null; sansChrono?: SansChrono; vma: number | null; ouvertAuDepart: boolean;
  formule: FormulePlan | null;
}) {
  const router = useRouter();
  const distanceKm = PROGRAMMES[cle].distanceKm!;
  const [ouvert, setOuvert] = useState(ouvertAuDepart);
  // La date suit la durée choisie TANT QUE le coureur ne l'a pas touchée lui-même.
  const [dateSaisie, setDateSaisie] = useState<string | null>(null);
  const date = dateSaisie ?? dateCibleParDefaut(aujourdhui, semaines);
  const [nom, setNom] = useState("");
  const [chrono, setChrono] = useState(() => chronoEnParties(chronoEstime));
  const [confirmation, setConfirmation] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [succes, setSucces] = useState<{ race: string; raceDate: string; avertissements: string[]; planEnAttente: boolean } | null>(null);

  const kmTexte = distanceKm.toLocaleString(lang);
  const dateLisible = (d: string) => formatDateCivile(d, lang, { day: "numeric", month: "long", year: "numeric" });

  const enregistrer = async () => {
    const secondes = partiesEnSecondes(chrono);
    const probleme = verifierDemarrage({ raceDate: date, aujourdhui, secondes });
    if (probleme) { setErreur(probleme === "date" ? t.errDate : t.errChrono); setConfirmation(false); return; }
    // Un objectif à venir (ou illisible) n'est jamais remplacé sans un second clic explicite.
    if (objectifActuel && !confirmation) { setErreur(null); setConfirmation(true); return; }
    setEnvoi(true); setErreur(null);
    try {
      const corps = corpsObjectif({ cle, nom, nomParDefaut: remplir(t.nomDefaut, { km: kmTexte }), raceDate: date, secondes });
      const r = await fetch("/api/objective", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
      });
      const j = await r.json().catch(() => null) as {
        ok?: boolean; avertissementsAge?: { texte?: string }[]; avertissementsRealisme?: string[];
        objective?: { planReconstruit?: boolean | null };
      } | null;
      // Le succès ne se dit QUE sur la réponse `ok` de la route : elle répond 500 quand
      // l'objectif n'a pas été écrit (`setRaceObjective` lève).
      // 403 : l'accord santé manque (la route le refuse) ; on le dit au lieu d'un « réessaie ».
      if (r.status === 403) { setErreur(t.errAccordSante); setConfirmation(false); return; }
      if (!r.ok || !j?.ok) { setErreur(t.errEchec); setConfirmation(false); return; }
      const avertissements = [
        ...(Array.isArray(j.avertissementsAge) ? j.avertissementsAge.map((a) => String(a?.texte ?? "")) : []),
        // Ces phrases citent le temps prédit : tues avec les autres chronos.
        ...(!sansChrono && Array.isArray(j.avertissementsRealisme) ? j.avertissementsRealisme.map(String) : []),
      ].filter(Boolean);
      // L'objectif est écrit, mais le plan n'a pas suivi (`planReconstruit: false`) : on le dit
      // franchement au lieu d'annoncer un calendrier qui ne bougera pas avant la nuit.
      setSucces({ race: corps.race, raceDate: corps.raceDate, avertissements, planEnAttente: j.objective?.planReconstruit === false });
      router.refresh();
    } catch {
      setErreur(t.errEchec); setConfirmation(false);
    } finally {
      setEnvoi(false);
    }
  };

  // ── Succès : l'objectif est posé, on montre où le voir ──
  if (succes) {
    return (
      <section aria-live="polite" className="rounded-2xl bg-white p-4 ring-1 ring-inset ring-zinc-200 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-[#059669] text-white">
            <Check className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold text-zinc-900">{remplir(t.succesTitre, { race: succes.race })}</h2>
            <p className="mt-0.5 text-[13px] tabular-nums text-zinc-500">{dateLisible(succes.raceDate)}</p>
            <p className="mt-2 text-[13px] leading-relaxed text-zinc-600">{succes.planEnAttente ? t.succesSansPlan : t.succesTexte}</p>
            {succes.avertissements.map((a, i) => (
              <p key={i} className="mt-2 border-l-2 border-amber-300 pl-3 text-[13px] leading-relaxed text-zinc-700">{a}</p>
            ))}
            <Link href="/dashboard/calendrier" className={btnClass("brand", "sm", "mt-4")}>
              <CalendarDays className="h-3.5 w-3.5" /> {t.voirCalendrier}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  // ── Replié : une ligne qui dit ce que fait le bouton, et le bouton ──
  if (!ouvert) {
    return (
      <section className="flex flex-col gap-3 border-y border-zinc-200 py-4 sm:flex-row sm:items-center sm:gap-6">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-zinc-900">{t.brancherTitre}</h2>
          <p className="mt-0.5 max-w-2xl text-[13px] leading-relaxed text-zinc-500">{t.brancherTexte}</p>
          <LigneFormule formule={formule} t={t} lang={lang} />
        </div>
        <button type="button" onClick={() => setOuvert(true)} className={btnClass("brand", "md", "w-full sm:w-auto")}>
          <Play className="h-4 w-4" /> {t.demarrerCePlan}
        </button>
      </section>
    );
  }

  const partie = (k: "h" | "m" | "s", aria: string, max: number, unite: string) => (
    <label className="flex min-w-0 flex-1 flex-col items-center">
      <input type="number" inputMode="numeric" min={0} max={max} value={chrono[k]} aria-label={aria}
        placeholder={k === "h" ? "0" : "00"}
        onChange={(e) => { setChrono((c) => ({ ...c, [k]: e.target.value })); setConfirmation(false); }}
        className={caseChrono} />
      <span aria-hidden className="text-[11px] text-zinc-400">{unite}</span>
    </label>
  );

  return (
    <section aria-labelledby="demarrer-titre" className="rounded-2xl bg-white p-4 ring-1 ring-inset ring-zinc-200 sm:p-6">
      <header>
        <h2 id="demarrer-titre" className="text-[15px] font-semibold text-zinc-900">{t.brancherTitre}</h2>
        <p className="mt-0.5 text-[13px] leading-relaxed text-zinc-500">{t.brancherTexte}</p>
        <LigneFormule formule={formule} t={t} lang={lang} />
      </header>

      {objectifActuel && (
        <p className="mt-4 flex items-start gap-2 text-[13px] leading-relaxed text-zinc-700">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-amber-600" strokeWidth={1.5} />
          {objectifActuel === "illisible" ? t.objectifIllisible
            : remplir(t.objectifActuel, { race: objectifActuel.race, date: dateLisible(objectifActuel.raceDate) })}
        </p>
      )}

      <div className="mt-5 grid gap-5 sm:grid-cols-3">
        <label className="block">
          <span className={libelleCls}>{t.champDate}</span>
          <input type="date" value={date} min={decalerJour(aujourdhui, 1)} className={champCls}
            onChange={(e) => { setDateSaisie(e.target.value); setConfirmation(false); }} />
          {dateSaisie == null && <span className={aideCls}>{remplir(t.dateProposee, { n: String(semaines) })}</span>}
        </label>

        <label className="block">
          <span className={libelleCls}>{t.champNom}</span>
          <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={80} placeholder={t.nomPh}
            autoComplete="off" className={champCls} />
          <span className={aideCls}>{t.nomAide}</span>
        </label>

        <div>
          <span className={libelleCls}>{t.champChrono} · {kmTexte} km</span>
          <div className="flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 ring-1 ring-inset ring-zinc-200 focus-within:ring-2 focus-within:ring-[#059669]">
            {partie("h", t.heures, 99, "h")}
            <span aria-hidden className="pb-4 text-lg font-semibold text-zinc-300">:</span>
            {partie("m", t.minutes, 59, "min")}
            <span aria-hidden className="pb-4 text-lg font-semibold text-zinc-300">:</span>
            {partie("s", t.secondes, 59, "s")}
          </div>
          <span className={aideCls}>
            {sansChrono ? (sansChrono === "attente" ? t.chronoAttente : t.chronoIllisible) : chronoEstime != null && vma != null
              ? remplir(t.chronoEstime, { vma: vma.toLocaleString(lang, { maximumFractionDigits: 1 }) })
              : t.chronoAide}
          </span>
        </div>
      </div>

      {erreur && <p role="alert" className="mt-4 text-[13px] font-medium text-red-700">{erreur}</p>}

      <div className="mt-5 flex flex-col gap-3 border-t border-zinc-100 pt-4 sm:flex-row sm:items-center">
        {confirmation ? (
          <>
            <p className="flex-1 text-[13px] font-medium text-zinc-900">
              {objectifActuel === "illisible" || !objectifActuel ? t.confirmerIllisible : remplir(t.confirmer, { race: objectifActuel.race })}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmation(false)} disabled={envoi} className={btnClass("ghost", "md", "flex-1 sm:flex-none")}>{t.annuler}</button>
              <button type="button" onClick={enregistrer} disabled={envoi} className={btnClass("brand", "md", "flex-1 sm:flex-none")}>
                {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {envoi ? t.enCours : t.ouiRemplacer}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="flex-1 text-[12px] leading-snug text-zinc-500">{t.repere}</p>
            <button type="button" onClick={enregistrer} disabled={envoi} className={btnClass("brand", "md", "w-full sm:w-auto")}>
              {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} {envoi ? t.enCours : t.demarrerCePlan}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
