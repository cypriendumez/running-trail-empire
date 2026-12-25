"use client";

import { useCallback, useEffect, useRef, useState , useId} from "react";
import { Turnstile, CLE_TURNSTILE, jetonPourEnvoi, messageCaptcha, exigerCaptchaAppli, type TurnstileRef } from "@/components/auth/Turnstile";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Mail, Eye, EyeOff } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Logo } from "@/components/brand/Logo";
import { Wordmark } from "@/components/brand/Wordmark";
import { useT } from "@/lib/i18n/LanguageProvider";
import { AUTH } from "@/components/auth/authI18n";
import { BoutonsOAuth } from "@/components/auth/BoutonsOAuth";
import { AideCompte, type Situation } from "@/components/auth/AideCompte";
import type { Methode } from "@/lib/auth/statut";
import { memoriserEmail, reprendreEmail } from "@/lib/auth/emailMemorise";
import { COOKIE_ACCORD, VERSION_CONSENTEMENT } from "@/lib/auth/consentement";
import { CasesAccord } from "@/components/auth/CasesAccord";
import { FenetreAccord } from "@/components/auth/FenetreAccord";
import { messagerieDe } from "@/lib/auth/messagerie";
import type { Fournisseur } from "@/lib/auth/fournisseurs";
import { JOURS_ESSAI } from "@/lib/billing/access";
import { ReglesMotDePasse, messageRefusMotDePasse } from "@/components/auth/ReglesMotDePasse";
import { verifierRegles, MDP_MIN } from "@/lib/auth/reglesMotDePasse";
import { REFUS_GROSSIERETE } from "@/lib/social/moderationI18n";
import type { Lang } from "@/lib/i18n/translations";

export default function SignupPage() {
  /**
   * ⚠️ CHAQUE CHAMP EST RELIÉ À SON LIBELLÉ, ET CE N'EST PAS COSMÉTIQUE.
   *
   * Constaté sur la production le 04/09/2026 : les libellés visibles (« Prénom & Nom »,
   * « Email », « Mot de passe ») n'étaient reliés à AUCUN champ. Le nom accessible
   * retombait donc sur le `placeholder` : un lecteur d'écran annonçait « Marie Dupont »
   * au lieu de « Prénom & Nom ». Quelqu'un qui n'y voit pas ne pouvait pas savoir quoi
   * taper — sur le formulaire d'inscription, la toute première interaction avec le
   * produit. Et pour tout le monde, cliquer le libellé ne plaçait pas le curseur.
   *
   * `useId()` plutôt qu'un identifiant écrit à la main : deux formulaires rendus sur la
   * même page ne peuvent pas entrer en collision.
   */
  const cid = useId();
  const { lang, t } = useT();
  const L = (AUTH[lang] ?? AUTH.fr).signup;
  const M = (AUTH[lang] ?? AUTH.fr).mdp;
  const C = (AUTH[lang] ?? AUTH.fr).captcha;
  // CAPTCHA (en sommeil sans clé) : vérifié par NOTRE route, que GoTrue dispense (clé d'administration).
  const [captcha, setCaptcha] = useState<string | null>(null);
  const widget = useRef<TurnstileRef>(null);
  const [step, setStep] = useState<"account" | "verify">("account");
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ fullName: "", email: "", password: "" });
  // Ce que la route a accepté pendant cette visite (voir `dejaEnvoye`).
  const envoye = useRef<{ email: string; password: string; fullName: string } | null>(null);
  const adresseSaisie = () => form.email.trim().toLowerCase();
  /** Le formulaire est-il, à l'identique, celui que la route vient d'accepter ? */
  const dejaEnvoye = () => envoye.current !== null && envoye.current.email === adresseSaisie()
    && envoye.current.password === form.password && envoye.current.fullName === form.fullName;
  // Un seul champ, qu'on peut relire : la confirmation à retaper à l'aveugle est retirée (22/12/2026).
  const [mdpVisible, setMdpVisible] = useState(false);
  // Domaine sans serveur de courrier, renvoyé par la route : le message reste SOUS le
  // champ (un toast disparaît avant qu'on ait relu son adresse), avec la correction en
  // un clic quand la faute de frappe est évidente.
  const [domaineMort, setDomaineMort] = useState<{ domaine: string; suggestion: string | null; douteux: boolean } | null>(null);
  // L'adresse a DÉJÀ un compte : on le dit sous le champ, avec le bon geste (Google, se
  // connecter…), au lieu d'un « vérifiez votre email » qui n'arriverait jamais — vécu le
  // 11/10/2026. Voir `lib/auth/statut`.
  const [aide, setAide] = useState<Situation | null>(null);
  // Les DEUX cases d'accord (CGU et politique ; données de santé, à part : RGPD art. 7(2) et
  // 9(2)(a)) valent pour Google AUSSI : ici, « Continuer avec Google » crée un compte, et le
  // consentement aux données de santé doit être explicite. Jamais pré-cochées.
  const [accordCgu, setAccordCgu] = useState(false);
  const [accordSante, setAccordSante] = useState(false);
  const accord = accordCgu && accordSante;
  const [accordManquant, setAccordManquant] = useState(false);
  // « Continuer avec Google » sans les deux cases : la fenêtre « Avant de continuer » les
  // apporte (voir `FenetreAccord`). Vaut le fournisseur cliqué tant qu'elle est ouverte.
  const [fenetre, setFenetre] = useState<Fournisseur | null>(null);
  const fermerFenetre = useCallback(() => { setFenetre(null); setAccordManquant(false); }, []);
  const A = (AUTH[lang] ?? AUTH.fr).aide;
  const Lc = (AUTH[lang] ?? AUTH.fr).login;

  // L'adresse tapée sur la connexion suit la personne ici.
  useEffect(() => {
    const e = reprendreEmail();
    if (e) setForm((p) => ({ ...p, email: e }));
  }, []);

  function update(field: string, value: string) {
    setForm((p) => ({ ...p, [field]: value }));
    if (field === "email") { setDomaineMort(null); setAide(null); }
  }

  // ⚠️ PLUS DE QUESTION « CETTE ADRESSE A-T-ELLE UN COMPTE ? » À LA SORTIE DU CHAMP (audit App Store
  // et RGPD, 17/12/2026) : n'importe qui tapait une adresse et apprenait, sans mot de passe ni
  // CAPTCHA, si elle avait un compte Pacevo (énumération des comptes). L'aide « compte existant »
  // arrive désormais APRÈS l'envoi du formulaire (CAPTCHA, mots de passe) : la route d'inscription
  // répond `compte_existant`, plus bas. La connexion, elle, ne demande le statut qu'après un échec.

  /**
   * « Continuer avec Google » crée un compte : les deux cases d'accord sont exigées d'abord.
   * Sans elles, le premier clic ouvre la fenêtre qui les montre ; un clic DANS la fenêtre,
   * toujours sans elles, entoure la case qui manque.
   */
  function accordDonne(fournisseur: Fournisseur): boolean {
    if (accord) {
      // Les deux cases sont cochées : `/auth/callback` l'enregistrera au retour de Google
      // (15 min). La valeur est la version du texte accepté.
      document.cookie = `${COOKIE_ACCORD}=${VERSION_CONSENTEMENT}; Max-Age=900; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
      return true;
    }
    if (!fenetre) { setFenetre(fournisseur); return false; }
    setAccordManquant(true);
    document.getElementById(accordCgu ? `${cid}-fenetre-sante` : `${cid}-fenetre-cgu`)?.focus();
    return false;
  }

  async function handleSubmit(e: React.FormEvent, domaineConfirme = false) {
    e.preventDefault();
    if (verifierRegles(form.password, form.email).length) { toast.error(M.faible); return; }
    // ⚠️ REVENU PAR « CORRIGER L'ADRESSE » SANS RIEN CHANGER (23/12/2026) : on RENVOIE le lien,
    // on ne réinscrit pas. La route traite la réinscription d'une adresse qui attend sa
    // confirmation comme « contestée » : mot de passe remplacé, accord effacé, mot de passe à
    // rechoisir au clic. Juste contre un intrus, mais ici c'est la même personne, dans la même
    // visite, avec le même mot de passe : elle a seulement vérifié que son adresse était bonne.
    if (dejaEnvoye()) { if (await resendConfirmation()) setStep("verify"); return; }
    setLoading(true);
    // Le jeton n'est pas encore là : on l'ATTEND (voir `jetonPourEnvoi`).
    const jeton = CLE_TURNSTILE ? await jetonPourEnvoi(widget, captcha, C) : null;
    if (CLE_TURNSTILE && !jeton) { setLoading(false); return; }
    // ⚠️ ON N'APPELLE PLUS `supabase.auth.signUp()` DIRECTEMENT, et ce n'est pas un
    // détail : cet appel déclenche l'e-mail par DÉFAUT de Supabase — « Confirm your
    // email address », en anglais, expédié par `noreply@mail.app.supabase.io`, sans
    // logo. C'est le premier message qu'une personne reçoit après avoir donné son
    // adresse et son mot de passe, et il ressemble à ce qu'on apprend à ne pas ouvrir.
    //
    // La route crée le compte via `generateLink`, qui N'ENVOIE RIEN, et expédie NOTRE
    // message : logo, nom de l'app, et la langue choisie. Garder les deux ferait
    // arriver DEUX e-mails de confirmation.
    const rep = await fetch("/api/auth/confirmation", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ captcha: jeton, email: form.email, password: form.password, fullName: form.fullName, lang, domaineConfirme, accordCgu, accordSante }),
    }).catch(() => null);
    const j = rep ? await rep.json().catch(() => null) : null;
    setLoading(false);
    // Un jeton ne sert qu'une fois : un second envoi (domaine confirmé, mot de passe corrigé) en demande un neuf.
    widget.current?.reinitialiser();
    // ⚠️ CHAQUE REFUS EST DIT, AVEC SA CAUSE (décision du 11/10/2026) : adresse déjà
    // inscrite, mot de passe trop court, domaine sans courrier, trop d'essais, envoi raté.
    // Avant, « adresse déjà prise » répondait « c'est envoyé » (anti-annuaire) et la
    // personne attendait un e-mail qui ne partait jamais.
    if (j?.error === "compte_existant") {
      setAide({ cas: "compte_existant", methodes: (Array.isArray(j.methodes) ? j.methodes : []) as Methode[] });
      return;
    }
    // « douteux » : le domaine est à une ou deux lettres d'un fournisseur courant (et ces
    // domaines-là EXISTENT, déposés par des squatteurs) — on demande. « sans courrier » :
    // le domaine n'existe pas du tout — on refuse.
    if (j?.error === "domaine_sans_courrier" || j?.error === "domaine_douteux") {
      setDomaineMort({ domaine: String(j.domaine ?? ""), suggestion: j.suggestion ? String(j.suggestion) : null, douteux: j.error === "domaine_douteux" });
      return;
    }
    if (j?.error === "captcha_refuse") exigerCaptchaAppli();
    if (!rep?.ok || !j?.ok) {
      // Mot de passe refusé (règles, ou déjà fuité selon Have I Been Pwned) : la cause exacte.
      toast.error(messageRefusMotDePasse(j?.error, M) ?? (j?.error === "grossierete" ? (REFUS_GROSSIERETE[lang as Lang] ?? REFUS_GROSSIERETE.fr) : j?.error === "captcha_refuse" ? messageCaptcha(C, "refuse") : j?.error === "trop_de_liens" ? A.tropDeLiens : j?.error === "accord_requis" ? A.consentement : rep?.status === 429 ? Lc.errRate : A.envoiImpossible), { duration: 8000 });
      return;
    }
    envoye.current = { email: adresseSaisie(), password: form.password, fullName: form.fullName };
    setStep("verify");
  }

  /**
   * ⚠️ PAR NOTRE ROUTE, PAS `supabase.auth.resend()`. Ce dernier expédie le gabarit
   * « Confirm signup » du tableau de bord Supabase — un texte qu'aucun test ne voit et
   * dont le lien, par défaut, passe par `supabase.co/auth/v1/verify` : le jeton y est
   * consommé, la session repart dans un `#fragment` que notre serveur ne lit pas, et
   * `/auth/confirm` répondait « lien invalide » à une confirmation réussie. Le renvoi
   * doit produire EXACTEMENT le même message que l'inscription : même logo, même langue,
   * même lien `token_hash`. Le mot de passe est encore dans le formulaire ; la route
   * regénère un jeton pour un compte non confirmé (vérifié sur Supabase le 13/09/2026).
   */
  async function resendConfirmation(): Promise<boolean> {
    setLoading(true);
    const rep = await fetch("/api/auth/confirmation", {
      method: "POST", headers: { "Content-Type": "application/json" },
      // `renvoi` : un nouveau lien pour le compte qu'on vient de créer, sans repasser par
      // l'inscription — qui, sur un compte non confirmé, impose de rechoisir le mot de passe
      // à la confirmation (protection contre la pré-inscription, voir la route).
      body: JSON.stringify({ email: form.email, lang, renvoi: true, motDePasseConnu: true }),
    }).catch(() => null);
    const j = rep ? await rep.json().catch(() => null) : null;
    setLoading(false);
    // Déjà confirmée (sur le téléphone, par exemple) : la route répond 409 `compte_existant`.
    // L'écran disait « l'e-mail n'a pas pu partir », ce qui est faux : il n'y a plus rien à envoyer.
    if (j?.error === "compte_existant") { toast.success(L.dejaActif, { duration: 8000 }); return false; }
    // Le compte en attente a disparu entre-temps : le prochain envoi du formulaire doit redevenir
    // une inscription, sinon « déjà envoyé » renverrait sans fin un lien pour un compte qui n'existe plus.
    if (j?.error === "aucun_compte") envoye.current = null;
    if (!rep?.ok) { toast.error(j?.error === "trop_de_liens" ? A.tropDeLiens : rep?.status === 429 ? Lc.errRate : A.envoiImpossible, { duration: 8000 }); return false; }
    // Deux phrases dont une consigne (« ouvre le plus récent ») : 8 s, pas les 4 s par défaut.
    toast.success(L.resent, { duration: 8000 });
    return true;
  }

  if (step === "verify") {
    const [pre, post] = L.verifyText.split("{email}");
    // La messagerie en ligne de cette adresse, si elle est connue (Gmail, Outlook…) : sinon, pas de bouton.
    const boite = messagerieDe(form.email);
    return (
      <AuthShell etapes>
        {/* ÉCRAN REPRIS LE 23/12/2026 (relu sur pacevo.fr avec Cyprien). Le gros bouton vert disait
            « Aller à la connexion » : or il n'y a RIEN à faire ici, tout se passe dans la boîte
            mail, et le lien du message connecte tout seul (`/auth/confirm` mène au questionnaire).
            Se connecter avant d'avoir confirmé échoue. L'action mise en avant est donc d'ouvrir
            sa boîte ; la connexion n'est plus qu'un lien, pour qui a confirmé sur un autre appareil. */}
        <div className="text-center">
          {/* Sur téléphone le panneau de gauche est masqué : sans ce logo, l'écran n'avait plus de marque. */}
          <Link href="/" className="mb-6 inline-flex items-center gap-2.5 lg:hidden">
            <Logo size={40} />
            <Wordmark className="text-xl" />
          </Link>
          <Mail className="mx-auto mb-5 h-10 w-10 text-emerald-600" strokeWidth={1.5} aria-hidden="true" />
          <h1 className="text-2xl font-semibold text-zinc-900 mb-3 text-balance">{L.verifyTitle}</h1>
          <p className="text-zinc-600 mb-8 leading-relaxed">
            {pre}<strong className="text-zinc-900 break-words">{form.email}</strong>{post}
          </p>
          {boite && (
            <a data-hors-appli href={boite.url} target="_blank" rel="noopener noreferrer" className="btn-brand justify-center inline-flex w-full">
              {L.ouvrirBoite.replace("{messagerie}", boite.nom)}
            </a>
          )}
          {/* DANS L'APPLI SEULEMENT (17/12/2026) : le lien du mail s'ouvre dans le navigateur, pas
              dans l'appli. Sans cette phrase, la personne confirmait dans Safari et ne savait pas
              qu'il fallait revenir se connecter ici. `data-seul-appli` : posé par le serveur. */}
          <p data-seul-appli className="-mt-5 mb-8 text-sm text-zinc-600">{L.verifyAppli}</p>
          <Link data-seul-appli href="/login" onClick={() => memoriserEmail(form.email)} className="btn-brand justify-center inline-flex w-full">
            {L.goLogin}
          </Link>
          {/* Une adresse mal tapée mais sur un domaine réel ne se détecte pas avant l'envoi : on ne
              laisse personne bloqué. UN bloc d'aide (il y en avait trois, qui se répétaient) :
              la consigne, puis les deux gestes possibles. */}
          <div className="mt-8 border-t border-zinc-100 pt-6">
            <p className="text-sm text-zinc-600">{L.notArriving}</p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-medium">
              <button type="button" onClick={resendConfirmation} disabled={loading} className="inline-flex items-center gap-2 text-emerald-700 hover:text-emerald-900 disabled:opacity-60">
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {L.resend}
              </button>
              <button type="button" onClick={() => setStep("account")} className="text-emerald-700 hover:text-emerald-900">
                {L.wrongEmail}
              </button>
            </div>
          </div>
          <p data-hors-appli className="mt-6 text-sm text-zinc-600">
            {L.dejaConfirme}{" "}
            <Link href="/login" onClick={() => memoriserEmail(form.email)} className="font-medium text-emerald-700 hover:text-emerald-900">{L.login}</Link>
          </p>
        </div>
      </AuthShell>
    );
  }

  const inputCls = "w-full px-4 py-3 rounded-xl border border-zinc-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent placeholder:text-zinc-400";

  return (
    <AuthShell etapes>
        <div className="text-center mb-10">
          {/* Sur grand écran, le panneau de gauche porte déjà le logo : deux logos côte à côte faisaient doublon. */}
          <Link href="/" className="mb-6 inline-flex items-center gap-2.5 lg:hidden">
            <Logo size={40} />
            <Wordmark className="text-xl" />
          </Link>
          <h1 className="text-2xl font-semibold text-zinc-900">{L.title}</h1>
          {/* La durée vient de JOURS_ESSAI, jamais d'une constante recopiée : la page
              annonçait « 30 jours », la page d'accueil « 7 », les réglages « 14 ». */}
          <p className="text-zinc-500 text-sm mt-1 whitespace-pre-line">{L.subtitle.replace("{n}", String(JOURS_ESSAI))}</p>
        </div>

        {/* Les mêmes boutons que sur la connexion : s'inscrire avec Google = un clic. */}
        <BoutonsOAuth lang={lang} avant={accordDonne} separateur />

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor={`${cid}-nom`} className="text-sm font-medium text-zinc-700 block mb-1.5">{L.name}</label>
            <input id={`${cid}-nom`} type="text" value={form.fullName} onChange={(e) => update("fullName", e.target.value)} placeholder={L.namePh} autoComplete="name" required className={inputCls} />
          </div>
          <div>
            <label htmlFor={`${cid}-email`} className="text-sm font-medium text-zinc-700 block mb-1.5">{L.email}</label>
            <input id={`${cid}-email`} type="email" value={form.email} onChange={(e) => update("email", e.target.value)} placeholder={t("auth.emailPh")} autoComplete="email" required aria-invalid={domaineMort || aide ? true : undefined} aria-describedby={domaineMort ? `${cid}-email-erreur` : aide ? `${cid}-email-compte` : undefined} className={inputCls} />
            {aide && <AideCompte id={`${cid}-email-compte`} situation={aide} email={form.email} lang={lang} />}
            {domaineMort && (
              <p id={`${cid}-email-erreur`} role="alert" className="mt-2 text-sm leading-relaxed text-zinc-800 bg-zinc-50 border border-zinc-300 rounded-xl px-4 py-3">
                {(domaineMort.douteux ? L.domainDoubt : L.domainDead).replace("{domain}", domaineMort.domaine)}
                {domaineMort.suggestion && (
                  <>
                    {" "}
                    <button
                      type="button"
                      className="font-semibold underline underline-offset-2 hover:text-emerald-800"
                      onClick={() => {
                        const local = form.email.split("@")[0];
                        setForm((p) => ({ ...p, email: `${local}@${domaineMort.suggestion}` }));
                        setDomaineMort(null);
                      }}
                    >
                      {L.didYouMean.replace("{suggestion}", domaineMort.suggestion)}
                    </button>
                  </>
                )}
                {domaineMort.douteux && (
                  <>
                    {" · "}
                    <button type="button" className="underline underline-offset-2 hover:text-emerald-800" disabled={loading}
                      onClick={(e) => { setDomaineMort(null); void handleSubmit(e as unknown as React.FormEvent, true); }}>
                      {L.keepEmail.replace("{email}", form.email)}
                    </button>
                  </>
                )}
              </p>
            )}
          </div>
          <div>
            <label htmlFor={`${cid}-mdp`} className="text-sm font-medium text-zinc-700 block mb-1.5">{L.password}</label>
            <div className="relative">
              <input id={`${cid}-mdp`} type={mdpVisible ? "text" : "password"} value={form.password} onChange={(e) => update("password", e.target.value)} placeholder={L.passwordPh} required minLength={MDP_MIN} autoComplete="new-password" aria-describedby={`${cid}-regles`} autoCapitalize="none" autoCorrect="off" spellCheck={false} className={`${inputCls} pr-12`} />
              <button type="button" onClick={() => setMdpVisible((v) => !v)} aria-controls={`${cid}-mdp`} aria-label={mdpVisible ? L.hidePw : L.showPw} title={mdpVisible ? L.hidePw : L.showPw}
                className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-zinc-500 hover:text-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
                {mdpVisible ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
              </button>
            </div>
            <ReglesMotDePasse mdp={form.password} email={form.email} L={M} id={`${cid}-regles`} />
          </div>

          <CasesAccord lang={lang} compact idCgu={`${cid}-accord-cgu`} idSante={`${cid}-accord-sante`}
            cgu={accordCgu} sante={accordSante}
            onCgu={setAccordCgu} onSante={setAccordSante} />

          <Turnstile ref={widget} onJeton={setCaptcha} langue={lang} />
          <button type="submit" disabled={loading} className="btn-brand w-full justify-center py-3">
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {L.submit}
          </button>
        </form>

        {/* Les CGU et la politique ont leur case, avec leurs liens : la ligne « En créant un compte,
            tu acceptes… » qui les redisait sous le bouton est retirée (23/12/2026). */}
        <p className="text-center text-sm text-zinc-500 mt-5">
          {L.haveAccount}{" "}
          <Link href="/login" onClick={() => memoriserEmail(form.email)} className="text-emerald-600 font-medium hover:text-emerald-700">
            {L.login}
          </Link>
        </p>

        {/* Les MÊMES cases (même état) et le MÊME bouton, apportés à qui a cliqué Google ou Apple
            avant de les cocher. Hors du formulaire : rien ici ne l'envoie. */}
        <FenetreAccord ouverte={fenetre !== null} onFermer={fermerFenetre} titre={L.avantTitre} fermer={L.fermer}
          texte={L.avantTexte.replace("{fournisseur}", fenetre === "apple" ? "Apple" : "Google")}>
          <CasesAccord lang={lang} compact idCgu={`${cid}-fenetre-cgu`} idSante={`${cid}-fenetre-sante`}
            cgu={accordCgu} sante={accordSante} manquant={accordManquant}
            onCgu={(v) => { setAccordCgu(v); setAccordManquant(false); }}
            onSante={(v) => { setAccordSante(v); setAccordManquant(false); }} />
          {accordManquant && !accord && (
            <p role="alert" className="text-sm leading-relaxed text-zinc-800 bg-zinc-50 border border-zinc-300 rounded-xl px-4 py-3">{A.consentement}</p>
          )}
          {fenetre && <BoutonsOAuth lang={lang} seulement={[fenetre]} avant={accordDonne} />}
        </FenetreAccord>
    </AuthShell>
  );
}
