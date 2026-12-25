import { analyseAutoPermise } from "@/lib/ai/analyseAuto";
import { COLONNES_ACCES, type ProfilAcces } from "@/lib/billing/access";
import Link from "next/link";
import { SessionDetail } from "@/components/admin/SessionDetail";
import { cleanActivityName } from "@/lib/utils/activityName";
import { createClient } from "@/lib/supabase/server";
import { computeSplits, elevationProfile, metricSeries } from "@/lib/segments/splits";
import { encodePolyline, simplify, type TrackPoint } from "@/lib/segments/geo";
import { StravaBlocks, type Chiffre, type EffortVu } from "@/components/activity/StravaBlocks";
import { AnalyseCoach } from "@/components/activity/AnalyseCoach";
import { meilleursEfforts, chrono as fmtChrono, allure as fmtAllure } from "@/lib/activities/efforts";
import { MetricChart, type ChiffreCourbe } from "@/components/activity/MetricChart";
import { SessionSegments, type EffortVue } from "@/components/activity/SessionSegments";
import { leaderboard, type StoredEffort } from "@/lib/segments/match";
import { lireEfforts } from "@/lib/segments/efforts";
import { getPublicLang, getAccountLang } from "@/lib/i18n/serverLang";
import { EditerSortie } from "@/components/activity/EditerSortie";
import { colonnesEditionPresentes, COLONNES_EDITION } from "@/lib/activities/colonnes";
import { nomAffiche } from "@/lib/activities/renommage";
import { seLitEnVitesse, vitesseKmh, kmhDepuisAllure, fmtKmh } from "@/lib/activities/vitesse";
import { T } from "@/lib/i18n/translations";
import { fmtNombre } from "@/lib/i18n/nombres";
import { CHIFFRES_SEANCE } from "./activiteI18n";
import { uniteCadence } from "@/lib/activities/detailSeanceI18n";
import { pausesDeTrace, vitesseEnMouvement, dureeCourte } from "@/lib/activities/pauses";
import { journaliserTraceIllisible } from "@/lib/journal/traceIllisible";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const dynamic = "force-dynamic";

export const generateMetadata = metadataTitre("seance");

const hhmm = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}` : `${m} min`;
};
const pace = (sec: number, km: number) => {
  const p = sec / km, m = Math.floor(Math.round(p) / 60), s = (Math.round(p) % 60);
  return s === 60 ? `${m + 1}:00 /km` : `${m}:${String(s).padStart(2, "0")} /km`;
};
/** Meilleurs efforts à vélo : la distance, pas le nom d'une course à pied. */
// En nombre, pas en texte : « 21,1 km » écrit en dur gardait sa virgule pour un anglophone.
const LIBELLE_VELO: Record<string, number> = { semi: 21.1, marathon: 42.2 };

/**
 * Détail d'une séance.
 *
 * Les blocs façon Strava (carte, chiffres clés, temps intermédiaires, profil
 * d'altitude) sont calculés depuis la TRACE GPS, pas demandés à la montre :
 * intervals.icu n'expose pas les tours de la même manière selon l'appareil, alors que
 * la trace est toujours là dès qu'il y a du GPS. Ils s'ajoutent au détail existant
 * (métriques, zones FC, courbes) plutôt que de le remplacer.
 */
export default async function ActivitePage({ searchParams }: { searchParams: Promise<{ date?: string; dist?: string; title?: string }> }) {
  const sp = await searchParams;
  const date = (sp.date ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    // ⚠️ CE REFUS ARRIVE AVANT L'AUTHENTIFICATION, donc `getAccountLang` (qui lit le
    // profil) n'est pas disponible : on prend la langue du cookie, comme les pages
    // publiques. Sans cela, un athlète allemand tombait sur deux phrases en français
    // — et sur le seul écran qui lui dit que sa séance n'existe pas.
    const dPublic = T[await getPublicLang()];
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
        <p className="text-zinc-500">{dPublic["act.introuvable"]}</p>
        <Link href="/dashboard" className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700">{dPublic["act.retour"]}</Link>
      </div>
    );
  }

  // ── Blocs Strava, best-effort ────────────────────────────────────────────────
  // Toute cette section est facultative : si la trace manque (séance sur tapis,
  // import non fait), on n'affiche simplement pas ces blocs. Le détail existant,
  // lui, doit continuer à s'afficher quoi qu'il arrive.
  let polyline: string | null = null;
  let splits: ReturnType<typeof computeSplits> = [];
  let profil: ReturnType<typeof elevationProfile> = null;
  const chiffres: Chiffre[] = [];
  let courbes: { cle: string; titre: string; unite: string; couleur: string; points: { d: number; v: number }[]; chiffres: ChiffreCourbe[]; moyenne: ChiffreCourbe }[] = [];
  let effortsVus: EffortVue[] = [];
  let efforts: EffortVu[] = [];
  let forme: Chiffre[] = [];
  let survolHref: string | null = null;
  let enVitesse = false;
  let editionDispo = false;
  let sortie: { id: string; titrePerso: string; description: string; titreMontre: string } | null = null;
  // ⚠️ SÉPARÉ DE `sortie` À DESSEIN. `sortie` n'existe que si les colonnes d'édition sont
  // présentes en base ; l'analyse, elle, n'en dépend pas. Les lier aurait fait disparaître
  // le bloc d'analyse partout où la migration d'édition n'est pas passée — sans erreur.
  let idSeance: string | null = null;
  // Premium et essai, avec l'accord IA : l'analyse part à l'ouverture (lib/ai/analyseAuto).
  let analyseAuto = false;
  let langue = await getPublicLang();

  try {
    const sb = await createClient();
    const { data: { user } } = await sb.auth.getUser();
    if (user) {
      langue = await getAccountLang(sb, user.id);
      // Une lecture ratée laisse le bouton : rien ne part sans preuve de la formule.
      const { data: profilAcces, error: eAcces } = await sb.from("profiles").select(COLONNES_ACCES).eq("id", user.id).maybeSingle();
      analyseAuto = !eAcces && analyseAutoPermise(profilAcces as ProfilAcces | null, user.app_metadata);
      // Les colonnes d'édition peuvent ne pas exister (migration non passée) : on
      // demande alors uniquement les champs sûrs. Un `select` sur une colonne absente
      // ÉCHOUE — il ferait disparaître tout le détail de la séance, pas seulement
      // l'encart de renommage.
      editionDispo = await colonnesEditionPresentes(sb);
      const champs = "id, title, sport, distance_km, duration_seconds, elevation_gain_m, avg_hr, avg_cadence_spm, avg_power_watts"
        // Les métriques de foulée et de charge doivent être DEMANDÉES : sans elles dans
        // le select, le bloc « forme » serait resté vide sans la moindre erreur.
        + ", max_hr, gap_min_km, tss, intensity_pct, stride_length_m, vertical_ratio_pct, vertical_oscillation_cm"
        + (editionDispo ? `, ${COLONNES_EDITION.titre}, ${COLONNES_EDITION.description}` : "");
      const { data: w } = await sb.from("workouts")
        .select(champs)
        .eq("user_id", user.id).eq("date", date).order("distance_km", { ascending: false }).limit(1).maybeSingle();

      if (w) {
        const wk = w as unknown as Record<string, number | string | null>;
        if (typeof wk.id === "string") idSeance = wk.id;
        if (editionDispo && typeof wk.id === "string") {
          sortie = {
            id: wk.id,
            titrePerso: String(wk[COLONNES_EDITION.titre] ?? ""),
            description: String(wk[COLONNES_EDITION.description] ?? ""),
            titreMontre: String(wk.title ?? ""),
          };
        }
        const CS = CHIFFRES_SEANCE[langue] ?? CHIFFRES_SEANCE.fr;
        const km = Number(wk.distance_km ?? 0), sec = Number(wk.duration_seconds ?? 0);
        // On n'ajoute une case QUE si la mesure existe : une grille de tirets
        // ferait passer une séance mal enregistrée pour une séance sans effort.
        if (km > 0) chiffres.push({ label: CS.distance, value: `${fmtNombre(km, langue, 2)} km` });
        if (sec > 0) chiffres.push({ label: CS.temps, value: hhmm(sec) });
        // Le vélo se lit en km/h, comme dans le fil (lib/activities/vitesse) — moyenne,
        // meilleurs efforts et découpage au kilomètre.
        enVitesse = seLitEnVitesse(wk.sport as string | null);
        const kmh = vitesseKmh(km, sec);
        if (kmh != null && enVitesse) chiffres.push({ label: CS.vitesseMoy, value: fmtKmh(kmh, langue) });
        else if (km > 0 && sec > 0) chiffres.push({ label: CS.allureMoy, value: pace(sec, km) });
        if (Number(wk.elevation_gain_m ?? 0) > 0) chiffres.push({ label: CS.denivele, value: `${fmtNombre(Number(wk.elevation_gain_m), langue, 0)} m` });
        if (Number(wk.avg_hr ?? 0) > 0) chiffres.push({ label: CS.fcMoy, value: `${Math.round(Number(wk.avg_hr))} bpm` });
        if (Number(wk.avg_cadence_spm ?? 0) > 0) chiffres.push({ label: CS.cadenceMoy, value: `${Math.round(Number(wk.avg_cadence_spm))} ${uniteCadence(langue)}` });
        if (Number(wk.avg_power_watts ?? 0) > 0) chiffres.push({ label: CS.puissanceMoy, value: `${Math.round(Number(wk.avg_power_watts))} W` });

        // ⚠️ Chaque case n'apparaît QUE si la mesure existe. `training_effect` et
        // `ground_contact_ms` sont NULS sur 60 séances sur 60 (vérifié) : les afficher
        // reviendrait à inventer une donnée que la montre n'envoie pas.
        const nb = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
        const gap = nb(wk.gap_min_km), tss = nb(wk.tss), inten = nb(wk.intensity_pct);
        const foulee = nb(wk.stride_length_m), ratio = nb(wk.vertical_ratio_pct), osc = nb(wk.vertical_oscillation_cm);
        const fcMax = nb(wk.max_hr);
        if (gap != null && !enVitesse) forme.push({ label: T[langue]["frm.gap"], value: `${Math.floor(gap)}:${String(Math.round((gap % 1) * 60)).padStart(2, "0")} /km` });
        if (foulee != null) forme.push({ label: T[langue]["frm.foulee"], value: `${fmtNombre(foulee, langue, 2)} m` });
        if (ratio != null) forme.push({ label: T[langue]["frm.ratio"], value: `${fmtNombre(ratio, langue, 1)} %` });
        if (osc != null) forme.push({ label: T[langue]["frm.osc"], value: `${fmtNombre(osc, langue, 1)} cm` });
        if (fcMax != null) forme.push({ label: T[langue]["frm.fcmax"], value: `${Math.round(fcMax)} bpm` });
        if (tss != null) forme.push({ label: T[langue]["frm.tss"], value: String(Math.round(tss)) });
        if (inten != null) forme.push({ label: T[langue]["frm.intensite"], value: `${Math.round(inten)} %` });

        const { data: tr, error: eTrace } = await sb.from("activity_tracks")
          .select("points").eq("workout_id", String(wk.id)).maybeSingle();
        // Une trace illisible n'est pas une séance sans trace : la carte et les arrêts se taisent,
        // mais l'échec part au journal (lib/journal/traceIllisible).
        if (eTrace) await journaliserTraceIllisible(user.id, "/dashboard/activite", eTrace);
        const bruts = ((tr as { points?: number[][] } | null)?.points ?? []);
        if (bruts.length >= 10) {
          // Positions du tableau `points` : 0 lat, 1 lon, 2 temps, 3 altitude, 4 FC,
          // 5 cadence, 6 puissance. Les traces importées avant l'ajout des flux
          // n'ont que les quatre premières — les courbes se taisent alors d'elles-mêmes.
          const pts: TrackPoint[] = bruts.map(([lat, lon, t, alt, hr, cad, pw]) =>
            ({ lat, lon, t, alt: alt ?? undefined, hr: hr ?? undefined, cad: cad ?? undefined, pw: pw ?? undefined } as TrackPoint));
          splits = computeSplits(pts);
          profil = elevationProfile(pts);
          // ── Les arrêts : la base ne garde que le temps EN MOUVEMENT, la trace garde l'heure
          //    de chaque point (lib/activities/pauses). Rien n'est affiché sans arrêt détecté.
          const arrets = pausesDeTrace(pts, vitesseEnMouvement(wk.distance_km, wk.duration_seconds));
          if (arrets && arrets.liste.length) {
            const longue = arrets.liste.reduce((a, b) => (b.dureeSec > a.dureeSec ? b : a));
            const km = longue.km.toLocaleString(langue, { maximumFractionDigits: 1 });
            chiffres.push({ label: T[langue]["act.ecoule"], value: hhmm(arrets.ecouleSec) });
            chiffres.push({ label: T[langue]["act.arrets"], value: `${arrets.liste.length} · ${dureeCourte(arrets.totalSec)}` });
            chiffres.push({ label: T[langue]["act.arretLong"], value: `${dureeCourte(longue.dureeSec)} ${T[langue]["act.auKm"].replace("{km}", km)}` });
          }
          // Tracé allégé pour la carte : la précision au mètre n'apporte rien à
          // cette échelle et alourdirait la page pour rien.
          polyline = encodePolyline(simplify(pts, 25));
          // Le survol 3D accepte déjà `?w=<id>` : la flèche sur la carte y mène.
          if (typeof wk.id === "string") survolHref = `/dashboard/survol?w=${encodeURIComponent(wk.id)}`;
          efforts = meilleursEfforts(pts).map((e) => {
            const kmhEffort = enVitesse ? kmhDepuisAllure(e.allureSecKm) : null;
            return {
              // « Semi-marathon » ne veut rien dire à vélo : on y nomme la distance.
              cle: e.cle, label: (enVitesse && LIBELLE_VELO[e.cle] != null ? `${fmtNombre(LIBELLE_VELO[e.cle], langue, 1)} km` : null) || (T[langue][`eff.${e.cle}` as keyof (typeof T)["fr"]] ?? e.cle),
              chrono: fmtChrono(e.secondes),
              allure: kmhEffort != null ? fmtKmh(kmhEffort, langue) : fmtAllure(e.allureSecKm),
            };
          });

          // ── Courbes FC / cadence / puissance ────────────────────────────────
          // Les flux sont stockés aux positions 4, 5 et 6 des points. Chaque courbe
          // n'apparaît que si la métrique existe VRAIMENT sur la sortie.
          const moy = (v: { d: number; v: number }[]) => v.reduce((a, b) => a + b.v, 0) / v.length;
          // Couleurs sémantiques, les mêmes d'une séance à l'autre : FC en rouge, cadence en
          // bleu (la teinte « polar » du thème), puissance en ambre.
          const defs = [
            { cle: "fc", titre: T[langue]["act.fc"], unite: "bpm", couleur: "#ef4444", lire: (q: TrackPoint) => (q as unknown as { hr?: number }).hr },
            // ⚠️ FACTEUR 2 SUR LA CADENCE. intervals.icu renvoie des TOURS par minute (une
            // jambe), alors que la montre, la base (`avg_cadence_spm` = 174) et le reste
            // de l'app raisonnent en PAS par minute (deux jambes). Sans cette conversion,
            // la courbe affichait 89 sous une carte annonçant 174 : l'athlète aurait cru
            // sa cadence effondrée, et les seuils du coach (« sous 170, cadence basse »)
            // se seraient déclenchés à tort.
            { cle: "cadence", titre: T[langue]["act.cadence"], unite: uniteCadence(langue), couleur: "#0284c7", lire: (q: TrackPoint) => { const c = (q as unknown as { cad?: number }).cad; return typeof c === "number" ? c * 2 : undefined; } },
            { cle: "puissance", titre: T[langue]["act.puissance"], unite: "W", couleur: "#d97706", lire: (q: TrackPoint) => (q as unknown as { pw?: number }).pw },
          ];
          courbes = defs.flatMap((d) => {
            const serie = metricSeries(pts, d.lire as never);
            if (!serie) return [];
            const vals = serie.map((x) => x.v);
            const moyenne = { label: T[langue]["act.moy"], valeur: moy(serie) };
            return [{
              cle: d.cle, titre: d.titre, unite: d.unite, couleur: d.couleur, points: serie, moyenne,
              chiffres: [moyenne, { label: T[langue]["act.max"], valeur: Math.max(...vals) }],
            }];
          });

          // ── Segments franchis pendant CETTE sortie ──────────────────────────
          const { data: mes } = await sb.from("segment_efforts")
            .select("id, segment_id, elapsed_seconds").eq("workout_id", String(wk.id));
          const segIds = [...new Set((mes ?? []).map((e) => String((e as { segment_id: string }).segment_id)))];
          if (segIds.length) {
            // ⚠️ MÊME PLAFOND DE 1 000 LIGNES QUE SUR LA PAGE DES SEGMENTS. Le
            // classement affiché sous une séance était amputé de la même façon, en
            // silence : PostgREST s'arrête à 1 000 sans erreur.
            const [{ data: segs }, parSeg] = await Promise.all([
              sb.from("segments").select("id, name, distance_m").in("id", segIds),
              lireEfforts(sb, segIds),
            ]);
            effortsVus = (mes ?? []).map((e) => {
              const ef = e as unknown as { id: string; segment_id: string; elapsed_seconds: number };
              const seg = (segs ?? []).find((x) => String((x as { id: string }).id) === ef.segment_id) as
                { id: string; name: string; distance_m: number } | undefined;
              const cl = leaderboard(parSeg.get(ef.segment_id) ?? []);
              const rang = cl.findIndex((x) => x.user_id === user.id);
              return {
                id: ef.id, name: seg?.name ?? "Segment", distance_m: seg?.distance_m ?? 0,
                elapsed_seconds: ef.elapsed_seconds,
                rang: rang >= 0 ? rang + 1 : null, total: cl.length,
                record: cl[0]?.elapsed_seconds === ef.elapsed_seconds,
              };
            }).sort((a, b) => b.distance_m - a.distance_m);
          }
        }
      }
    }
  } catch { /* les blocs Strava sont un bonus : jamais au prix du détail existant */ }

  return (
    <div className="space-y-6">
      <SessionDetail clientMode lang={langue} user="" date={date} dist={sp.dist}
        title={sortie ? nomAffiche(sortie.titrePerso, cleanActivityName(sortie.titreMontre) || sp.title, "") || undefined
                      : cleanActivityName(sp.title) || undefined} />
      {sortie && (
        <EditerSortie id={sortie.id} titreAffiche={cleanActivityName(sortie.titreMontre)}
          titrePerso={sortie.titrePerso} description={sortie.description}
          textes={{
            modifier: T[langue]["edit.modifier"], nom: T[langue]["edit.nom"], descr: T[langue]["edit.descr"],
            enregistrer: T[langue]["edit.enregistrer"], annuler: T[langue]["edit.annuler"], aide: T[langue]["edit.aide"],
            placeholderNom: T[langue]["edit.phNom"], placeholderDescr: T[langue]["edit.phDescr"], echec: T[langue]["edit.echec"],
          }} />
      )}
      {(polyline || splits.length > 0 || chiffres.length > 0 || courbes.length > 0 || effortsVus.length > 0 || efforts.length > 0 || forme.length > 0) && (
        <div className="mx-auto w-full max-w-4xl space-y-6 px-4 pb-10">
          <StravaBlocks polyline={polyline} chiffres={chiffres} splits={splits} profil={profil}
            efforts={efforts} forme={forme} survolHref={survolHref} enVitesse={enVitesse} />
          <SessionSegments efforts={effortsVus} />
          {idSeance && (
            <AnalyseCoach key={idSeance} workoutId={idSeance} auto={analyseAuto} textes={{
              titre: T[langue]["an.titre"], demander: T[langue]["an.demander"], encours: T[langue]["an.encours"],
              verrou: T[langue]["an.verrou"], offre: T[langue]["an.offre"], echec: T[langue]["an.echec"],
              memorise: T[langue]["an.memorise"], tronquee: T[langue]["an.tronquee"], mention: T[langue]["an.mention"],
              essentielle: T[langue]["an.essentielle"], essentielleCta: T[langue]["an.essentielleCta"],
            }} />
          )}
          {/* Les courbes partagent UNE carte, séparées d'un filet : trois cartes empilées
              répétaient trois fois le même cadre pour une même lecture le long de la sortie. */}
          {courbes.length > 0 && (
            <section className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
              {courbes.map((c) => <MetricChart key={c.cle} {...c} lang={langue} />)}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
