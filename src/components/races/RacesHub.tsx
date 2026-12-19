"use client";

import { useState, useMemo, useCallback, useEffect } from "react";
import { Search, MapPin, Mountain, Clock, Calendar, Zap, ChevronLeft, ChevronRight, Globe, Loader2, Map, Flag, ArrowDownUp, Footprints, X, Heart , AlertTriangle } from "lucide-react";
import type { Race } from "@/types";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import dynamic from "next/dynamic";
import { grouperEvenements } from "@/lib/races/groupes";
import { joursAvant, domaineSource, ficheVerifiable, analyseRecherche, correspondCourse } from "@/lib/races/temps";
import { fmtDistance, type UnitSystem } from "@/lib/units";
import { correctedRaceType } from "@/lib/raceType";
import { mentionDATAtourisme } from "@/lib/races/mentionSource";
import { useT } from "@/lib/i18n/LanguageProvider";
import { RX, fillR } from "./racesI18n";
import { AutourDeMoi } from "./AutourDeMoi";
import { MenuPastille, OptionMenu, PastilleBascule } from "./BarreFiltres";
import { raccourcisDate } from "./filtresDates";
import { slugDeRegion } from "@/lib/races/libelles";
import { LiensCourse } from "./LiensCourse";
import { heureLisible } from "@/lib/races/liensCourse";
import { dansLeRayon, distanceDeCourse, kmArrondis, type Point, type Proximite } from "@/lib/races/proximite";
import { PpsStatusCard } from "@/components/pps/PpsStatusCard";
import { PPS_T } from "@/lib/pps/ppsI18n";
import { ppsVerdict, type PpsStatus, cleBandeauPps } from "@/lib/pps/status";
import { jourCivil } from "@/lib/time/fuseau";
import { useFuseau } from "@/lib/time/FuseauProvider";
import { erreurServeur, messageApi } from "@/lib/i18n/erreurServeur";

// La carte (mapbox-gl + leaflet) est LOURDE : on la charge à la demande (quand l'utilisateur
// ouvre la carte), pas au chargement de la page → liste des courses bien plus rapide.
const RacesMapView = dynamic(() => import("./RacesMapView").then((m) => m.RacesMapView), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-white/80 backdrop-blur-sm">
      <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
    </div>
  ),
});

// « Toutes » = valeur sentinelle de filtre (libellé traduit au rendu) ; régions = toponymes FR.
const REGIONS = [
  "Toutes", "Auvergne-Rhône-Alpes", "Bourgogne-Franche-Comté", "Bretagne",
  "Centre-Val de Loire", "Corse", "Grand-Est", "Hauts-de-France",
  "Île-de-France", "Normandie", "Nouvelle-Aquitaine", "Occitanie",
  "Pays-de-la-Loire", "Provence-Alpes-Côte d'Azur",
  "Guadeloupe", "Martinique", "Guyane", "La Réunion", "Mayotte",
];

const RACE_TYPE_KEYS = ["road_5k", "road_10k", "semi", "marathon", "trail_s", "trail_m", "trail_l", "trail_xl", "ultra"] as const;

const DIFF_COLORS: Record<string, string> = {
  green: "#22c55e", blue: "#3b82f6", red: "#ef4444", black: "#18181b",
};

// Cover générée par type (dégradé + icône) — image cohérente et 100 % légale.
const isTrailType = (t: string) => t.startsWith("trail") || t === "ultra";

const PAGE_SIZE = 30;

// "2099-01-01" convention = date inconnue → afficher "Date à venir"
function formatDate(dateStr: string, lang: string, tbd: string, style: "short" | "long" = "short"): string {
  if (!dateStr || dateStr.startsWith("2099")) return tbd;
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d.getTime())) return tbd;
  if (style === "long") return d.toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" });
  return d.toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" });
}

// Jours restants avant la course. Voir `lib/races/temps` : le calcul en millisecondes
// donnait un « J−N » qui dépendait de l'HEURE de consultation, aux changements d'heure.
const daysTo = (dateStr: string): number | null => joursAvant(dateStr);

// Course planifiée par l'athlète (notification planned_race) — id requis pour l'annulation.
export type PlannedRace = { id: string; name: string; location: string; distanceKm: number | null; date: string };

const normName = (s: string) => (s || "").toLowerCase().trim().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function RacesHub({ races: initialRaces, totalCount, units = "metric", planned: plannedProp = [], initialSearch = "", pps = null, liensMorts = [], favorisInitiaux = [], enPanne = false, ppsMasque = null, positionEntrainement = null }: { /** Départ de la dernière sortie GPS, arrondi au km — repli du filtre « Autour de moi ». */ positionEntrainement?: Point | null; favorisInitiaux?: string[]; /** Clé du bandeau PPS que l'athlète a écarté (réglages). */ ppsMasque?: string | null; liensMorts?: string[]; races: Race[]; totalCount?: number; units?: UnitSystem; planned?: PlannedRace[]; initialSearch?: string; pps?: PpsStatus | null; /** La lecture du catalogue a ÉCHOUÉ : la liste est vide par accident. */ enPanne?: boolean }) {
  const fuseau = useFuseau();
  const { lang, t } = useT();
  const d = RX[lang] ?? RX.fr;
  const tr = (k: string, p?: Record<string, string | number>) => fillR(d[k] ?? k, p);
  const fdate = (s: string, style: "short" | "long" = "short") => formatDate(s, lang, d["dateTBD"], style);
  const [races, setRaces] = useState<Race[]>(initialRaces);
  // Le catalogue complet (~16,5k) arrive APRÈS le 1er rendu, depuis l'API cachée au CDN —
  // la page s'affiche instantanément avec les ~90 premières, puis se complète toute seule.
  const [loadingAll, setLoadingAll] = useState(true);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/races/list")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.races) || data.races.length <= initialRaces.length) return;
        setRaces(data.races as Race[]);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingAll(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [search, setSearch] = useState(initialSearch);
  const [region, setRegion] = useState("Toutes");
  const [raceType, setRaceType] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [selected, setSelected] = useState<Race | null>(null);
  // Champs lourds (description, time_limits, terrain, organisation, URL d'inscription)
  // chargés à la demande au clic — pas embarqués dans le payload de liste.
  const [details, setDetails] = useState<Record<string, Partial<Race>>>({});
  const openRace = useCallback((r: Race) => {
    setSelected(r);
    if (details[r.id]) return;
    fetch(`/api/races/detail?id=${r.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => { if (d) setDetails((m) => ({ ...m, [r.id]: d })); })
      .catch(() => {});
  }, [details]);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<"date" | "distance" | "elevation" | "proche">("date");
  // « Autour de moi » : partagé avec la carte, pour que la liste et les pins disent la même chose.
  const [proximite, setProximite] = useState<Proximite | null>(null);
  /**
   * ⚠️ LE TRI RESTE CHRONOLOGIQUE À L'ACTIVATION. Trier d'office par distance mettait en tête
   * les courses « date à venir » de sa propre ville (vérifié à l'écran le 28/09/2026 : quatre
   * courses de Lille sans date avant le premier départ réel). Le rayon fait déjà le « près de
   * chez moi » ; ce qu'on cherche ensuite, c'est la prochaine. « Les plus proches » reste au
   * choix — et disparaît avec le filtre, donc le tri revient alors à la date.
   */
  const changerProximite = useCallback((p: Proximite | null) => {
    if (!p) setSort((t) => (t === "proche" ? "date" : t));
    setProximite(p);
    setPage(0);
  }, []);
  const [planning, setPlanning] = useState(false);

  const [showMap, setShowMap] = useState(false);

  // ── FAVORIS ────────────────────────────────────────────────────────────────────
  //  Un catalogue de 17 027 courses ne se re-parcourt pas : on repère une course en
  //  septembre et on la cherche encore en mars. Le cœur la retrouve en un clic.
  const [favoris, setFavoris] = useState<Set<string>>(() => new Set(favorisInitiaux));
  const [filtreFavoris, setFiltreFavoris] = useState(false);
  const basculerFavori = useCallback(async (id: string) => {
    // ⚠️ ON BASCULE L'AFFICHAGE D'ABORD. Un cœur qui attend la réponse du serveur donne
    //    l'impression que le clic n'a pas pris, et on reclique — ce qui l'annule. En cas
    //    d'échec on REVIENT en arrière : mentir sur un enregistrement qui n'a pas eu
    //    lieu est pire que de faire attendre.
    const avant = favoris.has(id);
    setFavoris((f) => { const n = new Set(f); if (avant) n.delete(id); else n.add(id); return n; });
    try {
      const res = await fetch("/api/races/favori", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raceId: id, on: !avant }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setFavoris((f) => { const n = new Set(f); if (avant) n.add(id); else n.delete(id); return n; });
      toast.error(d["t.saveErr"]);
    }
  }, [favoris, d]);

  const filtered = useMemo(() => {
    const q = search;
    // Des MOTS dans n'importe quel ordre, « 10 km » comme distance — voir `analyseRecherche`.
    const aq = analyseRecherche(q);
    const list = races.filter(r => {
      // ⚠️ CATALOGUE FRANÇAIS, RECHERCHE SANS ACCENTS. Comparer des minuscules brutes
      //    rendait 4 425 noms (30 %) et 3 027 villes introuvables sans taper l'accent
      //    au bon endroit : « foulees » ne trouvait pas « Foulées », « nimes » ne
      //    trouvait pas « Nîmes ».
      const matchSearch = !q.trim() || correspondCourse(r, aq);
      // Identifiant contre identifiant : le libellé du menu porte des accents que la base
      // n'a pas (« Île-de-France » / « ile-de-france ») — voir `slugDeRegion`.
      const matchRegion = region === "Toutes" || slugDeRegion(r.region) === slugDeRegion(region);
      const matchType = raceType === "all" || correctedRaceType(r.distance_km, r.type, r.name) === raceType;
      const matchDate = !dateFrom || r.date.startsWith("2099") || new Date(r.date) >= new Date(dateFrom);
      const matchFavori = !filtreFavoris || favoris.has(r.id);
      return matchSearch && matchRegion && matchType && matchDate && matchFavori && dansLeRayon(r, proximite);
    });
    return [...list].sort((a, b) => {
      if (sort === "proche" && proximite) {
        // À distance égale (au km affiché près), la plus proche DANS LE TEMPS d'abord.
        const da = distanceDeCourse(a, proximite.centre), db = distanceDeCourse(b, proximite.centre);
        const ecart = (da == null ? Infinity : kmArrondis(da)) - (db == null ? Infinity : kmArrondis(db));
        if (ecart !== 0 && Number.isFinite(ecart)) return ecart;
        const ad = a.date?.startsWith("2099") ? "9999-99-99" : a.date;
        const bd = b.date?.startsWith("2099") ? "9999-99-99" : b.date;
        return ad.localeCompare(bd);
      }
      if (sort === "distance") return (b.distance_km || 0) - (a.distance_km || 0);
      if (sort === "elevation") return (b.elevation_gain_m || 0) - (a.elevation_gain_m || 0);
      const ad = a.date?.startsWith("2099") ? "9999-99-99" : a.date;
      const bd = b.date?.startsWith("2099") ? "9999-99-99" : b.date;
      return ad.localeCompare(bd);
    });
  }, [races, search, region, raceType, dateFrom, sort, filtreFavoris, favoris, proximite]);

  // Courses déjà planifiées par l'athlète — partagé liste + carte (bouton vert ↔ rouge).
  const [plannedList, setPlannedList] = useState<PlannedRace[]>(plannedProp);
  const findPlanned = useCallback((r: Race): PlannedRace | undefined =>
    plannedList.find(p => normName(p.name) === normName(r.name) &&
      (p.distanceKm == null || Math.abs(Number(p.distanceKm) - Number(r.distance_km)) < 0.05)),
    [plannedList]);

  // « M'entraîner pour cette course » → ajoute la course au calendrier (objectif coach).
  const trainForRace = async (r: Race) => {
    if (planning || findPlanned(r)) return; // déjà planifiée → pas de doublon
    // ⚠️ PLUS DE DATE INVENTÉE. Une course « date à venir » partait au calendrier — et comme
    // objectif — dans 60 jours, une date que rien ne justifiait. On le dit, on n'invente pas.
    if (!r.date || r.date.startsWith("2099")) { toast(d["t.sansDate"]); return; }
    setPlanning(true);
    try {
      const date = r.date;
      // « M'entraîner pour cette course » : une course A de la saison (lib/coach/saison).
      const res = await fetch("/api/calendar-entry", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, kind: "race", name: r.name, location: r.city || r.department || "", distanceKm: r.distance_km, priorite: "A" }),
      });
      const j = await res.json();
      if (j.ok) {
        setPlannedList(ps => [...ps, { id: String(j.id), name: r.name, location: r.city || r.department || "", distanceKm: r.distance_km, date }]);
        // « ton coach en tiendra compte » serait faux si l'objectif n'a pas pu être posé.
        if (j.objectifPose === false) toast.error(d["t.objectifRate"]);
        else toast.success(d["t.added"]);
      } else toast.error(messageApi(j, lang, d["t.fail"]));
    } catch { toast.error(d["t.saveErr"]); }
    finally { setPlanning(false); }
  };

  // « Annuler l'entraînement » → retire la course du calendrier (le coach n'en tient plus compte).
  // Supprime TOUTES les copies correspondantes (un double-clic d'avant a pu en créer plusieurs).
  const cancelTraining = async (r: Race) => {
    const matches = plannedList.filter(p => normName(p.name) === normName(r.name) &&
      (p.distanceKm == null || Math.abs(Number(p.distanceKm) - Number(r.distance_km)) < 0.05));
    if (!matches.length || planning) return;
    setPlanning(true);
    try {
      const results = await Promise.all(matches.map(p =>
        fetch(`/api/calendar-entry?id=${p.id}`, { method: "DELETE" }).then(res => res.json()).catch(() => ({ ok: false }))));
      const okIds = matches.filter((_, i) => results[i]?.ok).map(p => p.id);
      if (okIds.length) {
        setPlannedList(ps => ps.filter(x => !okIds.includes(x.id)));
        toast(d["t.cancelled"], { icon: "" });
      }
      if (okIds.length < matches.length) toast.error(d["t.someFail"]);
    } catch { toast.error(d["t.cancelErr"]); }
    finally { setPlanning(false); }
  };

  // ⚠️ ON PAGINE DES ÉVÉNEMENTS, PAS DES LIGNES. Une carte par distance faisait
  //    apparaître « Boucles de Saint-Thonan » trois fois de suite (10, 9 et 5 km) — même
  //    ville, même date, même inscription — et repoussait les vraies courses suivantes
  //    hors de l'écran. Mesuré sur le catalogue : 15 000 lignes pour 8 613 événements.
  const evenements = useMemo(() => grouperEvenements(filtered), [filtered]);
  const nbSansDate = useMemo(() => filtered.filter((r) => r.date?.startsWith("2099")).length, [filtered]);
  const totalPages = Math.ceil(evenements.length / PAGE_SIZE);
  const paginated = evenements.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const handleFilterChange = useCallback((fn: () => void) => { fn(); setPage(0); }, []);

  // Les filtres posés (le tri n'en est pas un). « Effacer » les remet TOUS à leur valeur
  // de départ — celle des `useState` plus haut — favoris compris.
  const nbFiltres = [search !== "", region !== "Toutes", raceType !== "all", dateFrom !== "", proximite !== null, filtreFavoris].filter(Boolean).length;
  const effacerFiltres = useCallback(() => {
    setSearch(""); setRegion("Toutes"); setRaceType("all"); setDateFrom(""); setFiltreFavoris(false); changerProximite(null); setPage(0);
  }, [changerProximite]);

  // Le bandeau PPS n'apparaît QUE s'il y a quelque chose à faire : rappeler « tout va
  // bien » à chaque visite est le meilleur moyen de rendre l'alerte invisible le jour
  // où elle compte. On le confronte à la PROCHAINE course planifiée, pas à aujourd'hui.
  const prochaineCourse = useMemo(() => {
    // ⚠️ Entre minuit et 2 h à Paris, le jour UTC est celui de la veille : les
    // courses du jour même restaient affichées comme à venir.
    const today = jourCivil(new Date(), fuseau);
    return plannedProp.map((p) => p.date).filter((x) => x && x >= today).sort()[0] ?? null;
  }, [plannedProp]);
  // ⚠️ LE BANDEAU PPS PEUT ÊTRE ÉCARTÉ (Cyprien, 21/09/2026), sous une clé qui dépend du
  // verdict et de sa date : un pass qui expire le fait revenir. Et il disparaît de
  // lui-même dès que le PPS est renseigné et valable — il n'existe que pour agir.
  const [ppsMasqueLocal, setPpsMasqueLocal] = useState<string | null>(null);
  const ppsCle = useMemo(() => cleBandeauPps(ppsVerdict(pps, prochaineCourse)), [pps, prochaineCourse]);
  const ppsAlerte = useMemo(() => {
    const v = ppsVerdict(pps, prochaineCourse);
    const agir = v.kind === "inconnu" || v.kind === "expire" || v.kind === "expireAvantCourse";
    return agir && (ppsMasqueLocal ?? ppsMasque) !== ppsCle;
  }, [pps, prochaineCourse, ppsMasqueLocal, ppsMasque, ppsCle]);
  const masquerPps = async () => {
    setPpsMasqueLocal(ppsCle);
    // L'erreur est lue : un choix « enregistré » qui ne l'est pas ferait revenir le bandeau.
    try {
      const r = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ppsBandeauMasque: ppsCle }) });
      if (!r.ok) { setPpsMasqueLocal(null); toast.error(PPS_T[lang]?.masquerEchec ?? PPS_T.fr.masquerEchec); }
    } catch { setPpsMasqueLocal(null); toast.error(PPS_T[lang]?.masquerEchec ?? PPS_T.fr.masquerEchec); }
  };

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* ── En-tête : le titre de la page et son compteur, la carte à droite (15/12/2026).
          La page n'avait pas de titre : on arrivait sur un champ de recherche sans savoir où
          l'on était. ───────────────────────────────────────────────────────────────── */}
      <header className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-zinc-900">{t("nav.races")}</h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            <span className="inline-flex items-center gap-1.5 font-medium tabular-nums text-zinc-700">
              {loadingAll && <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400" />}
              {/* ⚠️ LE GRAND NOMBRE COMPTE LES COURSES, PAS LES CARTES. Une « course »
                  pour un coureur, c'est un dossard : le 10 km et le 42 km d'un même
                  week-end sont deux courses différentes, qu'on prépare différemment et
                  qu'on ne peut pas courir toutes les deux. Afficher 8 975 (le nombre
                  d'ÉVÉNEMENTS) donnait l'impression d'un catalogue deux fois plus
                  pauvre qu'il n'est — alors que rien n'avait été retiré : le
                  regroupement ne change que la mise en page des cartes.
                  La sous-ligne dit combien d'événements cela représente, ce qui explique
                  l'écart avec le nombre de cartes affichées. */}
              {(loadingAll && !search && region === "Toutes" && raceType === "all" && !dateFrom && !proximite ? (totalCount ?? filtered.length) : filtered.length).toLocaleString(lang)} {filtered.length > 1 || loadingAll ? d["courses"] : d["course"]}
            </span>
            {!loadingAll && (
              // ⚠️ « 14 759 courses » en haut, « 8 003 événements » en bas de page : deux
              // nombres sans lien apparent (Cyprien, 30/09/2026 : « pourquoi il annonce
              // 8 000 et en haut 14 700 ? »). La sous-ligne dit désormais la RELATION —
              // « dans 8 003 événements » — et l'infobulle l'explique.
              <span className="text-zinc-500" title={d["f.explication"]}>{" · "}
                {/* ⚠️ Compté sur la liste FILTRÉE (06/12/2026) : « Corse · 28 courses » disait
                    « 24 sans date annoncée », le total national — la Corse n'en a aucune. */}
                {tr("f.dansEvts", { e: evenements.length.toLocaleString(lang) })}{nbSansDate > 0 && <> · {nbSansDate.toLocaleString(lang)} {d["f.sansDate"]}</>}
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowMap(true)}
          className="flex h-10 flex-shrink-0 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <Map className="h-4 w-4 text-zinc-500" strokeWidth={1.75} />
          {d["map"]}
        </button>
      </header>

      {/* ⚠️ 17 000 COURSES QUI DISPARAISSENT NE SONT PAS « AUCUNE COURSE ». */}
      {enPanne && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-rose-500" />
          <p className="text-rose-800">{t("races.enPanne")}</p>
        </div>
      )}
      {ppsAlerte && (
        <div className="px-0">
          <PpsStatusCard status={pps} raceDate={prochaineCourse} compact onMasquer={masquerPps} />
        </div>
      )}
      {/* Map overlay — partage l'état « planifiée » avec la liste */}
      <AnimatePresence>
        {showMap && (
          <RacesMapView races={races} onClose={() => setShowMap(false)}
            findPlanned={findPlanned} onTrain={trainForRace} onCancel={cancelTraining} busy={planning}
            proximite={proximite} onProximite={changerProximite} positionEntrainement={positionEntrainement} />
        )}
      </AnimatePresence>


      {/* ── Recherche et filtres ─────────────────────────────────────────── */}
      <div className="bento-card p-4">
        <label className="mb-3 flex h-11 w-full items-center gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 transition-colors focus-within:border-emerald-500 focus-within:bg-white">
          <Search className="h-4 w-4 flex-shrink-0 text-zinc-400" />
          <span className="sr-only">{d["searchPh"]}</span>
          <input
            type="search"
            value={search}
            onChange={e => handleFilterChange(() => setSearch(e.target.value))}
            placeholder={d["searchPh"]}
            className="min-w-0 flex-1 bg-transparent text-[15px] text-zinc-800 outline-none placeholder:text-zinc-400 sm:text-sm"
          />
        </label>

        {/* Filters — UNE LIGNE qui défile au doigt sur téléphone (29/09/2026, « on défile
            trop ») : empilés, les six filtres prenaient un écran entier avant la première
            course. Sur grand écran, ils reviennent à la ligne.
            ⚠️ PLUS DE `<select>` NI DE CALENDRIER NATIFS (29/11/2026, Cyprien : « ça fait
            beaucoup trop vieux ») : des pastilles qui ouvrent un menu maison (BarreFiltres),
            noires quand le filtre est posé. Les VALEURS et leur effet sur la liste n'ont
            pas changé : « Toutes », « all », une date de début « AAAA-MM-JJ ». */}
        <div role="group" aria-label={d["f.filtres"]}
          className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden [&>*]:flex-shrink-0">
          {/* EN TÊTE : c'est la question d'un coureur (« qu'y a-t-il près de chez moi ? »),
              à laquelle une région ne répond pas — Lille est à 20 km de la Belgique et à
              250 km de l'autre bout des Hauts-de-France. */}
          <AutourDeMoi valeur={proximite} onChange={changerProximite} positionEntrainement={positionEntrainement} d={d} />

          <MenuPastille libelle={d["a.region"]} icone={MapPin} actif={region !== "Toutes"} libelleFermer={d["close"]}
            texte={region === "Toutes" ? d["a.region"] : region}
            contenu={(fermer) => REGIONS.map((r) => (
              <OptionMenu key={r} choisi={region === r} onClick={() => { handleFilterChange(() => setRegion(r)); fermer(); }}>
                {r === "Toutes" ? d["f.toutesRegions"] : r}
              </OptionMenu>
            ))} />

          <MenuPastille libelle={d["a.type"]} icone={Flag} actif={raceType !== "all"} libelleFermer={d["close"]}
            texte={raceType === "all" ? d["a.type"] : d[`rt.${raceType}`]}
            contenu={(fermer) => (["all", ...RACE_TYPE_KEYS] as string[]).map((v) => (
              <OptionMenu key={v} choisi={raceType === v} onClick={() => { handleFilterChange(() => setRaceType(v)); fermer(); }}>
                {v === "all" ? d["allTypes"] : d[`rt.${v}`]}
              </OptionMenu>
            ))} />

          {/* Dates : des raccourcis qui POSENT UNE DATE DE DÉBUT (voir filtresDates), et
              toujours le choix d'un jour précis. Rien ne s'affiche avant le clic : le
              premier rendu (serveur et navigateur) ne contient aucune date calculée. */}
          <MenuPastille libelle={d["a.dateDebut"]} titre={d["f.dates"]} icone={Calendar} actif={!!dateFrom} libelleFermer={d["close"]}
            texte={dateFrom ? tr("f.desLe", { d: fdate(dateFrom) }) : d["f.dates"]}
            contenu={(fermer) => {
              const raccourcis = raccourcisDate(jourCivil(new Date(), fuseau));
              return (
                <>
                  <OptionMenu choisi={!dateFrom} onClick={() => { handleFilterChange(() => setDateFrom("")); fermer(); }}>
                    {d["f.toutesDates"]}
                  </OptionMenu>
                  {raccourcis.map((rc) => (
                    <OptionMenu key={rc.cle} choisi={dateFrom === rc.valeur} detail={tr("f.desLe", { d: fdate(rc.valeur, "long") })}
                      onClick={() => { handleFilterChange(() => setDateFrom(rc.valeur)); fermer(); }}>
                      {d[`f.r.${rc.cle}`]}
                    </OptionMenu>
                  ))}
                  <div className="mx-1 mt-1.5 border-t border-zinc-100 px-2 pb-1.5 pt-3">
                    <label htmlFor="courses-date-debut" className="mb-1.5 block text-xs font-semibold text-zinc-500">{d["f.datePrecise"]}</label>
                    <input id="courses-date-debut" type="date" value={dateFrom}
                      onChange={(e) => handleFilterChange(() => setDateFrom(e.target.value))}
                      className={`h-11 w-full rounded-xl border bg-white px-3 text-[15px] text-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:h-10 sm:text-sm ${
                        dateFrom && !raccourcis.some((rc) => rc.valeur === dateFrom) ? "border-emerald-500" : "border-zinc-200"}`} />
                  </div>
                </>
              );
            }} />

          {/* Filtre « mes favoris » : c'est ce qui rend le cœur utile. Sans lui, on
              marque des courses qu'on ne retrouve pas mieux qu'avant. */}
          <PastilleBascule actif={filtreFavoris} icone={Heart} badge={favoris.size}
            onClick={() => handleFilterChange(() => setFiltreFavoris((v) => !v))}>
            {d["fav.filter"]}
          </PastilleBascule>

          {nbFiltres > 0 && (
            <button type="button" onClick={effacerFiltres} aria-label={tr("f.effacerAria", { n: nbFiltres })}
              className="flex h-11 flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:h-10">
              <X className="h-4 w-4" aria-hidden />
              {d["f.effacer"]}
              <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-zinc-900 px-1.5 text-[11px] font-semibold tabular-nums text-white">{nbFiltres}</span>
            </button>
          )}

          {/* Le tri n'est pas un filtre : à part, au bout de la ligne, et « Effacer » n'y touche pas. */}
          <div className="sm:ml-auto">
            <MenuPastille libelle={d["a.tri"]} icone={ArrowDownUp} libelleFermer={d["close"]}
              texte={tr("f.triPar", { t: d[`sort.${sort === "proche" ? "near" : sort}`] })}
              contenu={(fermer) => (["date", "distance", "elevation", ...(proximite ? ["proche"] : [])] as Array<"date" | "distance" | "elevation" | "proche">).map((v) => (
                <OptionMenu key={v} choisi={sort === v} onClick={() => { handleFilterChange(() => setSort(v)); fermer(); }}>
                  {d[`sort.${v === "proche" ? "near" : v}`]}
                </OptionMenu>
              ))} />
          </div>
        </div>

      </div>

      {/* ── Main content ─────────────────────────────────────────────────── */}
      <div className="flex gap-6 flex-1 min-h-0">

        {/* Race list
            ⚠️ PLUS DE COURSES PAR ÉCRAN (Cyprien, 21/09/2026 : « essaie de trouver un moyen de
            voir plus de courses »). Avant : une colonne de cartes à 24 px de marge, 12 px
            d'écart — quatre courses visibles, et la moitié droite de chaque carte vide. Ici :
            cartes resserrées (16 px), écart 8 px, et DEUX colonnes dès 1280 px tant qu'aucun
            détail n'est ouvert (le panneau de droite reprend alors la place). */}
        <div className={`flex-1 grid content-start gap-2 min-w-0 overflow-auto ${selected ? "grid-cols-1" : "grid-cols-1 xl:grid-cols-2"}`}>
          {paginated.length === 0 ? (
            <div className="bento-card text-center py-16 col-span-full">
              <Globe className="mx-auto mb-3 h-8 w-8 text-zinc-300" strokeWidth={1.5} />
              <p className="font-medium text-zinc-700">{d["empty.title"]}</p>
              <p className="mt-1 text-sm text-zinc-500">{proximite ? tr("near.empty", { n: proximite.rayonKm }) : d["empty.sub"]}</p>
              {/* La sortie, sous la phrase qui constate le vide : le bouton « Effacer » de la
                  barre est hors de vue quand on a fait défiler. */}
              {nbFiltres > 0 && !enPanne && (
                <button type="button" onClick={effacerFiltres}
                  className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-4 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-50">
                  <X className="h-4 w-4" aria-hidden /> {d["f.effacer"]}
                </button>
              )}
            </div>
          ) : (
            paginated.map((evt, i) => {
              const race = evt.principale;
              return (
              <motion.div
                key={evt.cle}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.015, 0.3) }}
                onClick={() => openRace(race)}
                className={`bento-card cursor-pointer !p-4 !rounded-2xl ${selected?.id === race.id ? "!border-emerald-500 ring-1 ring-emerald-500" : ""}`}
              >
                <div className="flex items-start gap-3.5">
                  {/* Route ou sentier, en une icône au trait sur une tuile neutre : la couleur de
                      difficulté n'apparaît plus qu'une fois, dans la pastille à droite (elle
                      colorait la tuile ET l'étiquette, en dégradé). */}
                  <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-500">
                    {isTrailType(correctedRaceType(race.distance_km, race.type, race.name))
                      ? <Mountain className="h-[18px] w-[18px]" strokeWidth={1.75} />
                      : <Footprints className="h-[18px] w-[18px]" strokeWidth={1.75} />}
                  </div>
                  <div className="flex-1 min-w-0 py-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-zinc-900 text-sm leading-snug">{race.name}</h3>
                      <span className="flex flex-shrink-0 items-center gap-1.5">
                        {/* Le cœur porte sur l'ÉVÉNEMENT, donc sur son format principal :
                            mettre en favori « le 10 km » et pas « le 5 km » du même
                            week-end n'aurait pas de sens à l'échelle d'une carte. */}
                        <button type="button" aria-label={d[favoris.has(race.id) ? "fav.remove" : "fav.add"]}
                          title={d[favoris.has(race.id) ? "fav.remove" : "fav.add"]}
                          onClick={(e) => { e.stopPropagation(); basculerFavori(race.id); }}
                          className={`rounded-lg p-1 transition-colors ${favoris.has(race.id)
                            ? "text-rose-500 hover:bg-rose-50"
                            : "text-zinc-300 hover:bg-zinc-100 hover:text-rose-400"}`}>
                          <Heart className="h-4 w-4" fill={favoris.has(race.id) ? "currentColor" : "none"} />
                        </button>
                        <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-zinc-600">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: DIFF_COLORS[race.difficulty] || "#22c55e" }} aria-hidden />
                          {d[`diff.${race.difficulty}`] || d["diff.green"]}
                        </span>
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-xs text-zinc-500">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {/* « ≈ » : date ANNONCÉE par la source (même week-end que l'an passé),
                            pas encore confirmée par l'organisateur. */}
                        {race.date_confirmee === false && !race.date?.startsWith("2099")
                          ? <span title={d["date.aConfirmer"]}><span aria-hidden="true">≈ </span><span className="sr-only">{d["date.aConfirmer"]} : </span>{fdate(race.date)}</span>
                          : fdate(race.date)}
                      </span>
                      {(() => {
                        const dd = daysTo(race.date);
                        if (dd == null || dd < 0 || dd > 90) return null;
                        return <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-700">{dd === 0 ? d["jourJ"] : tr("dMinus", { n: dd })}</span>;
                      })()}
                      {(race.city || race.department) && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {race.city ? `${race.city}${race.department ? ` (${race.department})` : ""}` : race.department}
                        </span>
                      )}
                      {proximite && (() => {
                        const km = distanceDeCourse(race, proximite.centre);
                        return km == null ? null : (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700 ring-1 ring-emerald-200">
                            {tr("near.at", { n: kmArrondis(km) })}
                          </span>
                        );
                      })()}
                      {/* Tous les formats de l'événement, du plus court au plus long.
                          Chacun est cliquable : c'est la distance qui intéresse, pas
                          l'événement en bloc. */}
                      <span className="flex flex-wrap items-center gap-1">
                        <Zap className="w-3 h-3 text-zinc-400" />
                        {/* Une pastille PAR DISTANCE : deux lignes de 10 km (deux sources, ou
                            élite et populaire) s'affichaient « 10 km 10 km » — lu comme un bug. */}
                        {evt.formats.filter((f, i, t) => t.findIndex((x) => fmtDistance(x.distance_km, units) === fmtDistance(f.distance_km, units)) === i).map((f) => (
                          <button key={f.id} type="button"
                            onClick={(e) => { e.stopPropagation(); openRace(f); }}
                            className={`rounded px-1.5 py-0.5 font-semibold transition-colors ${
                              selected?.id === f.id
                                ? "bg-emerald-600 text-white"
                                : evt.formats.length > 1
                                  ? "bg-zinc-100 text-zinc-700 hover:bg-emerald-100 hover:text-emerald-800"
                                  : "text-zinc-700"}`}>
                            {fmtDistance(f.distance_km, units)}
                          </button>
                        ))}
                      </span>
                      {/* ⚠️ LE DÉNIVELÉ DE L'ÉVÉNEMENT, PAS CELUI DU SEUL FORMAT PRINCIPAL.
                          La carte porte la distance la plus longue, qui n'est pas
                          forcément la plus montagneuse : sur 124 événements du catalogue,
                          le format le plus long n'est pas le plus haut. Triée par
                          dénivelé, la liste plaçait donc la carte selon une valeur
                          qu'elle n'affichait pas. On montre le maximum du groupe. */}
                      {(() => {
                        const dplus = Math.max(0, ...evt.formats.map((f) => Number(f.elevation_gain_m) || 0));
                        return dplus > 0 ? (
                          <span className="flex items-center gap-1">
                            <Mountain className="w-3 h-3" />
                            +{dplus}m
                          </span>
                        ) : null;
                      })()}
                      {/* ⚠️ L'ÉTIQUETTE DE TYPE RÉPÉTAIT LA DISTANCE. « 10 Km d'Houppeville »
                          affichait « 10 km » (la distance) puis « 10 km » (la famille
                          `road_10k`) : deux fois le même mot, dont le second n'apprend
                          rien. On ne la montre que lorsqu'elle DIT autre chose — « Trail »,
                          « Marathon », « Ultra » — c'est-à-dire quand elle informe.
                          Sur un événement à plusieurs formats, les distances parlent
                          d'elles-mêmes et une famille unique serait de toute façon fausse. */}
                      {(() => {
                        const famille = correctedRaceType(race.distance_km, race.type, race.name);
                        const lib = d[`rt.${famille}`] ?? race.type;
                        if (evt.formats.length > 1) return null;
                        // Sur route, la distance affichée dit déjà tout : « 12 km » suivi de
                        // « 10 km (7,5-16 km) » se lisait comme une contradiction (29/11/2026).
                        if (["road_5k", "road_10k", "semi", "marathon"].includes(famille)) return null;
                        const distances = evt.formats.map((f) => fmtDistance(f.distance_km, units));
                        if (distances.some((x) => x === lib)) return null;
                        return (
                          <span className="px-1.5 py-0.5 bg-zinc-100 rounded text-zinc-600 font-medium">{lib}</span>
                        );
                      })()}
                      {race.is_itra_certified && (
                        <span className="px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded font-medium">
                          ITRA {race.itra_points}pts
                        </span>
                      )}
                      {findPlanned(race) && (
                        <span className="flex items-center gap-1 rounded bg-emerald-600 px-1.5 py-0.5 font-semibold text-white">
                          <Flag className="h-3 w-3" /> {d["planned"]}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
              );
            })
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 col-span-full">
              <button
                onClick={() => setPage(p => Math.max(0, p - 1))}
                disabled={page === 0}
                className="flex items-center gap-1 text-sm px-3 py-1.5 rounded-lg border border-zinc-200 text-zinc-600 disabled:opacity-40 hover:bg-zinc-50 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" /> {d["prev"]}
              </button>
              <span className="text-sm text-zinc-500">
                {/* ⚠️ « ÉVÉNEMENTS », PAS « COURSES ». Cette ligne comptait des cartes en
                    les appelant « courses », juste sous un en-tête qui annonce
                    17 027 courses : le même mot pour deux nombres, à deux endroits de
                    la même page. Une carte regroupe toutes les distances d'un même
                    week-end — c'est un événement, pas une course. */}
                {tr("pageInfo", { p: page + 1, t: totalPages, n: evenements.length.toLocaleString(lang), c: filtered.length.toLocaleString(lang) })}
              </span>
              <button
                onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}
                disabled={page >= totalPages - 1}
                className="flex items-center gap-1 text-sm px-3 py-1.5 rounded-lg border border-zinc-200 text-zinc-600 disabled:opacity-40 hover:bg-zinc-50 transition-colors"
              >
                {d["next"]} <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Detail panel */}
        <AnimatePresence>
          {selected && (
            <motion.div
              key={selected.id}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              // ⚠️ SUR TÉLÉPHONE, UNE PAGE ENTIÈRE (29/09/2026). En colonne de 360 px à
              // côté de la liste, la fiche écrasait la liste et débordait de 21 px sur un
              // écran de 375 (page qui glissait de côté). Au-delà de md, la colonne revient.
              className="bento-card fixed inset-0 z-[70] overflow-auto !rounded-none pt-[calc(1rem+env(safe-area-inset-top))] md:static md:z-auto md:w-[360px] md:flex-shrink-0 md:!rounded-2xl md:pt-6"
            >
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="-ml-2 mb-2 inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 md:h-8"
              >
                <X className="h-4 w-4" /> {d["close"]}
              </button>

              <div className="mb-4">
                <div className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: DIFF_COLORS[selected.difficulty] || "#22c55e" }} aria-hidden />
                  {d[`rt.${correctedRaceType(selected.distance_km, selected.type, selected.name)}`] ?? selected.type}
                  {selected.is_itra_certified && ` • ITRA ${selected.itra_points}pts`}
                </div>
                <h2 className="text-lg font-semibold text-zinc-900 leading-snug">{selected.name}</h2>
                {details[selected.id]?.organization && (
                  <p className="text-xs text-zinc-400 mt-0.5">{details[selected.id]?.organization}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 mb-4">
                {[
                  { label: d["l.distance"], value: fmtDistance(selected.distance_km, units) },
                  { label: d["l.elevPlus"], value: (selected.elevation_gain_m ?? 0) > 0 ? `+${selected.elevation_gain_m} m` : "—" },
                  { label: d["l.date"], value: fdate(selected.date, "long") },
                  { label: d["l.place"], value: selected.city ? `${selected.city}${selected.department ? `, ${selected.department}` : ""}` : (selected.department || "—") },
                  // L'heure de départ, quand la source la publie (migration 032) — sinon rien, pas un « — ».
                  ...(heureLisible(details[selected.id]?.heure_depart) ? [{ label: d["l.depart"], value: heureLisible(details[selected.id]?.heure_depart) as string }] : []),
                ].map(m => (
                  <div key={m.label} className="bg-zinc-50 rounded-xl p-3">
                    <div className="text-xs text-zinc-500">{m.label}</div>
                    <div className="font-semibold text-zinc-900 text-sm mt-0.5 leading-snug">{m.value}</div>
                  </div>
                ))}
              </div>
              {/* Date ESTIMÉE par la source (édition annoncée, non confirmée) : on la montre,
                  parce qu'elle aide à planifier, mais on ne la fait pas passer pour sûre. */}
              {details[selected.id]?.date_confirmee === false && !String(selected.date ?? "").startsWith("2099") && (
                <p className="-mt-2 mb-4 rounded-lg bg-amber-50 px-3 py-2 text-[12px] leading-relaxed text-amber-800">{d["date.aConfirmer"]}</p>
              )}

              {(() => {
                // Mention exigée par l'accord Sas Depart (30/11/2026), calculée par /api/races/detail.
                const m = (details[selected.id] as { mention_sasdepart?: { lien: string; releve: string } } | undefined)?.mention_sasdepart;
                return m ? (
                  <p className="-mt-2 mb-4 text-[11px] leading-relaxed text-zinc-500" data-source="sasdepart">
                    {d["sasdepart.avant"]}{" "}
                    <a href={m.lien} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-700">Sas Depart</a>
                    {fillR(d["sasdepart.apres"], { date: m.releve })}
                  </p>
                ) : null;
              })()}

              {(() => {
                // Mention promise à Top Chrono (accord du 06/12/2026), calculée par /api/races/detail.
                const m = (details[selected.id] as { mention_topchrono?: { lien: string } } | undefined)?.mention_topchrono;
                return m ? (
                  <p className="-mt-2 mb-4 text-[11px] leading-relaxed text-zinc-500" data-source="topchrono">
                    {d["topchrono.source"]}{" "}
                    <a href={m.lien} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-700">Top Chrono</a>
                  </p>
                ) : null;
              })()}


              {details[selected.id]?.description && (
                <p className="text-sm text-zinc-600 leading-relaxed mb-4">{details[selected.id]?.description}</p>
              )}

              {Array.isArray(details[selected.id]?.time_limits) && (details[selected.id]?.time_limits?.length ?? 0) > 0 && (
                <div className="mb-4">
                  <div className="text-xs font-semibold text-zinc-400 mb-2 first-letter:uppercase">
                    {d["timeLimits"]}
                  </div>
                  <div className="space-y-1.5">
                    {(details[selected.id]?.time_limits as Array<{ checkpoint: string; km: number; time_limit_seconds: number }>).map(tl => (
                      <div key={tl.checkpoint} className="flex items-center justify-between text-sm py-1.5 border-b border-zinc-100">
                        <span className="text-zinc-600 text-xs">{tl.checkpoint}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-zinc-400">{tl.km} km</span>
                          <span className="font-semibold text-zinc-900 text-sm flex items-center gap-1">
                            <Clock className="w-3 h-3 text-zinc-400" />
                            {Math.floor(tl.time_limit_seconds / 3600)}h{String(Math.floor((tl.time_limit_seconds % 3600) / 60)).padStart(2, "0")}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {findPlanned(selected) ? (
                  <button
                    onClick={() => cancelTraining(selected)}
                    disabled={planning}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-600 ring-1 ring-red-200 transition-colors hover:bg-red-100 disabled:opacity-60"
                  >
                    {planning ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
                    {d["cancelTrain"]}
                  </button>
                ) : (
                  <button
                    onClick={() => trainForRace(selected)}
                    disabled={planning}
                    className="btn-brand w-full justify-center text-sm disabled:opacity-60"
                  >
                    {planning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Flag className="w-4 h-4" />}
                    {d["train"]}
                  </button>
                )}
                {details[selected.id]?.registration_url && (
                  <>
                    {/* LE MOMENT DE VÉRITÉ. Un lien vers pps.athle.fr posé sur une page
                        d'aide ne sert à personne : c'est ICI, la main sur le bouton
                        d'inscription, que l'information change une décision. Et on ne
                        dit pas « il te faut un PPS » — on dit s'il tiendra JUSQU'AU JOUR
                        DE CETTE COURSE, ce que le site de la fédération ne peut pas savoir. */}
                    <div className="w-full">
                      <div className="mb-1.5 text-[11px] font-semibold text-zinc-400 first-letter:uppercase">
                        {(PPS_T[lang] ?? PPS_T.fr).avantInscription}
                      </div>
                      <PpsStatusCard status={pps} raceDate={selected.date ?? null} compact />
                    </div>
                    {/* Inscription DIRECTE quand la source la donne, sinon le site officiel, sinon
                        la fiche du calendrier ; et le classement (lib/races/liensCourse). */}
                    <LiensCourse detail={details[selected.id]} course={selected} d={d} />
                    {/* ⚠️ D'OÙ VIENT CETTE FICHE. Le catalogue est repris de deux
                        agrégateurs — il n'est pas vérifié course par course, et ne peut
                        pas l'être : 17 027 fiches, et la source bloque les requêtes
                        automatiques. Un contrôle sur 40 événements a trouvé 26 pages
                        vivantes et 14 requêtes bloquées ; un contrôle antérieur avait
                        trouvé une page disparue. Laisser croire à une vérification qui
                        n'existe pas, juste avant un paiement d'inscription, serait le
                        pire endroit de l'app pour le faire. */}
                    {/* ⚠️ PAGE CONFIRMÉE DISPARUE. Signalée seulement après DEUX 404 sur
                        deux passages différents du contrôle de fond : un 403 veut dire
                        « bloqué », pas « absent », et un site en maintenance renvoie
                        parfois 404 pendant une heure. Une fausse alerte découragerait
                        une inscription pour rien — pire que pas d'alerte. */}
                    {liensMorts.includes(String(details[selected.id]?.registration_url ?? "")) && (
                      <p className="w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-relaxed text-amber-800">
                        {d["deadLink"]}
                      </p>
                    )}
                    {/* ⚠️ CETTE SOURCE NE PEUT PAS ÊTRE REVÉRIFIÉE. jogging-plus (22 % du
                        catalogue) répond 403 à toute requête automatique : sa fiche est
                        figée à sa date d'import et le contrôle nocturne ne la corrigera
                        jamais. Le dire est le minimum avant une inscription payante —
                        laisser croire que toutes les fiches se valent se paierait en
                        déplacement inutile un dimanche matin. */}
                    {!ficheVerifiable(details[selected.id]?.registration_url, details[selected.id]?.site_officiel) && (
                      <p className="w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-relaxed text-amber-800">
                        {d["unverifiable"]}
                      </p>
                    )}
                    {(() => {
                      // Licence Ouverte 2.0 : une fiche DATAtourisme CITE sa source — son lien
                      // mène au site de l'organisateur, qui n'est pas la source des données.
                      // CGU DATAtourisme art. 65 : le créateur de la fiche et sa date (migration 046).
                      const m = mentionDATAtourisme(details[selected.id] as { organization?: string | null; source_createur?: string | null; source_date_maj?: string | null; source_id?: string | null } | undefined);
                      const dom = m
                        ? (m.createur ? `${m.createur}, via DATAtourisme${m.maj ? ` (${m.maj})` : ""}, Licence Ouverte (Etalab)` : "DATAtourisme (Licence Ouverte 2.0)")
                        : domaineSource(details[selected.id]?.registration_url);
                      return dom ? (
                        <p className="w-full text-center text-[11px] leading-relaxed text-zinc-400">
                          {(d["source"] ?? "").replace("{d}", dom)}
                        </p>
                      ) : null;
                    })()}
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
