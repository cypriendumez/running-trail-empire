"use client";

import { useEffect, useRef, useState , useId} from "react";
import { Turnstile, CLE_TURNSTILE, jetonPourEnvoi, messageCaptcha, exigerCaptchaAppli, type TurnstileRef } from "@/components/auth/Turnstile";
import { JETON_APPLI } from "@/lib/auth/jetonAppli";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Logo } from "@/components/brand/Logo";
import { cheminSur } from "@/lib/social/amisLiens";
import { Wordmark } from "@/components/brand/Wordmark";
import { useT } from "@/lib/i18n/LanguageProvider";
import { AUTH } from "@/components/auth/authI18n";
import { BoutonsOAuth } from "@/components/auth/BoutonsOAuth";
import { AideCompte, type Situation } from "@/components/auth/AideCompte";
import { messageErreurConnexion } from "@/lib/auth/messageErreur";
import { sansMotDePasse, type StatutCompte } from "@/lib/auth/statut";
import { memoriserEmail, reprendreEmail } from "@/lib/auth/emailMemorise";
import { secondFacteurAttendu } from "@/lib/auth/mfaNavigateur";

export default function LoginPage() {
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
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [captcha, setCaptcha] = useState<string | null>(null);
  const widget = useRef<TurnstileRef>(null);
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  // Pourquoi la connexion a échoué, et quoi faire — affiché jusqu'à la prochaine saisie.
  const [aide, setAide] = useState<Situation | null>(null);
  const [renvoi, setRenvoi] = useState({ enCours: false, fait: false });
  const { t, lang } = useT();
  const L = (AUTH[lang] ?? AUTH.fr).login;
  const A = (AUTH[lang] ?? AUTH.fr).aide;
  const C = (AUTH[lang] ?? AUTH.fr).captcha;

  // Ce qui vient de se passer AILLEURS (17/12/2026) : compte supprimé (Réglages), mot de passe
  // changé (lien du mail, ouvert dans le navigateur). Lu après le montage : pas d'écart d'hydratation.
  const [annonce, setAnnonce] = useState<string | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setAnnonce(p.get("compte") === "supprime" ? L.compteSupprime : p.get("mdp") === "change" ? L.mdpChange : null);
  }, [L]);

  // Surface une erreur renvoyée par /auth/callback ou /auth/confirm.
  // Un lien d'e-mail qui ne marche plus (`confirm`, `lien`) s'explique dans la page et y RESTE :
  // la personne arrive d'un autre onglet, un message de quatre secondes était déjà parti (23/12/2026).
  const [lienMort, setLienMort] = useState<string | null>(null);
  const texteLienMort = (err: string | null) =>
    err === "confirm" ? L.errConfirm : err === "lien" ? L.errLien : err === "passager" ? L.errPassager : null;
  useEffect(() => {
    const err = new URLSearchParams(window.location.search).get("error");
    const dit = texteLienMort(err);
    if (dit) setLienMort(dit);
    else if (err) toast.error(L.errGeneric);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L]);

  // L'adresse tapée sur l'inscription ou « mot de passe oublié » suit la personne ici.
  useEffect(() => {
    const e = reprendreEmail();
    if (e) setEmail(e);
  }, []);

  // ⚠️ DOUBLE AUTHENTIFICATION : une session qui doit encore donner son code est « déconnectée »
  // pour le serveur (lib/supabase/server) — les pages renvoient donc ici. Sans ce renvoi vers
  // l'écran du code, la personne retaperait son mot de passe en boucle.
  //
  // ⚠️ ET UNE SESSION DÉJÀ OUVERTE VA DIRECTEMENT À `next` (30/11/2026). Le lien « Résilier mon
  // abonnement » du pied de page passe par /login?next=… pour qu'un visiteur sans session y
  // arrive après connexion ; un coureur déjà connecté ne doit pas, lui, retomber sur un
  // formulaire de connexion (décret 2023-417 : accès direct). Seulement quand `next` est
  // donné : sans destination demandée, la page de connexion reste ce qu'elle était.
  useEffect(() => {
    void (async () => {
      const supabase = createClient();
      const demande = new URLSearchParams(window.location.search).get("next");
      if (await secondFacteurAttendu(supabase)) {
        // L'encadré du lien mort disparaît avec cette page : le message suit la personne sur
        // l'écran du code (celle qui a perdu son téléphone y retombait sans explication).
        const dit = texteLienMort(new URLSearchParams(window.location.search).get("error"));
        if (dit) toast.error(dit, { duration: 10000 });
        router.replace(`/verification-2fa?next=${encodeURIComponent(cheminSur(demande))}`);
        return;
      }
      if (demande) {
        const { data } = await supabase.auth.getUser();
        if (data.user) router.replace(cheminSur(demande));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * LA VRAIE RAISON DE L'ÉCHEC. Supabase ne dit que « Invalid login credentials » — que
   * l'adresse n'ait aucun compte, que le compte s'ouvre avec Google (pas de mot de passe du
   * tout), ou que le mot de passe soit faux. On demande donc à `/api/auth/statut` ce qu'il
   * en est (décision du 11/10/2026, voir `lib/auth/statut`). Si la question échoue, on
   * retombe sur le message traduit d'avant — jamais sur l'anglais brut.
   */
  async function diagnostiquer(message: string): Promise<Situation> {
    const brut = message.toLowerCase();
    if (brut.includes("not confirmed")) return { cas: "a_confirmer" };
    if (brut.includes("invalid")) {
      // ⚠️ UN JETON CAPTCHA NEUF (17/12/2026) : la route l'exige (énumération des comptes), et celui
      // de la connexion vient d'être consommé par GoTrue. Sans jeton : le message générique, rien de plus.
      const jeton = CLE_TURNSTILE ? await jetonPourEnvoi(widget, null, C) : null;
      if (CLE_TURNSTILE && !jeton) return { cas: "message", texte: messageErreurConnexion(message, L) };
      // L'appli n'a pas de vrai jeton, et `/api/auth/statut` en exige un : message générique. (Sous
      // dispense, l'inscription et « mot de passe oublié » disent encore si une adresse a un compte,
      // dans la limite de `E_MAILS_JOUR` réponses par jour.)
      // L'appli n'affiche pas de bouton Google : son message ne le conseille pas.
      if (jeton === JETON_APPLI) return { cas: "message", texte: L.errBadCredentialsAppli };
      const r = await fetch("/api/auth/statut", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, ...(jeton ? { captcha: jeton } : {}) }),
      }).catch(() => null);
      widget.current?.reinitialiser();
      if (r?.status === 429) return { cas: "message", texte: L.errRate };
      const s = r?.ok ? ((await r.json().catch(() => null)) as StatutCompte | null) : null;
      if (s?.compte === "aucun") return { cas: "aucun_compte" };
      // Compte jamais confirmé ET mot de passe refusé : la personne ne connaît pas celui posé
      // à l'inscription — peut-être pas le sien (pré-inscription). Voir la route d'inscription.
      if (s?.compte === "a_confirmer") return { cas: "a_confirmer", motDePasseConnu: false };
      if (s?.compte === "actif") return sansMotDePasse(s.methodes) ? { cas: "via_oauth", methodes: s.methodes } : { cas: "mauvais_mot_de_passe" };
    }
    return { cas: "message", texte: messageErreurConnexion(message, L) };
  }

  /** Dans l'appli, sans case Cloudflare : la connexion passe par notre serveur, qui compte les essais. */
  async function connexionAppli(adresse: string, motDePasse: string): Promise<{ error: { message: string; code?: string } | null }> {
    const r = await fetch("/api/auth/connexion-appli", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: adresse, password: motDePasse, captcha: JETON_APPLI }),
    }).catch(() => null);
    const j = (r ? await r.json().catch(() => null) : null) as { ok?: boolean; error?: string; message?: string } | null;
    if (r?.ok && j?.ok) return { error: null };
    return { error: { message: j?.message || (r ? "" : "Failed to fetch"), code: j?.error === "captcha_refuse" ? "captcha_failed" : j?.error } };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // CAPTCHA (en sommeil sans clé, voir `components/auth/Turnstile`) : GoTrue vérifie lui-même le
    // jeton quand la protection est activée chez Supabase. Sans jeton, il refuserait la connexion.
    // Le jeton n'est pas encore là (clic juste après le remplissage par le trousseau) : on l'ATTEND.
    setLoading(true);
    setAide(null);
    setLienMort(null);
    const jeton = CLE_TURNSTILE ? await jetonPourEnvoi(widget, captcha, C) : null;
    if (CLE_TURNSTILE && !jeton) { setLoading(false); return; }
    const supabase = createClient();
    const { error } = jeton === JETON_APPLI ? await connexionAppli(email, password) : await supabase.auth.signInWithPassword({ email, password, ...(CLE_TURNSTILE ? { options: { captchaToken: jeton ?? undefined } } : {}) });
    // Un jeton ne sert qu'une fois : on en redemande un pour l'essai suivant, réussi ou non.
    widget.current?.reinitialiser();
    if (error && (error as { code?: string }).code === "captcha_failed") {
      exigerCaptchaAppli();
      setAide({ cas: "message", texte: messageCaptcha(C, "refuse") });
      setLoading(false);
      return;
    }
    if (error) {
      // ⚠️ PAS `error.message` : Supabase répond en anglais (« Invalid login credentials »).
      setRenvoi({ enCours: false, fait: false });
      setAide(await diagnostiquer(error.message));
      setLoading(false);
      return;
    }
    // `?next=` : un chemin SUR le site (jamais une adresse externe) où revenir — la page
    // d'invitation /amis/<id> s'en sert pour que le suivi se fasse juste après.
    const next = new URLSearchParams(window.location.search).get("next");
    // DOUBLE AUTHENTIFICATION : le mot de passe ne suffit pas, le code d'abord.
    if (await secondFacteurAttendu(supabase)) { router.push(`/verification-2fa?next=${encodeURIComponent(cheminSur(next))}`); return; }
    router.push(cheminSur(next));
    router.refresh();
  }

  /** Adresse jamais confirmée : on renvoie le lien, sans recréer quoi que ce soit. */
  async function renvoyerConfirmation() {
    setRenvoi({ enCours: true, fait: false });
    const r = await fetch("/api/auth/confirmation", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, lang, renvoi: true, motDePasseConnu: !(aide?.cas === "a_confirmer" && aide.motDePasseConnu === false) }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (r?.ok && j?.ok) { setRenvoi({ enCours: false, fait: true }); return; }
    setRenvoi({ enCours: false, fait: false });
    toast.error(j?.error === "trop_de_liens" ? A.tropDeLiens : r?.status === 429 ? L.errRate : A.envoiImpossible, { duration: 8000 });
  }

  function saisir(maj: () => void) {
    maj();
    setAide(null);
  }

  return (
    <AuthShell>
        {/* Logo */}
        <div className="text-center mb-10">
          <Link href="/" className="mb-6 inline-flex items-center gap-2.5 lg:hidden">
            <Logo size={40} />
            <Wordmark className="text-xl" />
          </Link>
          <h1 className="text-2xl font-semibold text-zinc-900">{L.title}</h1>
          <p className="text-zinc-500 text-sm mt-1">{L.subtitle}</p>
        </div>

        {annonce && (
          <p role="status" className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{annonce}</p>
        )}
        {lienMort && (
          <p role="alert" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{lienMort}</p>
        )}

        {/* Les mêmes boutons que sur l'inscription (composant partagé). */}
        <BoutonsOAuth lang={lang} separateur />

        {/* Email form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor={`${cid}-email`} className="text-sm font-medium text-zinc-700 block mb-1.5">{L.email}</label>
            <input id={`${cid}-email`}
              type="email"
              value={email}
              onChange={(e) => saisir(() => setEmail(e.target.value))}
              placeholder={t("auth.emailPh")}
              autoComplete="email"
              required
              className="w-full px-4 py-3 rounded-xl border border-zinc-200 bg-white text-sm
                         focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent
                         placeholder:text-zinc-400 transition-shadow"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor={`${cid}-mdp`} className="text-sm font-medium text-zinc-700">{L.password}</label>
              <Link href="/forgot-password" onClick={() => memoriserEmail(email)} className="text-xs text-emerald-600 hover:text-emerald-700">
                {L.forgot}
              </Link>
            </div>
            <div className="relative">
              <input id={`${cid}-mdp`}
                type={showPwd ? "text" : "password"}
                value={password}
                onChange={(e) => saisir(() => setPassword(e.target.value))}
                placeholder="••••••••"
                autoComplete="current-password"
                required
                className="w-full px-4 py-3 pr-12 rounded-xl border border-zinc-200 bg-white text-sm
                           focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent
                           placeholder:text-zinc-400 transition-shadow"
              />
              <button
                type="button"
                onClick={() => setShowPwd(!showPwd)} aria-label={(AUTH[lang] ?? AUTH.fr).shell.voirMdp} aria-pressed={showPwd}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
              >
                {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          {aide && (
            <AideCompte situation={aide} email={email} lang={lang}
              onRenvoyer={renvoyerConfirmation} renvoiEnCours={renvoi.enCours} renvoiFait={renvoi.fait} />
          )}
          <Turnstile ref={widget} onJeton={setCaptcha} langue={lang} />
          <button
            type="submit"
            disabled={loading}
            className="btn-brand w-full justify-center py-3"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {L.submit}
          </button>
        </form>

        <p className="text-center text-sm text-zinc-500 mt-6">
          {L.noAccount}{" "}
          <Link href="/signup" onClick={() => memoriserEmail(email)} className="text-emerald-600 font-medium hover:text-emerald-700">
            {L.signup}
          </Link>
        </p>
    </AuthShell>
  );
}
