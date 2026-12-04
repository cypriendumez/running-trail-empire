"use client";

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
  /** Le formulaire d'inscription, plus dense, en petit texte. */
  compact?: boolean;
}) {
  const S = (AUTH[lang] ?? AUTH.fr).signup;
  const texte = compact ? "text-xs text-zinc-500" : "text-sm text-zinc-700";
  const lien = compact ? "text-emerald-600 hover:underline" : "text-emerald-700 hover:underline";
  const case_ = "mt-0.5 h-4 w-4 shrink-0 rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500";
  const signale = (coche: boolean) => (manquant && !coche ? "ring-2 ring-amber-400 ring-offset-4" : "");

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
      <label htmlFor={idSante} className={`flex items-start gap-2.5 rounded-lg ${texte} ${signale(sante)}`}>
        <input id={idSante} type="checkbox" required checked={sante} onChange={(e) => onSante(e.target.checked)} className={case_} />
        <span>
          {S.consentSante}
          <span className="mt-1 block text-zinc-500">{S.consentRetrait.replace("{email}", EDITEUR.email)}</span>
        </span>
      </label>
    </div>
  );
}
