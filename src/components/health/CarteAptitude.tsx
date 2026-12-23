"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { HeartPulse, Loader2 } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { Lang } from "@/lib/i18n/translations";
import { QUESTIONS_APTITUDE, clicAptitude, reponduAptitude, casesDepart, type CasesAptitude, type QuestionAptitude } from "@/lib/health/aptitude";
import { APTITUDE_UI } from "@/lib/health/aptitudeI18n";

/**
 * LE QUESTIONNAIRE D'APTITUDE dans Santé (lot 3, 10/11/2026).
 *
 * `etat = "absent"` : le coureur ne l'a jamais rempli (inscrit avant le lot 3) → les 7 situations ;
 * `"renouveler"` : un an a passé ; `"panne"` : lecture en échec, on le dit.
 * `etat = "attente"` : une situation cochée, pas encore d'avis médical → plus aucune course
 * et un bouton permet de déclarer l'avis d'un médecin. `"ok"` : rien n'est affiché.
 * L'écran ne dit « plan à jour » que si la route l'a recalculé.
 * `lie` (23/12/2026) : le profil déclare « Antécédent cardiaque » ou « Hypertension ». Une phrase dit alors que l'avis
 * d'un médecin est demandé quoi qu'on coche ici, et où le changer. Aucune case n'est cochée ni verrouillée d'office :
 * la règle se lit sur le profil (`avisAttenduAvecProfil`), et l'écran n'envoie que ce que la personne a coché.
 * `reponses` : ses réponses enregistrées (`null` : aucune). Le formulaire s'ouvre dessus : ouvert vide, un clic sur
 * « Enregistrer » effaçait une douleur dans la poitrine déjà déclarée (@Maestro).
 * Au RENOUVELLEMENT annuel, il s'ouvre VIDE (`casesDepart`) : la personne relit les sept situations.
 */
export function CarteAptitude({ etat, lie = false, reponses = null }: {
  etat: "absent" | "attente" | "ok" | "panne" | "renouveler"; lie?: boolean; reponses?: QuestionAptitude[] | null;
}) {
  const { lang } = useT();
  const t = APTITUDE_UI[(lang as Lang) in APTITUDE_UI ? (lang as Lang) : "fr"];
  const router = useRouter();
  const depart: CasesAptitude = casesDepart(reponses, etat === "renouveler");
  const [cases, setCases] = useState<CasesAptitude>(depart);
  const [enCours, setEnCours] = useState(false);
  // Corriger une réponse (cochée par erreur, ou nouvelle situation) sans fausse déclaration d'avis.
  const [modifier, setModifier] = useState(false);
  const lienModifier = (
    <button type="button" onClick={() => { setCases(depart); setModifier(true); }} className="text-[12.5px] font-medium text-emerald-700 underline-offset-2 hover:underline">
      {t.modifier}
    </button>
  );

  // Lecture en panne : on le DIT (le coach, lui, refuse son contexte et ne recalcule pas).
  if (etat === "panne") {
    return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">{t.panne}</p>;
  }
  if (etat === "ok" && !modifier) return <div>{lienModifier}</div>;

  async function envoyer(corps: Record<string, unknown>, succes: string) {
    setEnCours(true);
    try {
      const r = await fetch("/api/health/aptitude", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.ok) { toast.error(t.erreur); return; }
      // Le profil peut imposer l'attente (« Antécédent cardiaque », « Hypertension » : lib/health/aptitude) :
      // l'écran dit ce que la route répond, pas ce qu'il a envoyé.
      if (Array.isArray(corps.oui) && j.attente === true) succes = t.okAttente;
      toast.success(j.replanifie === true ? succes : `${t.ok} ${t.recalcul}`);
      // Le formulaire se referme : resté ouvert, il montrait encore les cases d'avant l'enregistrement (@Maestro).
      setModifier(false);
      router.refresh();
    } catch {
      toast.error(t.erreur);
    } finally {
      setEnCours(false);
    }
  }

  if (etat === "attente" && !modifier) {
    return (
      <section role="status" className="rounded-2xl border border-red-200 bg-red-50/60 p-4">
        <div className="flex items-start gap-2.5">
          <HeartPulse className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-700" aria-hidden />
          <div>
            <h2 className="text-[15px] font-semibold text-zinc-900">{t.attenteTitre}</h2>
            <p className="mt-1 text-[13px] leading-snug text-zinc-700">{t.attente}</p>
            {/* L'attente vient du profil (cardiaque, hypertension) : le dire ICI, pas seulement après « Modifier ». */}
            {lie && <p className="mt-2 text-[12.5px] font-medium leading-snug text-zinc-800">{t.lieAttente}</p>}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" disabled={enCours} onClick={() => envoyer({ avisMedecin: true }, t.okAvis)}
            className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            {enCours && <Loader2 className="h-4 w-4 animate-spin" />}{t.avisBouton}
          </button>
          <p className="text-[11.5px] text-zinc-500">{t.avisAide}</p>
        </div>
        <div className="mt-2">{lienModifier}</div>
      </section>
    );
  }

  // « Modifier mes réponses » : rien à enregistrer tant que rien n'a changé (réenregistrer annule l'avis du médecin).
  const change = cases.aucune !== depart.aucune || cases.coche.length !== depart.coche.length || cases.coche.some((q) => !depart.coche.includes(q));
  const repondu = reponduAptitude(cases) && (!modifier || change);
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4">
      <div className="flex items-start gap-2.5">
        <HeartPulse className="mt-0.5 h-5 w-5 flex-shrink-0 text-emerald-700" aria-hidden />
        <div>
          <h2 className="text-[15px] font-semibold text-zinc-900">{t.titre}</h2>
          {etat === "renouveler" && <p className="mt-0.5 text-[12.5px] font-medium text-amber-800">{t.renouveler}</p>}
          <p className="mt-0.5 text-[12.5px] text-zinc-600">{t.aide}</p>
        </div>
      </div>
      <div className="mt-3 space-y-1.5">
        {QUESTIONS_APTITUDE.map((q) => (
          <label key={q} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1 text-[13px] text-zinc-800 hover:bg-zinc-50">
            <input type="checkbox" checked={cases.coche.includes(q)} className="mt-0.5 h-4 w-4 rounded border-zinc-300"
              onChange={() => setCases((e) => clicAptitude(e, q))} />
            {t.questions[q]}
          </label>
        ))}
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-1 py-1 text-[13px] font-medium text-zinc-800 hover:bg-zinc-50">
          <input type="checkbox" checked={cases.aucune} className="mt-0.5 h-4 w-4 rounded border-zinc-300"
            onChange={() => setCases((e) => clicAptitude(e, "aucune"))} />
          {t.aucune}
        </label>
      </div>
      {lie && <p className="mt-2 text-[12.5px] font-medium text-zinc-800">{t.lieSante}</p>}
      <p className={`mt-2 text-[12.5px] ${cases.coche.length > 0 ? "font-medium text-red-800" : "text-zinc-500"}`}>{t.urgence}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" disabled={!repondu || enCours} onClick={() => envoyer({ oui: cases.coche }, cases.coche.length ? t.okAttente : t.ok)}
          className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {enCours && <Loader2 className="h-4 w-4 animate-spin" />}{t.envoyer}
        </button>
        {/* Ouvert par « Modifier mes réponses » : toujours une sortie, même quand rien n'est à enregistrer (@Maestro). */}
        {modifier && (
          <button type="button" disabled={enCours} onClick={() => { setCases(depart); setModifier(false); }}
            className="rounded-xl px-3 py-2 text-sm font-medium text-zinc-700 underline-offset-2 hover:underline disabled:opacity-40">
            {t.annuler}
          </button>
        )}
      </div>
    </section>
  );
}
