"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Trophy, Zap, TrendingUp, Lock, CheckCircle, Flame, Medal,
  MapPin, Calendar, BarChart2, Target, Mountain, CalendarClock, AlertTriangle, Award, Footprints, CalendarDays, Route,
  CalendarCheck, MessageSquareHeart, Map as IconeCarte, Share2, HandHeart, UserPlus, Star, ChevronRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { iconeBadge, iconeDefi, ICONE_PALIER } from "./iconesLigues";
import { useT } from "@/lib/i18n/LanguageProvider";
import { BoutonSignaler } from "@/components/moderation/BoutonSignaler";
import { LX, UNIT_T, CH_T } from "./leaguesI18n";
import { BADGE_T } from "./leaguesBadgesI18n";

// ── Types ─────────────────────────────────────────────────────────────────────
interface ComputedBadge {
  id: string;
  name: string;
  icon: string;
  rarity: "common" | "rare" | "epic" | "legendary";
  description: string;
  unlocked: boolean;
  progress: number;
  max: number;
}

interface LeagueMember {
  user_id: string;
  score: number;
  rank: number | null;
  profiles: { full_name: string; avatar_url?: string; league?: string } | null;
}

interface AutoChallenge {
  id: string; icon: string; name: string; desc: string;
  current: number; target: number; unit: string; daysLeft: number; period: string;
}

// ── Config ─────────────────────────────────────────────────────────────────────
// Libellés (label/next) traduits au rendu via LX (clés tier.* / rar.*).
const TIER_CONFIG: Record<string, { bg: string; textColor: string; next?: string; prev?: string }> = {
  bronze:   { bg: "bg-amber-700",  textColor: "text-amber-800",  next: "silver" },
  silver:   { bg: "bg-slate-400",  textColor: "text-slate-600",  next: "gold", prev: "bronze" },
  gold:     { bg: "bg-yellow-500", textColor: "text-yellow-700", next: "platinum", prev: "silver" },
  platinum: { bg: "bg-cyan-600",   textColor: "text-cyan-700",   next: "diamond", prev: "gold" },
  diamond:  { bg: "bg-indigo-600", textColor: "text-indigo-700", prev: "platinum" },
};

/** La médaille d'un palier : un disque à ses couleurs, une icône au trait. */
function MedaillePalier({ cle, taille }: { cle: string; taille: "s" | "m" }) {
  const t = TIER_CONFIG[cle] ?? TIER_CONFIG.bronze;
  const I = ICONE_PALIER[cle] ?? Award;
  return (
    <div className={`flex shrink-0 items-center justify-center ${t.bg} text-white shadow-sm ring-2 ring-white ${taille === "m" ? "h-14 w-14 rounded-2xl md:h-20 md:w-20 md:rounded-2xl" : "h-10 w-10 rounded-xl"}`}>
      <I className={taille === "m" ? "h-7 w-7 md:h-10 md:w-10" : "h-5 w-5"} strokeWidth={1.75} />
    </div>
  );
}

const RARETE_POINT: Record<string, string> = { common: "bg-zinc-400", rare: "bg-blue-500", epic: "bg-amber-500", legendary: "bg-indigo-600" };
const RARETE_MEDAILLE: Record<string, string> = {
  common: "bg-zinc-200 text-zinc-600", rare: "bg-blue-500 text-white",
  epic: "bg-amber-500 text-white", legendary: "bg-indigo-600 text-white",
};

const RARITY_CONFIG = {
  common:    { bg: "bg-zinc-50",     border: "border-zinc-200",   text: "text-zinc-500",    glow: "" },
  rare:      { bg: "bg-blue-50",     border: "border-blue-200",   text: "text-blue-600",    glow: "" },
  epic:      { bg: "bg-amber-50",    border: "border-amber-200",  text: "text-amber-600",   glow: "" },
  legendary: { bg: "bg-indigo-50",   border: "border-indigo-200", text: "text-indigo-600",  glow: "" },
};

function fillT(s: string, p: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in p ? String(p[k]) : m));
}

// ── Helper: user initials avatar ───────────────────────────────────────────────
function Avatar({ name, url, size = 8 }: { name: string; url?: string; size?: number }) {
  const cls = `w-${size} h-${size} rounded-full flex items-center justify-center text-white text-xs font-semibold shrink-0 overflow-hidden`;
  if (url) return (
    // eslint-disable-next-line @next/next/no-img-element
    <div className={cls}><img src={url} alt={name} className="w-full h-full object-cover" /></div>
  );
  return (
    <div className={`${cls} bg-emerald-700`}>
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────
type DetailScore = { km: number; dplus: number; jours: number; longueKm: number; bonus: number; total: number };
/** Les points d'actions de la semaine (`src/lib/leagues/actions.ts`, recopié ici : composant client). */
type PointsActions = { lignes: { cle: string; n: number; pts: number }[]; brut: number; total: number };

/** Chaque action : son icône et l'écran où la faire. */
const ACTIONS: { cle: string; I: LucideIcon; href: string }[] = [
  { cle: "plan", I: CalendarCheck, href: "/dashboard/calendrier" },
  { cle: "ressenti", I: MessageSquareHeart, href: "/dashboard" },
  { cle: "parcours", I: IconeCarte, href: "/dashboard/trail" },
  { cle: "publication", I: Share2, href: "/dashboard/communaute" },
  { cle: "encouragement", I: HandHeart, href: "/dashboard/communaute" },
  { cle: "ami", I: UserPlus, href: "/dashboard/communaute" },
  { cle: "avisAppli", I: Star, href: "/avis" },
];

/** Allure en min/km → « m:ss », en secondes ENTIÈRES : 4,999 min/km s'affichait « 4:60 ». */
export function formaterAllure(p: number): string {
  if (!(p > 0)) return "—";
  const s = Math.round(p * 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Les lignes du détail de la semaine, chacune à une décimale, et un total qui est LEUR somme :
 *  le total brut du moteur (10,04 km + 12,34 pts de D+…) s'affichait 0,1 au-dessus des lignes. */
export function lignesDuDetail(s: DetailScore, actions?: PointsActions | null): { lignes: { cle: string; n: number; pts: number }[]; total: number } {
  const un = (x: number) => Math.round(x * 10) / 10;
  const lignes = [
    { cle: "week.km", n: s.km, pts: un(s.km) },
    { cle: "week.dplus", n: s.dplus, pts: un(s.dplus / 100) },
    { cle: "week.days", n: s.jours, pts: s.jours * 5 },
    ...(s.bonus > 0 ? [{ cle: "week.long", n: s.longueKm, pts: s.bonus }] : []),
    // Les actions, puis ce que le plafond retire : le total reste la somme des lignes affichées.
    ...(actions?.lignes ?? []).map((l) => ({ cle: `act.${l.cle}.l`, n: l.n, pts: l.pts })),
    ...(actions && actions.brut > actions.total ? [{ cle: "act.plafond", n: actions.total, pts: actions.total - actions.brut }] : []),
  ];
  return { lignes, total: un(lignes.reduce((a, l) => a + l.pts, 0)) };
}

/**
 * Le rang en toutes lettres, selon la langue (constat du 16/12/2026 : « 1e / 3 » en français).
 * fr 1er, 2e · en 1st, 2nd, 3rd, 11th · de 1. · es et pt 1.º
 */
export function rangOrdinal(n: number, lang: string): string {
  if (!Number.isFinite(n) || n < 1) return String(n);
  const k = Math.round(n);
  switch (lang) {
    case "fr": return k === 1 ? "1er" : `${k}e`;
    case "en": {
      const dz = k % 100, u = k % 10;
      const suf = dz >= 11 && dz <= 13 ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th";
      return `${k}${suf}`;
    }
    case "de": return `${k}.`;
    case "es": case "pt": return `${k}.º`;
    default: return k === 1 ? "1er" : `${k}e`;
  }
}

export function LeaguesHub({
  userId, profile, myMembership, leagueMembers, computedBadges,
  autoChallenges, stats, records, enPanne = false, palier = null,
  seuils, totalMembres = 0, compteDemo = false, classementEnPanne = false, classementEnDirect = false, bareme, plafondActions,
}: {
  /** Compte de démonstration : hors classement, et l'écran le dit au lieu de promettre une mise à jour. */
  compteDemo?: boolean;
  /** Les scores du classement viennent d'être recalculés avec la formule de la carte (sinon : ceux de la nuit). */
  classementEnDirect?: boolean;
  /** Barème des points d'actions (points par action, maximum compté par semaine). */
  bareme: Record<string, { pts: number; max: number }>;
  /** Plafond hebdomadaire de toutes les actions réunies. */
  plafondActions: number;
  /** Le palier lu sur les 4 dernières semaines complètes, le détail de la semaine en cours et ce qu'elle doit valoir. */
  palier?: { palier: string; moyenne: number; seuilSuivant: number | null; seuilActuel: number; semaine: DetailScore; actions: PointsActions; cible: { monter: number | null; rester: number | null } } | null;
  /** Seuils de moyenne de chaque palier (moteur des ligues), passés par le serveur. */
  seuils: Record<string, number>;
  /** Nombre de membres de la ligue (compté par la base, pas par la liste reçue). */
  totalMembres?: number;
  /** La lecture du classement a échoué : on le dit, plutôt qu'un classement vide. */
  classementEnPanne?: boolean;
  /** La lecture des séances a ÉCHOUÉ : les statistiques sont à zéro par accident. */
  enPanne?: boolean;
  userId: string;
  profile: Record<string, unknown>;
  myMembership: Record<string, unknown> | null;
  leagueMembers: Record<string, unknown>[];
  computedBadges: ComputedBadge[];
  autoChallenges: AutoChallenge[];
  /** `streak` nul : le plan n'a pas pu être lu, la série est inconnue (pas « 0 j »). */
  stats: { totalKm: number; streak: number | null; sessions: number; elevation: number };
  records: { longestRun: number; bestPace: number; biggestWeek: number; biggestMonth: number; longestStreak: number; longestStreakConnu?: boolean; maxElevRun: number; totalHours: number; weeksActive: number; weeksElapsed: number };
}) {
  const { lang } = useT();
  const d = LX[lang] ?? LX.fr;
  // Badges & défis arrivent en FR du serveur → remplacés par id (fr = passthrough).
  const bT = (b: ComputedBadge): [string, string] => BADGE_T[lang]?.[b.id] ?? [b.name, b.description];
  const cT = (c: AutoChallenge): [string, string] => CH_T[lang]?.[c.id] ?? [c.name, c.desc];
  const uT = (u: string) => UNIT_T[lang]?.[u] ?? u;
  const [tab, setTab] = useState<"league" | "badges" | "challenges">("league");
  const [badgeFilter, setBadgeFilter] = useState<"all" | "unlocked" | "locked">("all");

  // League data
  const myRank = Number((myMembership as Record<string, unknown> | null)?.rank ?? 0);
  const leagues = (myMembership as Record<string, unknown> | null)?.leagues as Record<string, unknown> | null;
  const currentTierKey = String(palier?.palier ?? leagues?.tier ?? profile?.league ?? "bronze");
  const tierKey = TIER_CONFIG[currentTierKey] ? currentTierKey : "bronze";
  const tier = TIER_CONFIG[tierKey];
  const fmtPace = formaterAllure;
  // Une décimale au plus : les lignes du détail s'additionnent au total affiché.
  const dec = (n: number) => n.toLocaleString(lang, { maximumFractionDigits: 1 });
  const nom = (k: string | undefined) => (k ? d[`tier.${k}`] : "");

  // Le rang enregistré par le calcul de nuit (`classer`, ex aequo partagés) ; à défaut, la place.
  const rangAffiche = (m: LeagueMember, i: number) => (Number(m.rank) > 0 ? Number(m.rank) : i + 1);
  // Leaderboard: sort by score desc (copie : ne pas trier la prop en place)
  const members = [...(leagueMembers as unknown as LeagueMember[])].sort((a, b) => b.score - a.score);
  const nbMembres = Math.max(totalMembres, members.length);
  const maPlace = members.findIndex((m) => m.user_id === userId);
  // Le top 10, plus MA ligne si je suis plus bas : on cherche d'abord sa propre place.
  const lignesAffichees = members.slice(0, 10).map((m, i) => ({ m, i }));
  if (maPlace >= 10) lignesAffichees.push({ m: members[maPlace], i: maPlace });
  // Au-delà des 200 lus par le serveur, ma ligne n'est pas dans la liste : on la reprend de mon adhésion.
  else if (maPlace === -1 && myRank > 10 && myMembership) {
    lignesAffichees.push({ m: { user_id: userId, score: Number(myMembership.score ?? 0), rank: myRank, profiles: null }, i: myRank - 1 });
  }

  // Barre vers le palier suivant : de son seuil à celui du suivant.
  const progression = palier && palier.seuilSuivant != null
    ? Math.max(0, Math.min(100, ((palier.moyenne - palier.seuilActuel) / (palier.seuilSuivant - palier.seuilActuel)) * 100))
    : 100;

  // Badges
  const unlocked = computedBadges.filter(b => b.unlocked);
  const filteredBadges = badgeFilter === "unlocked"
    ? computedBadges.filter(b => b.unlocked)
    : badgeFilter === "locked"
      ? computedBadges.filter(b => !b.unlocked)
      : computedBadges;

  const myName = String(profile?.full_name ?? d["you"]);
  const myAvatar = String(profile?.avatar_url ?? "");

  return (
    <div className="space-y-4 pb-10">
      {/* ⚠️ « 0 km · 0 séance » à quelqu'un qui court depuis des mois est le message le
          plus décourageant possible — et il serait faux. */}
      {enPanne && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-rose-500" />
          <p className="text-rose-800">{d["enPanne"]}</p>
        </div>
      )}

      {/* ── Stats banner ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(
          [
            { label: d["s.kmYear"], value: stats.totalKm.toLocaleString(lang), unit: "km", icon: <BarChart2 className="h-4 w-4" /> },
            { label: d["s.streak"], value: stats.streak ?? "—", unit: stats.streak == null ? "" : d["u.day"], icon: <Flame className="h-4 w-4" /> },
            { label: d["s.sessions"], value: stats.sessions, unit: "", icon: <Target className="h-4 w-4" /> },
            { label: d["s.elev"], value: stats.elevation.toLocaleString(lang), unit: "m", icon: <Mountain className="h-4 w-4" /> },
          ] as { label: string; value: number | string; unit: string; icon: React.ReactNode }[]
        ).map((s, i) => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.3 }}
            className="rounded-2xl border border-zinc-200/80 bg-white p-4">
            {/* Une carte de chiffre = un libellé et un nombre, sans couleur propre (passe « unslop »). */}
            <div className="mb-2 flex items-center gap-2 text-zinc-400">
              {s.icon}
              <span className="text-[13px] text-zinc-500">{s.label}</span>
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums text-zinc-900">{s.value}<span className="ml-1 text-sm font-normal text-zinc-400">{s.unit}</span></div>
          </motion.div>
        ))}
      </div>

      {/* ── Tabs ── */}
      <div className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl bg-zinc-100/80 p-1 ring-1 ring-zinc-200/60">
        {[
          { v: "league", l: d["tab.league"], I: Trophy },
          { v: "badges", l: `${d["tab.badges"]} ${unlocked.length}/${computedBadges.length}`, I: Award },
          { v: "challenges", l: d["tab.challenges"], I: Target },
        ].map(t => {
          const active = tab === t.v;
          return (
            <button key={t.v} onClick={() => setTab(t.v as typeof tab)}
              className={`relative flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-2 text-sm font-semibold transition-colors min-[414px]:px-3 sm:px-4 ${active ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-700"}`}>
              {active && <motion.span layoutId="leagues-tab-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} className="absolute inset-0 rounded-xl bg-white shadow-sm" />}
              <t.I className="relative hidden h-4 w-4 shrink-0 min-[414px]:block" strokeWidth={2} />
              <span className="relative">{t.l}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">

        {/* ══════════ LEAGUE TAB ══════════ */}
        {tab === "league" && (
          <motion.div key="league" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="grid grid-cols-12 gap-4">

            {/* Ma ligue : le palier, ce qui le fait bouger, et la semaine en cours poste par poste. */}
            <div className="col-span-12 md:col-span-5 bento-card flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <MedaillePalier cle={tierKey} taille="m" />
                <div className="min-w-0">
                  <div className={`text-xl font-semibold md:text-2xl ${tier.textColor}`}>{nom(tierKey)}</div>
                  <div className="text-xs text-zinc-500">{d["sub.palier"]}</div>
                </div>
              </div>

              {palier ? (
                <div>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="text-zinc-500">{d["avg4"]}</span>
                    <span className="font-semibold tabular-nums text-zinc-900">{Math.round(palier.moyenne)} pts</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100">
                    <div className="h-full rounded-full bg-emerald-600" style={{ width: `${progression}%` }} />
                  </div>
                  <div className="mt-1 text-xs text-zinc-500">
                    {tier.next && palier.seuilSuivant != null ? fillT(d["nextAt"], { t: nom(tier.next), s: palier.seuilSuivant }) : d["topTier"]}
                  </div>
                  <div className="mt-3 space-y-1 text-sm">
                    {tier.next && !compteDemo && palier.cible.monter != null && (
                      <p className="flex items-start gap-2 text-zinc-800">
                        <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        {palier.cible.monter > 0
                          ? fillT(d["goalUp"], { n: palier.cible.monter, t: nom(tier.next) })
                          : fillT(d["goalUpDone"], { t: nom(tier.next) })}
                      </p>
                    )}
                    {!compteDemo && palier.cible.rester != null && palier.cible.rester > 0 && (
                      <p className="flex items-start gap-2 text-zinc-600">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                        {fillT(d["goalStay"], { n: palier.cible.rester, t: nom(tierKey) })}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-zinc-500">—</p>
              )}

              {palier && (
                <div className="rounded-2xl bg-zinc-50 p-3">
                  <div className="mb-2 flex items-baseline justify-between">
                    <span className="text-sm font-semibold text-zinc-900">{d["week.title"]}</span>
                    <span className="text-lg font-semibold tabular-nums text-zinc-900">{dec(lignesDuDetail(palier.semaine, palier.actions).total)} <span className="text-xs font-normal text-zinc-500">pts</span></span>
                  </div>
                  <ul className="space-y-1 text-[13px] text-zinc-600">
                    {lignesDuDetail(palier.semaine, palier.actions).lignes.map((l) => (
                      <li key={l.cle} className="flex justify-between"><span>{fillT(d[l.cle], { n: dec(l.n) })}</span><span className="tabular-nums">{l.pts < 0 ? "−" : "+"}{dec(Math.abs(l.pts))}</span></li>
                    ))}
                  </ul>
                </div>
              )}

              {myRank > 0 && (
                <div className="flex justify-between border-t border-zinc-100 pt-3 text-sm">
                  <span className="text-zinc-500">{d["myRank"]}</span>
                  <span className="font-semibold text-zinc-900">{fillT(d["rankVal"], { n: rangOrdinal(myRank, lang), m: nbMembres })}</span>
                </div>
              )}
            </div>

            {/* Leaderboard */}
            <div className="col-span-12 md:col-span-7 bento-card">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-semibold text-zinc-900">{d["lb.title"]}</h3>
                  {/* En direct : les mêmes points que la carte « Ta semaine ». Sinon (lecture en
                      échec), les scores de la nuit, et on le dit. */}
                  {!compteDemo && <p className="text-xs text-zinc-500">{classementEnDirect ? d["lb.live"] : d["lb.fresh"]}</p>}
                </div>
                {nbMembres > 0 && <span className="text-xs text-zinc-500">{nbMembres} {nbMembres > 1 ? d["participants"] : d["participant"]}</span>}
              </div>

              {compteDemo ? (
                <p className="py-6 text-center text-sm text-zinc-500 md:py-14">{d["lb.demo"]}</p>
              ) : classementEnPanne ? (
                <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                  <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-rose-500" />
                  <p>{d["lb.panne"]}</p>
                </div>
              ) : members.length === 0 ? (
                <div className="text-center py-6 text-zinc-500 md:py-14">
                  <Trophy className="w-8 h-8 mx-auto mb-2 text-zinc-200" />
                  <p className="text-sm">{d["lb.empty1"]}</p>
                  <p className="text-xs mt-1 text-zinc-500">{d["lb.empty2"]}</p>
                </div>
              ) : (
                <div className="space-y-1">
                  {lignesAffichees.map(({ m, i }) => {
                    const isMe = m.user_id === userId;
                    const anonyme = m.user_id.startsWith("anonyme-");
                    const displayName = isMe ? myName : String(m.profiles?.full_name ?? d["runner"]);
                    const avatarUrl = isMe ? myAvatar : String(m.profiles?.avatar_url ?? "");
                    const maxScore = Math.max(1, members[0]?.score ?? 1);
                    return (
                      <div key={m.user_id}
                        className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${isMe ? "bg-emerald-50 ring-1 ring-emerald-200" : "hover:bg-zinc-50"} ${i >= 10 ? "mt-2 border-t border-dashed border-zinc-200 pt-3" : ""}`}
                      >
                        {/* Le RANG du classement (ex aequo à égalité : « 1, 1, 3 »), pas la position dans la
                            liste : deux coureurs à égalité s'affichaient 1er et 2e au hasard de la lecture. */}
                        <div className="w-7 shrink-0 text-center text-sm font-semibold tabular-nums text-zinc-500">{rangAffiche(m, i)}</div>

                        <Avatar name={displayName} url={avatarUrl} size={8} />

                        <div className="flex-1 min-w-0">
                          <div className={`text-sm font-semibold truncate ${isMe ? "text-emerald-800" : "text-zinc-900"}`}>
                            {displayName}{isMe && d["meSuffix"]}
                          </div>
                        </div>
                        {/* Le nom et la photo d'un autre se signalent (audit des stores, 30/11/2026). */}
                        {/* Un membre anonyme n'a ni nom ni photo à signaler, et son identifiant
                            neutre (`anonyme-N`) était refusé par le serveur à chaque essai. */}
                        {!isMe && !anonyme && <BoutonSignaler type="profil" id={m.user_id} />}

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="w-20 h-1.5 bg-zinc-100 rounded-full hidden sm:block">
                            <div className={`h-full rounded-full ${isMe ? "bg-emerald-600" : "bg-zinc-300"}`} style={{ width: `${(Math.max(0, m.score) / maxScore) * 100}%` }} />
                          </div>
                          <span className="text-sm font-semibold tabular-nums text-zinc-900 w-10 text-right">{Number(m.score).toFixed(0)}</span>
                        </div>
                      </div>
                    );
                  })}
                  {nbMembres > lignesAffichees.length && (
                    <div className="text-center text-xs text-zinc-500 py-2">
                      {fillT(d["andOthers"], { n: nbMembres - lignesAffichees.length })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Gagne des points : chaque action, ce qu'elle rapporte, où la faire, et où tu en es. */}
            <div className="col-span-12 bento-card">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold text-zinc-900 flex items-center gap-2"><Star className="w-4 h-4 text-zinc-400" /> {d["act.title"]}</h3>
                {palier && <span className="text-xs tabular-nums text-zinc-500">{fillT(d["act.semaine"], { n: dec(palier.actions.total), m: plafondActions })}</span>}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {ACTIONS.map(({ cle, I, href }) => {
                  const b = bareme[cle];
                  if (!b) return null;
                  const fait = palier?.actions.lignes.find((l) => l.cle === cle)?.n ?? 0;
                  const plein = fait >= b.max;
                  return (
                    // Des points contre un avis : pas dans l'appli des stores (règles 3.2.2 et 5.6.3, 22/12/2026).
                    <Link key={cle} href={href} data-hors-appli={cle === "avisAppli" ? "" : undefined}
                      className={`group flex items-center gap-3 rounded-2xl border p-3 transition ${plein ? "border-emerald-200 bg-emerald-50/50" : "border-zinc-200 bg-white hover:border-zinc-300"}`}>
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${plein ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-600"}`}><I className="h-4 w-4" /></span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-zinc-900">{d[`act.${cle}.t`]}</span>
                          <span className="shrink-0 text-xs font-semibold tabular-nums text-emerald-700">+{b.pts}</span>
                        </div>
                        <div className="text-xs text-zinc-500">{d[`act.${cle}.d`]}</div>
                        {palier && <div className="mt-1 text-[11px] tabular-nums text-zinc-400">{fillT(d["act.compte"], { n: fait, m: b.max })}</div>}
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 group-hover:text-zinc-500" />
                    </Link>
                  );
                })}
              </div>
              <p className="mt-3 text-xs text-zinc-500">{fillT(d["act.regle"], { m: plafondActions })}</p>
            </div>

            {/* Échelle des ligues : chaque palier avec son seuil de moyenne. */}
            <div className="col-span-12 bento-card">
              <h3 className="font-semibold text-zinc-900 mb-3 flex items-center gap-2"><Trophy className="w-4 h-4 text-zinc-400" /> {d["ladder"]}</h3>
              <div className="grid grid-cols-5 gap-1.5 sm:gap-3">
                {Object.entries(TIER_CONFIG).map(([key, t]) => {
                  const isCurrent = key === tierKey;
                  const seuil = seuils[key] ?? 0;
                  return (
                    <div key={key} className={`relative flex flex-col items-center rounded-2xl border px-1 py-2.5 text-center sm:p-3 ${isCurrent ? "border-emerald-300 bg-emerald-50/50 ring-1 ring-emerald-300" : "border-zinc-200 bg-white"}`}>
                      <div className="mb-1.5"><MedaillePalier cle={key} taille="s" /></div>
                      <div className={`text-[11px] sm:text-sm font-semibold ${t.textColor}`}>{nom(key)}</div>
                      <div className="mt-0.5 text-[11px] tabular-nums text-zinc-500">{seuil > 0 ? fillT(d["fromPts"], { n: seuil }) : d["start"]}</div>
                      {isCurrent && <span className="mt-1 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{d["youChip"]}</span>}
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 text-xs text-zinc-500">{d["ladderRule"]}</p>
            </div>

            {/* Records personnels */}
            <div className="col-span-12 bento-card">
              <h3 className="font-semibold text-zinc-900 mb-3 flex items-center gap-2"><Medal className="w-4 h-4 text-zinc-400" /> {d["rec.title"]} <span className="text-xs font-normal text-zinc-400">{d["rec.year"]}</span></h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
                {([
                  { icon: <MapPin className="w-3.5 h-3.5" />, label: d["rec.longest"], value: records.longestRun.toLocaleString(lang), unit: "km" },
                  { icon: <Zap className="w-3.5 h-3.5" />, label: d["rec.pace"], value: fmtPace(records.bestPace), unit: "/km" },
                  { icon: <Flame className="w-3.5 h-3.5" />, label: d["rec.streak"], value: records.longestStreakConnu === false ? "—" : records.longestStreak, unit: records.longestStreakConnu === false ? "" : d["u.day"] },
                  { icon: <Mountain className="w-3.5 h-3.5" />, label: d["rec.elev"], value: records.maxElevRun.toLocaleString(lang), unit: "m" },
                  { icon: <TrendingUp className="w-3.5 h-3.5" />, label: d["rec.week"], value: records.biggestWeek.toLocaleString(lang), unit: "km" },
                  { icon: <BarChart2 className="w-3.5 h-3.5" />, label: d["rec.month"], value: records.biggestMonth.toLocaleString(lang), unit: "km" },
                  { icon: <CalendarClock className="w-3.5 h-3.5" />, label: d["rec.hours"], value: records.totalHours.toLocaleString(lang), unit: "h" },
                  { icon: <Calendar className="w-3.5 h-3.5" />, label: d["rec.weeks"], value: records.weeksActive, unit: `/${records.weeksElapsed}` },
                ] as { icon: React.ReactNode; label: string; value: number | string; unit: string }[]).map((r) => (
                  <div key={r.label} className="rounded-2xl border border-zinc-100 bg-zinc-50/60 px-3 py-2.5 sm:p-3">
                    <div className="flex items-center gap-1.5 text-xs font-medium mb-1 text-zinc-500">{r.icon}{r.label}</div>
                    <div className="text-xl font-semibold text-zinc-900 tabular-nums">{r.value}<span className="text-xs font-normal text-zinc-400 ml-1">{r.unit}</span></div>
                  </div>
                ))}
              </div>
            </div>

            {/* Comment se calcule ton score : la vraie formule du moteur, pas des promesses. */}
            <div className="col-span-12 bento-card">
              <h3 className="font-semibold text-zinc-900 mb-3 flex items-center gap-2"><Zap className="w-4 h-4 text-zinc-400" /> {d["climb.title"]}</h3>
              <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { I: Footprints, t: d["climb.km"], d: d["climb.kmd"] },
                  { I: Mountain, t: d["climb.dplus"], d: d["climb.dplusd"] },
                  { I: CalendarDays, t: d["climb.days"], d: d["climb.daysd"] },
                  { I: Route, t: d["climb.long"], d: d["climb.longd"] },
                ].map((x) => (
                  <div key={x.t} className="flex items-start gap-3 rounded-2xl border border-zinc-100 bg-zinc-50/60 p-3">
                    <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl bg-white text-zinc-600 ring-1 ring-zinc-200"><x.I className="h-4 w-4" /></span>
                    <div>
                      <div className="font-semibold text-zinc-900">{x.t}</div>
                      <div className="text-xs text-zinc-500 mt-0.5">{x.d}</div>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-zinc-500">{d["climb.note"]}</p>
            </div>
          </motion.div>
        )}

        {/* ══════════ BADGES TAB ══════════ */}
        {tab === "badges" && (
          <motion.div key="badges" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="space-y-4">

            {/* Progress summary */}
            <div className="bento-card flex items-center gap-6">
              <div className="text-center shrink-0">
                <div className="text-4xl font-semibold text-zinc-900">{unlocked.length}</div>
                <div className="text-xs text-zinc-500 mt-0.5">/ {computedBadges.length}</div>
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold text-zinc-900">{d["prog.badges"]}</span>
                  <span className="text-sm text-zinc-500">{computedBadges.length ? Math.round(unlocked.length / computedBadges.length * 100) : 0}%</span>
                </div>
                <div className="h-2 bg-zinc-100 rounded-full overflow-hidden">
                  <motion.div className="h-full bg-emerald-600 rounded-full"
                    initial={{ width: 0 }} animate={{ width: `${computedBadges.length ? (unlocked.length / computedBadges.length) * 100 : 0}%` }}
                    transition={{ duration: 1, ease: "easeOut" }} />
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 mt-3 text-xs text-zinc-500">
                  {(["common", "rare", "epic", "legendary"] as const).map((r) => (
                    <span key={r} className="flex items-center gap-1.5">
                      <span className={`h-2 w-2 rounded-full ${RARETE_POINT[r]}`} />
                      {d[r === "legendary" ? "rar.legShort" : `rar.${r}`]} {computedBadges.filter(b => b.rarity === r && b.unlocked).length}/{computedBadges.filter(b => b.rarity === r).length}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Filter */}
            <div className="flex gap-2">
              {(["all", "unlocked", "locked"] as const).map(f => (
                <button key={f} onClick={() => setBadgeFilter(f)}
                  className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition ${
                    badgeFilter === f ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-500 hover:bg-zinc-200"
                  }`}>
                  {f === "all" ? d["f.all"] : f === "unlocked" ? fillT(d["f.unlocked"], { n: unlocked.length }) : fillT(d["f.locked"], { n: computedBadges.length - unlocked.length })}
                </button>
              ))}
            </div>

            {/* Badge grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-3">
              {filteredBadges.map((badge, i) => {
                const rc = RARITY_CONFIG[badge.rarity];
                const Icone = iconeBadge(badge.id);
                return (
                  <motion.div key={badge.id}
                    initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(i, 12) * 0.02 }}
                    className={`relative px-3 py-3.5 rounded-2xl border shadow-sm transition sm:p-4 ${
                      badge.unlocked
                        ? `${rc.bg} ${rc.border} ${rc.glow}`
                        : "bg-zinc-50 border-zinc-100 grayscale opacity-50"
                    }`}
                  >
                    {badge.unlocked && (
                      <span className="absolute top-2 right-2">
                        <CheckCircle className="w-4 h-4 text-emerald-500" />
                      </span>
                    )}
                    {!badge.unlocked && (
                      <span className="absolute top-2 right-2">
                        <Lock className="w-3.5 h-3.5 text-zinc-300" />
                      </span>
                    )}
                    <div className={`mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full shadow-sm ring-4 ring-white ${RARETE_MEDAILLE[badge.rarity]}`}>
                      <Icone className="h-6 w-6" strokeWidth={1.75} />
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 text-center leading-tight mb-1">{bT(badge)[0]}</div>
                    <div className={`text-xs text-center font-semibold mb-2 ${rc.text}`}>{d[`rar.${badge.rarity}`]}</div>
                    <div className="text-xs text-zinc-400 text-center leading-tight mb-2">{bT(badge)[1]}</div>
                    {/* Progress bar */}
                    {!badge.unlocked && badge.max > 1 && (
                      <div>
                        <div className="h-1 bg-zinc-200 rounded-full overflow-hidden">
                          <div className="h-full bg-zinc-400 rounded-full" style={{ width: `${(badge.progress / badge.max) * 100}%` }} />
                        </div>
                        <div className="text-center text-xs text-zinc-400 mt-1">{badge.progress}/{badge.max}</div>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* ══════════ CHALLENGES TAB ══════════ */}
        {tab === "challenges" && (
          <motion.div key="challenges" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="space-y-5">

            {/* Défis à suivi automatique — calculés sur tes vraies données */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-zinc-900 flex items-center gap-2">
                  <Target className="w-4 h-4 text-emerald-500" /> {d["ch.title"]} <span className="text-xs font-normal text-zinc-400">{d["ch.auto"]}</span>
                </h3>
                <span className="text-xs font-semibold text-emerald-600">{fillT(d["ch.done"], { a: autoChallenges.filter(c => c.current >= c.target).length, b: autoChallenges.length })}</span>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                {autoChallenges.map((c, i) => {
                  const pct = c.target > 0 ? Math.min((c.current / c.target) * 100, 100) : 0;
                  const done = c.current >= c.target;
                  return (
                    <motion.div key={c.id}
                      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
                      className={`rounded-2xl border p-4 transition ${done ? "border-emerald-200 bg-emerald-50/60" : "border-zinc-200 bg-white hover:border-zinc-300"}`}>
                      <div className="flex items-start gap-3">
                        {(() => { const I = iconeDefi(c.id); return (
                          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${done ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-600"}`}><I className="h-5 w-5" strokeWidth={1.9} /></div>
                        ); })()}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-zinc-900 text-sm truncate">{cT(c)[0]}</span>
                            {done && <span className="flex items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700"><CheckCircle className="w-3 h-3" /> {d["ch.doneChip"]}</span>}
                          </div>
                          <p className="text-xs text-zinc-400 mt-0.5">{cT(c)[1]}</p>
                        </div>
                        <span className="flex items-center gap-1 text-[11px] text-zinc-400 shrink-0"><CalendarClock className="w-3 h-3" />{fillT(d["dminus"], { n: c.daysLeft })}</span>
                      </div>
                      <div className="mt-3">
                        <div className="h-2.5 bg-zinc-100 rounded-full overflow-hidden">
                          <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8, delay: i * 0.05 }}
                            className={`h-full rounded-full ${done ? "bg-emerald-600" : "bg-zinc-400"}`} />
                        </div>
                        <div className="flex justify-between text-xs mt-1">
                          <span className={`font-semibold ${done ? "text-emerald-600" : "text-zinc-700"}`}>{c.current.toLocaleString(lang)} / {c.target.toLocaleString(lang)} {uT(c.unit)}</span>
                          <span className="text-zinc-400">{Math.round(pct)}%</span>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>

          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
