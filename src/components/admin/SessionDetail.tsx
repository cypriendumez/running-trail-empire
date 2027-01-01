"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { ArrowLeft, Loader2, Activity, HeartPulse, Gauge, Zap, Footprints, Mountain, Clock, TrendingUp, Thermometer, Send, CalendarDays, Watch, RefreshCw, CheckCircle2, CalendarClock, FileText } from "lucide-react";
import type { Lang } from "@/lib/i18n/base";
import { fill } from "@/lib/i18n/base";
import { GARMIN_I18N } from "@/components/garmin/garminI18n";
import { POLAR_I18N } from "@/components/polar/polarI18n";
import { HAMMERHEAD_I18N } from "@/components/hammerhead/hammerheadI18n";
import { APPLE_SANTE_I18N } from "@/components/appleSante/appleSanteI18n";
import { HEALTH_CONNECT_I18N } from "@/components/appleSante/healthConnectI18n";
import { WAHOO_I18N } from "@/components/wahoo/wahooI18n";
import { fmtNombre } from "@/lib/i18n/nombres";
import { messageApi } from "@/lib/i18n/erreurServeur";
import { formatDateCivile } from "@/lib/time/fuseau";
import { uniteCadence } from "@/lib/activities/detailSeanceI18n";
import {
  activiteEnVitesse, allureDepuisMps, chiffresEnTete, kmhDepuisMps, construireSections, fmtAllureMin, graduationsAllure, textesDetail, type CleSection,
} from "@/lib/activities/detailSeance";

type SeriesPoint = { km: number | null; min: number | null; pace: number | null; hr: number | null; power: number | null; cad: number | null; alt: number | null; kmh?: number | null };
type PowerStat = { avg: number; max: number; np: number | null } | null;
type Lap = { km: number; dur: number | null; paceMps: number | null; gapMps: number | null; hr: number | null; hrMax: number | null; cad: number | null; power: number | null; zone: number | null; intensity: number | null; elev: number | null; type: string | null };
// `origine: "seance"` : la route n'a pas trouvé la séance chez intervals.icu et renvoie celle
// que Pacevo a enregistrée (course faite au téléphone) — le pied de page ne dit pas alors
// « données intervals.icu ». `"polar"` : lue chez Polar en direct, le pied de page cite Polar (contrat).
type Detail = { activity: Record<string, unknown> | null; series: SeriesPoint[] | null; power: PowerStat; laps: Lap[] | null; origine?: "seance" | "polar" | "garmin" | "hammerhead" | "wahoo" | "appleSante" | "healthConnect" };
type NextSession = { title: string; workout: string; why: string; feel: string; tags: string[] };
type WeekDay = { label: string; type: string; desc: string };
type MacroWeek = { week: number; phase: string; volumeKm: number; quality: string[]; longRunKm: number; focus: string };
type Readiness = { level: "vert" | "jaune" | "orange" | "rouge"; reasons: string[]; advice: string };
// Feu de fraîcheur du jour — calculé côté serveur (VFC, sommeil, charge, douleurs, ressenti).
const READY_UI: Record<Readiness["level"], { dot: string; ring: string; bg: string; fg: string; label: string }> = {
  vert:   { dot: "#10b981", ring: "border-emerald-200", bg: "bg-emerald-50/60", fg: "text-emerald-900", label: "Frais — feu vert" },
  jaune:  { dot: "#eab308", ring: "border-yellow-200",  bg: "bg-yellow-50/60",  fg: "text-yellow-900",  label: "Vigilance légère" },
  orange: { dot: "#f97316", ring: "border-orange-200",  bg: "bg-orange-50/60",  fg: "text-orange-900",  label: "Séance à alléger" },
  rouge:  { dot: "#ef4444", ring: "border-red-200",     bg: "bg-red-50/60",     fg: "text-red-900",     label: "Pas d'intensité aujourd'hui" },
};
const PHASE_COLOR: Record<string, { bg: string; fg: string }> = {
  "Base": { bg: "#dbeafe", fg: "#1d4ed8" },
  "Développement": { bg: "#fee2e2", fg: "#b91c1c" },
  "Spécifique": { bg: "#fef9c3", fg: "#a16207" },
  "Affûtage": { bg: "#dcfce7", fg: "#15803d" },
};

// Rendu propre du texte de l'IA (gras **, puces, titres en MAJUSCULES) — fini les ### et ** bruts.
function Rich({ text }: { text: string }) {
  return (
    <div className="space-y-0.5">
      {text.split("\n").map((raw, i) => {
        const line = raw.replace(/^#{1,4}\s*/, "");
        if (!line.trim()) return <div key={i} className="h-1.5" />;
        const isBullet = /^\s*[*\-]\s+/.test(raw);
        const body = line.replace(/^\s*[*\-]\s+/, "").trim();
        const isHead = !isBullet && body.length > 2 && body.length < 60 && body === body.toUpperCase() && /[A-ZÀ-Ý]/.test(body);
        const frags = body.split(/(\*\*[^*]+\*\*)/g).map((s, j) => s.startsWith("**") && s.endsWith("**")
          ? <strong key={j} className="font-semibold text-zinc-900">{s.slice(2, -2)}</strong> : <span key={j}>{s}</span>);
        if (isHead) return <div key={i} className="pt-2.5 text-[13px] font-semibold text-violet-700 first-letter:uppercase">{frags}</div>;
        if (isBullet) return <div key={i} className="flex gap-2 text-sm leading-relaxed text-zinc-700"><span className="mt-1 text-violet-400">•</span><span>{frags}</span></div>;
        return <p key={i} className="text-sm leading-relaxed text-zinc-700">{frags}</p>;
      })}
    </div>
  );
}

const fmtTm = (s: number | null) => (s != null ? (s >= 3600 ? `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}` : `${Math.floor(s / 60)}'${String(s % 60).padStart(2, "0")}`) : "—");

const ZONE_COLORS = ["#9ca3af", "#22c55e", "#3b82f6", "#f59e0b", "#ef4444", "#a21caf", "#7c3aed"];

// L'icône et la couleur de chaque panneau ; les chiffres et les libellés viennent de
// `lib/activities/detailSeance` (testés, traduits dans les 5 langues).
const SECTION_UI: Record<CleSection, { icon: typeof Activity; color: string }> = {
  charge: { icon: TrendingUp, color: "#7c3aed" }, cardio: { icon: HeartPulse, color: "#ef4444" },
  allure: { icon: Gauge, color: "#2563eb" }, puissance: { icon: Zap, color: "#8b5cf6" },
  cadence: { icon: Footprints, color: "#db2777" }, forme: { icon: TrendingUp, color: "#059669" },
  denivele: { icon: Mountain, color: "#d97706" }, temps: { icon: Clock, color: "#0d9488" },
  conditions: { icon: Thermometer, color: "#64748b" },
};

function Chart({ data, dataKey, label, color, unit, lang }: { data: SeriesPoint[]; dataKey: "pace" | "kmh" | "hr" | "power" | "cad" | "alt"; label: string; color: string; unit: string; lang: Lang }) {
  const pts = data.filter((d) => d[dataKey] != null && d.km != null);
  if (pts.length < 4) return null;
  // L'allure se lit à l'envers (le plus rapide en haut) et sur des repères ronds : l'échelle
  // « auto » de Recharts graduait à côté de la courbe (voir `graduationsAllure`).
  const echelle = dataKey === "pace" ? graduationsAllure(pts.map((d) => d.pace)) : null;
  const fmt = dataKey === "pace" ? fmtAllureMin : (v: number) => fmtNombre(v, lang, dataKey === "kmh" ? 1 : 0);
  const gid = `sd_${dataKey}`;
  return (
    <div className="rounded-2xl border border-zinc-100 bg-white p-3.5">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-500 first-letter:uppercase">{label}</span>
        <span className="text-[10px] text-zinc-300">{unit}</span>
      </div>
      <ResponsiveContainer width="100%" height={150}>
        <AreaChart data={pts} margin={{ top: 4, right: 6, bottom: 0, left: -6 }}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0.03} />
            </linearGradient>
          </defs>
          <XAxis dataKey="km" tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} minTickGap={34} tickFormatter={(v: number) => fmtNombre(v, lang, 1)} />
          {echelle
            ? <YAxis width={34} reversed domain={echelle.domaine} ticks={echelle.ticks} interval={0} allowDataOverflow tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} tickFormatter={fmt} />
            : <YAxis width={34} domain={["auto", "auto"]} tick={{ fontSize: 10, fill: "#a1a1aa" }} tickLine={false} axisLine={false} tickFormatter={fmt} />}
          <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e4e4e7", fontSize: 12, padding: "6px 10px", boxShadow: "0 6px 16px rgba(0,0,0,.07)" }} labelFormatter={(v: number) => `${fmtNombre(v, lang, 2)} km`} formatter={(v: number) => [`${fmt(v)} ${unit}`, label]} />
          <Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={2.2} fill={`url(#${gid})`} baseValue={echelle ? "dataMax" : undefined} dot={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function TYPE_COLOR(t: string): { bg: string; fg: string } {
  const s = t.toLowerCase();
  if (/repos/.test(s)) return { bg: "#f4f4f5", fg: "#71717a" };
  if (/récup|recup/.test(s)) return { bg: "#e0f2fe", fg: "#0369a1" };
  if (/spéci|specif|allure|objectif/.test(s)) return { bg: "#fef9c3", fg: "#a16207" };
  if (/seuil|tempo/.test(s)) return { bg: "#ffedd5", fg: "#c2410c" };
  if (/vma|fractionn|interval|côte|cote/.test(s)) return { bg: "#fee2e2", fg: "#b91c1c" };
  if (/renfo|muscu|gainage|force/.test(s)) return { bg: "#ede9fe", fg: "#6d28d9" };
  if (/long/.test(s)) return { bg: "#dcfce7", fg: "#15803d" };
  return { bg: "#d1fae5", fg: "#047857" };
}

/**
 * `lang` : la langue du COMPTE, lue côté serveur par la page (`getAccountLang`). L'espace
 * coach ne la passe pas : il reste en français, sa seule langue.
 */
export function SessionDetail({ user, date, dist, title, clientMode = false, lang = "fr" }: { user: string; date: string; dist?: string; title?: string; clientMode?: boolean; lang?: Lang }) {
  const t = textesDetail(lang);
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [plan, setPlan] = useState<{ nextSession: NextSession | null; week: WeekDay[] } | null>(null);
  const [objective, setObjective] = useState<{ race: string; distanceKm: number; raceDate: string; targetTime: string; targetPace: string; daysToRace: number | null } | null>(null);
  const [rest, setRest] = useState<{ daysSinceLast: number | null; restDays7: number } | null>(null);
  const [macro, setMacro] = useState<MacroWeek[]>([]);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [showMacro, setShowMacro] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [sendingClient, setSendingClient] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [repushing, setRepushing] = useState(false);
  // Résultat de la publication AUTOMATIQUE du calendrier (affiché en bandeau).
  const [autoPub, setAutoPub] = useState<{ state: "done" | "skipped" | "refus"; count: number; raison?: string } | null>(null);
  // Une seule analyse automatique par séance ouverte (sinon re-render = re-appel IA).
  const autoRan = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const r = await fetch(clientMode ? "/api/activity-detail" : "/api/admin/activity-detail", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: user, date, distance_km: dist ? Number(dist) : undefined }) });
      const j = await r.json();
      // Côté coureur, le message passe par son code traduit (`messageApi`) : le texte français
      // du serveur ne s'affiche qu'à un francophone. Le coach garde le message brut.
      if (j.error) setErr(clientMode ? messageApi(j, lang, t.echec) : j.error); else setData(j);
    } catch { setErr(t.echec); }
    finally { setLoading(false); }
  }, [user, date, dist, clientMode, lang, t.echec]);

  useEffect(() => { load(); }, [load]);

  // Analyse IA. `silent` = déclenchement automatique à l'ouverture de la page : on enchaîne
  // sur la publication du calendrier et on reste discret sur les toasts.
  const sendToAI = useCallback(async (silent = false) => {
    setAnalyzing(true); setAnalysis(null); setPlan(null); setObjective(null); setRest(null); setMacro([]); setAutoPub(null); setReadiness(null);
    try {
      const r = await fetch("/api/admin/analyze-session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: user, date, distance_km: dist ? Number(dist) : undefined }) });
      const j = await r.json();
      if (j.error) { toast.error(j.error); return; }
      const p = { nextSession: (j.nextSession ?? null) as NextSession | null, week: (Array.isArray(j.week) ? j.week : []) as WeekDay[] };
      setAnalysis(j.analysis);
      setPlan(p);
      setObjective(j.objective ?? null);
      setRest(j.rest ?? null);
      setMacro(Array.isArray(j.macroPlan) ? j.macroPlan : []);
      setReadiness(j.readiness ?? null);
      if (!silent) toast.success("Analyse IA prête ✅");
      return p;
    } catch { toast.error("Analyse impossible"); }
    finally { setAnalyzing(false); }
  }, [user, date, dist]);

  // Pousse la prochaine séance recommandée au dashboard du client (message chaleureux).
  const sendToClient = async () => {
    if (!plan?.nextSession) return;
    setSendingClient(true);
    try {
      const ns = plan.nextSession;
      const r = await fetch("/api/admin/assign-session", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user, title: ns.title, subtitle: ns.workout, tags: ns.tags, why: [ns.why, ns.feel].filter(Boolean).join(" "), ia: true }),
      });
      const j = await r.json();
      if (j.ok) toast.success(`Séance envoyée au client 🎯${j.watchSent ? " + sur sa montre ⌚ (ouvre Garmin Connect pour synchroniser)" : ""}`, { duration: 6000 });
      else toast.error(j.error || "Envoi impossible");
    } catch { toast.error("Envoi impossible"); }
    finally { setSendingClient(false); }
  };

  // Publie le plan de 7 jours dans le calendrier du client (à partir d'aujourd'hui).
  // `auto` = publication silencieuse à l'ouverture de la page (1×/jour max, sans push montre).
  // Le plan est passé en argument (et non lu dans l'état) pour pouvoir publier dans la foulée
  // de l'analyse, sans attendre le re-render qui appliquerait setPlan.
  const publishWeek = useCallback(async (src: { nextSession: NextSession | null; week: WeekDay[] }, auto = false) => {
    if (!src?.week?.length) return;
    if (!auto) setPublishing(true);
    try {
      const ns = src.nextSession;
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      // Catégorie canonique d'un type libre → libellé cohérent (évite « ENDURANCE » collé sur une séance de récup).
      const catOf = (t: string) => {
        const s = (t || "").toLowerCase();
        if (/repos|rest/.test(s)) return "Repos";
        if (/vélo|velo|bike|cycl|home ?trainer/.test(s)) return "Vélo";
        if (/récup|recup/.test(s)) return "Récup";
        if (/spéci|specif|allure|objectif/.test(s)) return "Spécifique";
        if (/seuil|tempo/.test(s)) return "Seuil";
        if (/vma|fractionn|interval|piste|côte|cote|30\/30|fartlek/.test(s)) return "VMA";
        if (/renfo|muscu|gainage|force|ppg/.test(s)) return "Renfo";
        if (/long/.test(s)) return "Sortie longue";
        if (/endurance|footing|fond|easy/.test(s)) return "Endurance";
        return "Séance";
      };
      // Aujourd'hui = la séance du jour (nextSession). Les jours SUIVANTS = le reste de la semaine
      // (on saute le 1er jour de la « week » de l'IA pour ne pas dupliquer aujourd'hui).
      const nsCat = ns ? catOf(`${ns.tags.join(" ")} ${ns.title}`) : "";
      type Sess = { date: string; type: string; title: string; detail: string; why: string; feel: string; tags: string[] };
      const sessions: Sess[] = [];
      if (ns) {
        sessions.push({ date: fmt(start), type: nsCat || "Séance", title: ns.title, detail: ns.workout, why: ns.why, feel: ns.feel, tags: ns.tags });
        src.week.slice(1).forEach((d, i) => {
          const dt = new Date(start); dt.setDate(start.getDate() + 1 + i);
          sessions.push({ date: fmt(dt), type: catOf(d.type), title: d.type, detail: d.desc, why: "", feel: "", tags: [] });
        });
      } else {
        src.week.forEach((d, i) => {
          const dt = new Date(start); dt.setDate(start.getDate() + i);
          sessions.push({ date: fmt(dt), type: catOf(d.type), title: d.type, detail: d.desc, why: "", feel: "", tags: [] });
        });
      }
      const r = await fetch("/api/admin/publish-plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: user, sessions, auto, ia: true }) });
      const j = await r.json();
      if (auto) {
        if (j.ok) setAutoPub({ state: j.skipped ? "skipped" : "done", count: j.count ?? sessions.length });
        // Un refus muet laissait croire à une publication en cours : le bandeau dit pourquoi rien n'est parti.
        else setAutoPub({ state: "refus", count: 0, raison: j.error });
        return; // publication auto : aucun toast, le bandeau suffit
      }
      if (j.ok) toast.success(`Plan de ${j.count} jours publié 📅${j.watchSent ? ` · ${j.watchSent} séances sur sa montre ⌚ (synchro via Garmin Connect)` : ""}`, { duration: 6000 });
      else toast.error(j.error || "Publication impossible");
    } catch { if (!auto) toast.error("Publication impossible"); }
    finally { if (!auto) setPublishing(false); }
  }, [user]);

  // ── AUTOMATIQUE : dès que la séance est chargée côté coach, l'IA analyse puis remplit
  // le calendrier du client avec les 7 jours à venir. Plus aucun clic n'est nécessaire.
  useEffect(() => {
    if (clientMode || loading || !data?.activity) return;
    const key = `${user}|${date}|${dist ?? ""}`;
    if (autoRan.current === key) return;
    autoRan.current = key;
    (async () => {
      const p = await sendToAI(true);
      if (p?.week?.length) await publishWeek(p, true);
    })();
  }, [clientMode, loading, data, user, date, dist, sendToAI, publishWeek]);

  // Re-pousse sur la montre TOUTES les séances à venir déjà stockées, avec le code actuel
  // (échauffement & retour au calme FC Z1 + durées du profil). Ne régénère rien.
  const repushWatch = async () => {
    setRepushing(true);
    try {
      const r = await fetch("/api/admin/repush-watch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: user }) });
      const j = await r.json();
      if (j.ok) toast.success(`${j.pushed}/${j.total} séance(s) re-poussée(s) sur la montre ⌚ (synchro via Garmin Connect)`, { duration: 6000 });
      else toast.error(j.error || "Re-push impossible");
    } catch { toast.error("Re-push impossible"); }
    finally { setRepushing(false); }
  };

  const a = data?.activity ?? null;
  const series = data?.series ?? null;
  const laps = data?.laps ?? null;
  const sections = a ? construireSections(a, data?.power ?? null, lang, { toursAffiches: laps && laps.length > 1 ? laps.length : null }) : [];
  // Le vélo se lit en km/h partout sur la page : en-tête, courbe et tours. La route plafonne l'allure à 12 min/km :
  // une vitesse plus basse n'est pas connue, elle ne se dessine pas.
  const velo = a != null && activiteEnVitesse(a);
  const hasLapPower = !!laps?.some((l) => l.power != null);
  const zones = a && Array.isArray(a.icu_hr_zone_times) ? (a.icu_hr_zone_times as number[]) : null;
  const zTot = zones?.reduce((x, y) => x + (y || 0), 0) ?? 0;

  // En-tête (chiffres clés)
  const headline = a ? chiffresEnTete(a, lang) : [];

  const nMetrics = sections.reduce((s, sec) => s + sec.items.length, 0);
  const nomZone = (i: number) => (t.zones[i] ? `Z${i + 1} ${t.zones[i]}` : `Z${i + 1}`);

  return (
    <div className="min-h-screen ">
      {/* Hero */}
      <div className="relative overflow-hidden text-white" style={{ background: "linear-gradient(170deg,#065f46 0%,#064e3b 100%)" }}>
        <div className="relative z-10 mx-auto max-w-6xl px-5 py-6 sm:py-8">
          <Link href={clientMode ? "/dashboard" : "/admin/coach"} className="inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white transition-colors">
            <ArrowLeft className="h-4 w-4" /> {clientMode ? t.retourClient : t.retourAdmin}
          </Link>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">{title || (a?.name as string) || t.seance}</h1>
              <p className="mt-1 text-sm text-white/75 first-letter:uppercase">{formatDateCivile(date, lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
            </div>
            {!clientMode && (
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={repushWatch} disabled={repushing}
                title="Re-pousse toutes les séances à venir sur la montre (échauffement & retour au calme FC Z1 + durées du profil)"
                className="inline-flex items-center gap-2 rounded-2xl bg-white/10 px-4 py-2.5 font-semibold ring-1 ring-white/25 backdrop-blur-md transition-colors hover:bg-white/20 disabled:opacity-50">
                {repushing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Watch className="h-4 w-4 text-amber-200" />}
                {repushing ? "Envoi…" : "Re-pousser sur la montre"}
              </button>
              <button onClick={() => sendToAI()} disabled={analyzing || loading || !a}
                title="L'analyse se lance déjà toute seule à l'ouverture — ce bouton la relance (utile après un changement de profil ou d'objectif)."
                className="inline-flex items-center gap-2 rounded-2xl bg-white/15 px-4 py-2.5 font-semibold ring-1 ring-white/25 backdrop-blur-md transition-colors hover:bg-white/25 disabled:opacity-50">
                {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4 text-amber-200" />}
                {analyzing ? "Analyse…" : "Relancer l'analyse"}
              </button>
            </div>
            )}
          </div>
          {/* Chiffres clés */}
          {a && (
            <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {headline.map((h) => (
                <div key={h.label} className="rounded-2xl bg-white/10 px-3 py-2.5 ring-1 ring-white/15 backdrop-blur-md">
                  <div className="text-[10px] text-white/60 first-letter:uppercase">{h.label}</div>
                  <div className="text-lg font-semibold leading-tight">{h.val}{h.unit ? <span className="text-xs font-normal text-white/60"> {h.unit}</span> : null}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-5 py-6 space-y-6">
        {loading ? (
          <div className="flex items-center gap-2 py-16 text-zinc-400 justify-center"><Loader2 className="h-5 w-5 animate-spin" /> {t.chargement}</div>
        ) : err ? (
          <div className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">{err}</div>
        ) : a ? (
          <>
            {/* Coach IA automatique : état de l'analyse + de la publication du calendrier */}
            {!clientMode && (analyzing || autoPub) && (
              <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl border px-4 py-3 text-sm ${analyzing ? "border-violet-100 bg-violet-50/60 text-violet-700" : autoPub?.state === "refus" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-100 bg-emerald-50/60 text-emerald-800"}`}>
                {analyzing ? (
                  <><Loader2 className="h-4 w-4 animate-spin" /><span className="font-semibold">Le coach IA analyse la séance et prépare la suite…</span><span className="text-violet-500">aucune action requise</span></>
                ) : autoPub?.state === "refus" ? (
                  <span className="font-semibold">{autoPub.raison || "Publication automatique impossible"}</span>
                ) : autoPub?.state === "done" ? (
                  <><CheckCircle2 className="h-4 w-4" /><span className="font-semibold">{autoPub.count} séances publiées automatiquement dans son calendrier 📅</span><span className="text-emerald-600">montre non sollicitée — utilise « Publier + envoyer sur la montre » pour ça</span></>
                ) : (
                  <><CheckCircle2 className="h-4 w-4" /><span className="font-semibold">Son plan a déjà été mis à jour aujourd&apos;hui</span><span className="text-emerald-600">calendrier inchangé (1 publication auto/jour) — le bouton ci-dessous force la republication</span></>
                )}
              </div>
            )}

            {/* Feu de fraîcheur du jour — calculé (VFC, sommeil, charge, douleurs, RPE) */}
            {!clientMode && readiness && (() => {
              const ui = READY_UI[readiness.level];
              return (
                <div className={`rounded-2xl border ${ui.ring} ${ui.bg} px-4 py-3.5`}>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="relative flex h-3 w-3 flex-shrink-0">
                      {readiness.level === "rouge" && <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: ui.dot }} />}
                      <span className="relative inline-flex h-3 w-3 rounded-full" style={{ background: ui.dot }} />
                    </span>
                    <span className={`font-semibold ${ui.fg}`}>{ui.label}</span>
                    <span className="text-[11px] text-zinc-400 first-letter:uppercase">état du jour</span>
                  </div>
                  <p className={`mt-1.5 text-sm leading-relaxed ${ui.fg}`}>{readiness.advice}</p>
                  {readiness.reasons.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {readiness.reasons.map((r) => (
                        <span key={r} className="rounded-full bg-white/70 px-2.5 py-0.5 text-xs font-medium text-zinc-600 ring-1 ring-zinc-200">{r}</span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Objectif de course + repos — ce que l'IA a pris en compte */}
            {(objective || rest) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-sm">
                {objective ? (
                  <span className="font-semibold text-indigo-700">
                    🎯 {objective.race} · {objective.distanceKm} km{objective.daysToRace != null ? ` · J-${objective.daysToRace}` : ""} · {objective.targetTime} · {objective.targetPace}
                  </span>
                ) : (
                  <span className="font-semibold text-zinc-500">🎯 Aucun objectif défini par le client</span>
                )}
                {rest?.daysSinceLast != null && (
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-zinc-600 ring-1 ring-zinc-200">
                    ⏸️ dernière séance il y a {rest.daysSinceLast} j · {rest.restDays7} j de repos / 7
                  </span>
                )}
                <span className="ml-auto text-xs text-zinc-400">pris en compte par l&apos;IA</span>
              </div>
            )}

            {/* Analyse du coach IA */}
            {analysis && (
              <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-5 sm:p-6">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-violet-700"><FileText className="h-4 w-4" strokeWidth={1.5} /> Analyse du coach IA</div>
                <Rich text={analysis} />
              </div>
            )}

            {/* Prochaine séance + plan de la semaine — message chaleureux, prêt à envoyer au client */}
            {plan?.nextSession && (
              <div className="overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-white" style={{ background: "linear-gradient(170deg,#065f46 0%,#064e3b 100%)" }}>
                  <span className="flex items-center gap-2 font-semibold"><CalendarClock className="h-4 w-4 text-white/70" strokeWidth={1.5} /> Prochaine séance recommandée</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={sendToClient} disabled={sendingClient}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-sm font-semibold ring-1 ring-white/25 backdrop-blur-md transition-colors hover:bg-white/25 disabled:opacity-50">
                      {sendingClient ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Envoyer maintenant
                    </button>
                    {plan.week.length > 0 && (
                      <button onClick={() => publishWeek(plan)} disabled={publishing}
                        title="Republie les 7 jours dans son calendrier ET envoie les séances sur sa montre Garmin."
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 disabled:opacity-50">
                        {publishing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Watch className="h-3.5 w-3.5" />} Publier + envoyer sur la montre
                      </button>
                    )}
                  </div>
                </div>
                <div className="p-5">
                  <h3 className="text-lg font-semibold text-zinc-900">{plan.nextSession.title}</h3>
                  {plan.nextSession.tags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {plan.nextSession.tags.map((t) => <span key={t} className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-100">{t}</span>)}
                    </div>
                  )}
                  <p className="mt-3 text-sm leading-relaxed text-zinc-700">{plan.nextSession.workout}</p>
                  {plan.nextSession.why && <div className="mt-3 rounded-xl bg-emerald-50/70 p-3 text-sm leading-relaxed text-emerald-900"><b>Pourquoi&nbsp;:</b> {plan.nextSession.why}</div>}
                  {plan.nextSession.feel && <div className="mt-2 flex items-start gap-2 rounded-xl bg-zinc-50 p-3 text-sm leading-relaxed text-zinc-600"><span>🫁</span><span><b className="text-zinc-700">Sensations à viser&nbsp;:</b> {plan.nextSession.feel}</span></div>}
                </div>
                {plan.week.length > 1 && (
                  <div className="border-t border-zinc-100 px-5 py-4">
                    <div className="mb-2.5 text-[11px] font-semibold text-zinc-400 first-letter:uppercase">Le reste de la semaine</div>
                    <div className="space-y-2">
                      {plan.week.slice(1).map((d, i) => {
                        const c = TYPE_COLOR(d.type);
                        const dd = new Date(); dd.setHours(0, 0, 0, 0); dd.setDate(dd.getDate() + 1 + i);
                        const dateLabel = dd.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
                        return (
                          <div key={i} className="flex items-center gap-3 text-sm">
                            <span className="w-28 flex-shrink-0 font-semibold text-zinc-700 capitalize">{dateLabel}</span>
                            <span className="flex-shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold" style={{ background: c.bg, color: c.fg }}>{d.type}</span>
                            <span className="text-zinc-600">{d.desc}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Plan macro périodisé — bloc complet jusqu'au jour J */}
            {macro.length > 0 && (
              <div className="overflow-hidden rounded-2xl border border-indigo-200 bg-white shadow-sm">
                <button onClick={() => setShowMacro((v) => !v)} className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left transition-colors hover:bg-indigo-50/40">
                  <span className="flex flex-wrap items-center gap-2 font-semibold text-indigo-700">
                    <TrendingUp className="h-4 w-4" /> Plan complet jusqu&apos;au jour J
                    <span className="text-xs font-normal text-zinc-400">· {macro.length} semaines{objective?.race ? ` · ${objective.race}` : ""} (base → dév → spécifique → affûtage)</span>
                  </span>
                  <span className="flex-shrink-0 text-xs font-semibold text-indigo-500">{showMacro ? "Masquer" : "Afficher"}</span>
                </button>
                {showMacro && (
                  <div className="border-t border-zinc-100 px-3 py-3 sm:px-5">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-[11px] text-zinc-400 first-letter:uppercase">
                            <th className="py-2 pr-3 font-semibold">Sem.</th><th className="py-2 pr-3 font-semibold">Phase</th>
                            <th className="py-2 pr-3 font-semibold">Volume</th><th className="py-2 pr-3 font-semibold">Qualité</th>
                            <th className="py-2 pr-3 font-semibold">Sortie longue</th><th className="py-2 font-semibold">Focus</th>
                          </tr>
                        </thead>
                        <tbody>
                          {macro.map((w) => {
                            const c = PHASE_COLOR[w.phase] ?? { bg: "#f4f4f5", fg: "#71717a" };
                            return (
                              <tr key={w.week} className="border-t border-zinc-50">
                                <td className="py-2 pr-3 font-semibold text-zinc-400">S{w.week}</td>
                                <td className="py-2 pr-3"><span className="inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold" style={{ background: c.bg, color: c.fg }}>{w.phase}</span></td>
                                <td className="py-2 pr-3 font-semibold tabular-nums text-zinc-800">{w.volumeKm} km</td>
                                <td className="py-2 pr-3 text-zinc-600">{w.quality.join(" + ")}</td>
                                <td className="py-2 pr-3 tabular-nums text-zinc-500">{w.longRunKm} km</td>
                                <td className="py-2 text-zinc-500">{w.focus}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-2 text-[11px] text-zinc-400">Volumes &amp; phases indicatifs (périodisation automatique vers l&apos;objectif). La séance du jour et la semaine détaillée priment ; ce macro-plan donne le cap.</p>
                  </div>
                )}
              </div>
            )}

            {/* Sections de métriques */}
            <div className="grid gap-4 lg:grid-cols-2">
              {sections.map((sec) => { const ui = SECTION_UI[sec.cle]; return (
                <div key={sec.cle} className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl text-white" style={{ background: ui.color }}><ui.icon className="h-4 w-4" /></span>
                    <h2 className="font-semibold text-zinc-900">{sec.title}</h2>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {sec.items.map((m) => (
                      <div key={m.label} className="rounded-xl bg-zinc-50 px-3 py-2">
                        <div className="text-[10px] text-zinc-400 leading-tight first-letter:uppercase">{m.label}</div>
                        <div className="text-[15px] font-semibold text-zinc-900 leading-tight">{m.val}{m.unit ? <span className="text-[11px] font-normal text-zinc-400"> {m.unit}</span> : null}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ); })}
            </div>

            {/* Zones FC */}
            {zones && zTot > 0 && (
              <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 font-semibold text-zinc-900">{t.titreZones}</h2>
                <div className="mb-3 flex h-4 overflow-hidden rounded-full bg-zinc-100">
                  {zones.map((s, i) => (s > 0 ? <div key={i} style={{ width: `${(s / zTot) * 100}%`, background: ZONE_COLORS[i % ZONE_COLORS.length] }} title={`${nomZone(i)} : ${Math.round(s / 60)} min`} /> : null))}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {zones.map((s, i) => (s > 0 ? (
                    <div key={i} className="flex items-center gap-1.5 text-xs text-zinc-600">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: ZONE_COLORS[i % ZONE_COLORS.length] }} />
                      {nomZone(i)} · <b>{Math.round(s / 60)} min</b> ({lang === "en" ? `${fmtNombre((s / zTot) * 100, lang, 0)}%` : `${fmtNombre((s / zTot) * 100, lang, 0)}\u202f%`})
                    </div>
                  ) : null))}
                </div>
              </div>
            )}

            {/* Graphiques */}
            {series && series.length > 4 && (
              <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 font-semibold text-zinc-900">{t.titreCourbes} <span className="text-xs font-normal text-zinc-400">· {t.axeDistance}</span></h2>
                <div className="grid gap-3 lg:grid-cols-2">
                  {velo
                    ? <Chart data={series.map((p) => ({ ...p, kmh: p.pace && p.pace < 12 ? 60 / p.pace : null }))} dataKey="kmh" label={t.vitesse} unit="km/h" color="#2563eb" lang={lang} />
                    : <Chart data={series} dataKey="pace" label={t.allure} unit="/km" color="#2563eb" lang={lang} />}
                  <Chart data={series} dataKey="hr" label={t.courbeFc} unit="bpm" color="#ef4444" lang={lang} />
                  <Chart data={series} dataKey="power" label={t.sPuissance} unit="W" color="#8b5cf6" lang={lang} />
                  <Chart data={series} dataKey="cad" label={t.cadence} unit={uniteCadence(lang)} color="#db2777" lang={lang} />
                  <Chart data={series} dataKey="alt" label={t.courbeAltitude} unit="m" color="#10b981" lang={lang} />
                </div>
              </div>
            )}

            {/* Tours / splits */}
            {laps && laps.length > 1 && (
              <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 font-semibold text-zinc-900">{t.titreTours} <span className="text-xs font-normal text-zinc-400">({laps.length})</span></h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-zinc-100 text-left text-[11px] text-zinc-400 first-letter:uppercase">
                        <th className="py-2 pr-3 font-semibold">#</th>
                        <th className="py-2 pr-3 font-semibold">{t.distance}</th>
                        <th className="py-2 pr-3 font-semibold">{t.colTemps}</th>
                        <th className="py-2 pr-3 font-semibold">{velo ? t.vitesse : t.allure}</th>
                        {!velo && <th className="py-2 pr-3 font-semibold">{t.colGap}</th>}
                        <th className="py-2 pr-3 font-semibold">{t.fcMoy}</th>
                        <th className="py-2 pr-3 font-semibold">{t.fcMax}</th>
                        <th className="py-2 pr-3 font-semibold">{t.cadence} <span className="font-normal">({uniteCadence(lang)})</span></th>
                        {hasLapPower && <th className="py-2 pr-3 font-semibold">{t.colPuissance}</th>}
                        <th className="py-2 pr-3 font-semibold">{t.dPlus}</th>
                        <th className="py-2 font-semibold">{t.colZone}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {laps.map((l, i) => (
                        <tr key={i} className="border-b border-zinc-50 last:border-0">
                          <td className="py-2 pr-3 font-semibold text-zinc-400">{i + 1}</td>
                          <td className="py-2 pr-3 text-zinc-800">{fmtNombre(l.km, lang, 2)} km</td>
                          <td className="py-2 pr-3 text-zinc-600">{fmtTm(l.dur)}</td>
                          <td className="py-2 pr-3 font-semibold text-zinc-900">{velo ? kmhDepuisMps(l.paceMps, lang) : allureDepuisMps(l.paceMps)}<span className="text-[10px] font-normal text-zinc-400">{velo ? " km/h" : "/km"}</span></td>
                          {!velo && <td className="py-2 pr-3 text-zinc-500">{allureDepuisMps(l.gapMps)}</td>}
                          <td className="py-2 pr-3 text-zinc-600">{l.hr ?? "—"}</td>
                          <td className="py-2 pr-3 text-zinc-400">{l.hrMax ?? "—"}</td>
                          <td className="py-2 pr-3 text-zinc-600">{l.cad ?? "—"}</td>
                          {hasLapPower && <td className="py-2 pr-3 text-zinc-600">{l.power != null ? `${l.power} W` : "—"}</td>}
                          <td className="py-2 pr-3 text-zinc-400">{l.elev != null ? `${fmtNombre(l.elev, lang, 0)} m` : "—"}</td>
                          <td className="py-2">{l.zone != null ? <span className="inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-white" style={{ background: ZONE_COLORS[(l.zone - 1) % ZONE_COLORS.length] }}>Z{l.zone}</span> : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pb-4 text-[11px] text-zinc-400">
              <span>{[
                data?.origine === "polar" ? (POLAR_I18N[lang] ?? POLAR_I18N.fr).source : data?.origine === "garmin" ? (GARMIN_I18N[lang] ?? GARMIN_I18N.fr).source : data?.origine === "hammerhead" ? (HAMMERHEAD_I18N[lang] ?? HAMMERHEAD_I18N.fr).source : data?.origine === "wahoo" ? (WAHOO_I18N[lang] ?? WAHOO_I18N.fr).source : data?.origine === "appleSante" ? (APPLE_SANTE_I18N[lang] ?? APPLE_SANTE_I18N.fr).source : data?.origine === "healthConnect" ? (HEALTH_CONNECT_I18N[lang] ?? HEALTH_CONNECT_I18N.fr).source : data?.origine === "seance" ? t.sourcePacevo : t.sourceIntervals,
                fill(t.metriques, { n: nMetrics }),
                series ? fill(t.points, { n: series.length }) : null,
                laps ? fill(t.tours, { n: laps.length }) : null,
              ].filter(Boolean).join(" · ")}</span>
              {!clientMode && (
              <button onClick={() => sendToAI()} disabled={analyzing} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {analyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Relancer l&apos;analyse
              </button>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
