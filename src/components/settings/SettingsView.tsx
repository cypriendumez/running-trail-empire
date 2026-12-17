"use client";

import { ContactUrgence } from "./ContactUrgence";
import { useState, useRef, useEffect } from "react";
import { ControlesConfidentialite } from "./ControlesConfidentialite";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import {
  User, Shield, Bell, Globe, Watch, CreditCard, Camera, Loader2, Check, LogOut,
  Mail, Lock, Volume2, VolumeX, Trash2, AlertTriangle, ChevronRight, BellRing, ExternalLink,
} from "lucide-react";
import { AVATAR_COLORS, colorOf } from "@/lib/avatarColors";
import { languageOptions } from "@/i18n/config";
import { useT } from "@/lib/i18n/LanguageProvider";
import { motSuppression, suppressionConfirmee } from "@/lib/i18n/motSuppression";
import type { Lang } from "@/lib/i18n/translations";
import { activerPush } from "@/lib/push/client";
import { activerPushNatif, etatPushNatif, pushNatifDisponible } from "@/lib/push/natif";
import { PUSH_NATIF_BLOQUE, PUSH_NATIF_CONDITION } from "@/lib/push/natifI18n";
import { estAppliNative } from "@/lib/natif/appli";
import { PWA_I18N } from "@/components/pwa/pwaI18n";
import { AUTH } from "@/components/auth/authI18n";
import { ReglesMotDePasse, messageRefusMotDePasse } from "@/components/auth/ReglesMotDePasse";
import { Turnstile, CLE_TURNSTILE, jetonPourEnvoi, messageCaptcha, type TurnstileRef } from "@/components/auth/Turnstile";
import { DeuxFacteurs } from "./DeuxFacteurs";
import { AccordIA } from "@/components/auth/AccordIA";
import { ACCORD_IA } from "@/components/auth/accordIAI18n";
import type { EtatAccordIA } from "@/lib/auth/consentement";
import { AbonnementCalendrier } from "./AbonnementCalendrier";
import { usePlateformeNative } from "@/lib/natif/useAppli";
import { ACHAT_NATIF, GESTION_ABONNEMENTS } from "@/lib/natif/achatI18n";
import { verifierTexte } from "@/lib/social/verifierTexte";
import { REFUS_GROSSIERETE, VERIF_IMPOSSIBLE } from "@/lib/social/moderationI18n";
import { verifierRegles } from "@/lib/auth/reglesMotDePasse";
import { deconnexion } from "@/lib/auth/deconnexion";
import { formatInstant } from "@/lib/time/fuseau";
import { EDITEUR } from "@/lib/brand/editeur";
import { useFuseau } from "@/lib/time/FuseauProvider";
import { PanneauReglages, SectionReglage } from "./Section";
import { erreurServeur, messageApi } from "@/lib/i18n/erreurServeur";

type Profile = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));

/** L'ancre de la zone de suppression (menu Plus → « Supprimer mon compte »). */
const ANCRE_SUPPRESSION = "supprimer-compte";

const TABS = [
  { k: "profil", tk: "tab.profile", icon: User },
  // 29/11/2026 (Cyprien) : la confidentialité a SON onglet, en deuxième, comme Strava.
  { k: "confidentialite", tk: "tab.privacy", icon: Lock },
  { k: "securite", tk: "tab.security", icon: Shield },
  { k: "notifications", tk: "tab.notifications", icon: Bell },
  { k: "preferences", tk: "tab.preferences", icon: Globe },
  { k: "connexions", tk: "tab.connections", icon: Watch },
  { k: "compte", tk: "tab.account", icon: CreditCard },
] as const;
type TabKey = (typeof TABS)[number]["k"];

// Une section d'un panneau (voir `Section.tsx`) : plus une carte par réglage.
function Card({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return <SectionReglage titre={title} desc={desc}>{children}</SectionReglage>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-semibold text-zinc-600">{label}</span>
      {children}
    </label>
  );
}
const inputCls = "w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100";

// ── i18n local (5 langues) — nouveaux réglages (préférences notif + confidentialité). ──
const SX: Record<string, Record<string, string>> = {
  fr: {
    "np.title": "Préférences de notification", "np.desc": "Choisis ce que tu veux recevoir.",
    "np.session": "Rappels de séance", "np.sessionD": "Avant chaque séance planifiée.",
    "np.digest": "Résumé hebdomadaire", "np.digestD": "Ton bilan de la semaine par e-mail, chaque lundi.",
    "np.recovery": "Alertes de récupération", "np.recoveryD": "Si ta VFC chute ou en cas de surcharge détectée.",
    "np.coach": "Conseils du coach", "np.coachD": "Recommandations personnalisées après tes séances.",
    "pv.title": "Confidentialité", "pv.desc": "Contrôle ta visibilité auprès des autres coureurs.",
    "pv.league": "Profil visible dans les Ligues", "pv.leagueD": "Apparais dans les classements hebdomadaires.",
    "pv.activites": "Qui voit mes activités", "pv.act.tous": "Tout le monde", "pv.act.abonnes": "Mes abonnés", "pv.act.moi": "Moi seul", "pv.prive": "Compte privé", "pv.priveD": "Tu choisis qui te suit : chaque nouvel abonné t'envoie une demande. Sans ton accord, il ne voit que ton nom et ta photo. Tes abonnés actuels le restent.", "pv.community": "Apparaître dans la Communauté", "pv.communityD": "Ton nom et tes parcours partagés restent visibles.",
    "saved": "Préférence enregistrée", "echec": "Échec, réessaie", "donneesEffacees": "Tes données sont effacées. Seule la fermeture de ton identifiant de connexion a échoué : elle sera terminée à la main, tu n'as rien à refaire. Tu peux aussi nous écrire.", "emailExiste": "Cette adresse est déjà utilisée par un autre compte.", "gererAbo": "Gérer mon abonnement", "contact": "Contact", "contactD": "Une question, un souci, une demande sur tes données : écris-nous à",
  },
  en: {
    "np.title": "Notification preferences", "np.desc": "Choose what you want to receive.",
    "np.session": "Session reminders", "np.sessionD": "Before each planned session.",
    "np.digest": "Weekly digest", "np.digestD": "Your weekly recap by email, every Monday.",
    "np.recovery": "Recovery alerts", "np.recoveryD": "If your HRV drops or overload is detected.",
    "np.coach": "Coach tips", "np.coachD": "Personalised recommendations after your sessions.",
    "pv.title": "Privacy", "pv.desc": "Control your visibility to other runners.",
    "pv.league": "Profile visible in Leagues", "pv.leagueD": "Appear in the weekly rankings.",
    "pv.activites": "Who sees my activities", "pv.act.tous": "Everyone", "pv.act.abonnes": "My followers", "pv.act.moi": "Only me", "pv.prive": "Private account", "pv.priveD": "You choose who follows you: every new follower sends you a request. Until you accept, they only see your name and photo. Your current followers stay.", "pv.community": "Appear in the Community", "pv.communityD": "Your name and shared routes stay visible.",
    "saved": "Preference saved", "echec": "Failed, try again", "donneesEffacees": "Your data has been erased. Only closing your sign-in failed: it will be finished by hand, there is nothing for you to redo. You can also write to us.", "emailExiste": "This address is already used by another account.", "gererAbo": "Manage my subscription", "contact": "Contact", "contactD": "A question, a problem, a request about your data: write to us at",
  },
  de: {
    "np.title": "Benachrichtigungen", "np.desc": "Wähle, was du erhalten möchtest.",
    "np.session": "Trainingserinnerungen", "np.sessionD": "Vor jeder geplanten Einheit.",
    "np.digest": "Wochenrückblick", "np.digestD": "Deine Wochenbilanz per E-Mail, jeden Montag.",
    "np.recovery": "Erholungswarnungen", "np.recoveryD": "Wenn deine HRV sinkt oder Überlastung erkannt wird.",
    "np.coach": "Coach-Tipps", "np.coachD": "Persönliche Empfehlungen nach deinen Einheiten.",
    "pv.title": "Privatsphäre", "pv.desc": "Steuere deine Sichtbarkeit für andere Läufer.",
    "pv.league": "Profil in Ligen sichtbar", "pv.leagueD": "Erscheine in den Wochenranglisten.",
    "pv.activites": "Wer sieht meine Aktivitäten", "pv.act.tous": "Alle", "pv.act.abonnes": "Meine Follower", "pv.act.moi": "Nur ich", "pv.prive": "Privates Konto", "pv.priveD": "Du entscheidest, wer dir folgt: Jeder neue Follower schickt dir eine Anfrage. Ohne deine Zustimmung sieht er nur Name und Foto. Deine bisherigen Follower bleiben.", "pv.community": "In der Community erscheinen", "pv.communityD": "Dein Name und geteilte Strecken bleiben sichtbar.",
    "saved": "Einstellung gespeichert", "echec": "Fehlgeschlagen, versuch es erneut", "donneesEffacees": "Deine Daten sind gelöscht. Nur das Schließen deines Logins ist fehlgeschlagen: Es wird von Hand abgeschlossen, du musst nichts erneut tun. Du kannst uns auch schreiben.", "emailExiste": "Diese Adresse wird schon von einem anderen Konto verwendet.", "gererAbo": "Abo verwalten", "contact": "Kontakt", "contactD": "Eine Frage, ein Problem, ein Anliegen zu deinen Daten: Schreib uns an",
  },
  es: {
    "np.title": "Preferencias de notificación", "np.desc": "Elige qué quieres recibir.",
    "np.session": "Recordatorios de sesión", "np.sessionD": "Antes de cada sesión planificada.",
    "np.digest": "Resumen semanal", "np.digestD": "Tu balance semanal por correo, cada lunes.",
    "np.recovery": "Alertas de recuperación", "np.recoveryD": "Si tu VFC baja o se detecta sobrecarga.",
    "np.coach": "Consejos del coach", "np.coachD": "Recomendaciones personalizadas tras tus sesiones.",
    "pv.title": "Privacidad", "pv.desc": "Controla tu visibilidad ante otros corredores.",
    "pv.league": "Perfil visible en las Ligas", "pv.leagueD": "Aparece en las clasificaciones semanales.",
    "pv.activites": "Quién ve mis actividades", "pv.act.tous": "Todos", "pv.act.abonnes": "Mis seguidores", "pv.act.moi": "Solo yo", "pv.prive": "Cuenta privada", "pv.priveD": "Tú eliges quién te sigue: cada nuevo seguidor te envía una solicitud. Sin tu permiso, solo ve tu nombre y tu foto. Tus seguidores actuales se mantienen.", "pv.community": "Aparecer en la Comunidad", "pv.communityD": "Tu nombre y rutas compartidas siguen visibles.",
    "saved": "Preferencia guardada", "echec": "Error, inténtalo de nuevo", "donneesEffacees": "Tus datos se han borrado. Solo falló el cierre de tu acceso: se completará a mano, no tienes que repetir nada. También puedes escribirnos.", "emailExiste": "Esta dirección ya la usa otra cuenta.", "gererAbo": "Gestionar mi suscripción", "contact": "Contacto", "contactD": "Una pregunta, un problema, una solicitud sobre tus datos: escríbenos a",
  },
  pt: {
    "np.title": "Preferências de notificação", "np.desc": "Escolhe o que queres receber.",
    "np.session": "Lembretes de sessão", "np.sessionD": "Antes de cada sessão planeada.",
    "np.digest": "Resumo semanal", "np.digestD": "O teu balanço da semana por e-mail, todas as segundas.",
    "np.recovery": "Alertas de recuperação", "np.recoveryD": "Se a tua VFC descer ou em caso de sobrecarga.",
    "np.coach": "Conselhos do treinador", "np.coachD": "Recomendações personalizadas após as sessões.",
    "pv.title": "Privacidade", "pv.desc": "Controla a tua visibilidade para outros corredores.",
    "pv.league": "Perfil visível nas Ligas", "pv.leagueD": "Aparece nas classificações semanais.",
    "pv.activites": "Quem vê as minhas atividades", "pv.act.tous": "Todos", "pv.act.abonnes": "Os meus seguidores", "pv.act.moi": "Só eu", "pv.prive": "Conta privada", "pv.priveD": "Escolhes quem te segue: cada novo seguidor envia-te um pedido. Sem o teu acordo, só vê o teu nome e a tua foto. Os teus seguidores atuais mantêm-se.", "pv.community": "Aparecer na Comunidade", "pv.communityD": "O teu nome e percursos partilhados ficam visíveis.",
    "saved": "Preferência guardada", "echec": "Falhou, tenta de novo", "donneesEffacees": "Os teus dados foram apagados. Só falhou o fecho do teu acesso: será concluído à mão, não tens de repetir nada. Também nos podes escrever.", "emailExiste": "Este endereço já é usado por outra conta.", "gererAbo": "Gerir a minha subscrição", "contact": "Contacto", "contactD": "Uma pergunta, um problema, um pedido sobre os teus dados: escreve-nos para",
  },
};

function ToggleRow({ label, desc, on, onToggle }: { label: string; desc?: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onToggle} className="flex w-full items-center justify-between gap-4 py-3 text-left first:pt-0 last:pb-0">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-zinc-900">{label}</span>
        {desc && <span className="mt-0.5 block text-[13px] text-zinc-500">{desc}</span>}
      </span>
      <span className={`relative h-6 w-11 flex-shrink-0 rounded-full transition-colors ${on ? "bg-emerald-500" : "bg-zinc-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

export function SettingsView({ profile, email, userId, settings, montreReliee, etatIA }: { profile: Profile; email: string; userId: string; settings: Record<string, unknown>; montreReliee: boolean; etatIA: EtatAccordIA }) {
  const router = useRouter();
  const sb = createClient();
  const { t, lang, setLang } = useT();
  const fuseau = useFuseau();
  const plateforme = usePlateformeNative();
  const [tab, setTab] = useState<TabKey>("profil");
  // `?onglet=` ouvre un onglet précis : « confidentialite » (le lien « Compte public / privé »
  // de la page Ajouter des amis), « securite » (l'enregistrement de sortie, sans contact
  // d'urgence). Lu après le montage : au rendu serveur, l'onglet par défaut, sans écart
  // d'hydratation.
  //
  // ⚠️ SUIVI À CHAQUE NAVIGATION, PAS SEULEMENT AU MONTAGE (17/12/2026) : l'entrée « Supprimer mon
  // compte » du menu Plus mène ici depuis les Réglages eux-mêmes ; lu une seule fois, le lien
  // changeait l'adresse sans ouvrir l'onglet Compte.
  const ongletDemande = useSearchParams()?.get("onglet") ?? null;
  useEffect(() => {
    const cible = ongletDemande;
    if (cible && TABS.some((x) => x.k === cible)) setTab(cible as TabKey);
  }, [ongletDemande]);
  // `#supprimer-compte` (menu Plus) : la zone de suppression est en bas de l'onglet Compte, hors
  // de l'écran d'un iPhone. On l'amène au milieu une fois l'onglet rendu.
  useEffect(() => {
    if (tab !== "compte" || window.location.hash !== `#${ANCRE_SUPPRESSION}`) return;
    const id = requestAnimationFrame(() => document.getElementById(ANCRE_SUPPRESSION)?.scrollIntoView({ block: "center" }));
    return () => cancelAnimationFrame(id);
  }, [tab, ongletDemande]);
  // Sur téléphone, la ligne d'onglets défile : l'onglet ouvert par un lien (« Konto », le
  // dernier) restait hors de l'écran, et rien ne disait où l'on était. On l'y ramène.
  const railRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const rail = railRef.current;
    const actif = rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if (rail && actif && rail.scrollWidth > rail.clientWidth) rail.scrollLeft = Math.max(0, actif.offsetLeft - 12);
  }, [tab]);
  // L'onglet choisi s'inscrit dans l'adresse (15/12/2026) : un rechargement, un lien copié ou
  // un retour depuis une autre page rouvrent le même onglet au lieu de « Profil ».
  const ouvrirOnglet = (k: TabKey) => {
    setTab(k);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("onglet", k);
      url.hash = "";
      window.history.replaceState(window.history.state, "", url);
    } catch { /* adresse non modifiable : l'onglet s'ouvre quand même */ }
  };

  // ── Préférences serveur (couleur, unités, début de semaine) ──
  const [color, setColor] = useState(s(settings.avatarColor) || "emerald");
  const [units, setUnits] = useState<"metric" | "imperial">(s(settings.unitSystem) === "imperial" ? "imperial" : "metric");
  const [weekStart, setWeekStart] = useState<"mon" | "sun">(s(settings.weekStart) === "sun" ? "sun" : "mon");
  /** Renvoie VRAI si le serveur a enregistré : l'écran peut ainsi revenir en arrière sinon. */
  const saveSettings = async (patch: Record<string, unknown>, label: string): Promise<boolean> => {
    try {
      const r = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      const j = await r.json();
      if (j.ok) { toast.success(label); router.refresh(); return true; }
      toast.error(erreurServeur(j.error, lang, lt("echec")));
    } catch { toast.error(lt("echec")); }
    return false;
  };
  const ac = colorOf(color);
  const lt = (k: string) => SX[lang]?.[k] ?? SX.fr[k] ?? k;

  // ── Préférences de notification + confidentialité (persistées via /api/settings) ──
  const boolPref = (k: string, def: boolean) => (typeof settings[k] === "boolean" ? (settings[k] as boolean) : def);
  const [sessionReminders, setSessionReminders] = useState(boolPref("sessionReminders", true));
  const [weeklyDigest, setWeeklyDigest] = useState(boolPref("weeklyDigest", true));
  const [recoveryAlerts, setRecoveryAlerts] = useState(boolPref("recoveryAlerts", true));
  const [coachTips, setCoachTips] = useState(boolPref("coachTips", true));
  // Ligues, communauté, compte privé, activités : tout est dans l'onglet « Confidentialité »
  // (ControlesConfidentialite, 29/11/2026).
  // ⚠️ L'interrupteur REVIENT EN ARRIÈRE si le serveur refuse (relecture du 29/11/2026) :
  // un « Compte privé » affiché allumé sur un compte resté public mentirait sur une
  // confidentialité.
  const togglePref = (k: string, val: boolean, setter: (v: boolean) => void) => {
    setter(val);
    void saveSettings({ [k]: val }, lt("saved")).then((ok) => { if (!ok) setter(!val); });
  };

  // ── Profil ──
  const [avatar, setAvatar] = useState(s(profile.avatar_url));
  const [fullName, setFullName] = useState(s(profile.full_name));
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // ── Sécurité ──
  const [pwd, setPwd] = useState(""); const [pwd2, setPwd2] = useState(""); const [savingPwd, setSavingPwd] = useState(false);
  const [pwdActuel, setPwdActuel] = useState("");
  // Le compte a-t-il déjà un mot de passe ? (identité « email » : inscription par e-mail, ou
  // mot de passe ajouté à un compte Google). Inconnu tant que la session n'est pas lue.
  const [aUnMdp, setAUnMdp] = useState<boolean | null>(null);
  const AUTH_L = AUTH[lang] ?? AUTH.fr;
  const M = AUTH_L.mdp;
  const [captchaMdp, setCaptchaMdp] = useState<string | null>(null);
  const widgetMdp = useRef<TurnstileRef>(null);
  useEffect(() => {
    sb.auth.getUser().then(({ data }) => setAUnMdp((data.user?.identities ?? []).some((i) => i.provider === "email")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [newEmail, setNewEmail] = useState(""); const [savingEmail, setSavingEmail] = useState(false);

  // ── Notifications ──
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const [sound, setSound] = useState(true);
  // iPhone hors app installée : le push n'existe QUE dans la PWA (Apple). On le détecte pour
  // afficher « installe d'abord l'app » au lieu du trompeur « clique pour autoriser ».
  const [iosAInstaller, setIosAInstaller] = useState(false);
  // ⚠️ L'APPLI IPHONE (03/12/2026) : sa fenêtre web n'a pas le push du web. Les notifications y
  // passent par Apple (`src/lib/push/natif.ts`). Sans ce cas, l'appli affichait « Non supportées »
  // et conseillait d'INSTALLER L'APP… à quelqu'un qui est dedans.
  const [natif, setNatif] = useState(false);
  useEffect(() => {
    try { setSound(localStorage.getItem("rte:sound") !== "off"); } catch { /* ignore */ }
    if (pushNatifDisponible()) {
      setNatif(true);
      void etatPushNatif().then((e) => setPerm(e === "active" ? "granted" : e === "bloque" ? "denied" : e === "inactive" ? "default" : "unsupported"));
      return;
    }
    try { setPerm("Notification" in window ? Notification.permission : "unsupported"); } catch { setPerm("unsupported"); }
    try {
      const ua = navigator.userAgent || "";
      const ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && "ontouchend" in document);
      const standalone = window.matchMedia?.("(display-mode: standalone)").matches
        || (navigator as unknown as { standalone?: boolean }).standalone === true;
      // Dans l'appli des stores sans module de notifications, « installe l'app » serait faux aussi.
      setIosAInstaller(ios && !standalone && !estAppliNative());
    } catch { /* ignore */ }
  }, []);

  // ── Suppression ──
  const [delText, setDelText] = useState(""); const [deleting, setDeleting] = useState(false);

  // Jugé côté serveur par `identifiantsDe` (clé coupée le 31/12/2026 = non relié) : l'identifiant
  // d'athlète seul disait « Connecté » à un coureur que la page Sync disait non relié.
  const intervalsOn = montreReliee;
  const tier = s(profile.subscription_tier) || "free";
  const createdAt = s(profile.created_at);

  const uploadAvatar = async (file: File) => {
    setUploadingAvatar(true);
    try {
      const fd = new FormData(); fd.append("avatar", file);
      const r = await fetch("/api/profile/upload-avatar", { method: "POST", body: fd });
      const j = await r.json();
      if (j.url) { setAvatar(j.url); toast.success(t("toast.photoOk")); router.refresh(); }
      else toast.error(messageApi(j, lang, lt("echec")));
    } catch { toast.error(lt("echec")); }
    finally { setUploadingAvatar(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const saveProfile = async () => {
    // Le nom se lit par les autres athlètes : même filtre que les publications (règle 1.2,
    // 03/12/2026), demandé au serveur (la liste ne part pas dans le navigateur). Seul un nom
    // CHANGÉ est vérifié : un nom déjà enregistré ne bloque jamais l'enregistrement.
    if (fullName.trim() !== s(profile.full_name).trim()) {
      const verdict = await verifierTexte(fullName);
      if (verdict === "refuse") { toast.error(REFUS_GROSSIERETE[lang as Lang] ?? REFUS_GROSSIERETE.fr); return; }
      if (verdict === "injoignable") { toast.error(VERIF_IMPOSSIBLE[lang as Lang] ?? VERIF_IMPOSSIBLE.fr); return; }
    }
    setSavingProfile(true);
    const { error } = await sb.from("profiles").update({ full_name: fullName.trim() }).eq("id", userId);
    setSavingProfile(false);
    // Le `{ error }` est lu comme avant, mais son texte (anglais, technique, de Supabase)
    // n'est plus montré : un message traduit, et le détail reste dans la console.
    if (error) { console.error("profil non enregistré", error); toast.error(lt("echec")); } else { toast.success(t("toast.profileOk")); router.refresh(); }
  };

  // ⚠️ PAR NOTRE ROUTE, PLUS PAR `sb.auth.updateUser()` (08/11/2026) : le serveur applique les
  // règles communes, refuse un mot de passe déjà fuité, et EXIGE le mot de passe actuel — sans
  // lui, une session laissée ouverte suffisait à changer le mot de passe et garder le compte.
  // Un compte ouvert avec Google n'en a pas : rien à demander (`aUnMdp` faux).
  const savePassword = async () => {
    if (verifierRegles(pwd, email).length) return toast.error(M.faible);
    if (pwd !== pwd2) return toast.error(t("toast.pwdMismatch"));
    if (aUnMdp && !pwdActuel) return toast.error(M.actuelRequis);
    // CAPTCHA (en sommeil sans clé) : la vérification du mot de passe actuel est une connexion
    // GoTrue, qui exige un jeton dès que la protection est activée chez Supabase.
    // Le jeton n'est pas encore là : on l'ATTEND (voir `jetonPourEnvoi`).
    setSavingPwd(true);
    const jeton = aUnMdp && CLE_TURNSTILE ? await jetonPourEnvoi(widgetMdp, captchaMdp, AUTH_L.captcha) : null;
    if (aUnMdp && CLE_TURNSTILE && !jeton) { setSavingPwd(false); return; }
    const rep = await fetch("/api/auth/mot-de-passe", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pwd, ...(pwdActuel ? { actuel: pwdActuel } : {}), ...(jeton ? { captcha: jeton } : {}) }),
    }).catch(() => null);
    const j = rep ? await rep.json().catch(() => null) : null;
    setSavingPwd(false);
    widgetMdp.current?.reinitialiser(); // un jeton ne sert qu'une fois
    if (!rep?.ok || !j?.ok) {
      if (j?.error === "actuel_requis") setAUnMdp(true);
      if (j?.error === "captcha_refuse") return toast.error(messageCaptcha(AUTH_L.captcha, "refuse"), { duration: 8000 });
      return toast.error(messageRefusMotDePasse(j?.error, M) ?? M.echec, { duration: 8000 });
    }
    toast.success(t("toast.pwdOk")); setPwd(""); setPwd2(""); setPwdActuel("");
  };

  const saveEmail = async () => {
    if (!/^\S+@\S+\.\S+$/.test(newEmail)) return toast.error(t("toast.emailInvalid"));
    setSavingEmail(true);
    const { error } = await sb.auth.updateUser({ email: newEmail.trim() });
    setSavingEmail(false);
    // Même règle : Supabase répond en anglais (« Email rate limit exceeded »…). Le trop-plein
    // de demandes a son propre message ; le reste, l'échec traduit.
    if (error) { console.error("e-mail non changé", error); toast.error(error.status === 429 ? AUTH_L.login.errRate : error.code === "email_exists" ? lt("emailExiste") : lt("echec")); }
    else { toast.success(`${t("toast.emailSent")} ${newEmail}`); setNewEmail(""); }
  };

  const changeLang = (l: Lang) => { setLang(l); toast.success(t("toast.lang")); };

  const askPermission = async () => {
    // ⚠️ ON PASSE PAR `activerPush`, QUI FAIT TOUT : permission + abonnement serveur. Et surtout,
    // on TRADUIT SON RÉSULTAT — le 13/09/2026, ce bouton « ne faisait rien » : sur iPhone hors
    // app installée le push est indisponible, et l'ancienne version affichait quand même
    // « activées » (mensonge) ou plantait en silence. Chaque cas a désormais un message clair.
    if (natif) {
      const etat = await activerPushNatif();
      setPerm(etat === "active" ? "granted" : etat === "bloque" ? "denied" : etat === "indispo" ? "unsupported" : "default");
      if (etat === "active") toast.success(t("set.notif.on"));
      else if (etat === "bloque") toast(PUSH_NATIF_BLOQUE[lang as Lang] ?? PUSH_NATIF_BLOQUE.fr, { duration: 8000 });
      else toast.error(lt("echec"));
      return;
    }
    try {
      const etat = await activerPush();
      try { setPerm("Notification" in window ? Notification.permission : "unsupported"); } catch { /* ignore */ }
      if (etat === "active") toast.success(t("set.notif.on"));
      else if (etat === "bloque") toast(t("set.notif.hintBlocked"));
      else if (etat === "indispo") toast(PWA_I18N[lang]?.pushInstallFirst ?? PWA_I18N.fr.pushInstallFirst, { duration: 8000 });
      else toast.error(lt("echec"));
    } catch { toast.error(lt("echec")); }
  };
  const toggleSound = () => { const v = !sound; setSound(v); try { localStorage.setItem("rte:sound", v ? "on" : "off"); } catch { /* ignore */ } toast(v ? "" : ""); };

  // ⚠️ LA MÊME DÉCONNEXION QUE PARTOUT AILLEURS (08/11/2026) : `signOut()` seul laissait sur
  // l'appareil les séances gardées hors ligne, les tracés et les brouillons de messages,
  // lisibles par la personne suivante. `deconnexion()` fait le ménage.
  const signOut = async () => { await deconnexion(); router.push("/login"); };

  const deleteAccount = async () => {
    if (!suppressionConfirmee(delText, lang)) return;
    setDeleting(true);
    try {
      const r = await fetch("/api/account/delete", { method: "POST" });
      const j = await r.json();
      // Données effacées mais identifiant de connexion resté (fin à la main) : on déconnecte
      // aussi, en le disant ; rester connecté à un compte sans profil ne mène nulle part.
      if (j.ok || j.donneesEffacees) {
        // ⚠️ DONNÉES DÉJÀ EFFACÉES (relecture du 16/12/2026) : pas d'« Échec, réessaie » ici,
        // il n'y a rien à refaire. On dit ce qui est fait et ce qui reste (le compte de
        // connexion, supprimé à la main par l'éditeur).
        if (!j.ok) toast.error(lt("donneesEffacees"), { duration: 12000 });
        // Compte entièrement supprimé : la page de connexion le DIT (`?compte=supprime`) au lieu
        // de laisser la personne devant un formulaire vide, sans savoir si c'est fait (17/12/2026).
        await deconnexion(); router.push(j.ok ? "/login?compte=supprime" : "/login"); }
      else { toast.error(messageApi(j, lang, lt("echec")), { duration: 12000 }); setDeleting(false); }
    } catch { toast.error(lt("echec")); setDeleting(false); }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-5 md:mb-8">
        <h1 className="text-2xl font-semibold text-zinc-900">{t("set.title")}</h1>
        <p className="mt-1 text-sm text-zinc-500">{t("set.subtitle")}</p>
      </header>

      <div className="flex flex-col gap-5 md:flex-row md:gap-8">
        {/* Rail d'onglets : une ligne qui défile au doigt sur téléphone, une colonne à partir
            de md. L'onglet ouvert est une surface blanche liserée, pas un aplat noir : il se
            repère sans écraser le reste de la page. */}
        <nav ref={railRef} aria-label={t("set.title")}
          className="relative -mx-3 flex gap-1 overflow-x-auto px-3 pb-1 [scrollbar-width:none] md:sticky md:top-20 md:mx-0 md:w-52 md:flex-shrink-0 md:flex-col md:self-start md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden">
          {TABS.map((tb) => {
            const active = tab === tb.k;
            return (
              <button key={tb.k} type="button" onClick={() => ouvrirOnglet(tb.k)} aria-current={active ? "page" : undefined}
                className={`flex h-10 flex-shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${active ? "bg-white text-zinc-900 shadow-sm ring-1 ring-zinc-200" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"}`}>
                <tb.icon className={`h-4 w-4 flex-shrink-0 ${active ? "text-emerald-600" : "text-zinc-400"}`} strokeWidth={1.75} /> {t(tb.tk)}
              </button>
            );
          })}
        </nav>

        {/* Contenu : le nom de l'onglet, puis UN panneau (voir `Section.tsx`). La
            confidentialité porte déjà son propre titre. */}
        <div className="min-w-0 flex-1 space-y-4">
          {tab !== "confidentialite" && (
            <h2 className="text-lg font-semibold text-zinc-900">{t(TABS.find((x) => x.k === tab)?.tk ?? "tab.profile")}</h2>
          )}
          {tab === "profil" && (
            <PanneauReglages>
              <Card title={t("set.photo.title")} desc={t("set.photo.desc")}>
                <div className="flex items-center gap-5">
                  <span className="flex h-20 w-20 flex-shrink-0 items-center justify-center overflow-hidden rounded-full text-2xl font-semibold ring-4 ring-zinc-50" style={{ background: ac.bg, color: ac.fg }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : (fullName.charAt(0).toUpperCase() || "?")}
                  </span>
                  <div>
                    <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadAvatar(f); }} />
                    <button onClick={() => fileRef.current?.click()} disabled={uploadingAvatar}
                      className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 px-3.5 py-2 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50">
                      {uploadingAvatar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />} {t("set.photo.change")}
                    </button>
                    <p className="mt-1.5 text-xs text-zinc-400">{t("set.photo.hint")}</p>
                  </div>
                </div>
              </Card>

              <Card title={t("set.color.title")} desc={t("set.color.desc")}>
                <div className="flex items-center gap-4">
                  <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full text-xl font-semibold ring-4 ring-zinc-50" style={{ background: ac.bg, color: ac.fg }}>{(fullName.charAt(0) || "?").toUpperCase()}</span>
                  <div className="flex flex-wrap gap-2.5">
                    {AVATAR_COLORS.map((cc) => {
                      const active = cc.key === color;
                      return (
                        <button key={cc.key} title={cc.label} aria-label={cc.label}
                          onClick={() => { setColor(cc.key); saveSettings({ avatarColor: cc.key }, t("toast.color")); }}
                          className={`flex h-9 w-9 items-center justify-center rounded-full transition-transform ${active ? "ring-2 ring-zinc-900 ring-offset-2" : ""}`}
                          style={{ background: cc.bg }}>
                          {active && <Check className="h-4 w-4" style={{ color: cc.fg }} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </Card>

              <Card title={t("set.identity")}>
                <div className="space-y-4">
                  <Field label={t("set.fullname")}><input value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputCls} /></Field>
                  <Field label={t("set.email")}><input value={email} disabled className={inputCls + " cursor-not-allowed opacity-60"} /></Field>
                  <p className="text-xs text-zinc-400">{t("set.emailHint")}</p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <button onClick={saveProfile} disabled={savingProfile} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50">{savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {t("set.save")}</button>
                    <Link href="/dashboard/profile" className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:underline">{t("set.fullProfile")} <ChevronRight className="h-4 w-4" /></Link>
                  </div>
                </div>
              </Card>
            </PanneauReglages>
          )}

          {tab === "securite" && (
            <PanneauReglages>
              <Card title={t("set.pwd.title")} desc={t("set.pwd.desc")}>
                <div className="max-w-sm space-y-4">
                  {/* Identifiant CACHÉ juste avant le mot de passe actuel (09/11/2026) : sans lui, Chrome
                      prend la recherche du haut de page pour le champ « identifiant » et y colle
                      l'adresse du compte (vu sur la capture de Cyprien). Forme recommandée par Chromium
                      pour un changement de mot de passe. */}
                  {aUnMdp && <input type="email" name="username" autoComplete="username" value={email} readOnly hidden aria-hidden="true" tabIndex={-1} />}
                  {aUnMdp && (
                    <Field label={M.actuel}><div className="relative"><Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-300" /><input type="password" value={pwdActuel} onChange={(e) => setPwdActuel(e.target.value)} className={inputCls + " pl-9"} placeholder="••••••••" autoComplete="current-password" /></div></Field>
                  )}
                  <div>
                    <Field label={t("set.pwd.new")}><div className="relative"><Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-300" /><input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} className={inputCls + " pl-9"} placeholder="••••••••" autoComplete="new-password" aria-describedby="reglages-regles-mdp" /></div></Field>
                    <ReglesMotDePasse mdp={pwd} email={email} L={M} id="reglages-regles-mdp" />
                  </div>
                  {aUnMdp && <Turnstile ref={widgetMdp} onJeton={setCaptchaMdp} langue={lang} />}
                  <Field label={t("set.pwd.confirm")}><div className="relative"><Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-300" /><input type="password" value={pwd2} onChange={(e) => setPwd2(e.target.value)} className={inputCls + " pl-9"} placeholder="••••••••" autoComplete="new-password" /></div></Field>
                  <button onClick={savePassword} disabled={savingPwd || !pwd || !pwd2} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50">{savingPwd ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />} {t("set.pwd.update")}</button>
                </div>
              </Card>

              <Card title={AUTH_L.deuxFacteurs.titre} desc={AUTH_L.deuxFacteurs.desc}>
                <DeuxFacteurs L={AUTH_L.deuxFacteurs} lang={lang} />
              </Card>

              <Card title={t("set.email.title")} desc={t("set.email.desc")}>
                <div className="flex max-w-md flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="flex-1"><Field label={t("set.email.new")}><div className="relative"><Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-300" /><input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className={inputCls + " pl-9"} placeholder="email@email.com" /></div></Field></div>
                  <button onClick={saveEmail} disabled={savingEmail || !newEmail} className="inline-flex h-[42px] items-center gap-2 rounded-xl border border-zinc-200 px-4 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50">{savingEmail ? <Loader2 className="h-4 w-4 animate-spin" /> : t("set.email.send")}</button>
                </div>
              </Card>

              {/* Le contact d'urgence a quitté Santé › Sécurité (30/09/2026) : il sert à
                  l'enregistrement de sortie, sa place est avec la sécurité du compte. */}
              <ContactUrgence initial={{ nom: s(settings.contactUrgenceNom), tel: s(settings.contactUrgenceTel) }} />

              <Card title={t("set.session")}>
                <button onClick={signOut} className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-700 transition-colors hover:bg-red-50 hover:text-red-600"><LogOut className="h-4 w-4" /> {t("set.logout")}</button>
              </Card>
            </PanneauReglages>
          )}

          {tab === "notifications" && (
            <PanneauReglages>
              <Card title={t("set.notif.title")} desc={t("set.notif.desc")}>
                <div className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 p-4">
                  <div className="flex items-center gap-3">
                    <span className={`flex h-10 w-10 items-center justify-center rounded-full ${perm === "granted" ? "bg-emerald-100 text-emerald-600" : "bg-zinc-200 text-zinc-500"}`}><BellRing className="h-5 w-5" /></span>
                    <div>
                      <div className="text-sm font-semibold text-zinc-800">{perm === "granted" ? t("set.notif.on") : perm === "denied" ? t("set.notif.blocked") : perm === "unsupported" ? (iosAInstaller ? t("set.notif.off") : t("set.notif.unsupported")) : t("set.notif.off")}</div>
                      <div className="text-xs text-zinc-400">{perm === "denied" ? (natif ? (PUSH_NATIF_BLOQUE[lang as Lang] ?? PUSH_NATIF_BLOQUE.fr) : t("set.notif.hintBlocked")) : perm === "granted" ? t("set.notif.hintOn") : (perm === "unsupported" && iosAInstaller) ? (PWA_I18N[lang]?.pushInstallFirst ?? PWA_I18N.fr.pushInstallFirst) : t("set.notif.hintEnable")}</div>
                    </div>
                  </div>
                  {perm !== "granted" && perm !== "unsupported" && perm !== "denied" && <button onClick={askPermission} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">{t("set.notif.enable")}</button>}
                  {perm === "granted" && <Check className="h-5 w-5 text-emerald-600" />}
                </div>
                {natif && profile.notif_coach !== true && (() => {
                  const c = PUSH_NATIF_CONDITION[lang as Lang] ?? PUSH_NATIF_CONDITION.fr;
                  return (
                    <p className="mt-3 text-xs text-zinc-500">
                      {c.avant}<Link href="/dashboard/profile" className="font-semibold text-emerald-700 hover:underline">{c.interrupteur}</Link>{c.apres}
                    </p>
                  );
                })()}
              </Card>

              <Card title={lt("np.title")} desc={lt("np.desc")}>
                <div className="divide-y divide-zinc-100">
                  <ToggleRow label={lt("np.session")} desc={lt("np.sessionD")} on={sessionReminders} onToggle={() => togglePref("sessionReminders", !sessionReminders, setSessionReminders)} />
                  <ToggleRow label={lt("np.digest")} desc={lt("np.digestD")} on={weeklyDigest} onToggle={() => togglePref("weeklyDigest", !weeklyDigest, setWeeklyDigest)} />
                  <ToggleRow label={lt("np.recovery")} desc={lt("np.recoveryD")} on={recoveryAlerts} onToggle={() => togglePref("recoveryAlerts", !recoveryAlerts, setRecoveryAlerts)} />
                  <ToggleRow label={lt("np.coach")} desc={lt("np.coachD")} on={coachTips} onToggle={() => togglePref("coachTips", !coachTips, setCoachTips)} />
                </div>
              </Card>

              <Card title={t("set.sound.title")} desc={t("set.sound.desc")}>
                <button type="button" role="switch" aria-checked={sound} onClick={toggleSound} className="flex w-full items-center justify-between gap-4 text-left">
                  <span className="flex items-center gap-2.5">
                    {sound ? <Volume2 className="h-4 w-4 text-zinc-400" strokeWidth={1.75} /> : <VolumeX className="h-4 w-4 text-zinc-400" strokeWidth={1.75} />}
                    <span className="text-sm font-medium text-zinc-900">{t("set.sound.label")}</span>
                  </span>
                  <span className={`relative h-6 w-11 rounded-full transition-colors ${sound ? "bg-emerald-500" : "bg-zinc-300"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${sound ? "left-[22px]" : "left-0.5"}`} /></span>
                </button>
              </Card>
            </PanneauReglages>
          )}

          {tab === "confidentialite" && (
            <ControlesConfidentialite userId={userId} prive={(profile as { is_private?: boolean | null }).is_private === true} settings={settings} />
          )}

          {tab === "preferences" && (
            <PanneauReglages>
              <Card title={t("set.units.title")} desc={t("set.units.desc")}>
                <div className="inline-flex rounded-xl border border-zinc-200 p-1">
                  {(["metric", "imperial"] as const).map((k) => (
                    <button key={k} onClick={() => { setUnits(k); saveSettings({ unitSystem: k }, t("toast.units")); }}
                      className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${units === k ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>
                      {k === "metric" ? t("set.units.km") : t("set.units.mi")}
                    </button>
                  ))}
                </div>
              </Card>

              <Card title={t("set.week.title")} desc={t("set.week.desc")}>
                <div className="inline-flex rounded-xl border border-zinc-200 p-1">
                  {(["mon", "sun"] as const).map((k) => (
                    <button key={k} onClick={() => { setWeekStart(k); saveSettings({ weekStart: k }, t("toast.saved")); }}
                      className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${weekStart === k ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>
                      {k === "mon" ? t("set.week.mon") : t("set.week.sun")}
                    </button>
                  ))}
                </div>
              </Card>

              <Card title={t("set.lang.title")} desc={t("set.lang.desc")}>
                <div className="max-w-xs">
                  <Field label={t("set.lang.label")}>
                    <select value={lang} onChange={(e) => changeLang(e.target.value as Lang)} className={inputCls}>
                      {languageOptions.map((o) => (
                        <option key={o.value} value={o.value}>{o.value.toUpperCase()} · {o.label}</option>
                      ))}
                    </select>
                  </Field>
                </div>
              </Card>

            </PanneauReglages>
          )}

          {tab === "connexions" && (
            <PanneauReglages>
            <Card title={t("set.conn.title")} desc={t("set.conn.desc")}>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-100 p-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-900 text-white"><Watch className="h-5 w-5" /></span>
                  <div>
                    <div className="text-sm font-semibold text-zinc-900">intervals.icu / Garmin</div>
                    <div className={`text-xs font-semibold ${intervalsOn ? "text-emerald-600" : "text-zinc-400"}`}>{intervalsOn ? `● ${t("set.conn.connected")}` : `○ ${t("set.conn.disconnected")}`}</div>
                  </div>
                </div>
                <Link href="/dashboard/sync" className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-3.5 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50">{intervalsOn ? t("set.conn.manage") : t("set.conn.connect")} <ExternalLink className="h-3.5 w-3.5" /></Link>
              </div>
            </Card>
            <AbonnementCalendrier lang={lang} />
            </PanneauReglages>
          )}

          {tab === "compte" && (
            <>
              <PanneauReglages>
              <Card title={t("set.sub.title")}>
                <div className="flex items-center justify-between gap-3 rounded-xl bg-zinc-50 p-4">
                  <div>
                    <div className="text-[13px] text-zinc-500">{t("set.sub.current")}</div>
                    <div className="text-lg font-semibold capitalize text-zinc-900">{tier === "free" ? t("set.sub.free") : tier}</div>
                  </div>
                  <CreditCard className="h-5 w-5 text-zinc-400" strokeWidth={1.5} />
                </div>
                {/* La date d'inscription, écrite sur son jour UTC : le serveur (autre fuseau) et le
                    navigateur rendent le même texte, sans erreur d'hydratation la nuit. */}
                {createdAt && <p className="mt-3 text-xs text-zinc-500">{t("set.sub.since")} {formatInstant(createdAt, lang, fuseau, { day: "numeric", month: "long", year: "numeric" })}</p>}
                {/* Résilier, changer de formule, factures : tout vit dans Profil › Abonnement. On y
                    menait seulement par le menu du profil ; on le cherchait ici. */}
                <Link href="/dashboard/profile?onglet=abonnement" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:underline">
                  {lt("gererAbo")} <ChevronRight className="h-4 w-4" />
                </Link>
              </Card>

              {/* L'accord IA se retire ici aussi simplement qu'il s'est donné (RGPD art. 7(3), 06/12/2026). */}
              <Card title={(ACCORD_IA[lang as Lang] ?? ACCORD_IA.fr).titre}>
                <AccordIA lang={lang as Lang} etat={etatIA} variante="reglage" />
              </Card>

              {/* Une adresse pour nous joindre, sans quitter l'appli (17/12/2026) : source unique,
                  l'identité de l'éditeur (`lib/brand/editeur`). */}
              <Card title={lt("contact")}>
                <p className="text-sm text-zinc-600">
                  {lt("contactD")}{" "}
                  <a href={`mailto:${EDITEUR.email}`} className="font-semibold text-emerald-700 underline underline-offset-2">{EDITEUR.email}</a>
                </p>
              </Card>
              </PanneauReglages>

              <PanneauReglages danger>

              <Card title={t("set.danger.title")} desc={t("set.danger.desc")}>
                <div id={ANCRE_SUPPRESSION} className="scroll-mt-24">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-500" strokeWidth={1.75} />
                    <div className="flex-1">
                      <div className="text-sm font-semibold text-red-800">{t("set.danger.delete")}</div>
                      {/* « Tape DELETE pour confirmer » : le verbe manquait (« DELETE to confirm »). Le mot
                          reste en gras, à sa place dans la phrase de chaque langue. */}
                      <p className="mt-0.5 text-xs text-red-600">{t("set.danger.confirm").split("{mot}")[0]}<b>{motSuppression(lang)}</b>{t("set.danger.confirm").split("{mot}")[1] ?? ""}</p>
                      {/* ⚠️ UN ABONNEMENT PRIS DANS L'APPLI DES STORES NE S'ARRÊTE PAS AVEC LE COMPTE
                          (02/12/2026). `/api/account/delete` résilie l'abonnement Stripe ; Apple et
                          Google, eux, gardent la main sur le leur. Sans cette phrase, quelqu'un
                          supprimait son compte et restait prélevé par le store. */}
                      {tier !== "free" && <p className="mt-2 text-xs leading-relaxed text-red-700">{t("set.danger.store")}</p>}
                      {/* Dans l'appli, le lien direct vers les abonnements du store du téléphone, que
                          l'aide d'Apple recommande à cet endroit (règle 5.1.1(v), 03/12/2026). */}
                      {tier !== "free" && plateforme && <a href={GESTION_ABONNEMENTS[plateforme]} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-red-800 underline underline-offset-2">{(ACHAT_NATIF[lang as Lang] ?? ACHAT_NATIF.fr).gerer} <ExternalLink className="h-3.5 w-3.5" /></a>}
                      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                        <input value={delText} onChange={(e) => setDelText(e.target.value)} placeholder={motSuppression(lang)} className="rounded-lg border border-red-200 bg-white px-3 py-2 text-sm outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100 sm:w-48" />
                        <button onClick={deleteAccount} disabled={!suppressionConfirmee(delText, lang) || deleting} className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40">{deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} {t("set.danger.cta")}</button>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
              </PanneauReglages>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
