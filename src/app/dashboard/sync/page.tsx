"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { motion } from "framer-motion";
import { Watch, RefreshCw, CheckCircle2, Activity, Zap, Heart, Moon, Battery, AlertCircle, ChevronRight, Upload, Info, WifiOff, Clock, Trash2, ExternalLink, MousePointerClick, Settings2, Link2, Footprints, Mountain, Bike, Waves, XCircle, HeartPulse, Droplet, BarChart3, Trophy, type LucideIcon, Smartphone } from "lucide-react";
import dynamic from "next/dynamic";
import { useT } from "@/lib/i18n/LanguageProvider";
import { marqueConnue, type MarqueId } from "@/app/onboarding/marquesMontre";
import { CLE_MARQUE_A_RELIER } from "@/lib/intervals/premierImport";
import { DonneesDemandees } from "@/components/intervals/DonneesDemandees";
import { CompteRelie } from "@/components/intervals/CompteRelie";
import { PAGE_CONNEXIONS } from "@/lib/watch/liaison";
import { CartePolar, type EtatPolar } from "@/components/polar/CartePolar";
import { POLAR_I18N } from "@/components/polar/polarI18n";
import { EVENEMENT_SYNCHRO, demanderPremierImport } from "@/lib/intervals/premierImport";
import { SY, SY_NODES, SY_ETAT, fillY } from "./syncI18n";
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

type RetourOAuth = { statut: (typeof STATUTS_OAUTH)[number]; manque: string[]; inscription: boolean; deplace: boolean };

export default function SyncPage() {
  const { lang } = useT();
  const d = SY[lang] ?? SY.fr;
  const ty = (k: string, p?: Record<string, string | number>) => fillY(d[k] ?? k, p);
  const nodes = SY_NODES[lang] ?? SY_NODES.fr;
  const e = SY_ETAT[lang as keyof typeof SY_ETAT] ?? SY_ETAT.fr;
  // L'aide cite l'onglet et le bouton par LEUR libellé affiché, jamais par un nom traduit à part
  // (« Configuration tab » alors que l'onglet anglais s'appelle « Setup », relecture du 24/12/2026).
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
  const [existingCreds, setExistingCreds] = useState<{ athleteId: string | null; apiKeyMasked: string | null; mode?: "oauth" | "cle" | null; coupee?: boolean; compte?: string | null; detacheeLe?: string | null } | null>(null);
  // Connexion en un clic (OAuth) : proposée seulement si l'application est configurée.
  const [oauth, setOauth] = useState(false);
  const [retourOAuth, setRetourOAuth] = useState<RetourOAuth | null>(null);
  // La montre choisie au questionnaire, qu'il reste à relier à intervals.icu (22/12/2026). Gardée
  // pour l'onglet : un rechargement ne doit pas faire disparaître le dernier geste.
  const [marqueARelier, setMarqueARelier] = useState<MarqueId | null>(null);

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
        setConfigured(d.configured ?? false); setOauth(d.oauth === true);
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
    if (statut !== "ok") setActiveTab("setup");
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
  // « Reliée » = par intervals.icu OU par Polar en direct. Tant que l'un des deux n'est pas lu, on ne
  // l'affirme pas : `null` (vérification en cours, ou lecture ratée).
  const reliee: boolean | null = configured === true || polar === "reliee" ? true
    : configured === null || polar === null || polar === "illisible" ? null : false;
  const sansMontre = reliee === false;
  const liaisonIllisible = statutIllisible || polar === "illisible";
  const polarSeul = configured === false && polar === "reliee";
  const carteMontre = derniereSeance === null && configured === true && accesActivites;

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
              <p className="mt-0.5 text-sm text-zinc-500">
                Garmin · COROS · Polar via <strong className="font-semibold text-zinc-600">Intervals.icu</strong>
              </p>
            </div>
          </div>

          {/* Connection status */}
          <div className={`flex items-center gap-2 rounded-2xl border px-4 py-2 text-sm font-semibold ${
            reliee === null ? "border-zinc-200 bg-zinc-50 text-zinc-500" :
            reliee ? "border-emerald-200 bg-emerald-50 text-emerald-700" :
            "border-red-200 bg-red-50 text-red-700"
          }`}>
            {reliee === null ? (liaisonIllisible ? <AlertCircle className="h-4 w-4" /> : <RefreshCw className="h-4 w-4 animate-spin" />) :
             reliee ? (
               <span className="relative flex h-2.5 w-2.5">
                 <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                 <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
               </span>
             ) : <WifiOff className="h-4 w-4" />}
            {reliee === null ? (liaisonIllisible ? d["st.illisible"] : d["st.checking"]) :
             // « Intervals.icu connecté » serait faux pour qui n'est relié qu'à Polar.
             reliee ? (configured === true ? d["st.connected"] : (POLAR_I18N[lang] ?? POLAR_I18N.fr).reliee) :
             d["st.notConfigured"]}
          </div>
        </div>

        {/* Le dernier geste passe AVANT tout le reste, et à la place de « Fais une sortie, elle arrivera
            toute seule » : faux tant que la montre n'est pas reliée (vu à l'écran le 22/12/2026). */}
        {/* Le bandeau de retour est caché quand la carte ci-dessous le remplace : le compte relié se dit quand même,
            et AVANT la carte : elle envoie relier la montre chez intervals.icu, autant savoir sur quel compte. */}
        {retourOAuth?.statut === "ok" && montreARelier && existingCreds?.athleteId && (
          <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CompteRelie nom={existingCreds.compte ?? null} id={existingCreds.athleteId} textes={textesCompte} />
            {retourOAuth.deplace && <p className="mt-1.5 max-w-prose">{d["ret.deplace"]}</p>}
          </div>
        )}
        {carteMontre && <CarteRelierMontre lang={lang} marque={marqueARelier} onMarque={choisirMarque} />}

        {/* Polar en direct, sans intervals.icu (24/12/2026) : ne s'affiche que si le serveur dit la liaison disponible. */}
        <CartePolar lang={lang} onEtat={setPolar} />

        {/* ── Où en est la connexion, pour un débutant (16/12/2026) ──
            « Connecté » ne disait pas si ça marchait : on montre QUAND la dernière séance est
            arrivée, et la dernière vérification de ce navigateur. Sans montre, on dit quoi faire. */}
        {configured === true && !carteMontre && (
          <div role="status" className="rounded-2xl border border-zinc-200/70 bg-white px-4 py-3 text-sm text-zinc-600">
            <p className="font-medium text-zinc-800">
              {derniereSeance === "illisible" ? e["st.lastSeanceIllisible"]
                : derniereSeance ? fillY(e["st.lastSeance"], { t: quand(derniereSeance.recueLe) })
                : derniereSeance === null ? e["st.noSeance"] : null}
            </p>
            {derniereVerif != null && <p className="mt-0.5 text-xs text-zinc-500">{fillY(e["st.lastCheck"], { t: quand(new Date(derniereVerif).toISOString()) })}</p>}
            <p className="mt-1 text-xs text-zinc-500">{e["st.auto"]}</p>
          </div>
        )}
        {/* Montre détachée parce que le compte intervals.icu a été relié à un AUTRE compte Pacevo : on dit
            pourquoi, À LA PLACE de « pas encore reliée » (les deux ensemble se contredisaient). */}
        {sansMontre && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            {!existingCreds?.detacheeLe
              ? <><p className="font-semibold">{e["nc.title"]}</p><p className="mt-1">{e["nc.desc"]}</p></>
              : <p role="status">{fillY(d["det.autre"], { date: new Date(existingCreds.detacheeLe).toLocaleDateString(lang, { day: "numeric", month: "long" }) })}</p>}
            <button type="button" onClick={() => setActiveTab("setup")}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700">
              <Watch aria-hidden="true" className="h-4 w-4" /> {e["nc.cta"]}
            </button>
          </div>
        )}

        {/* ── Sync bar ── Elle ne lit qu'intervals.icu : relié à Polar seul, la carte Polar a son propre bouton. */}
        <div hidden={polarSeul} className="rounded-2xl border border-zinc-200/70 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_14px_36px_-22px_rgba(16,24,40,0.18)]">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-sm font-medium text-zinc-600">{d["period"]}</label>
              {[7, 14, 30, 90, 365, 730].map(n => {
                const active = days === n;
                return (
                  <button key={n} onClick={() => setDays(n)}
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
              <button
                onClick={handleSync}
                disabled={syncing || !configured}
                className="flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition hover:shadow-[0_10px_22px_-8px_rgba(16,24,40,0.6)] active:scale-[0.98] disabled:opacity-40 disabled:shadow-none"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? d["syncing"] : d["syncNow"]}
              </button>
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
                  if (action === "relier") return <button type="button" className={cls} onClick={() => setActiveTab("setup")}><Link2 aria-hidden="true" className="h-3.5 w-3.5" /> {e["act.relier"]}</button>;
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

        {/* ── Retour de l'autorisation intervals.icu ── */}
        {retourOAuth && !(retourOAuth.statut === "ok" && montreARelier) && (
          <div role="status" className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm ${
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
                  <a href="/api/intervals/oauth/start?retour=sync"
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700">
                    <Link2 aria-hidden="true" className="h-3.5 w-3.5" /> {d["oa.again"]}
                  </a>
                </>
              )}
              {retourOAuth.statut !== "ok" && retourOAuth.statut !== "partiel" && (
                <p className="mt-0.5">{d["ret.retry"]}</p>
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

        {/* ── Tabs ── */}
        {/* 375 px : trois colonnes égales (« Wohlbefinden », « Configuración » débordaient de 65 px). */}
        <div className="grid w-full grid-cols-3 gap-1 rounded-2xl bg-zinc-100/80 p-1 ring-1 ring-zinc-200/60 sm:flex sm:w-fit">
          {([
            { key: "activities", label: d["tab.activities"], icon: Activity },
            { key: "wellness", label: d["tab.wellness"], icon: Heart },
            { key: "setup", label: d["tab.setup"], icon: Zap },
          ] as const).map(({ key, label, icon: Icon }) => {
            const active = activeTab === key;
            return (
              <button key={key} onClick={() => setActiveTab(key)}
                className={`relative flex min-w-0 items-center justify-center gap-1.5 rounded-xl px-1.5 py-2 text-xs font-semibold transition-colors sm:px-4 sm:text-sm ${active ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-700"}`}>
                {active && <motion.span layoutId="sync-tab-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} className="absolute inset-0 rounded-xl bg-white shadow-sm" />}
                <span className="relative flex min-w-0 items-center gap-1.5"><Icon aria-hidden="true" className="hidden h-4 w-4 flex-shrink-0 sm:block" /><span className="truncate">{label}</span></span>
              </button>
            );
          })}
        </div>

        {/* ── Activities tab ── */}
        {activeTab === "activities" && (
          <div className="space-y-4">
            {/* Upload GPX */}
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-5 transition-colors hover:border-zinc-400">
              <label className="group flex cursor-pointer items-center gap-3">
                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-zinc-100 text-zinc-500 transition-colors group-hover:bg-zinc-200">
                  <Upload className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-zinc-800">{d["gpx.title"]}</p>
                  <p className="mt-0.5 text-xs text-zinc-400">{d["gpx.sub"]}</p>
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
              <div className="flex flex-col items-center rounded-2xl border border-zinc-200 bg-white py-16 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-50 ring-1 ring-zinc-100"><Activity className="h-7 w-7 text-zinc-300" /></div>
                <p className="mt-3 text-sm text-zinc-400">{d["act.empty"]}</p>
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
        {activeTab === "wellness" && (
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
                <p className="text-zinc-400 text-sm">{d["well.empty"]}</p>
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

        {/* ── Setup tab ── */}
        {activeTab === "setup" && (
          <div className="space-y-4">

            {credsIllisibles && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{e["err.creds"]}</p>
            )}
            {disconnectEchec && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{e["err.disconnect"]}</p>
            )}
            {/* ── Already connected banner ── */}
            {configured && existingCreds?.athleteId && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex items-start gap-4">
                <div className="w-11 h-11 bg-emerald-500 rounded-2xl flex items-center justify-center flex-shrink-0">
                  <CheckCircle2 className="w-6 h-6 text-white" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-emerald-800 text-sm">{d["connected.title"]}</p>
                  <CompteRelie className="mt-0.5 text-xs text-emerald-800" nom={existingCreds.compte ?? null} id={existingCreds.athleteId} textes={textesCompte} />
                  {/* Une clé héritée se signale encore ; une autorisation n'a rien de plus à dire que la ligne du compte. */}
                  {existingCreds.mode !== "oauth" && (
                    <p className="text-xs text-emerald-700 mt-0.5 first-letter:uppercase">{d["key.word"]} <span className="font-mono">{existingCreds.apiKeyMasked}</span></p>
                  )}
                  <p className="text-xs text-emerald-600 mt-1">
                    {nodes.connectedHint}
                  </p>
                  {existingCreds.mode === "cle" && oauth && (
                    <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">{d["cle.migrer"]}</p>
                  )}
                </div>
                <button onClick={handleDeleteCredentials}
                  className="text-emerald-600 hover:text-red-500 transition-colors p-2 rounded-lg hover:bg-red-50 flex-shrink-0"
                  title={d["disconnect"]}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* ── Guided wizard ── */}
            <div className="bg-white rounded-2xl border border-zinc-200 overflow-hidden">
              {/* Wizard header */}
              <div className="bg-gradient-to-r from-zinc-900 to-zinc-700 px-6 py-5 text-white">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-white/15 rounded-2xl flex items-center justify-center flex-shrink-0">
                    <Watch className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-semibold text-lg leading-tight">{d["wiz.title"]}</h2>
                    <p className="text-zinc-300 text-sm mt-0.5">{d["wiz.sub"]}</p>
                  </div>
                </div>
                {/* Flow diagram */}
                <div className="flex items-center justify-center gap-2 mt-5 text-xs font-medium">
                  <span className="px-3 py-1.5 bg-white/10 rounded-lg flex items-center gap-1.5"><Watch className="w-3.5 h-3.5" /> {d["wiz.yourWatch"]}</span>
                  <ChevronRight className="w-4 h-4 text-zinc-400" />
                  <span className="px-3 py-1.5 bg-white/10 rounded-lg">Intervals.icu</span>
                  <ChevronRight className="w-4 h-4 text-zinc-400" />
                  <span className="px-3 py-1.5 bg-emerald-500/90 rounded-lg flex items-center gap-1.5"><Smartphone className="w-3.5 h-3.5" strokeWidth={1.5} /> {d["wiz.thisApp"]}</span>
                </div>
              </div>

              {/* Steps timeline */}
              <div className="p-6 space-y-0">
                {/* ÉTAPE 1 : L'AUTORISATION (23/12/2026). Le guide gardait l'ordre abandonné à l'inscription le
                    22/12 : « crée un compte », « connecte ta montre », PUIS « autorise Pacevo ». Or l'écran
                    d'autorisation d'intervals.icu connecte la personne ou lui crée son compte : l'étape
                    « crée un compte » n'avait plus de raison d'être, et celui qui a remis sa montre à plus
                    tard arrive ici. */}
                {/* Clé API collée refusée depuis le 31/12/2026 : la montre n'est plus reliée, on dit pourquoi. */}
                {existingCreds?.mode === "cle" && existingCreds.coupee && (
                  <p role="status" className="relative mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{d["cle.coupee"]}</p>
                )}
                {oauth && (
                  <div className="relative pl-14 pb-8">
                    <div className="absolute left-0 top-0 w-9 h-9 bg-emerald-600 text-white rounded-full flex items-center justify-center font-semibold text-sm">1</div>
                    <div className="absolute left-[17px] top-9 bottom-0 w-0.5 bg-zinc-100" />
                    <h3 className="font-semibold text-zinc-900 text-sm">{d["oa.title"]}</h3>
                    <p className="text-sm text-zinc-500 mt-1">{d["oa.desc"]}</p>
                    <DonneesDemandees />
                    <a href="/api/intervals/oauth/start?retour=sync"
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 mt-3">
                      <Link2 aria-hidden="true" className="h-4 w-4" /> {existingCreds?.mode === "oauth" ? d["oa.again"] : d["oa.button"]}
                    </a>
                  </div>
                )}
                {configured !== null && !oauth && (
                  <p className="relative mb-6 pl-14 text-sm text-zinc-500">{d["oa.indispo"]}</p>
                )}
                {/* ÉTAPE 2 : relier la montre chez intervals.icu (après l'autorisation, comme à l'inscription). */}
                <div className="relative pl-14 pb-2">
                  <div className="absolute left-0 top-0 w-9 h-9 bg-zinc-900 text-white rounded-full flex items-center justify-center font-semibold text-sm">2</div>
                  <h3 className="font-semibold text-zinc-900 text-sm">{d["s2.title"]}</h3>
                  <p className="text-sm text-zinc-500 mt-1">
                    {nodes.s2desc}
                  </p>
                  {/* Mini mockup: connections cards */}
                  <div className="mt-3 bg-zinc-50 border border-zinc-200 rounded-xl p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 mb-2">
                      <Settings2 className="w-3 h-3" /> {d["s2.settings"]}
                      <ChevronRight className="w-3 h-3" />
                      <span className="text-zinc-600 font-semibold">{d["s2.connections"]}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {["Garmin", "COROS", "Polar"].map((b, i) => (
                        <div key={b} className={`rounded-lg border p-2 text-center text-[11px] font-semibold ${i === 0 ? "border-blue-300 bg-blue-50 text-blue-700 ring-2 ring-blue-200" : "border-zinc-200 bg-white text-zinc-500"}`}>
                          {b}
                          {i === 0 && <div className="flex items-center justify-center gap-0.5 mt-1 text-[11px] text-blue-500 font-normal"><MousePointerClick className="w-3 h-3" /> {d["s2.click"]}</div>}
                        </div>
                      ))}
                    </div>
                  </div>
                  <a href={PAGE_CONNEXIONS} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline mt-2.5">
                    <Link2 className="w-3.5 h-3.5" /> {d["s2.cta"]}
                  </a>
                  {/* La landing affiche désormais le logo Apple Watch. Sans cette ligne,
                      l'athlète venu pour ça arrivait sur un guide qui ne nomme que Garmin,
                      COROS, Polar et Suunto — et repartait. */}
                  <div className="mt-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs leading-relaxed text-zinc-500">
                    <p>
                      {d["s1.apple"]}{" "}
                      <a href="https://apps.apple.com/app/id6739638454" target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 underline-offset-2 hover:underline">
                        {d["s1.appleLien"]} <ExternalLink aria-hidden="true" className="h-3 w-3" />
                      </a>
                    </p>
                    {/* L'app ne lit Santé que sur un iPhone déverrouillé : la séance part quand elle
                        tourne. La recette d'automatisation est la même que dans le questionnaire. */}
                    <p className="mt-1.5 font-medium text-zinc-700">{d["s1.appleEnvoi"]}</p>
                    {/* Par défaut, l'app envoie la SDNN (moyenne des relevés de la journée) : l'option
                        « Sleeping HRV (rMSSD) » donne la VFC de nuit, que Pacevo préfère (lib/health/vfc). */}
                    <p className="mt-1.5">{d["s1.appleVfc"]}</p>
                  </div>
                </div>

              </div>
            </div>

            {/* Supported devices */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-5">
              <h3 className="font-semibold text-zinc-900 text-sm mb-3">{d["dev.title"]}</h3>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { logo: "G", name: "Garmin", color: "bg-blue-600", models: "Forerunner, Fenix, Epix, Enduro" },
                  { logo: "C", name: "COROS", color: "bg-orange-500", models: "APEX, VERTIX, PACE, PACE Pro" },
                  { logo: "P", name: "Polar", color: "bg-red-600", models: "Vantage, Grit X, Ignite, Pacer" },
                  { logo: "S", name: "Suunto", color: "bg-teal-600", models: "Race, Vertical, 9 Peak, 5 Peak" },
                  { logo: "W", name: "Wahoo", color: "bg-emerald-600", models: "ELEMNT, ROAM" },
                  { logo: "A", name: "Apple Health", color: "bg-zinc-800", models: "Apple Watch, iPhone" },
                  // Ajoutés le 21/08/2026 : leurs champs existent bel et bien chez
                  // intervals.icu (`zepp_*`, `huawei_*`), relevé sur l'API. Sans eux, un
                  // coureur en Amazfit ne trouvait pas sa marque dans le guide et
                  // concluait qu'elle n'était pas prise en charge.
                  { logo: "Z", name: "Amazfit", color: "bg-red-500", models: "Cheetah, T-Rex, Balance" },
                  { logo: "H", name: "Huawei", color: "bg-rose-600", models: "Watch GT, Watch Ultimate" },
                ].map(d => (
                  <div key={d.name} className="flex items-start gap-2.5 p-3 rounded-xl bg-zinc-50">
                    <div className={`w-8 h-8 ${d.color} text-white rounded-lg flex items-center justify-center font-semibold text-sm flex-shrink-0`}>{d.logo}</div>
                    <div>
                      <p className="text-xs font-semibold text-zinc-800">{d.name}</p>
                      <p className="text-xs text-zinc-400 leading-tight mt-0.5">{d.models}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* What's synced */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-5">
              <h3 className="font-semibold text-zinc-900 text-sm mb-3">{d["sync.title"]}</h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {([
                  [d["d1t"], d["d1d"], Footprints],
                  [d["d2t"], d["d2d"], Heart],
                  [d["d3t"], d["d3d"], Zap],
                  [d["d4t"], d["d4d"], Activity],
                  [d["d5t"], d["d5d"], Moon],
                  [d["d6t"], d["d6d"], HeartPulse],
                  [d["d7t"], d["d7d"], Droplet],
                  [d["d8t"], d["d8d"], BarChart3],
                  [d["d9t"], d["d9d"], Trophy],
                ] as [string, string, LucideIcon][]).map(([title, desc, I]) => (
                  <div key={String(title)} className="flex items-start gap-2">
                    <I className="w-3.5 h-3.5 text-emerald-600 mt-0.5 flex-shrink-0" />
                    <div>
                      <span className="font-medium text-zinc-700">{title}</span>
                      <span className="text-zinc-400"> — {desc}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Info */}
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex gap-3">
              <Info className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-blue-800">
                <p className="font-semibold mb-0.5">{d["priv.title"]}</p>
                <p>{d["priv.body"]}</p>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
