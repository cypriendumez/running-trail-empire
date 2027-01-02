"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/LanguageProvider";
import { Turnstile, CLE_TURNSTILE, jetonPourEnvoi, exigerCaptchaAppli, type TurnstileRef } from "@/components/auth/Turnstile";
import { AUTH } from "@/components/auth/authI18n";
import { AJOUT, type LangAjout } from "./ajoutCourseI18n";
import { EDITEUR } from "@/lib/brand/editeur";

/**
 * Formulaire « Ajouter ma course » (30/11/2026). Tout est revalidé côté serveur (`lireProposition`) :
 * les contrôles d'ici ne servent qu'au confort. Rien n'est publié à l'envoi : la course attend la
 * validation de l'éditeur dans /admin.
 */
const VIDE = {
  nom: "", date: "", discipline: "", ville: "", codePostal: "", distances: "", denivele: "",
  siteOfficiel: "", inscriptionUrl: "", organisateur: "", contactNom: "", contactEmail: "", contactTel: "",
  message: "", site_web: "",
};

/**
 * L'ADRESSE DE SECOURS (02/01/2027). Un organisateur a quitté le formulaire 32 s après l'apparition de la
 * case de Cloudflare, sans savoir si sa course était partie ; il a fallu qu'il trouve seul notre adresse.
 * L'envoi attend la case jusqu'à 90 s : l'adresse se montre donc dès que l'envoi traîne, sans attendre l'échec.
 */
const DELAI_SECOURS_MS = 8_000;
/** Les échecs que l'organisateur ne peut pas corriger lui-même. Un champ mal rempli, lui, a son propre message. */
const ECHECS_SANS_ISSUE = new Set(["captcha_refuse", "trop_de_demandes", "indisponible"]);

export function FormulaireAjoutCourse() {
  const { lang } = useT();
  const t = AJOUT[(lang as LangAjout)] ?? AJOUT.fr;
  const C = (AUTH[lang as keyof typeof AUTH] ?? AUTH.fr).captcha;
  const [f, setF] = useState(VIDE);
  const [autorisation, setAutorisation] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [envoye, setEnvoye] = useState(false);
  const [secours, setSecours] = useState(false);
  const widget = useRef<TurnstileRef>(null);
  /** Identifiants uniques : chaque libellé est relié à son champ (lecteurs d'écran, tests/accessibilite). */
  const uid = useId();
  const maj = (k: keyof typeof VIDE) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function envoyer(e: React.FormEvent) {
    e.preventDefault();
    if (envoi) return;
    if (!autorisation) { toast.error(t.erreurs.autorisation); return; }
    setEnvoi(true);
    const lent = setTimeout(() => setSecours(true), DELAI_SECOURS_MS);
    try {
      const jeton = CLE_TURNSTILE ? await jetonPourEnvoi(widget, captcha, C) : null;
      if (CLE_TURNSTILE && !jeton) { setSecours(true); return; }
      const rep = await fetch("/api/courses/proposer", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, autorisation: true, langue: lang, captcha: jeton }),
      }).catch(() => null);
      widget.current?.reinitialiser();
      setCaptcha(null);
      const j = (await rep?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (rep?.ok && j?.ok) { setEnvoye(true); setSecours(false); setF(VIDE); setAutorisation(false); return; }
      if (j?.error === "captcha_refuse") exigerCaptchaAppli();
      // Ni réponse ni code connu (réseau coupé, panne) : sans issue non plus. Un champ à corriger EFFACE
      // l'adresse montrée par un essai précédent ou par l'attente : là, l'organisateur sait quoi faire.
      setSecours(!j?.error || ECHECS_SANS_ISSUE.has(j.error) || !t.erreurs[j.error]);
      toast.error(t.erreurs[j?.error ?? ""] ?? t.erreurs.defaut, { duration: 8000 });
    } finally {
      clearTimeout(lent);
      setEnvoi(false);
    }
  }

  if (envoye) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-950" role="status">
        <h2 className="text-lg font-semibold">{t.succesTitre}</h2>
        <p className="mt-2 text-sm leading-relaxed">{t.succesTexte}</p>
        <button type="button" onClick={() => setEnvoye(false)} className="mt-4 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">
          {t.autre}
        </button>
      </div>
    );
  }

  const champ = "mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-emerald-600 focus:outline-none";
  const label = "block text-sm font-medium text-zinc-800";
  const aide = "mt-1 text-xs text-zinc-500";
  const section = "space-y-4 rounded-2xl border border-zinc-200 bg-white p-5";
  const titreSection = "text-base font-semibold text-zinc-900";
  const opt = <span className="font-normal text-zinc-500"> ({t.facultatif})</span>;

  return (
    <form onSubmit={envoyer} className="space-y-5" noValidate>
      <fieldset className={section}>
        <legend className={titreSection}>{t.sCourse}</legend>
        <label htmlFor={`${uid}-nom`} className={label}>{t.nom}
          <input className={champ} value={f.nom} id={`${uid}-nom`} onChange={maj("nom")} required maxLength={120} autoComplete="off" />
          <span className={aide}>{t.nomAide}</span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label htmlFor={`${uid}-date`} className={label}>{t.date}
            <input className={champ} type="date" value={f.date} id={`${uid}-date`} onChange={maj("date")} required />
          </label>
          <label htmlFor={`${uid}-discipline`} className={label}>{t.discipline}
            <select className={champ} value={f.discipline} id={`${uid}-discipline`} onChange={maj("discipline")} required>
              <option value="">—</option>
              <option value="route">{t.route}</option>
              <option value="trail">{t.trail}</option>
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset className={section}>
        <legend className={titreSection}>{t.sLieu}</legend>
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <label htmlFor={`${uid}-ville`} className={label}>{t.ville}
            <input className={champ} value={f.ville} id={`${uid}-ville`} onChange={maj("ville")} required maxLength={80} autoComplete="address-level2" />
          </label>
          <label htmlFor={`${uid}-codePostal`} className={label}>{t.codePostal}
            <input className={champ} value={f.codePostal} id={`${uid}-codePostal`} onChange={maj("codePostal")} required inputMode="numeric" pattern="\d{5}" maxLength={5} autoComplete="postal-code" />
          </label>
        </div>
      </fieldset>

      <fieldset className={section}>
        <legend className={titreSection}>{t.sDistances}</legend>
        <label htmlFor={`${uid}-distances`} className={label}>{t.distances}
          <input className={champ} value={f.distances} id={`${uid}-distances`} onChange={maj("distances")} required maxLength={60} inputMode="decimal" />
          <span className={aide}>{t.distancesAide}</span>
        </label>
        <label htmlFor={`${uid}-denivele`} className={label}>{t.denivele}{opt}
          <input className={champ} value={f.denivele} id={`${uid}-denivele`} onChange={maj("denivele")} inputMode="numeric" maxLength={6} />
          <span className={aide}>{t.deniveleAide}</span>
        </label>
      </fieldset>

      <fieldset className={section}>
        <legend className={titreSection}>{t.sLiens}</legend>
        <label htmlFor={`${uid}-siteOfficiel`} className={label}>{t.site}
          <input className={champ} type="url" value={f.siteOfficiel} id={`${uid}-siteOfficiel`} onChange={maj("siteOfficiel")} required maxLength={300} placeholder="https://" />
          <span className={aide}>{t.siteAide}</span>
        </label>
        <label htmlFor={`${uid}-inscriptionUrl`} className={label}>{t.inscription}{opt}
          <input className={champ} type="url" value={f.inscriptionUrl} id={`${uid}-inscriptionUrl`} onChange={maj("inscriptionUrl")} maxLength={300} placeholder="https://" />
          <span className={aide}>{t.inscriptionAide}</span>
        </label>
      </fieldset>

      <fieldset className={section}>
        <legend className={titreSection}>{t.sVous}</legend>
        <label htmlFor={`${uid}-organisateur`} className={label}>{t.organisateur}
          <input className={champ} value={f.organisateur} id={`${uid}-organisateur`} onChange={maj("organisateur")} required maxLength={120} autoComplete="organization" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label htmlFor={`${uid}-contactNom`} className={label}>{t.contactNom}
            <input className={champ} value={f.contactNom} id={`${uid}-contactNom`} onChange={maj("contactNom")} required maxLength={80} autoComplete="name" />
          </label>
          <label htmlFor={`${uid}-contactEmail`} className={label}>{t.contactEmail}
            <input className={champ} type="email" value={f.contactEmail} id={`${uid}-contactEmail`} onChange={maj("contactEmail")} required maxLength={200} autoComplete="email" />
          </label>
        </div>
        <label htmlFor={`${uid}-contactTel`} className={label}>{t.contactTel}{opt}
          <input className={champ} type="tel" value={f.contactTel} id={`${uid}-contactTel`} onChange={maj("contactTel")} maxLength={30} autoComplete="tel" />
        </label>
        <label htmlFor={`${uid}-message`} className={label}>{t.message}{opt}
          <textarea className={`${champ} min-h-24`} value={f.message} id={`${uid}-message`} onChange={maj("message")} maxLength={1500} />
          <span className={aide}>{t.messageAide}</span>
        </label>
        {/* Champ piège : invisible et hors du parcours clavier ; un humain ne le remplit jamais. */}
        <label htmlFor={`${uid}-site_web`} className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">{t.piege}
          <input tabIndex={-1} autoComplete="off" value={f.site_web} id={`${uid}-site_web`} onChange={maj("site_web")} />
        </label>
      </fieldset>

      <div className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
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

      {/* Conteneur toujours présent : un lecteur d'écran n'annonce pas une zone créée avec son texte.
          SOUS le bouton : la consigne de la case dit « juste au-dessus du bouton », rien ne s'y intercale. */}
      <div role="status" className={secours ? undefined : "!mt-0"}>{secours ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
          {t.secours}{" "}
          <a href={`mailto:${EDITEUR.email}?subject=${encodeURIComponent(t.secoursObjet)}`} className="font-semibold underline">{EDITEUR.email}</a>
        </p>
      ) : null}</div>
    </form>
  );
}
