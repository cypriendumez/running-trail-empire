export const dynamic = "force-dynamic";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PerfTabs } from "@/components/segments/PerfTabs";
import { FeedCard, EnTeteSeance, ICONE_SPORT, diaposDe, type Auteur, type LigneFil } from "@/components/activity/FeedCard";
import { Bandeau } from "@/components/activity/Bandeau";
import { AjoutPhotos, GrillePhotos } from "@/components/activity/PhotosSeance";
import { enrichirSeances, completerLieux, urlPhotoSeance, ENRICHI_VIDE, type Enrichi, type PointTrace } from "@/lib/social/seanceRiche";
import { lieuAffiche } from "@/lib/social/lieu";
import { planCarte, urlTuile, tailleTuileDe, attributionCarte } from "@/lib/activities/tuiles";
import { cleanActivityName } from "@/lib/utils/activityName";
import { colonnesEditionPresentes, COLONNES_EDITION } from "@/lib/activities/colonnes";
import { nomAffiche } from "@/lib/activities/renommage";
import { asSport } from "@/lib/intervals/sport";
import { seLitEnVitesse, vitesseKmh } from "@/lib/activities/vitesse";
import { SPORT_LABEL_T } from "@/lib/intervals/sportI18n";
import { estUnePanne } from "@/lib/dashboard/lectures";
import { formatDateCivile } from "@/lib/time/fuseau";
import { getAccountLang } from "@/lib/i18n/serverLang";
import { T, fill } from "@/lib/i18n/translations";
import { fmtNombre, SANS_VALEUR } from "@/lib/i18n/nombres";
import { metadataTitre } from "@/lib/i18n/titresPages";
import { createAdminClient } from "@/lib/supabase/admin";
import { fichesDe, lireFilAmis, lireSeanceVisible, socialDesSeances, SOCIAL_VIDE, type SeanceAmi } from "@/lib/social/seances";
import { BarreSociale } from "@/components/activity/BarreSociale";
import { estUuid } from "@/lib/social/amisLiens";
import { SOCIAL_I18N } from "@/components/activity/socialI18n";

export const generateMetadata = metadataTitre("activites");

/** Une page de fil. Chaque trace pesant ~40 Ko côté serveur, on n'en charge pas 50. */
const PAR_PAGE = 15;

// Carte pleine largeur. Ces dimensions sont un REPÈRE INTERNE, pas des pixels d'écran :
// le SVG les met à l'échelle du cadre réel. Le parcours peut donc occuper presque tout
// l'espace — plus besoin de le confiner dans une bande centrale pour protéger le mobile.
// Rapport 38/21 (≈ 1,8), proche des cartes du fil de Strava.
// La carte était en 38/15 : un bandeau de 270 px de haut, « pas professionnel » à côté de
// Strava (05/12/2026). Plus haute, elle laisse voir le quartier autour du parcours.
const LARGEUR = 760, HAUTEUR = 420;
const MARGE_X = 46, MARGE_Y = 40;
// ⚠️ Clé PUBLIQUE par conception (les tuiles sont demandées par le navigateur), et
// c'est la SEULE variable de carte lisible ici : sans elle on retombe sur les tuiles
// OpenStreetMap, qui font 256 px et non 512 — d'où `tailleTuileDe`, sans quoi toute
// la mosaïque serait décalée.
const CLE_CARTE = process.env.NEXT_PUBLIC_MAPTILER_KEY ?? "";
const TAILLE_TUILE = tailleTuileDe(CLE_CARTE);

const duree = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
};
const allure = (sec: number, km: number, lang: string) => {
  const p = sec / km, m = Math.floor(Math.round(p) / 60), s = (Math.round(p) % 60);
  const [mm, ss] = s === 60 ? [m + 1, 0] : [m, s];
  return `${mm}:${String(ss).padStart(2, "0")}${lang === "fr" ? " /km" : "/km"}`;
};
const nombre = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;

type Lang = Awaited<ReturnType<typeof getAccountLang>>;

/** Les chiffres d'une séance, dans l'ordre de Strava : distance, allure (ou vitesse), temps, D+. */
function chiffresDe(w: Brut, lang: Lang): LigneFil["chiffres"] {
  const d = T[lang];
  const km = nombre(w.distance_km), sec = nombre(w.duration_seconds), dplus = nombre(w.elevation_gain_m);
  // Le vélo se lit en km/h : « 3:07 /km » ne dit rien à un cycliste (lib/activities/vitesse).
  const kmh = vitesseKmh(km, sec);
  const moyenne = seLitEnVitesse(w.sport ?? w.type)
    ? { label: d["feed.speed"], valeur: kmh != null ? `${fmtNombre(kmh, lang, 1)} km/h` : SANS_VALEUR }
    : { label: d["feed.pace"], valeur: km != null && sec != null && !w.sans_allure ? allure(sec, km, lang) : SANS_VALEUR };
  const chiffres = [
    { label: d["feed.distance"], valeur: km != null ? `${fmtNombre(km, lang, 1)} km` : SANS_VALEUR },
    moyenne,
    { label: d["feed.time"], valeur: sec != null ? duree(sec) : SANS_VALEUR },
  ];
  // Le dénivelé n'a sa colonne que s'il a été mesuré (et pas masqué par l'athlète).
  if (dplus != null) chiffres.push({ label: d["feed.elev"], valeur: `${Math.round(dplus)} m` });
  return chiffres;
}

/** La carte d'un tracé (tuiles + chemin), ou `null` : pas de tracé, ou tracé masqué. */
function carteDe(trace: PointTrace[] | null): LigneFil["carte"] {
  if (!trace?.length) return null;
  const plan = planCarte(trace, { largeur: LARGEUR, hauteur: HAUTEUR, tailleTuile: TAILLE_TUILE, margeX: MARGE_X, margeY: MARGE_Y });
  return plan ? { plan, urls: plan.tuiles.map((t) => urlTuile(t, CLE_CARTE)) } : null;
}

/** Une séance telle que la carte du fil la montre. Tout ce qui sort a déjà été filtré. */
function ligneDe(w: Brut, e: Enrichi, auteur: Auteur, lang: Lang): LigneFil {
  const d = T[lang];
  const sport = asSport(w.sport ?? w.type);
  return {
    href: `/dashboard/activites?seance=${encodeURIComponent(String(w.id))}`,
    sport,
    sportLisible: SPORT_LABEL_T[lang][sport],
    // Le nom choisi par l'athlète l'emporte sur celui de la montre.
    titre: nomAffiche(e.titreAthlete ?? w.title_custom ?? null, cleanActivityName(w.title), w.type || w.sport || d["feed.title"]),
    dateLisible: formatDateCivile(w.date, lang, { weekday: "long", day: "numeric", month: "long" }),
    carte: carteDe(e.trace),
    chiffres: chiffresDe(w, lang),
    auteur,
    description: e.description,
    appareil: e.appareil,
    lieu: lieuAffiche(e.lieu),
    photos: e.photos.map((p) => ({ id: p.id, url: urlPhotoSeance(p.id) })),
    panne: e.panne,
  };
}

/** Le lien vers l'analyse détaillée de MA séance (FC, zones, tours : ce qui ne sort jamais). */
const lienAnalyse = (w: Brut) =>
  `/dashboard/activite?date=${String(w.date).slice(0, 10)}&dist=${w.distance_km ?? ""}&title=${encodeURIComponent(w.title ?? "")}`;

type Brut = {
  id: string | number; date: string; title: string | null; type: string | null; sport: string | null;
  distance_km: number | null; duration_seconds: number | null; elevation_gain_m: number | null;
  /** Nom choisi par l'athlète. Absent tant que la colonne n'existe pas. */
  title_custom?: string | null;
  /** Posé par le serveur quand l'athlète a masqué son allure (ou sa durée). */
  sans_allure?: true;
};

export default async function ActivitesPage({ searchParams }: { searchParams: Promise<{ p?: string; vue?: string; seance?: string }> }) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const lang = await getAccountLang(sb, user.id);
  const d = T[lang];
  const S = SOCIAL_I18N[lang] ?? SOCIAL_I18N.fr;
  const params = await searchParams;

  const page = Math.max(0, Math.min(200, Number(params.p ?? 0) || 0));
  // Deux onglets, comme Strava : « Moi » (mes séances) et « Amis » (le fil des gens que je suis).
  if (params.vue === "amis") return <FilAmis moi={user.id} page={page} lang={lang} />;
  // Ouverte depuis une notification sociale : la séance seule, commentaires dépliés.
  if (params.seance !== undefined) return <UneSeance moi={user.id} workoutId={String(params.seance).toLowerCase()} lang={lang} />;
  // Le TOTAL est compté à part. La page annonçait « 15 sorties enregistrées » à un
  // athlète qui en a 332 : la phrase décrivait la page, pas l'historique, et laissait
  // croire que la synchro avait perdu des séances.
  const [{ count: total }, edition] = await Promise.all([
    sb.from("workouts").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    colonnesEditionPresentes(sb),
  ]);
  const champs = "id, date, title, type, sport, distance_km, duration_seconds, elevation_gain_m"
    + (edition ? `, ${COLONNES_EDITION.titre}` : "");
  const lecture = await sb.from("workouts")
    .select(champs)
    .eq("user_id", user.id)
    .order("date", { ascending: false })
    .range(0, (page + 1) * PAR_PAGE);   // une ligne de plus : elle dit s'il en reste

  // Une lecture EN PANNE ne doit jamais se lire « tu n'as aucune sortie » : le premier
  // message ferait chercher un bug d'import là où c'est le serveur qui n'a pas répondu.
  if (estUnePanne(lecture)) {
    return (
      <div className="mx-auto w-full max-w-4xl sm:px-4 sm:pb-8">
        <PerfTabs />
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <p className="text-sm text-amber-900">{d["feed.panne"]}</p>
        </div>
      </div>
    );
  }

  const toutes = (lecture.data ?? []) as unknown as Brut[];
  const reste = toutes.length > (page + 1) * PAR_PAGE;
  const seances = toutes.slice(0, (page + 1) * PAR_PAGE);

  // Tracés, photos, montre, commune et description en quelques requêtes groupées (jamais une
  // par carte : le défaut qui avait mis la carte de chaleur à 12 s). Les communes manquantes
  // (séances importées avant le 07/12/2026) sont cherchées ici, 15 au plus par affichage.
  const admin = createAdminClient();
  const [enrichi, fiches, social] = await Promise.all([
    enrichirSeances(sb, user.id, new Map(seances.map((s) => [String(s.id), user.id])), { avecTrace: true }),
    fichesDe(admin, [user.id]),
    // Likes et commentaires. Une panne : la barre n'apparaît pas (jamais « 0 like »).
    socialDesSeances(admin, user.id, seances.map((s) => String(s.id))),
  ]);
  await completerLieux(sb, user.id, enrichi);
  const moi: Auteur = fiches?.get(user.id) ?? { id: user.id, nom: S.moi, avatar: null };

  const lignes: LigneFil[] = seances.map((s) => ligneDe(s, enrichi.get(String(s.id)) ?? ENRICHI_VIDE, moi, lang));

  return (
    <div className="mx-auto w-full max-w-4xl sm:px-4 sm:pb-8">
      <PerfTabs />
      {/* Pas de marge haute en plus de celle du tableau de bord : les deux s'additionnaient
          en 56 px de vide au-dessus des onglets, et la carte de la première sortie
          tombait à moitié sous la ligne de flottaison (signalé le 05/12/2026). */}
      <OngletsActivites actif="moi" L={S} />
      <header className="mb-4">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{d["feed.title"]}</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {lignes.length
            ? (total != null && total > lignes.length
                ? fill(d["feed.subTotal"], { n: lignes.length, t: total })
                : fill(d["feed.sub"], { n: lignes.length }))
            : d["feed.emptySub"]}
        </p>
      </header>

      {lignes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
          <p className="font-semibold text-zinc-900">{d["feed.empty"]}</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">{d["feed.emptySub"]}</p>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {lignes.map((l, i) => {
              const id = String(seances[i].id);
              const e = enrichi.get(id) ?? ENRICHI_VIDE;
              return (
                <FeedCard key={id} ligne={l} sansTrace={d["feed.noTrace"]} textes={{ carte: S.carte, photoN: S.photoN, panne: S.enrichiPanne }}
                  pied={social ? <BarreSociale workoutId={id} social={social.get(id) ?? SOCIAL_VIDE} mien titre={l.titre}
                    nbPhotos={e.photosDispo ? e.photos.length : undefined} /> : null} />
              );
            })}
          </div>
          {/* MENTION OBLIGATOIRE. Les vignettes ne sont pas des cartes Leaflet : elles
              n'ont pas le bandeau d'attribution intégré, et l'oublier reviendrait à
              afficher des tuiles OpenStreetMap sans les créditer. Une seule mention
              pour toute la page, comme le veut l'usage pour un lot de vignettes. */}
          <p className="mt-4 text-right text-[11px] text-zinc-500">{attributionCarte(CLE_CARTE)}</p>
          {reste && (
            <div className="mt-6 text-center">
              <Link href={`/dashboard/activites?p=${page + 1}`}
                className="inline-block rounded-xl border border-zinc-300 bg-white px-5 py-2.5 text-sm font-semibold text-zinc-700 transition hover:border-zinc-400 hover:bg-zinc-50">
                {/* Combien il en reste : sans ce nombre, l'athlète ne sait pas s'il
                    lui faut un clic ou vingt, et croit que l'historique s'arrête là. */}
                {total != null && total > lignes.length
                  ? fill(d["feed.moreN"], { n: total - lignes.length })
                  : d["feed.more"]}
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Les deux onglets du haut. Des liens (pas un état client) : chaque vue a son adresse. */
function OngletsActivites({ actif, L }: { actif: "moi" | "amis"; L: { moi: string; amis: string } }) {
  const classe = (on: boolean) => `flex-1 rounded-lg px-4 py-2 text-center text-sm font-semibold transition ${on ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`;
  return (
    <nav className="mb-4 flex max-w-xs gap-1 rounded-xl bg-zinc-100 p-1" aria-label={`${L.moi} / ${L.amis}`}>
      <Link href="/dashboard/activites" className={classe(actif === "moi")} aria-current={actif === "moi" ? "page" : undefined}>{L.moi}</Link>
      <Link href="/dashboard/activites?vue=amis" className={classe(actif === "amis")} aria-current={actif === "amis" ? "page" : undefined}>{L.amis}</Link>
    </nav>
  );
}

/**
 * LE FIL « AMIS » : les séances des coureurs que je suis, avec likes, commentaires et
 * @mentions. Jamais leur tracé GPS (règle de `confidentialite.ts`), et leurs détails
 * masqués sont retirés côté serveur par `lireFilAmis`.
 */
async function FilAmis({ moi, page, lang }: { moi: string; page: number; lang: Awaited<ReturnType<typeof getAccountLang>> }) {
  const S = SOCIAL_I18N[lang] ?? SOCIAL_I18N.fr;
  const admin = createAdminClient();
  const fil = await lireFilAmis(admin, moi, page, PAR_PAGE);
  // Les séances de ce fil sont toutes celles d'athlètes que je suis (suivi accepté) : je vois
  // leur carte, sauf s'ils l'ont masquée (choix de Cyprien, 07/12/2026).
  const enrichi = fil?.seances.length
    ? await enrichirSeances(admin, moi, new Map(fil.seances.map((x) => [x.workout.id, x.auteur.id])), { avecTrace: true })
    : new Map<string, Enrichi>();
  const entete = (
    <>
      <PerfTabs />
      <OngletsActivites actif="amis" L={S} />
      <header className="mb-4">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{S.amis}</h1>
        <p className="mt-1 text-sm text-zinc-500">{S.amisSous}</p>
      </header>
    </>
  );
  if (fil === null) {
    return (
      <div className="mx-auto w-full max-w-4xl sm:px-4 sm:pb-8">
        {entete}
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <p className="text-sm text-amber-900">{S.amisPanne}</p>
        </div>
      </div>
    );
  }
  if (!fil.seances.length) {
    return (
      <div className="mx-auto w-full max-w-4xl sm:px-4 sm:pb-8">
        {entete}
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
          <p className="font-semibold text-zinc-900">{fil.suivis === 0 ? S.amisVide : S.amisAucuneSeance}</p>
          {fil.suivis === 0 && <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">{S.amisVideSous}</p>}
          <Link href="/dashboard/communaute" className="mt-5 inline-block rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700">{S.trouver}</Link>
        </div>
      </div>
    );
  }
  return (
    <div className="mx-auto w-full max-w-4xl sm:px-4 sm:pb-8">
      {entete}
      <div className="space-y-3">
        {fil.seances.map((x) => <CarteSeanceAmi key={x.workout.id} seance={x} e={enrichi.get(x.workout.id) ?? ENRICHI_VIDE} lang={lang} />)}
      </div>
      {/* Mention obligatoire des tuiles, dès qu'une carte s'affiche. */}
      {[...enrichi.values()].some((x) => x.trace) && <p className="mt-4 text-right text-[11px] text-zinc-500">{attributionCarte(CLE_CARTE)}</p>}
      <p className="mt-2 text-center text-xs text-zinc-500">{S.prive}</p>
      {fil.reste && (
        <div className="mt-6 text-center">
          <Link href={`/dashboard/activites?vue=amis&p=${page + 1}`}
            className="inline-block rounded-xl border border-zinc-300 bg-white px-5 py-2.5 text-sm font-semibold text-zinc-700 transition hover:border-zinc-400 hover:bg-zinc-50">
            {S.plus}
          </Link>
        </div>
      )}
    </div>
  );
}

/** Une séance d'un athlète que je suis, dans le fil « Amis ». */
function CarteSeanceAmi({ seance: { workout: w, auteur, social }, e, lang }: { seance: SeanceAmi; e: Enrichi; lang: Lang }) {
  const S = SOCIAL_I18N[lang] ?? SOCIAL_I18N.fr;
  const ligne = ligneDe(w as Brut, e, auteur, lang);
  return <FeedCard ligne={ligne} sansTrace="" textes={{ carte: S.carte, photoN: S.photoN, panne: S.enrichiPanne }}
    pied={<BarreSociale workoutId={w.id} social={social} mien={false} titre={ligne.titre} />} />;
}

/**
 * LA PAGE D'UNE SÉANCE (`?seance=<id>`), ouverte depuis le fil, une notification ou un lien
 * partagé : en tête l'athlète, le titre et la description en entier, les chiffres en grand,
 * la carte puis les photos, la grille des photos, les commentaires dépliés. Mêmes règles
 * d'accès que le fil (`lireSeanceVisible`) ; la carte, pour l'athlète et ses abonnés.
 */
async function UneSeance({ moi, workoutId: brut, lang }: { moi: string; workoutId: string; lang: Lang }) {
  const S = SOCIAL_I18N[lang] ?? SOCIAL_I18N.fr;
  const d = T[lang];
  // Un identifiant qui n'est pas un UUID n'interroge pas la base : il n'existe pas (et la base
  // répondrait une erreur, affichée à tort comme une panne).
  const workoutId = estUuid(brut) ? brut : null;
  const admin = createAdminClient();
  const lue = workoutId ? await lireSeanceVisible(admin, moi, workoutId) : "introuvable";
  const e = lue && lue !== "introuvable"
    ? (await enrichirSeances(admin, moi, new Map([[lue.workout.id, lue.auteur.id]]), { avecTrace: lue.mien || lue.suit })).get(lue.workout.id) ?? ENRICHI_VIDE
    : ENRICHI_VIDE;
  if (lue && lue !== "introuvable" && lue.mien) await completerLieux(admin, moi, new Map([[lue.workout.id, e]]), 1);
  const ligne = lue && lue !== "introuvable" ? ligneDe(lue.workout as Brut, e, lue.auteur, lang) : null;
  const { diapos, libelles } = ligne ? diaposDe(ligne, { carte: S.carte, photoN: S.photoN }, null) : { diapos: [], libelles: [] };
  return (
    <div className="mx-auto w-full max-w-3xl sm:px-4 sm:pb-8">
      <PerfTabs />
      {lue === null ? (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <p className="text-sm text-amber-900">{S.seancePanne}</p>
        </div>
      ) : lue === "introuvable" || !ligne ? (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
          <p className="font-semibold text-zinc-900">{S.seanceIntrouvable}</p>
        </div>
      ) : (
        <article className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
          <div className="px-4 pt-5 sm:px-6">
            <EnTeteSeance ligne={ligne} />
            <h1 className="mt-4 flex items-start gap-2 text-2xl font-bold leading-tight tracking-tight text-zinc-900 sm:text-[28px]">
              {(() => { const I = ICONE_SPORT[ligne.sport]; return <I className="mt-1 h-6 w-6 shrink-0 text-emerald-600" strokeWidth={2.2} aria-hidden="true" />; })()}
              <span className="sr-only">{ligne.sportLisible} : </span>
              <span className="min-w-0 break-words">{ligne.titre}</span>
            </h1>
            {ligne.description && (
              <p className="mt-2 whitespace-pre-line break-words text-[15px] leading-relaxed text-zinc-700">{ligne.description}</p>
            )}
          </div>
          {diapos.length > 0 && <div className="mt-5"><Bandeau diapos={diapos} libelles={libelles} /></div>}
          {e.panne && <p className="mt-4 border-y border-amber-100 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 sm:px-6">{S.enrichiPanne}</p>}
          {/* La grille des chiffres, comme la page d'activité de Strava : deux colonnes sur
              téléphone, trois au-delà, chaque valeur en grand. */}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-5 px-4 py-6 sm:grid-cols-3 sm:px-6">
            {ligne.chiffres.map((c) => (
              <div key={c.label}>
                <dt className="text-xs text-zinc-500 first-letter:uppercase">{c.label}</dt>
                <dd className="mt-0.5 text-[26px] font-semibold leading-tight tracking-tight text-zinc-900 tabular-nums">{c.valeur}</dd>
              </div>
            ))}
          </dl>
          {(e.photos.length > 0 || (lue.mien && e.photosDispo)) && (
            <section className="border-t border-zinc-100 px-4 py-5 sm:px-6">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-zinc-900">{S.photos}{e.photos.length ? ` (${e.photos.length})` : ""}</h2>
                {lue.mien && e.photosDispo && <AjoutPhotos workoutId={lue.workout.id} deja={e.photos.length} />}
              </div>
              <GrillePhotos photos={ligne.photos ?? []} mien={lue.mien} />
            </section>
          )}
          {lue.mien && (
            <Link href={lienAnalyse(lue.workout as Brut)}
              className="flex items-center justify-between border-t border-zinc-100 px-4 py-4 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50/50 sm:px-6">
              {S.analyse}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
          <BarreSociale workoutId={lue.workout.id} social={lue.social} mien={lue.mien} ouvertAuDepart titre={ligne.titre} />
        </article>
      )}
      {diapos.length > 0 && ligne?.carte && <p className="mt-3 text-right text-[11px] text-zinc-500">{attributionCarte(CLE_CARTE)}</p>}
      <div className="mt-6 text-center">
        <Link href={lue && lue !== "introuvable" && lue.mien ? "/dashboard/activites" : "/dashboard/activites?vue=amis"}
          className="text-sm font-semibold text-emerald-700 hover:underline">{lue && lue !== "introuvable" && lue.mien ? d["feed.title"] : S.retourAmis}</Link>
      </div>
    </div>
  );
}
