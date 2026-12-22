"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/LanguageProvider";
import { Turnstile, CLE_TURNSTILE, jetonPourEnvoi, exigerCaptchaAppli, type TurnstileRef } from "@/components/auth/Turnstile";
import { AUTH } from "@/components/auth/authI18n";
import { HELLOASSO_TEXTES, type LangHelloAsso } from "./helloassoI18n";
import { LogoHelloAsso } from "./InscriptionHelloAsso";

/**
 * « Vos inscriptions sont sur HelloAsso ? » (30/11/2026) — section facultative de /courses/ajouter.
 * L'association colle ses clés d'API ; le SERVEUR les vérifie en direct chez HelloAsso avant de les
 * enregistrer (chiffrées). Le secret ne revient jamais vers le navigateur : on vide le champ après envoi.
 */
const VIDE = { organisation: "", clientId: "", clientSecret: "", contactEmail: "", site_web: "" };

export function FormulaireHelloAsso() {
  const { lang } = useT();
  const t = HELLOASSO_TEXTES[lang as LangHelloAsso] ?? HELLOASSO_TEXTES.fr;
  const C = (AUTH[lang as keyof typeof AUTH] ?? AUTH.fr).captcha;
  const [f, setF] = useState(VIDE);
  const [autorisation, setAutorisation] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [reussi, setReussi] = useState(false);
  const widget = useRef<TurnstileRef>(null);
  const uid = useId();
  const maj = (k: keyof typeof VIDE) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function envoyer(e: React.FormEvent) {
    e.preventDefault();
    if (envoi) return;
    if (!autorisation) { toast.error(t.erreurs.autorisation); return; }
    setEnvoi(true);
    try {
      const jeton = CLE_TURNSTILE ? await jetonPourEnvoi(widget, captcha, C) : null;
      if (CLE_TURNSTILE && !jeton) return;
      const rep = await fetch("/api/courses/helloasso", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, autorisation: true, langue: lang, captcha: jeton }),
      }).catch(() => null);
      widget.current?.reinitialiser();
      setCaptcha(null);
      // Le secret ne reste pas dans la page, réussite ou non.
      setF((x) => ({ ...x, clientSecret: "" }));
      const j = (await rep?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (rep?.ok && j?.ok) { setReussi(true); setF(VIDE); setAutorisation(false); return; }
      if (j?.error === "captcha_refuse") exigerCaptchaAppli();
      toast.error(t.erreurs[j?.error ?? ""] ?? t.erreurs.defaut, { duration: 9000 });
    } finally {
      setEnvoi(false);
    }
  }

  const champ = "mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-emerald-600 focus:outline-none";
  const label = "block text-sm font-medium text-zinc-800";
  const aide = "mt-1 text-xs text-zinc-500";

  return (
    <details className="rounded-2xl border border-zinc-200 bg-white p-5 [&::-webkit-details-marker]:hidden">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 text-base font-semibold text-zinc-900 [&::-webkit-details-marker]:hidden">
        <LogoHelloAsso hauteur={18} />
        <span>{t.titre}</span>
      </summary>
      {reussi ? (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950" role="status">
          <p className="font-semibold">{t.succesTitre}</p>
          <p className="mt-1 text-sm leading-relaxed">{t.succesTexte}</p>
        </div>
      ) : (
        <form onSubmit={envoyer} className="mt-4 space-y-4" noValidate>
          <p className="text-sm leading-relaxed text-zinc-700">{t.intro}</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-zinc-700">
            {t.ouTrouver.map((etape) => <li key={etape}>{etape}</li>)}
          </ol>
          <label htmlFor={`${uid}-organisation`} className={label}>{t.organisation}
            <input className={champ} value={f.organisation} id={`${uid}-organisation`} onChange={maj("organisation")} required maxLength={200} autoComplete="off" />
            <span className={aide}>{t.organisationAide}</span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label htmlFor={`${uid}-clientId`} className={label}>{t.clientId}
              <input className={champ} value={f.clientId} id={`${uid}-clientId`} onChange={maj("clientId")} required maxLength={200} autoComplete="off" spellCheck={false} />
            </label>
            <label htmlFor={`${uid}-clientSecret`} className={label}>{t.clientSecret}
              <input className={champ} type="password" value={f.clientSecret} id={`${uid}-clientSecret`} onChange={maj("clientSecret")} required maxLength={300} autoComplete="off" spellCheck={false} />
            </label>
          </div>
          <p className={aide}>{t.secretAide}</p>
          <label htmlFor={`${uid}-contactEmail`} className={label}>{t.contactEmail}
            <input className={champ} type="email" value={f.contactEmail} id={`${uid}-contactEmail`} onChange={maj("contactEmail")} required maxLength={200} autoComplete="email" />
          </label>
          {/* Champ piège : invisible et hors du parcours clavier. */}
          <label htmlFor={`${uid}-site_web`} className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">{t.piege}
            <input tabIndex={-1} autoComplete="off" value={f.site_web} id={`${uid}-site_web`} onChange={maj("site_web")} />
          </label>
          <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <label htmlFor={`${uid}-autorisation`} className="flex items-start gap-3 text-sm leading-relaxed text-zinc-800">
              <input id={`${uid}-autorisation`} type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={autorisation} onChange={(e) => setAutorisation(e.target.checked)} required />
              <span>{t.autorisation}</span>
            </label>
            <p className="text-xs leading-relaxed text-zinc-500">{t.donnees}</p>
          </div>
          {CLE_TURNSTILE ? <Turnstile ref={widget} onJeton={setCaptcha} langue={lang} /> : null}
          <button type="submit" disabled={envoi} className="w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">
            {envoi ? t.envoi : t.envoyer}
          </button>
        </form>
      )}
    </details>
  );
}
