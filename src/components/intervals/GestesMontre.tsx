"use client";

import { Check, ExternalLink } from "lucide-react";
import { QrSvg } from "@/components/ui/QrSvg";
import { APP_STORE_COMPANION, type Marque } from "@/app/onboarding/marquesMontre";
import { adresseConnexions } from "@/lib/watch/liaison";

type Tr = (k: string, v?: Record<string, string | number>) => string;

/**
 * LES GESTES D'UNE MARQUE POUR RELIER SA MONTRE À intervals.icu (sortis d'EtapeMontre le
 * 22/12/2026). Ils se font désormais APRÈS l'autorisation de Pacevo, sur la page Sync Montre
 * (`CarteRelierMontre`) : l'écran d'autorisation d'intervals.icu sait déjà connecter la personne
 * ou créer son compte, l'étape « crée ton compte » n'avait donc plus de raison d'être.
 */
export function GestesMontre({ tr, m, onPartir, onFait, sansEnvoi }: {
  tr: Tr;
  m: Marque;
  /** La personne part vers la page Connexions : son retour relancera l'import. */
  onPartir: () => void;
  onFait: () => void;
  /** Compte gratuit : rien ne part sur la montre. La phrase qui le dit remplace la case d'envoi. */
  sansEnvoi?: string;
}) {
  const lien = "inline-flex items-center gap-1.5";

  // Garmin, COROS, Suunto, Polar, autres : la page Connexions d'intervals.icu.
  if (m.chemin === "connexion") return (
    <div className="space-y-4">
      <ol className="max-w-prose list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-700 marker:text-zinc-400">
        <li>{m.nom ? tr("mLienOuvre", { m: m.nom }) : tr("mLienOuvreAutre")}</li>
        <li>{m.nom ? tr("mCompteMarque", { m: m.nom }) : tr("mCompteAutre")}</li>
        <li>
          {m.nom ? tr("mCoche", { m: m.nom }) : tr("mCocheAutre")}
          <ul className="mt-1.5 space-y-1.5">
            {/* La case « envoyer les entraînements planifiés » porte le PLAN jusqu'au
                poignet ; Polar n'en a pas (son API refuse les séances). */}
            {[tr("w1Perm1"), tr("w1Perm2"), ...(m.recoit && !sansEnvoi ? [tr("w1Perm4")] : []), tr("w1Perm3")].map((p) => (
              <li key={p} className="flex items-start gap-2 text-zinc-700">
                <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{p}
              </li>
            ))}
          </ul>
        </li>
      </ol>
      {m.recoit && sansEnvoi && <p className="max-w-prose text-sm leading-relaxed text-zinc-600">{sansEnvoi}</p>}
      {!m.recoit && (
        <p className="max-w-prose rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm leading-relaxed text-zinc-800">{tr("mPolar")}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <a href={adresseConnexions(m.id)} target="_blank" rel="noopener noreferrer" onClick={onPartir} className={`btn-brand ${lien}`}>
          {tr("w1Open")} <ExternalLink aria-hidden="true" className="h-4 w-4" />
        </a>
        <button type="button" onClick={onFait} className="btn-secondary">{tr("w1Done")}</button>
      </div>
    </div>
  );

  // Apple Watch : AUCUNE carte chez intervals.icu. L'app iPhone tierce « Intervals.icu
  // Companion » (McEwen Labs) fait le pont dans les deux sens. Réglages relevés sur le fil de
  // son auteur (forum intervals.icu, sujet 124208).
  if (m.chemin === "companion") return (
    <div className="space-y-4">
      <p className="max-w-prose text-sm leading-relaxed text-zinc-600">{sansEnvoi ? tr("mAppleIntroSans") : tr("mAppleIntro")}</p>
      {sansEnvoi && <p className="max-w-prose text-sm leading-relaxed text-zinc-600">{sansEnvoi}</p>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <a href={APP_STORE_COMPANION} target="_blank" rel="noopener noreferrer" className={`btn-brand ${lien}`}>
          {tr("mAppleStore")} <ExternalLink aria-hidden="true" className="h-4 w-4" />
        </a>
        {/* Sur un téléphone, le bouton suffit ; sur ordinateur, on scanne. */}
        <div className="hidden items-center gap-3 sm:flex">
          <QrSvg texte={APP_STORE_COMPANION} label={tr("mAppleQrLabel")}
            className="h-28 w-28 shrink-0 rounded-lg border border-zinc-200 bg-white p-2" />
          <p className="max-w-[13rem] text-sm leading-relaxed text-zinc-500">{tr("mAppleQr")}</p>
        </div>
      </div>
      <div>
        <p className="text-sm font-medium text-zinc-800">{tr("mAppleDans")}</p>
        <ol className="mt-2 max-w-prose list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-700 marker:text-zinc-400">
          <li>{tr("mApple1")}</li>
          <li>{tr("mApple2")}</li>
          {!sansEnvoi && <li>{tr("mApple3")}</li>}
        </ol>
        <p className="mt-3 max-w-prose text-sm leading-relaxed text-zinc-500">{tr("mApple4")}</p>
      </div>
      {/* ⚠️ L'ENVOI NE SE FAIT PAS TOUT SEUL (Cyprien, 12/10/2026 : « est-ce que tu lui
          expliques bien ça ? »). Apple ne laisse lire Santé que sur un iPhone déverrouillé
          (auteur de l'app, forum 124208, 06/07/2026) : la séance part quand l'app tourne. Une
          automatisation Raccourcis ouvre l'app à la fin de chaque séance. */}
      <div className="max-w-prose rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5">
        <p className="text-sm font-semibold text-emerald-950">{tr("mAppleEnvoiTitre")}</p>
        <p className="mt-1 text-sm leading-relaxed text-emerald-950/80">{tr("mAppleEnvoiTxt")}</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-emerald-950/90 marker:text-emerald-700">
          <li>{tr("mAuto1")}</li>
          <li>{tr("mAuto2")}</li>
          <li>{tr("mAuto3")}</li>
          <li>{tr("mAuto4")}</li>
        </ol>
      </div>
      <button type="button" onClick={onFait} className="btn-secondary">{tr("w1Done")}</button>
    </div>
  );

  return null;
}
