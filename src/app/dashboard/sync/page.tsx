"use client";

import { useState, useEffect, useLayoutEffect, useCallback, useRef } from "react";
import { motion } from "framer-motion";
import { Watch, RefreshCw, CheckCircle2, Activity, Heart, Moon, Battery, AlertCircle, Upload, Clock, Link2, Footprints, Mountain, Bike, Waves, XCircle, type LucideIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useT } from "@/lib/i18n/LanguageProvider";
import { marqueConnue, type MarqueId } from "@/app/onboarding/marquesMontre";
import { CLE_MARQUE_A_RELIER } from "@/lib/intervals/premierImport";
import { DonneesDemandees } from "@/components/intervals/DonneesDemandees";
import { CompteRelie } from "@/components/intervals/CompteRelie";
import { CartePolar, type EtatPolar } from "@/components/polar/CartePolar";
import { POLAR_I18N } from "@/components/polar/polarI18n";
import { CarteGarmin, type EtatGarmin } from "@/components/garmin/CarteGarmin";
import { LienAnciennesGarmin } from "@/components/garmin/AnciennesGarmin";
import { GARMIN_I18N } from "@/components/garmin/garminI18n";
import { CarteHammerhead, type EtatHammerhead } from "@/components/hammerhead/CarteHammerhead";
import { HAMMERHEAD_I18N } from "@/components/hammerhead/hammerheadI18n";
import { APPLE_SANTE_I18N } from "@/components/appleSante/appleSanteI18n";
import { HEALTH_CONNECT_I18N } from "@/components/appleSante/healthConnectI18n";
import type { Carnet } from "@/lib/natif/appleSante";
import { CarteAppleSante } from "@/components/appleSante/CarteAppleSante";
import { CarteWahoo, type EtatWahoo } from "@/components/wahoo/CarteWahoo";
import { WAHOO_I18N } from "@/components/wahoo/wahooI18n";
import { EVENEMENT_SYNCHRO, demanderPremierImport } from "@/lib/intervals/premierImport";
import { SY, SY_ETAT, fillY } from "./syncI18n";
import { actionPour, codeDeReponse, type CodeEchecSynchro } from "@/lib/intervals/echecSynchro";
import { avecUnite, nombre } from "@/lib/intervals/affichageSeance";
import { formatDateCivile } from "@/lib/time/fuseau";
import { cleanActivityName } from "@/lib/utils/activityName";

// ── Types ──────────────────────────────────────────────────────────────────────
interface SyncStats {
  workouts: number;
  hrv: number;
  sleep: number;
  period?: { oldest: string; newest: string };
  fetched?: { activities: number; wellness: number };
  valid_activities?: number;
  errors?: string[];
  raw_sample?: { id: string; type: string; name: string; start_date_local: string; distance: number }[];
}

interface RecentActivity {
  id: string;
  name?: string;
  type?: string;
  date?: string;
  distance_km?: number;
  duration_min?: number;
  avg_hr?: number;
  tss?: number;
  training_effect?: number;
  vertical_oscillation_cm?: number;
  ground_contact_time_ms?: number;
}

interface WellnessDay {
  date: string;
  /** Dans LA mesure de l'athlète (rMSSD, ou SDNN d'Apple Watch) — voir lib/health/vfc. */
  hrv?: number;
  sleep_h?: number;
  sleep_score?: number;
  body_battery?: number;
  spo2?: number;
  /** Position face à SA base (zone normale ± 6 %), calculée par le serveur. */
  state?: "recovery" | "optimal" | "competition" | null;
}

/**
 * Les couleurs de l'état. ⚠️ Elles étaient tirées de seuils ABSOLUS (> 80 ms vert, > 55
 * bleu, sinon « Récup ») : une SDNN d'Apple Watch était presque toujours « Récup », et un
 * coureur à 90 ms de base presque toujours « Optimal ». L'état vient désormais du serveur,
 * relatif à la base de l'athlète.
 */
const ETAT_VFC = {
  competition: { cle: "state.optimal", badge: "text-emerald-600 bg-emerald-50", valeur: "text-emerald-600" },
  optimal: { cle: "state.correct", badge: "text-blue-600 bg-blue-50", valeur: "text-blue-600" },
  recovery: { cle: "state.recup", badge: "text-orange-600 bg-orange-50", valeur: "text-orange-500" },
} as const;

// ── Helpers ────────────────────────────────────────────────────────────────────
function fmtDuration(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h}h${String(m).padStart(2, "0")}` : `${m}min`;
}

/** L'icône d'une activité — dessinée, plus d'emoji (29/09/2026 : « ça fait trop IA »). */
function activityIcon(type?: string): LucideIcon {
  const t = String(type ?? "").toLowerCase();
  if (t.includes("trail")) return Mountain;
  if (t.includes("ride")) return Bike;
  if (t.includes("swim")) return Waves;
  if (!t || t.includes("run") || t.includes("hike") || t.includes("walk")) return Footprints;
  return Activity;
}

// ── Component ──────────────────────────────────────────────────────────────────
/**
 * Les retours de `/api/intervals/oauth/callback` et les familles de portées. Rien d'autre ne
 * s'affiche : l'adresse est modifiable par n'importe qui, elle ne choisit qu'un message connu.
 */
const STATUTS_OAUTH = ["ok", "partiel", "refuse", "invalide", "erreur", "indisponible"] as const;
const FAMILLES_OAUTH = ["activity", "wellness", "calendar", "settings"] as const;
/** Chargée seulement tant qu'aucune séance n'est arrivée : ses textes n'alourdissent pas la page des autres. */
const CarteRelierMontre = dynamic(() => import("@/components/intervals/CarteRelierMontre").then((m) => m.CarteRelierMontre), { ssr: false });
/** Chargée seulement tant que rien n'est relié : elle reprend les phrases de l'étape Montre du questionnaire. */
const CarteAutoriser = dynamic(() => import("@/components/intervals/CarteAutoriser").then((m) => m.CarteAutoriser), { ssr: false });

type RetourOAuth = { statut: (typeof STATUTS_OAUTH)[number]; manque: string[]; inscription: boolean; deplace: boolean };

export default function SyncPage() {
  const { lang } = useT();
  const d = SY[lang] ?? SY.fr;
  const ty = (k: string, p?: Record<string, string | number>) => fillY(d[k] ?? k, p);
  const e = SY_ETAT[lang as keyof typeof SY_ETAT] ?? SY_ETAT.fr;
  // L'aide cite l'onglet et le bouton par LEUR libellé affiché, jamais par un nom traduit à part
  // (« Configuration tab » alors que l'onglet anglais s'appelait « Setup », relecture du 24/12/2026).
  const textesCompte = { relie: d["cpt.relie"], pasMoi: d["cpt.pasMoi"], pasMoiAide: fillY(d["cpt.pasMoiAide"], { onglet: d["tab.setup"], bouton: d["disconnect"] }) };
  /** « il y a 3 min », « hier »… dans la langue du coureur. Rendu dans le navigateur seulement
   *  (valeurs lues après le chargement) : pas d'écart serveur/navigateur (#418). */
  const quand = (iso: string): string => {
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return "—";
    const s = Math.round((t - Date.now()) / 1000);
    const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
    const a = Math.abs(s);
    if (a < 60) return rtf.format(Math.min(0, s), "second");
    if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
    if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
    if (a < 7 * 86400) return rtf.format(Math.round(s / 86400), "day");
    return new Date(t).toLocaleDateString(lang, { day: "numeric", month: "long" });
  };
  const [configured, setConfigured] = useState<boolean | null>(null);
  // Polar en direct : `null` tant que la carte n'a pas lu son statut. Sans lui, un coureur relié à
  // Polar lisait « Compte Polar relié » ET « Ta montre n'est pas encore reliée » (relecture du 24/12/2026).
  const [polar, setPolar] = useState<EtatPolar | null>(null);
  // Garmin en direct : même règle, `null` tant que la carte n'a pas lu son statut.
  const [garmin, setGarmin] = useState<EtatGarmin | null>(null);
  // Hammerhead et Wahoo : surtout des compteurs de vélo. Reliés, ils se disent, mais la carte « relie ta montre » reste.
  const [hammerhead, setHammerhead] = useState<EtatHammerhead | null>(null);
  const [wahoo, setWahoo] = useState<EtatWahoo | null>(null);
  // Apple Santé (appli iPhone) ou Health Connect (appli Android) : relié, la carte « autorise Intervals.icu » se replie.
  const [carnet, setCarnet] = useState<Carnet | null>(null);
  const appleSante = carnet !== null;
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState(0); // 0-100
  const [syncResult, setSyncResult] = useState<SyncStats | null>(null);
  // Une CAUSE, traduite à l'affichage, jamais le texte français de la route (16/12/2026).
  const [syncError, setSyncError] = useState<CodeEchecSynchro | null>(null);
  // ⚠️ DOUBLE CLIC : `setSyncing(true)` ne désactive le bouton qu'au rendu suivant ; deux clics
  // rapprochés lançaient deux synchronisations qui se croisaient. Le verrou est synchrone.
  const syncEnCours = useRef(false);
  const [donneesIllisibles, setDonneesIllisibles] = useState(false);
  const [credsIllisibles, setCredsIllisibles] = useState(false);
  const [disconnectEchec, setDisconnectEchec] = useState(false);
  // Quand la dernière séance de montre est ARRIVÉE (`/api/intervals/status`), et la dernière
  // vérification réussie de ce navigateur (AutoSync). Mesures, jamais une valeur par défaut.
  const [derniereSeance, setDerniereSeance] = useState<{ recueLe: string; date: string } | null | "illisible" | undefined>(undefined);
  const [derniereVerif, setDerniereVerif] = useState<number | null>(null);
  const [days, setDays] = useState(30);
  const [activities, setActivities] = useState<RecentActivity[]>([]);
  const [wellness, setWellness] = useState<WellnessDay[]>([]);
  const [metriqueVfc, setMetriqueVfc] = useState<"rmssd" | "sdnn" | null>(null);
  // ⚠️ `true` DÈS LE PREMIER RENDU (16/12/2026) : à `false`, la page affichait « Aucune activité —
  // synchronisez » pendant les 3 à 8 s du premier chargement, à un coureur qui en a 186.
  const [loadingData, setLoadingData] = useState(true);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"activities" | "wellness" | "setup">("activities");

  // ⚠️ Plus de formulaire de clé API depuis le 02/12/2026 : les conditions d'API d'intervals.icu
  // (31/12/2026) imposent OAuth à une application utilisée par plusieurs athlètes.
  // Compte gratuit : rien ne part sur la montre, les gestes ne le promettent pas.
  const [envoiCompris, setEnvoiCompris] = useState(true);
  const sansEnvoi = envoiCompris ? undefined : (GARMIN_I18N[lang] ?? GARMIN_I18N.fr).envoiFormule;
  const [existingCreds, setExistingCreds] = useState<{ athleteId: string | null; apiKeyMasked: string | null; mode?: "oauth" | "cle" | null; coupee?: boolean; compte?: string | null; detacheeLe?: string | null } | null>(null);
  // Connexion en un clic (OAuth) : proposée seulement si l'application est configurée.
  const [oauth, setOauth] = useState(false);
  const [retourOAuth, setRetourOAuth] = useState<RetourOAuth | null>(null);
  // La montre choisie au questionnaire, qu'il reste à relier à intervals.icu (22/12/2026). Gardée
  // pour l'onglet : un rechargement ne doit pas faire disparaître le dernier geste.
  const [marqueARelier, setMarqueARelier] = useState<MarqueId | null>(null);
  // Onglet « Ma montre » : relier une AUTRE montre, ou revoir les gestes de la sienne (25/12/2026).
  const [autreMontre, setAutreMontre] = useState(false);
  const [marqueAutre, setMarqueAutre] = useState<MarqueId | null>(null);
  // Un retour de l'écran de Polar (`?polar=…`) : sa carte le dit, elle ne doit donc pas être masquée.
  // ⚠️ `useLayoutEffect` : la carte Polar efface ce paramètre de l'adresse dans son `useEffect`, qui
  // passe APRÈS tous les effets de mise en page. Un `useEffect` d'ici lirait une adresse déjà nettoyée.
  const [retourPolar, setRetourPolar] = useState(false);
  const [retourGarmin, setRetourGarmin] = useState(false);
  const [retourHammerhead, setRetourHammerhead] = useState(false);
  const [retourWahoo, setRetourWahoo] = useState(false);
  useLayoutEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has("polar")) setRetourPolar(true);
    if (q.has("garmin")) setRetourGarmin(true);
    if (q.has("hammerhead")) setRetourHammerhead(true);
    if (q.has("wahoo")) setRetourWahoo(true);
  }, []);
  // « Relier ma montre » d'un échec de synchronisation : l'autorisation se refait dans « Ma montre ».
  const cibleAutoriser = useRef<HTMLElement | null>(null);
  const [allerAutoriser, setAllerAutoriser] = useState(0);
  const [ancien, setAncien] = useState(false);
  const [periodeChangee, setPeriodeChangee] = useState(false);
  const [deconnexions, setDeconnexions] = useState(0);
  useEffect(() => { if (!allerAutoriser) return; cibleAutoriser.current?.scrollIntoView({ block: "center" }); cibleAutoriser.current?.focus({ preventScroll: true }); }, [allerAutoriser]);

  // ⚠️ UNE PANNE N'EST PAS « NON CONFIGURÉ » (08/11/2026). Une réponse ratée affichait
  // « Non configuré » à un athlète dont la montre est branchée : elle affiche maintenant
  // « Statut illisible, réessaie plus tard ». PAS DE RÉESSAI AUTOMATIQUE : trois relectures
  // indépendantes ont trouvé, à chaque version, un minuteur qui survivait (démontage, deux
  // appels en vol, Strict Mode). Seul reste un JETON DE GÉNÉRATION : chaque appel, et le
  // démontage, invalide les réponses précédentes — une vieille réponse arrivée en retard
  // n'écrase plus la nouvelle, et rien ne touche l'état d'une page quittée.
  const generationStatut = useRef(0);
  const [statutIllisible, setStatutIllisible] = useState(false);
  function checkStatus() {
    const g = ++generationStatut.current;
    setStatutIllisible(false);
    fetch("/api/intervals/status")
      .then(async r => {
        if (!r.ok) throw new Error(String(r.status));
        const d = await r.json();
        if (g !== generationStatut.current) return;
        setConfigured(d.configured ?? false); setOauth(d.oauth === true); setEnvoiCompris(d.envoiCompris !== false);
        setDerniereSeance(d.derniereSeance === "illisible" || d.derniereSeance === null || (d.derniereSeance && typeof d.derniereSeance.recueLe === "string") ? d.derniereSeance : undefined);
        try { const v = Number(localStorage.getItem("rte_last_auto_sync")); setDerniereVerif(v > 0 ? v : null); } catch { /* stockage refusé */ }
      })
      .catch(() => {
        if (g !== generationStatut.current) return;
        setConfigured(null); setStatutIllisible(true);
      });
  }
  useEffect(() => () => { generationStatut.current++; }, []);

  // Check if Intervals.icu is configured
  useEffect(() => {
    checkStatus();
    // Load existing credentials (masked)
    // ⚠️ Une réponse ratée n'est pas « aucun identifiant » : l'écran le dit.
    fetch("/api/intervals/credentials")
      .then(async r => {
        if (!r.ok) throw new Error(String(r.status));
        const d = await r.json();
        setExistingCreds({
          athleteId: d.athleteId, apiKeyMasked: d.apiKeyMasked, mode: d.mode ?? null, coupee: d.coupee === true,
          // Le nom du compte relié et la date d'un détachement : des chaînes ou rien, jamais une valeur supposée.
          compte: typeof d.compte === "string" && d.compte ? d.compte : null,
          detacheeLe: typeof d.detacheeLe === "string" && !Number.isNaN(Date.parse(d.detacheeLe)) ? d.detacheeLe : null,
        });
      })
      .catch(() => setCredsIllisibles(true));
  }, []);

  // Retour de l'écran d'autorisation d'intervals.icu : on lit le statut, puis l'adresse
  // redevient propre (un rechargement ne réaffiche pas le message).
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const statut = p.get("intervals");
    let marque = marqueConnue(p.get("marque"));
    try {
      if (marque) sessionStorage.setItem(CLE_MARQUE_A_RELIER, marque);
      else marque = marqueConnue(sessionStorage.getItem(CLE_MARQUE_A_RELIER));
    } catch { /* stockage refusé : la carte vit jusqu'au rechargement */ }
    setMarqueARelier(marque);
    if (!statut || !(STATUTS_OAUTH as readonly string[]).includes(statut)) return;
    const manque = (p.get("manque") ?? "").split(",").filter((m) => (FAMILLES_OAUTH as readonly string[]).includes(m));
    setRetourOAuth({ statut: statut as RetourOAuth["statut"], manque, inscription: p.get("depuis") === "inscription", deplace: p.get("deplace") === "1" });
    // La montre vient d'être reliée : l'historique complet est dû, même si des séances
    // sont déjà en base (un GPX importé avant). AutoSync s'en charge, sans bouton. Pas si
    // l'accès aux activités a été décoché : l'import échouerait en boucle.
    if (statut === "ok" || (statut === "partiel" && !manque.includes("activity"))) demanderPremierImport(window.localStorage);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function handleDeleteCredentials() {
    if (!confirm(d["cf.delete"])) return;
    setDisconnectEchec(false);
    // ⚠️ La réponse est LUE : un refus laissait l'écran dire « déconnecté » alors que la
    // montre restait reliée (identifiants toujours en base).
    const ok = await fetch("/api/intervals/credentials", { method: "DELETE" }).then(r => r.ok).catch(() => false);
    if (!ok) { setDisconnectEchec(true); return; }
    setExistingCreds(null);
    // Le bandeau « ta montre est autorisée » d'un retour récent ne doit pas survivre à la déconnexion.
    setRetourOAuth(null);
    // La carte Polar relit son statut : elle disait encore « ta montre est déjà reliée par intervals.icu ».
    setDeconnexions((n) => n + 1);
    checkStatus();
  }

  // Load recent data from Supabase
  const loadData = useCallback(async () => {
    setLoadingData(true);
    // ⚠️ UNE PANNE N'EST PAS « AUCUNE ACTIVITÉ » (16/12/2026) : une réponse ratée laissait la
    // liste vide et « synchronisez pour importer vos données » — le coureur relançait une
    // synchro qui n'y pouvait rien. Elle s'affiche maintenant comme une panne.
    let panne = false;
    try {
      const [actRes, wellRes] = await Promise.all([
        fetch(`/api/intervals/data?type=activities&days=${days}`),
        fetch(`/api/intervals/data?type=wellness&days=${days}`),
      ]);
      if (actRes.ok) { const d = await actRes.json(); setActivities(d.activities ?? []); } else panne = true;
      if (wellRes.ok) { const d = await wellRes.json(); setWellness(d.wellness ?? []); setMetriqueVfc(d.metriqueVfc ?? null); } else panne = true;
    } catch {
      panne = true;
    } finally {
      setDonneesIllisibles(panne);
      setLoadingData(false);
    }
  }, [days]);

  useEffect(() => { loadData(); }, [loadData]);

  // Rien sur la période affichée : y a-t-il plus ancien ? Montre détachée depuis deux mois, vieux GPX importé : sans
  // cette lecture, la barre et les onglets disparaissaient avec l'historique. Une lecture ratée ne cache rien.
  useEffect(() => {
    if (loadingData || (configured === null && !statutIllisible) || activities.length > 0 || ancien) return;
    let vivant = true;
    fetch("/api/intervals/data?type=activities&days=730")
      .then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((j) => { if (vivant && (j.activities ?? []).length > 0) setAncien(true); })
      .catch(() => { if (vivant) setAncien(true); });
    return () => { vivant = false; };
  }, [loadingData, configured, statutIllisible, activities.length, ancien]);

  // ⚠️ CETTE LISTE NE SE RELISAIT JAMAIS SEULE (09/11/2026). Elle est chargée par le
  // navigateur, une fois : ce que la synchronisation automatique importait ensuite n'y
  // apparaissait qu'après un clic sur « Synchroniser » — ce qu'a dû faire le frère de
  // Cyprien en arrivant, montre tout juste reliée. AutoSync prévient maintenant.
  useEffect(() => {
    const relire = () => { loadData(); };
    window.addEventListener(EVENEMENT_SYNCHRO, relire);
    return () => window.removeEventListener(EVENEMENT_SYNCHRO, relire);
  }, [loadData]);

  // Une première séance arrivée change aussi le statut : la carte « Relie ta montre » s'efface.
  useEffect(() => {
    const surSynchro = () => { checkStatus(); };
    window.addEventListener(EVENEMENT_SYNCHRO, surSynchro);
    return () => window.removeEventListener(EVENEMENT_SYNCHRO, surSynchro);
  }, []);

  // Autorisé, mais rien reçu encore : « ta montre est reliée » serait faux, la carte prend la place.
  const montreARelier = derniereSeance == null;
  const choisirMarque = (m: MarqueId) => {
    setMarqueARelier(m);
    try { sessionStorage.setItem(CLE_MARQUE_A_RELIER, m); } catch { /* stockage refusé : redemandée au rechargement */ }
  };
  const accesActivites = !retourOAuth?.manque.includes("activity");
  // « Reliée » = par intervals.icu OU en direct (Polar, Garmin). Tant que l'un d'eux n'est pas lu, on ne
  // l'affirme pas : `null` (vérification en cours, ou lecture ratée).
  const directe = polar === "reliee" || garmin === "reliee" || garmin === "coupee";
  const reliee: boolean | null = configured === true || directe ? true
    : configured === null || polar === null || garmin === null || polar === "illisible" || garmin === "illisible" ? null : false;
  const liaisonIllisible = statutIllisible || polar === "illisible" || garmin === "illisible";
  const directSeul = configured === false && directe;
  const carteMontre = derniereSeance === null && configured === true && accesActivites;
  // ── CE QU'UN NOUVEAU COUREUR VOIT (25/12/2026) ──
  // Rien de relié : UNE carte, un bouton. Une lecture Polar en panne (`illisible`) ne cache pas la carte :
  // sans elle, plus aucun bouton pour relier sa montre. Relié en direct seulement, on n'est pas « à autoriser ».
  const aAutoriser = configured === false && polar !== null && garmin !== null && !directe;
  // Une séance de montre est bien ARRIVÉE (ni `null`, ni lecture ratée) : seul cas où l'on dit « reliée ».
  const seanceRecue = derniereSeance != null && derniereSeance !== "illisible";
  // Garmin relié mais coupé : plus rien n'arrive, la pastille verte serait fausse.
  const montreVue = polar === "reliee" || garmin === "reliee" || (configured === true && seanceRecue);
  // Pas encore répondu, ou statut en panne : Polar relié se dit quand même (relecture du 25/12/2026, la pastille
  // affichait « Montre non reliée » à un coureur Polar tant qu'intervals.icu n'avait pas répondu).
  // Ce que dit la pastille. Autorisé sans séance : « Pacevo est autorisé », pas « en attente de ta sortie » (c'est
  // la montre qu'il reste à relier, pas une sortie à faire).
  const pastille = reliee === null ? (liaisonIllisible ? "illisible" : "verif") : configured === true && seanceRecue ? "reliee" : garmin === "reliee" ? "garmin" : polar === "reliee" ? "polar" : garmin === "coupee" ? "coupee" : configured === true ? "autorise" : hammerhead === "reliee" ? "hammerhead" : wahoo === "reliee" ? "wahoo" : hammerhead === "coupee" || wahoo === "coupee" ? "coupee" : "nonReliee";
  // Relié par le téléphone seul : à dire ici aussi, sinon la page dit « relié » et « non reliée » à la fois.
  const appleVue = appleSante && pastille === "nonReliee";
  // La période, « Synchroniser » et les onglets ne s'affichent que s'ils servent : une barre grisée et
  // trois onglets vides sous la carte noyaient le seul geste à faire. Quelqu'un qui a déjà des données
  // (GPX importé, montre détachée) les garde, MÊME hors de la période affichée : `ancien` regarde les deux ans que
  // la barre propose, `periodeChangee` évite qu'elle disparaisse sous le doigt.
  const aDesDonnees = activities.length > 0 || wellness.length > 0 || ancien || periodeChangee;
  const barreVisible = !directSeul && ((configured === true && !carteMontre) || aDesDonnees);
  const ongletsVisibles = configured === true || directe || aDesDonnees || statutIllisible;
  const ongletVu = ongletsVisibles ? activeTab : "activities";
  // Autorisé chez intervals.icu sans Polar en direct : la carte Polar ne dirait que « ta montre est déjà
  // reliée par intervals.icu », juste sous « Relie ta Garmin ». Masquée, sauf pour annoncer un retour de Polar.
  // Avant la réponse, elle attend aussi (sinon elle apparaît puis disparaît).
  const sansCarteDirecte = configured === true || (configured === null && !statutIllisible);
  const cacherPolar = sansCarteDirecte && polar !== "reliee" && !retourPolar;
  const cacherGarmin = sansCarteDirecte && garmin !== "reliee" && garmin !== "coupee" && !retourGarmin;
  const cacherHammerhead = sansCarteDirecte && hammerhead !== "reliee" && hammerhead !== "coupee" && !retourHammerhead;
  const cacherWahoo = sansCarteDirecte && wahoo !== "reliee" && wahoo !== "coupee" && !retourWahoo;
  // Refus, expiration ou erreur alors que la carte d'autorisation n'est pas à l'écran : le bouton est dans « Ma montre ».
  const boutonDansOnglet = oauth && (configured === true || directSeul);

  // Pourquoi la montre n'est plus reliée. Dans la carte d'autorisation ; ou dans « Ma montre » pour qui a Polar en
  // direct, à qui la carte ne s'affiche pas (relecture du 25/12/2026 : l'avis n'existait plus nulle part pour lui).
  const avisLiaison = (
    <>
      {/* Montre détachée parce que le compte intervals.icu a été relié à un AUTRE compte Pacevo : on dit pourquoi. */}
      {existingCreds?.detacheeLe && (
        <p role="status" className="mb-4 mt-3 max-w-prose rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">{fillY(d["det.autre"], { date: new Date(existingCreds.detacheeLe).toLocaleDateString(lang, { day: "numeric", month: "long" }) })}</p>
      )}
      {/* Clé API collée refusée depuis le 31/12/2026 : la montre n'est plus reliée, on dit pourquoi. */}
      {existingCreds?.mode === "cle" && existingCreds.coupee && (
        <p role="status" className="mb-4 mt-3 max-w-prose rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">{d["cle.coupee"]}</p>
      )}
    </>
  );

  async function handleSync() {
    if (syncEnCours.current) return;
    syncEnCours.current = true;
    setSyncing(true);
    setSyncError(null);
    setSyncResult(null);
    setSyncProgress(0);

    // Split into 90-day chunks to avoid Railway 30s timeout
    const CHUNK = 90;
    const chunks: { oldest: string; newest: string }[] = [];
    const now = new Date();
    for (let offset = 0; offset < days; offset += CHUNK) {
      const chunkDays = Math.min(CHUNK, days - offset);
      // ⚠️ La tranche la plus récente va jusqu'au LENDEMAIN UTC : `newest` est un jour local
      // pour intervals.icu, et une sortie courue juste après minuit à Paris porte encore la
      // veille en UTC (même règle que lib/intervals/echecSynchro › plageSynchro).
      const newest = new Date(now.getTime() - (offset === 0 ? -1 : offset) * 86400000);
      const oldest = new Date(now.getTime() - (offset + chunkDays) * 86400000);
      chunks.unshift({
        oldest: oldest.toISOString().split("T")[0],
        newest: newest.toISOString().split("T")[0],
      });
    }

    const totals = { workouts: 0, hrv: 0, sleep: 0 };
    const allErrors: string[] = [];
    let echecSync: CodeEchecSynchro | null = null;
    let faites = 0;

    try {
      for (let i = 0; i < chunks.length; i++) {
        const { oldest, newest } = chunks[i];
        let res: Response;
        try { res = await fetch(`/api/intervals/sync?oldest=${oldest}&newest=${newest}`); }
        catch { echecSync = "serveur"; break; }
        // ⚠️ Le corps peut ne PAS être du JSON (504 de Vercel en HTML) : `res.json()` levait, et
        // l'écran affichait « SyntaxError: Unexpected token '<' ».
        const data = await res.json().catch(() => null);
        if (!res.ok || !data) { echecSync = codeDeReponse(res.status, data); break; }
        // « Pas de montre » se répond 200 avec un drapeau (ce n'est pas une panne) : on bascule
        // sur l'invitation à relier la montre, l'utilisateur a cliqué exprès.
        if (data.configured === false) { setConfigured(false); break; }
        totals.workouts += data.synced?.workouts ?? 0;
        totals.hrv += data.synced?.hrv ?? 0;
        totals.sleep += data.synced?.sleep ?? 0;
        if (data.errors?.length) allErrors.push(...data.errors);
        faites++;
        setSyncProgress(Math.round(((i + 1) / chunks.length) * 100));
      }

      // Ce qui a été importé avant l'échec reste dit : on ne cache pas un succès partiel.
      if (faites > 0) {
        setSyncResult({ ...totals, errors: allErrors });
        setLastSyncTime(new Date().toLocaleString(lang));
        try { localStorage.setItem("rte_last_auto_sync", String(Date.now())); } catch { /* stockage refusé */ }
        setDerniereVerif(Date.now());
      }
      setSyncError(echecSync);
      if (faites > 0) { await loadData(); checkStatus(); }
    } catch {
      setSyncError("serveur");
    } finally {
      syncEnCours.current = false;
      setSyncing(false);
    }
  }

  async function handleFileUpload(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch("/api/intervals/import-gpx", { method: "POST", body: formData });
      // Le corps peut ne pas être du JSON (504 en HTML) ; la cause se traduit, jamais le texte
      // français de la route (16/12/2026).
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        alert(ty("al.imported", { name: data.name ?? file.name }));
        setAncien(true); // sa date peut être hors de la période : la barre doit permettre de la retrouver
        loadData();
      } else {
        const cle = `gpx.${String(data?.code ?? "")}` as keyof typeof e;
        const cause = cle in e ? e[cle] : data?.code === "session" ? e["err.session"] : data?.code === "accord_sante_requis" ? e["err.accord_sante_requis"] : d["al.importFail"];
        alert(cause);
      }
    } catch {
      alert(d["al.importFail"]);
    }
  }

  return (
    <div>
      <div className="max-w-5xl mx-auto space-y-6">

        {/* ── Header ── */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-zinc-900 text-white">
              <Watch className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">{d["title"]}</h1>
              <p className="mt-0.5 max-w-prose text-sm text-zinc-500">{d["sub"]}</p>
            </div>
          </div>

          {/* L'état en trois mots (25/12/2026). « Intervals.icu connecté » clignotait en vert alors que la montre
              n'était pas encore reliée, et « Non configuré » s'affichait en rouge à qui avait seulement remis à plus
              tard. « Montre reliée » ne se dit que si une séance est arrivée, ou par Polar en direct. */}
          <div className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium ${
            (reliee !== null && montreVue) || appleVue ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-zinc-200 bg-zinc-50 text-zinc-600"
          }`}>
            {reliee === null ? (liaisonIllisible ? <AlertCircle aria-hidden="true" className="h-4 w-4" /> : <RefreshCw aria-hidden="true" className="h-4 w-4 animate-spin" />)
              : <span aria-hidden="true" className={`h-2 w-2 rounded-full ${montreVue || appleVue ? "bg-emerald-500" : "bg-zinc-400"}`} />}
            {pastille === "illisible" ? d["st.illisible"] : pastille === "verif" ? d["st.checking"]
              : pastille === "garmin" ? (GARMIN_I18N[lang] ?? GARMIN_I18N.fr).reliee
              : pastille === "polar" ? (POLAR_I18N[lang] ?? POLAR_I18N.fr).reliee
              : pastille === "hammerhead" ? (HAMMERHEAD_I18N[lang] ?? HAMMERHEAD_I18N.fr).reliee
              : pastille === "wahoo" ? (WAHOO_I18N[lang] ?? WAHOO_I18N.fr).reliee
              : pastille === "reliee" ? e["st.reliee"] : pastille === "autorise" ? e["st.autorise"] : pastille === "coupee" ? e["st.coupee"] : appleVue ? (carnet === "healthConnect" ? HEALTH_CONNECT_I18N[lang] ?? HEALTH_CONNECT_I18N.fr : APPLE_SANTE_I18N[lang] ?? APPLE_SANTE_I18N.fr).reliee : e["st.nonReliee"]}
          </div>
        </div>

        {/* ── Retour de l'autorisation intervals.icu ── EN HAUT (25/12/2026) : un refus se lisait sous la barre de
            synchronisation, et la page sautait sur un onglet. Le bouton pour réessayer est sur la carte, juste dessous. */}
        {retourOAuth && !(retourOAuth.statut === "ok" && montreARelier) && (
          <div role="status" className={`flex max-w-3xl items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm ${
            retourOAuth.statut === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" :
            retourOAuth.statut === "partiel" ? "border-amber-200 bg-amber-50 text-amber-900" :
            "border-red-200 bg-red-50 text-red-900"
          }`}>
            {retourOAuth.statut === "ok"
              ? <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" />
              : <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 flex-shrink-0" />}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{d[`ret.${retourOAuth.statut}`]}</p>
              {retourOAuth.statut === "ok" && (
                <p className="mt-0.5">{retourOAuth.inscription ? d["ret.okBienvenue"] : d["ret.okSub"]}</p>
              )}
              {retourOAuth.statut === "partiel" && (
                <>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                    {retourOAuth.manque.map((m) => <li key={m}>{d[`sc.${m}`]}</li>)}
                  </ul>
                  <p className="mt-1.5">{d["ret.partielFix"]}</p>
                  {/* Une nouvelle demande d'accès : elle s'explique aussi (clause 5.2 des conditions). */}
                  <DonneesDemandees />
                  {sansEnvoi && <p className="mt-1.5">{sansEnvoi}</p>}
                  <a href="/api/intervals/oauth/start?retour=sync"
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700">
                    <Link2 aria-hidden="true" className="h-3.5 w-3.5" /> {d["oa.again"]}
                  </a>
                </>
              )}
              {retourOAuth.statut !== "ok" && retourOAuth.statut !== "partiel" && (
                boutonDansOnglet ? (
                  <>
                    {configured === true && <p className="mt-0.5">{e["ret.garde"]}</p>}
                    <button type="button" onClick={() => { setActiveTab("setup"); setAllerAutoriser((n) => n + 1); }}
                      className="mt-2 text-sm font-semibold underline underline-offset-2">{existingCreds?.mode === "oauth" ? d["oa.again"] : d["oa.button"]}</button>
                  </>
                ) : aAutoriser && oauth ? <p className="mt-0.5">{d["ret.retry"]}</p> : null
              )}
              {(retourOAuth.statut === "ok" || retourOAuth.statut === "partiel") && existingCreds?.athleteId && (
                <CompteRelie className="mt-1.5" nom={existingCreds.compte ?? null} id={existingCreds.athleteId} textes={textesCompte} />
              )}
              {(retourOAuth.statut === "ok" || retourOAuth.statut === "partiel") && retourOAuth.deplace && (
                <p className="mt-1.5 max-w-prose">{d["ret.deplace"]}</p>
              )}
            </div>
            <button type="button" onClick={() => setRetourOAuth(null)} aria-label={d["ret.close"]}
              className="rounded-lg p-1 opacity-70 transition-opacity hover:opacity-100">
              <XCircle aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Le dernier geste passe AVANT tout le reste, et à la place de « Fais une sortie, elle arrivera
            toute seule » : faux tant que la montre n'est pas reliée (vu à l'écran le 22/12/2026). */}
        {/* Le bandeau de retour est caché quand la carte ci-dessous le remplace : le compte relié se dit quand même,
            et AVANT la carte : elle envoie relier la montre chez intervals.icu, autant savoir sur quel compte. */}
        {retourOAuth?.statut === "ok" && montreARelier && existingCreds?.athleteId && (
          <div role="status" className="max-w-3xl rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CompteRelie nom={existingCreds.compte ?? null} id={existingCreds.athleteId} textes={textesCompte} />
            {retourOAuth.deplace && <p className="mt-1.5 max-w-prose">{d["ret.deplace"]}</p>}
          </div>
        )}
        {carteMontre && <CarteRelierMontre lang={lang} marque={marqueARelier} onMarque={choisirMarque} envoiCompris={envoiCompris} />}

        {/* ── LES MARQUES (26/12/2026, demande de Cyprien) : un logo, un bouton. Une marque reliée passe devant, en pleine
            largeur ; les autres restent en tuiles. Les autres montres passent par la carte d'autorisation, dessous. ── */}
        <div className={cacherPolar && cacherGarmin && cacherHammerhead && cacherWahoo ? "hidden" : "grid max-w-3xl items-start gap-4 sm:grid-cols-2"}>
          {/* Garmin en direct (25/12/2026) : même règle. Sans clés Garmin ni table 062, le serveur la dit indisponible et rien ne s'affiche. */}
          <div key={`garmin-${deconnexions}`} hidden={cacherGarmin} className={`tuile-marque empty:hidden ${garmin === "reliee" || garmin === "coupee" ? "order-first sm:col-span-2" : ""}`}>
            <CarteGarmin lang={lang} onEtat={setGarmin} />
          </div>
          {/* Polar en direct, sans intervals.icu (24/12/2026) : ne s'affiche que si le serveur dit la liaison disponible.
              `empty:hidden` : la carte qui ne rend rien ne laisse pas de vide. */}
          <div key={deconnexions} hidden={cacherPolar} className={`tuile-marque empty:hidden ${polar === "reliee" ? "order-first sm:col-span-2" : ""}`}>
            <CartePolar lang={lang} onEtat={setPolar} />
          </div>
          {/* Hammerhead et Wahoo en direct (25/12/2026) : même règle, invisibles tant que leurs clés et leur table manquent. */}
          <div key={`hammerhead-${deconnexions}`} hidden={cacherHammerhead} className={`tuile-marque empty:hidden ${hammerhead === "reliee" || hammerhead === "coupee" ? "order-first sm:col-span-2" : ""}`}>
            <CarteHammerhead lang={lang} onEtat={setHammerhead} />
          </div>
          <div key={`wahoo-${deconnexions}`} hidden={cacherWahoo} className={`tuile-marque empty:hidden ${wahoo === "reliee" || wahoo === "coupee" ? "order-first sm:col-span-2" : ""}`}>
            <CarteWahoo lang={lang} onEtat={setWahoo} />
          </div>
        </div>

        {configured === false && <CarteAppleSante lang={lang} onReliee={setCarnet} />}

        {/* Garmin en direct n'envoie rien d'avant la liaison (26/12/2026) : le raccourci est là, avant comme après avoir relié.
            Relié à Intervals.icu, l'historique arrive par lui : on ne propose pas un second chemin. */}
        {configured === false && <LienAnciennesGarmin lang={lang} />}

        {/* ── Rien n'est relié : la carte d'autorisation, à la place du bandeau ambre dont le bouton ne faisait que
            changer d'onglet. Ce que la page a à dire avant (montre détachée, clé API coupée) se lit DANS la carte,
            au-dessus du bouton que ces deux textes désignent. ── */}
        {aAutoriser && (
          <CarteAutoriser lang={lang} bouton={oauth} indispo={d["oa.indispo"]}
            replie={oauth && (garmin === "libre" || appleSante) && !retourOAuth && !credsIllisibles && !existingCreds?.detacheeLe && !existingCreds?.coupee} memeAppli={appleSante} sansEnvoi={sansEnvoi}>
            {credsIllisibles && <p role="alert" className="mb-4 mt-3 max-w-prose rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{e["err.creds"]}</p>}
            {avisLiaison}
          </CarteAutoriser>
        )}

        {/* ── Où en est la connexion, pour un débutant (16/12/2026) ──
            « Connecté » ne disait pas si ça marchait : on montre QUAND la dernière séance est
            arrivée, et la dernière vérification de ce navigateur. Sans montre, on dit quoi faire. */}
        {configured === true && !carteMontre && (derniereSeance != null || accesActivites) && (
          <div role="status" className="rounded-2xl border border-zinc-200/70 bg-white px-4 py-3 text-sm text-zinc-600">
            <p className="font-medium text-zinc-800">
              {derniereSeance === "illisible" ? e["st.lastSeanceIllisible"]
                : derniereSeance ? fillY(e["st.lastSeance"], { t: quand(derniereSeance.recueLe) })
                : derniereSeance === null && accesActivites ? e["st.noSeance"] : null}
            </p>
            {derniereVerif != null && <p className="mt-0.5 text-xs text-zinc-500">{fillY(e["st.lastCheck"], { t: quand(new Date(derniereVerif).toISOString()) })}</p>}
            {/* Accès aux activités décoché : rien n'arrivera tout seul, on ne le promet pas. */}
            {accesActivites && <p className="mt-1 text-xs text-zinc-500">{e["st.auto"]}</p>}
          </div>
        )}
        {/* ── Sync bar ── Elle ne lit qu'intervals.icu : relié à Polar seul, la carte Polar a son propre bouton.
            Et elle ne s'affiche que si elle sert (`barreVisible`). */}
        <div hidden={!barreVisible} className="rounded-2xl border border-zinc-200/70 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_14px_36px_-22px_rgba(16,24,40,0.18)]">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-sm font-medium text-zinc-600">{d["period"]}</label>
              {[7, 14, 30, 90, 365, 730].map(n => {
                const active = days === n;
                return (
                  <button key={n} onClick={() => { setDays(n); setPeriodeChangee(true); }}
                    className={`relative rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${active ? "text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>
                    {active && <motion.span layoutId="sync-period-pill" transition={{ type: "spring", stiffness: 460, damping: 34 }} className="absolute inset-0 rounded-xl bg-zinc-900" />}
                    <span className="relative">{n >= 730 ? d["p.2y"] : n >= 365 ? d["p.1y"] : n >= 90 ? d["p.3m"] : ty("p.dayN", { d: n })}</span>
                  </button>
                );
              })}
            </div>

            <div className="ml-auto flex items-center gap-3">
              {syncing && (
                <div className="flex items-center gap-2">
                  <div className="h-2 w-28 overflow-hidden rounded-full bg-zinc-200">
                    <motion.div className="h-full rounded-full bg-emerald-600" animate={{ width: `${syncProgress}%` }} transition={{ duration: 0.4 }} />
                  </div>
                  <span className="w-8 text-right text-xs font-semibold tabular-nums text-zinc-600">{syncProgress}%</span>
                </div>
              )}
              {/* Sans montre autorisée, il n'y a rien à synchroniser : pas de bouton grisé, pas de bouton du tout. */}
              {configured === true && (
                <button
                  onClick={handleSync}
                  disabled={syncing}
                  className="flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition hover:shadow-[0_10px_22px_-8px_rgba(16,24,40,0.6)] active:scale-[0.98] disabled:opacity-40 disabled:shadow-none"
                >
                  <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
                  {syncing ? d["syncing"] : d["syncNow"]}
                </button>
              )}
            </div>
          </div>

          {/* Results */}
          {syncResult && (
            <div className="mt-4 flex items-center gap-6 pt-4 border-t border-zinc-100">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 flex-shrink-0" />
              <div className="flex gap-6 text-sm flex-wrap">
                <span><strong className="text-zinc-900">{syncResult.workouts}</strong> <span className="text-zinc-500">{d["r.saved"]}</span></span>
                <span><strong className="text-zinc-900">{syncResult.hrv}</strong> <span className="text-zinc-500">{d["r.hrv"]}</span></span>
                <span><strong className="text-zinc-900">{syncResult.sleep}</strong> <span className="text-zinc-500">{d["r.nights"]}</span></span>
                {syncResult.fetched && syncResult.fetched.activities > 0 && syncResult.workouts === 0 && (
                  <span className="text-amber-600 text-xs">{ty("r.warnReceived", { a: syncResult.fetched.activities, v: syncResult.valid_activities ?? 0 })}</span>
                )}
                {syncResult.fetched && syncResult.fetched.activities === 0 && (
                  <span className="text-amber-600 text-xs">{d["r.warnZero"]}</span>
                )}
              </div>
              {lastSyncTime && <span className="ml-auto text-xs text-zinc-400">{ty("r.lastSync", { t: lastSyncTime })}</span>}
            </div>
          )}

          {syncError && (
            <div role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
              <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p>{e[`err.${syncError}`]}</p>
                {/* Ce que le coureur peut FAIRE : jamais un message sans issue. */}
                {(() => {
                  const action = actionPour(syncError);
                  const cls = "mt-2 inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700";
                  if (action === "relier") return <button type="button" className={cls} onClick={() => { setActiveTab("setup"); setAllerAutoriser((n) => n + 1); }}><Link2 aria-hidden="true" className="h-3.5 w-3.5" /> {e["act.relier"]}</button>;
                  if (action === "reconnecter") return <a className={cls} href="/login">{e["act.reconnecter"]}</a>;
                  if (action === "consentir") return <a className={cls} href="/consentement?next=/dashboard/sync">{e["act.consentir"]}</a>;
                  if (action === "reessayer") return <button type="button" className={cls} onClick={handleSync} disabled={syncing}><RefreshCw aria-hidden="true" className="h-3.5 w-3.5" /> {e["act.reessayer"]}</button>;
                  return null;
                })()}
              </div>
            </div>
          )}

          {/* Écritures refusées : dites simplement, le détail technique replié pour le support. */}
          {syncResult && syncResult.errors && syncResult.errors.length > 0 && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              <p className="font-semibold">{fillY(e["r.partial"], { n: syncResult.errors.length })}</p>
              <details className="mt-1">
                <summary className="cursor-pointer">{e["r.details"]}</summary>
                <p className="mt-1 break-words font-mono">{syncResult.errors[0]}</p>
              </details>
            </div>
          )}
        </div>

        {/* ── Tabs ── */}
        {/* 375 px : trois colonnes égales (« Wohlbefinden », « Configuración » débordaient de 65 px). */}
        {ongletsVisibles && (
        <div className="grid w-full grid-cols-3 gap-1 rounded-2xl bg-zinc-100/80 p-1 ring-1 ring-zinc-200/60 sm:flex sm:w-fit">
          {([
            { key: "activities", label: d["tab.activities"], icon: Activity },
            { key: "wellness", label: d["tab.wellness"], icon: Heart },
            { key: "setup", label: d["tab.setup"], icon: Watch },
          ] as const).map(({ key, label, icon: Icon }) => {
            const active = ongletVu === key;
            return (
              <button key={key} onClick={() => setActiveTab(key)}
                className={`relative flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-1.5 py-2 text-xs font-semibold transition-colors sm:px-4 sm:text-sm ${active ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-700"}`}>
                {active && <motion.span layoutId="sync-tab-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} className="absolute inset-0 rounded-xl bg-white shadow-sm" />}
                <span className="relative flex min-w-0 items-center gap-1.5"><Icon aria-hidden="true" className="hidden h-4 w-4 flex-shrink-0 sm:block" /><span className="truncate">{label}</span></span>
              </button>
            );
          })}
        </div>
        )}

        {/* ── Activities tab ── */}
        {ongletVu === "activities" && (
          // Sans onglets (rien de relié, rien d'importé), l'import GPX et la liste vide gardent la largeur de la carte du haut.
          <div className={`space-y-4 ${ongletsVisibles ? "" : "max-w-3xl"}`}>
            {/* Upload GPX */}
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-5 transition-colors hover:border-zinc-400">
              <label className="group flex cursor-pointer items-center gap-3">
                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-500 transition-colors group-hover:bg-zinc-200">
                  <Upload className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-zinc-800">{d["gpx.title"]}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">{d["gpx.sub"]}</p>
                </div>
                <input type="file" accept=".gpx" className="hidden" onChange={handleFileUpload} />
              </label>
            </div>

            {/* Activities list */}
            {donneesIllisibles && !loadingData && (
              <div role="alert" className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 flex-shrink-0" /> {e["err.donnees"]}
              </div>
            )}
            {loadingData ? (
              <div aria-busy="true" aria-label={d["syncing"]} className="space-y-2">
                {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-zinc-100" />)}
              </div>
            ) : activities.length === 0 && donneesIllisibles ? null : activities.length === 0 ? (
              <div className="flex flex-col items-center rounded-2xl border border-zinc-200 bg-white px-4 py-12 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-50 ring-1 ring-zinc-100"><Activity aria-hidden="true" className="h-7 w-7 text-zinc-300" /></div>
                {/* « Synchronise pour importer tes données » était faux tant que la montre n'est pas reliée. */}
                <p className="mt-3 text-sm text-zinc-500">{(aAutoriser || carteMontre) && !appleSante && !aDesDonnees ? d["act.emptyNoWatch"] : d["act.empty"]}</p>
              </div>
            ) : (
              <>
              {/* Résumé de la période (distance / temps / FC moy) */}
              {(() => {
                const totalKm = activities.reduce((s, a) => s + (a.distance_km ?? 0), 0);
                const totalMin = activities.reduce((s, a) => s + (a.duration_min ?? 0), 0);
                const hrs = activities.map((a) => a.avg_hr).filter((h): h is number => !!h);
                const avgHr = hrs.length ? Math.round(hrs.reduce((s, h) => s + h, 0) / hrs.length) : null;
                return (
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-2xl border border-zinc-200/80 bg-white px-1.5 py-4 text-center sm:p-4">
                      <Activity className="mx-auto mb-1.5 h-[18px] w-[18px] text-zinc-400" strokeWidth={1.5} />
                      <div className="text-xl font-semibold tabular-nums text-zinc-900 sm:text-2xl">{nombre(totalKm, lang)}</div>
                      <div className="text-xs text-zinc-500">km</div>
                    </div>
                    <div className="rounded-2xl border border-zinc-200/80 bg-white px-1.5 py-4 text-center sm:p-4">
                      <Clock className="mx-auto mb-1.5 h-[18px] w-[18px] text-zinc-400" strokeWidth={1.5} />
                      <div className="text-xl font-semibold tabular-nums text-zinc-900 sm:text-2xl">{fmtDuration(totalMin * 60)}</div>
                      <div className="text-xs text-zinc-500">{d["u.duration"]}</div>
                    </div>
                    <div className="rounded-2xl border border-zinc-200/80 bg-white px-1.5 py-4 text-center sm:p-4">
                      <Heart className="mx-auto mb-1.5 h-[18px] w-[18px] text-zinc-400" strokeWidth={1.5} />
                      <div className="text-xl font-semibold tabular-nums text-zinc-900 sm:text-2xl">{avgHr ?? "—"}</div>
                      <div className="text-xs text-zinc-500">{d["u.avgHr"]}</div>
                    </div>
                  </div>
                );
              })()}
              <div className="overflow-hidden rounded-2xl border border-zinc-200/70 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_14px_36px_-24px_rgba(16,24,40,0.16)]">
                <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
                  <h2 className="text-sm font-semibold text-zinc-900">{ty("act.count", { n: activities.length })}</h2>
                  <span className="text-xs text-zinc-400">{ty("act.over", { d: days })}</span>
                </div>
                <div className="divide-y divide-zinc-50">
                  {activities.map((act, i) => (
                    <motion.div key={act.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.02, 0.25), duration: 0.2 }}
                      className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-zinc-50 sm:gap-4 sm:px-5">
                      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-600">{(() => { const I = activityIcon(act.type); return <I className="h-5 w-5" />; })()}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-zinc-900 truncate">{cleanActivityName(act.name) || act.type || d["act.fallback"]}</p>
                        <p className="text-xs text-zinc-400">{act.date ? formatDateCivile(act.date, lang, { weekday: "short", day: "numeric", month: "short" }) : ""}</p>
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-3 text-xs text-zinc-500 sm:gap-5">
                        {act.distance_km && (
                          <div className="text-center">
                            <div className="font-semibold text-zinc-800">{nombre(act.distance_km, lang, 1)}</div>
                            <div>km</div>
                          </div>
                        )}
                        {act.duration_min && (
                          <div className="text-center">
                            <div className="font-semibold text-zinc-800">{fmtDuration(act.duration_min * 60)}</div>
                            <div>{d["u.duration"]}</div>
                          </div>
                        )}
                        {act.avg_hr && (
                          <div className="text-center">
                            <div className="font-semibold text-red-500">{act.avg_hr}</div>
                            <div>{d["u.avgHr"]}</div>
                          </div>
                        )}
                        {act.tss && (
                          <div className="hidden text-center sm:block">
                            <div className="font-semibold tabular-nums text-zinc-900">{act.tss}</div>
                            <div>TSS</div>
                          </div>
                        )}
                        {act.training_effect && (
                          <div className={`hidden text-center font-semibold sm:block ${act.training_effect >= 4 ? "text-red-500" : act.training_effect >= 3 ? "text-orange-500" : "text-emerald-500"}`}>
                            <div>{nombre(act.training_effect, lang, 1)}</div>
                            <div className="font-normal">TE</div>
                          </div>
                        )}
                      </div>
                      {/* Biomechanics badge */}
                      {(act.vertical_oscillation_cm || act.ground_contact_time_ms) && (
                        <div className="hidden gap-1.5 md:flex">
                          {act.vertical_oscillation_cm && (
                            <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-lg text-xs font-medium">
                              {avecUnite(act.vertical_oscillation_cm, "cm", lang, 1)} osc
                            </span>
                          )}
                          {act.ground_contact_time_ms && (
                            <span className="px-2 py-0.5 bg-zinc-100 text-zinc-600 rounded-md text-xs font-medium">
                              {avecUnite(act.ground_contact_time_ms, "ms", lang)} GCT
                            </span>
                          )}
                        </div>
                      )}
                    </motion.div>
                  ))}
                </div>
              </div>
              </>
            )}
          </div>
        )}

        {/* ── Wellness tab ── */}
        {ongletVu === "wellness" && (
          <div className="space-y-4">
            {donneesIllisibles && !loadingData && (
              <div role="alert" className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 flex-shrink-0" /> {e["err.donnees"]}
              </div>
            )}
            {loadingData ? (
              <div aria-busy="true" aria-label={d["syncing"]} className="space-y-2">
                {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-zinc-100" />)}
              </div>
            ) : wellness.length === 0 && donneesIllisibles ? null : wellness.length === 0 ? (
              <div className="bg-white rounded-2xl border border-zinc-200 py-16 text-center">
                <Heart className="w-10 h-10 text-zinc-200 mx-auto mb-3" />
                <p className="px-4 text-sm text-zinc-500">{d["well.empty"]}</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-zinc-200 overflow-hidden">
                <div className="px-5 py-3 border-b border-zinc-100">
                  <h2 className="font-semibold text-zinc-900 text-sm">{ty("well.count", { n: wellness.length })}</h2>
                  {/* Une série en SDNN (Apple Watch par défaut) : on le dit, et on donne le
                      réglage qui apporte la VFC de nuit. */}
                  {metriqueVfc === "sdnn" && (
                    <p className="mt-1.5 max-w-prose text-xs leading-relaxed text-zinc-500">{d["well.sdnn"]}</p>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-zinc-400 border-b border-zinc-100">
                        <th className="text-left px-5 py-2.5 font-medium">{d["th.date"]}</th>
                        <th className="text-center px-3 py-2.5 font-medium">
                          <span className="flex items-center justify-center gap-1"><Heart className="w-3 h-3" />{d["th.hrv"]}{metriqueVfc === "sdnn" && <span className="font-normal">SDNN</span>}</span>
                        </th>
                        <th className="text-center px-3 py-2.5 font-medium">
                          <span className="flex items-center justify-center gap-1"><Moon className="w-3 h-3" />{d["th.sleep"]}</span>
                        </th>
                        <th className="text-center px-3 py-2.5 font-medium">{d["th.score"]}</th>
                        <th className="text-center px-3 py-2.5 font-medium">
                          <span className="flex items-center justify-center gap-1"><Battery className="w-3 h-3" />BB</span>
                        </th>
                        <th className="text-center px-3 py-2.5 font-medium">SpO2</th>
                        <th className="text-center px-3 py-2.5 font-medium">{d["th.state"]}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-50">
                      {wellness.map((w) => {
                        const etat = w.hrv && w.state ? ETAT_VFC[w.state] : null;
                        const state = etat ? { label: d[etat.cle], color: etat.badge } : null;
                        return (
                          <tr key={w.date} className="hover:bg-zinc-50 transition-colors">
                            <td className="px-5 py-3 text-zinc-700 font-medium">
                              {formatDateCivile(w.date, lang, { weekday: "short", day: "numeric", month: "short" })}
                            </td>
                            <td className="px-3 py-3 text-center">
                              {w.hrv ? <span className={`font-semibold ${etat?.valeur ?? "text-zinc-700"}`}>{avecUnite(w.hrv, "ms", lang)}</span> : <span className="text-zinc-300">—</span>}
                            </td>
                            <td className="px-3 py-3 text-center">
                              {w.sleep_h ? <span className="font-semibold text-zinc-800">{avecUnite(w.sleep_h, "h", lang, 1)}</span> : <span className="text-zinc-300">—</span>}
                            </td>
                            <td className="px-3 py-3 text-center">
                              {w.sleep_score ? (
                                <span className={`font-semibold ${w.sleep_score >= 80 ? "text-emerald-600" : w.sleep_score >= 60 ? "text-yellow-600" : "text-red-500"}`}>
                                  {w.sleep_score}/100
                                </span>
                              ) : <span className="text-zinc-300">—</span>}
                            </td>
                            <td className="px-3 py-3 text-center">
                              {w.body_battery ? <span className="font-semibold tabular-nums text-zinc-900">{w.body_battery}</span> : <span className="text-zinc-300">—</span>}
                            </td>
                            <td className="px-3 py-3 text-center">
                              {w.spo2 ? <span className="font-medium text-zinc-700">{avecUnite(w.spo2, "%", lang, 1)}</span> : <span className="text-zinc-300">—</span>}
                            </td>
                            <td className="px-3 py-3 text-center">
                              {state && <span className={`px-2 py-0.5 rounded-lg text-xs font-semibold ${state.color}`}>{state.label}</span>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Onglet « Ma montre » (25/12/2026) ──
            Il s'appelait « Configuration » et portait un « guide » à bandeau noir : un schéma « Ta montre › Intervals.icu ›
            Cette app », une étape générique à fausse maquette « Garmin [clique] », un pavé Apple Watch, des pastilles de
            lettres colorées, une liste en jargon (TSS / ATL / CTL) et un encadré « ta base Supabase personnelle », faux.
            Il dit maintenant ce qui est relié, comment le défaire ou le refaire, et rouvre les VRAIS gestes par marque. */}
        {ongletVu === "setup" && (
          <div className="max-w-3xl space-y-4">

            {credsIllisibles && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{e["err.creds"]}</p>
            )}
            {disconnectEchec && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{e["err.disconnect"]}</p>
            )}
            {/* ── Ce qui est relié, et le bouton pour le défaire (un mot, plus une corbeille sans texte) ── */}
            {configured && existingCreds?.athleteId && (
              <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6">
                {/* « Ta montre est reliée » seulement si une séance est arrivée : juste après l'autorisation, c'est Pacevo qui est autorisé. */}
                <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900">
                  <CheckCircle2 aria-hidden="true" className="h-5 w-5 flex-shrink-0 text-emerald-600" />
                  {seanceRecue ? d["connected.title"] : e["st.autorise"]}
                </h2>
                <CompteRelie className="mt-1.5 text-sm text-zinc-600" nom={existingCreds.compte ?? null} id={existingCreds.athleteId} textes={textesCompte} />
                {/* Une clé héritée se signale encore ; une autorisation n'a rien de plus à dire que la ligne du compte. */}
                {existingCreds.mode !== "oauth" && (
                  <p className="mt-1 text-sm text-zinc-600 first-letter:uppercase">{d["key.word"]} <span className="font-mono">{existingCreds.apiKeyMasked}</span></p>
                )}
                {existingCreds.mode === "cle" && oauth && (
                  <p className="mt-3 max-w-prose rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">{d["cle.migrer"]}</p>
                )}
                <button type="button" onClick={handleDeleteCredentials} className="btn-secondary mt-4">{d["disconnect"]}</button>
              </section>
            )}

            {directSeul && avisLiaison}

            {/* ── Autoriser de nouveau (autre compte, case décochée, clé API à remplacer) ; ou une première fois, pour qui
                n'est relié qu'à Polar. Rien n'est relié : le bouton est sur la carte du haut, pas ici en double.
                Une demande d'accès s'explique toujours (clause 5.2 des conditions) : l'encadré précède le lien. ── */}
            {oauth && (configured === true || directSeul) && (
              <section ref={cibleAutoriser} tabIndex={-1} aria-labelledby="autoriser-encore-t" className="outline-none rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6">
                <h2 id="autoriser-encore-t" className="text-base font-semibold text-zinc-900">{existingCreds?.mode === "oauth" ? d["oa.again"] : d["oa.title"]}</h2>
                <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-zinc-600">{existingCreds?.mode === "oauth" ? d["ra.desc"] : d["oa.desc"]}</p>
                <DonneesDemandees />
                <a href="/api/intervals/oauth/start?retour=sync"
                  className={`mt-3 ${existingCreds?.mode === "cle" ? "btn-brand" : "btn-secondary"}`}>
                  <Link2 aria-hidden="true" className="h-4 w-4" /> {existingCreds?.mode === "oauth" ? d["oa.again"] : d["oa.button"]}
                </a>
              </section>
            )}
            {configured === true && !oauth && (
              <p className="max-w-prose text-sm text-zinc-500">{d["oa.indispo"]}</p>
            )}

            {/* ── Relier une autre montre, ou revoir les gestes : la MÊME carte par marque qu'après l'autorisation
                (page Connexions d'intervals.icu, cases à cocher ; Apple Watch : app, automatisation, VFC de nuit).
                Jamais en même temps que la carte du haut, et la grille ne s'ouvre que sur demande. ── */}
            {configured === true && !carteMontre && (
              autreMontre
                ? <CarteRelierMontre lang={lang} marque={marqueAutre} onMarque={setMarqueAutre} autre envoiCompris={envoiCompris} />
                : (
                  <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6">
                    <h2 className="text-base font-semibold text-zinc-900">{d["autre.title"]}</h2>
                    <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-zinc-600">{d["autre.desc"]}</p>
                    <button type="button" onClick={() => setAutreMontre(true)} className="btn-secondary mt-3">{d["autre.cta"]}</button>
                  </section>
                )
            )}

            {/* Les marques en une phrase (Amazfit et Huawei y restent : sans elles, leurs porteurs se croyaient exclus),
                avec la vérité sur Polar, et le lien vers ce que Pacevo fait des données. */}
            <p className="max-w-prose text-sm leading-relaxed text-zinc-500">
              {d["dev.phrase"]}{" "}
              <a href="/confidentialite" className="font-medium text-zinc-700 underline underline-offset-2 hover:text-zinc-900">{d["priv.lien"]}</a>
            </p>
          </div>
        )}

      </div>
    </div>
  );
}
