"use client";

import { useState } from "react";
import Link from "next/link";
import type { Lang } from "@/lib/i18n/translations";
import { AUTH } from "@/components/auth/authI18n";
import { EDITEUR } from "@/lib/brand/editeur";

/**
 * LES DEUX CASES D'ACCORD — À L'INSCRIPTION ET SUR `/consentement`, LES MÊMES.
 *
 * ⚠️ AUDIT RGPD DU 30/11/2026 (B2) : une seule case valait acceptation des CGU, de la
 * politique ET du traitement des données de santé. Le consentement santé doit être DISTINCT
 * des conditions générales (RGPD art. 7(2)), explicite (art. 9(2)(a)) et éclairé (art.
 * 4(11)) : il a donc sa propre case, qui dit ce qui est traité, que certaines données
 * partent chez Google (Gemini) et comment retirer l'accord. Aucune n'est pré-cochée : les
 * états viennent du parent, à `false` au départ.
 *
 * `idCgu` / `idSante` : les identifiants des cases, pour que le parent puisse y ramener le
 * curseur (« Continuer avec Google » sans les deux cases cochées).
 *
 * ⚠️ `compact` (LE FORMULAIRE D'INSCRIPTION) : UNE PHRASE, LE DÉTAIL DESSOUS (23/12/2026). La case
 * santé y faisait six lignes en petit gris, le texte le plus dur à lire de la page. Elle dit
 * désormais l'essentiel en une phrase (données de santé, tracés GPS, pour coacher), et « Voir le
 * détail » déplie le texte complet, MOT POUR MOT (`consentSante`, `consentRetrait`). Ce texte
 * reste la description de la case (`aria-describedby`) : un lecteur d'écran l'annonce même
 * replié. L'écran `/consentement`, lui, montre toujours tout d'emblée.
 */
export function CasesAccord({
  lang, idCgu, idSante, cgu, sante, onCgu, onSante, manquant = false, compact = false,
}: {
  lang: Lang;
  idCgu: string;
  idSante: string;
  cgu: boolean;
  sante: boolean;
  onCgu: (v: boolean) => void;
  onSante: (v: boolean) => void;
  /** Vrai quand on a tenté d'avancer sans une des cases : celle qui manque est entourée. */
  manquant?: boolean;
  /** Le formulaire d'inscription : la case santé en une phrase, son texte complet replié dessous. */
  compact?: boolean;
}) {
  const S = (AUTH[lang] ?? AUTH.fr).signup;
  const [detail, setDetail] = useState(false);
  const texte = "text-sm leading-relaxed text-zinc-700";
  const lien = "text-emerald-700 hover:underline";
  const case_ = "mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500";
  const signale = (coche: boolean) => (manquant && !coche ? "ring-2 ring-amber-400 ring-offset-4" : "");
  const idDetail = `${idSante}-detail`;
  /** Le texte complet de l'accord santé : ce qui est traité, puis comment retirer l'accord. */
  const complet = (
    <>
      {S.consentSante}
      <span className="mt-1 block text-zinc-500">{S.consentRetrait.replace("{email}", EDITEUR.email)}</span>
    </>
  );

  return (
    <div className="space-y-3">
      <label htmlFor={idCgu} className={`flex items-start gap-2.5 rounded-lg ${texte} ${signale(cgu)}`}>
        <input id={idCgu} type="checkbox" required checked={cgu} onChange={(e) => onCgu(e.target.checked)} className={case_} />
        <span>
          {S.consentPre}
          <Link href="/terms" className={lien}>{S.cgu}</Link>
          {S.consentMid}
          <Link href="/confidentialite" className={lien}>{S.privacy}</Link>
          {S.consentPost}
        </span>
      </label>
      <div className={`rounded-lg ${signale(sante)}`}>
        <label htmlFor={idSante} className={`flex items-start gap-2.5 ${texte}`}>
          <input id={idSante} type="checkbox" required checked={sante} onChange={(e) => onSante(e.target.checked)} aria-describedby={compact ? idDetail : undefined} className={case_} />
          <span>{compact ? S.consentSanteCourt : complet}</span>
        </label>
        {compact && (
          <div className="pl-[26px]">
            <button type="button" aria-expanded={detail} aria-controls={idDetail} onClick={() => setDetail((v) => !v)}
              className="mt-1 text-sm font-medium text-emerald-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded">
              {detail ? S.consentMasquer : S.consentDetail}
            </button>
            <div id={idDetail} hidden={!detail} className="mt-1.5 text-xs leading-relaxed text-zinc-600">{complet}</div>
          </div>
        )}
      </div>
    </div>
  );
}
