import { notFound, permanentRedirect } from "next/navigation";
import { ligneChronometrageExclue } from "@/lib/races/chronometrageLien";
import { ligneNextrunExclue } from "@/lib/races/nextrunLien";
import type { Metadata } from "next";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPublicLang } from "@/lib/i18n/serverLang";
import { nomAffichable, nomRegion, regionCanonique } from "@/lib/races/libelles";
import { lienInscription, lienClassement, heureLisible } from "@/lib/races/liensCourse";
import { editionsAAfficher } from "@/lib/races/editionsResultats";
import { lienSortantPropre } from "@/lib/races/lienPropre";
import { nomDestination, estCalendrierTiers, organisateurReel } from "@/lib/races/destination";
import { texteCourses } from "../coursesI18n";
import { articlesPourCourse } from "@/app/blog/maillage";
import { BLOG } from "@/app/blog/blogI18n";
import { jourFrance } from "@/lib/races/jourFrance";
import { mentionDATAtourisme } from "@/lib/races/mentionSource";
import { estSourceHelloAsso } from "@/lib/races/helloasso";
import { InscriptionHelloAsso } from "@/components/races/InscriptionHelloAsso";
import { lienSasDepart, dateReleve } from "@/lib/races/sasdepart";
import { lienTopChrono } from "@/lib/races/topchrono";
import { mentionTickRace, estLienTickRacePacevo } from "@/lib/races/tickrace";
import { mentionChronometrage, SOURCE_CHRONOMETRAGE } from "@/lib/races/chronometrage";
import { mentionNextrun, SOURCE_NEXTRUN } from "@/lib/races/nextrun";
import { sourceCreditee } from "@/lib/races/sourcesSuivies";
import { CompteurVueSource } from "@/components/races/CompteurVueSource";
import {
  estPubliable, estPubliableSansDate, aUneDate, idDepuisSlug, bornesId, slugCourse, basculeALaLecture,
  titrePage, descriptionPage, dateEnClair,
  type CoursePublique,
} from "@/lib/races/publique";

export const revalidate = 3600;

/**
 * Une course a une page si elle est datée ET à venir, OU si elle n'a pas encore de date
 * annoncée. Les 6 401 courses du second cas ne produisaient aucune page alors qu'elles
 * portent la réponse à « où et comment courir le Trail des Galopins ? ».
 */
const publiable = (c: CoursePublique) => estPubliable(c, jourFrance()) || estPubliableSansDate(c);

const CHAMPS = "id,name,city,department,region,date,distance_km,elevation_gain_m,type,terrain,registration_url,latitude,longitude,organization,description,is_itra_certified,itra_points";
// Migration 032 (inscription directe, site officiel, classement, heure, date confirmée).
// ⚠️ Lus seulement s'ils existent : avant la migration, les demander ferait échouer la
// requête (42703) et la page répondrait 404 — pour 10 000 pages indexées.
const CHAMPS_032 = ",site_officiel,inscription_url,resultats_url,resultats_annee,heure_depart,date_confirmee,source_date_maj,source_id";

/**
 * ⚠️ RECHERCHE PAR PRÉFIXE D'IDENTIFIANT, PAS PAR NOM. L'adresse se termine par les
 * huit premiers caractères de l'identifiant : c'est lui qui désigne la course, ce qui
 * laisse le libellé évoluer sans casser les liens déjà indexés.
 */
async function lire(slug: string): Promise<CoursePublique | null> {
  const bornes = bornesId(idDepuisSlug(slug) ?? "");
  if (!bornes) return null;
  const sb = createAdminClient();
  // Migrations 034 (parcours) puis 033 (éditions passées), avec le même repli si une colonne manque.
  // Migration 046 (mention de la source DATAtourisme) d'abord, même repli.
  const avec046 = await sb.from("races").select(CHAMPS + CHAMPS_032 + ",resultats_editions,parcours_url,source_createur,source_date_maj")
    .gte("id", bornes.bas).lte("id", bornes.haut).limit(2);
  const avec034 = avec046.error?.code === "42703"
    ? await sb.from("races").select(CHAMPS + CHAMPS_032 + ",resultats_editions,parcours_url").gte("id", bornes.bas).lte("id", bornes.haut).limit(2)
    : avec046;
  const avec033 = avec034.error?.code === "42703"
    ? await sb.from("races").select(CHAMPS + CHAMPS_032 + ",resultats_editions").gte("id", bornes.bas).lte("id", bornes.haut).limit(2)
    : avec034;
  const complet = avec033.error?.code === "42703"
    ? await sb.from("races").select(CHAMPS + CHAMPS_032).gte("id", bornes.bas).lte("id", bornes.haut).limit(2)
    : avec033;
  const { data, error } = complet.error?.code === "42703"
    ? await sb.from("races").select(CHAMPS).gte("id", bornes.bas).lte("id", bornes.haut).limit(2)
    : complet;
  // Deux résultats voudraient dire que huit caractères ne suffisent plus à distinguer :
  // on préfère une page absente à une page qui parlerait d'une autre course.
  if (error || !data || data.length !== 1) return null;
  // Course retirée à la demande de Chronométrage.com, encore en base : pas de page (404).
  if (ligneChronometrageExclue(data[0] as { source_id?: unknown })) return null;
  // Course retirée à la demande de NextRun, encore en base : pas de page non plus.
  if (ligneNextrunExclue(data[0] as { source_id?: unknown })) return null;
  return basculeALaLecture(data[0] as CoursePublique, jourFrance());
}

/**
 * ⚠️ UNE COURSE SUPPRIMÉE N'EST PAS UNE PAGE MORTE (Search Console, 29/10/2026). Le
 * dédoublonnage du mardi efface l'un des deux exemplaires d'une course ; l'adresse de
 * l'exemplaire effacé, déjà connue de Google, répondait 404 alors que sa jumelle existe.
 * Le déclencheur de la migration 039 note la jumelle à chaque suppression : on y renvoie.
 * Table absente (migration pas encore passée) : la lecture échoue, l'adresse répond 404
 * comme avant.
 */
async function jumelleDe(slug: string): Promise<string | null> {
  const court = idDepuisSlug(slug);
  if (!court) return null;
  const { data, error } = await createAdminClient().from("races_redirections")
    .select("nouvel_id").eq("ancien_court", court).maybeSingle();
  if (error || !data?.nouvel_id) return null;
  const c = await lire(String(data.nouvel_id).replace(/-/g, "").slice(0, 8));
  return c && publiable(c) ? slugCourse(c) : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await lire((await params).slug);
  const lang = await getPublicLang();
  if (!c || !publiable(c)) return { title: texteCourses(lang, "introuvable") };
  const titre = titrePage(c);
  const description = descriptionPage(c, lang);
  return {
    title: titre,
    description,
    alternates: { canonical: `/courses/${slugCourse(c)}` },
    openGraph: { title: titre, description, type: "website" },
  };
}

const Ligne = ({ k, v }: { k: string; v: string }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-zinc-100 py-2.5 last:border-0">
    <dt className="text-sm text-zinc-500">{k}</dt>
    <dd className="text-right text-sm font-semibold text-zinc-900">{v}</dd>
  </div>
);

export default async function CoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const demande = (await params).slug;
  const c = await lire(demande);
  const lang = await getPublicLang();
  const t = (k: string, p?: Record<string, string | number>) => texteCourses(lang, k, p);
  if (!c) {
    const jumelle = await jumelleDe(demande);
    if (jumelle) permanentRedirect(`/courses/${jumelle}`);
  }
  // ⚠️ LE MÊME FILTRE QUE LE SITEMAP. Une course sans date réelle ou déjà courue n'a pas
  // de page : la publier laisserait en ligne une information périmée que Google
  // continuerait de servir pendant des semaines.
  if (!c || !publiable(c)) notFound();
  // ⚠️ UNE SEULE ADRESSE PAR COURSE. Seul l'identifiant désigne la course : une adresse
  // déjà indexée survit donc à la correction du nom, de la ville ou de la distance. Elle
  // répondait 200 avec une canonique vers la nouvelle — la Search Console les rangeait
  // en « Autre page avec balise canonique correcte » (alerte du 24/10/2026). Une
  // redirection définitive transmet l'ancienne à la nouvelle au lieu de servir un double.
  const canonique = slugCourse(c);
  if (demande !== canonique) permanentRedirect(`/courses/${canonique}`);

  const km = Number(c.distance_km);
  const dplus = Number(c.elevation_gain_m);
  const lieu = [c.city, c.department].filter(Boolean).join(", ");
  const insc = lienInscription(c, c);
  // Course venue d'une association reliée par HelloAsso : leur logo + le lien d'inscription (condition
  // de HelloAsso), à la place du bouton générique qui l'aurait appelée « site officiel ».
  const helloasso = estSourceHelloAsso((c as { source_id?: unknown }).source_id) && insc ? insc.url : null;
  // Course reprise de Sas Depart : mention et lien EXIGÉS par leur accord du 30/11/2026 (lib/races/sasdepart).
  const sasdepart = lienSasDepart((c as { source_id?: unknown }).source_id);
  const releveSas = dateReleve((c as { source_date_maj?: unknown }).source_date_maj);
  // Course reprise de Top Chrono : mention « Source : Top Chrono » et lien promis dans leur accord du 06/12/2026.
  const topchrono = lienTopChrono((c as { source_id?: unknown }).source_id);
  // Course reprise de TickRace (ou lien d'inscription complété par TickRace) : mention « Source : TickRace »
  // avec un lien vers tickrace.com, condition 4 de leur accord du 14/12/2026 (lib/races/tickrace).
  const tickrace = mentionTickRace(c as { source_id?: unknown; inscription_url?: unknown });
  // Course reprise de Chronométrage.com, OU dont le bouton d'inscription mène chez eux (course enrichie de
  // leur lien) : mention « Source : Chronométrage.com » et lien promis (accord du 14/12/2026).
  const chronometrage = mentionChronometrage(c as Parameters<typeof mentionChronometrage>[0]);
  // Course reprise de NextRun, OU dont le bouton d'inscription mène chez eux : mention « Source : NextRun »
  // et lien vers leur site, promis dans leur accord du 17/12/2026 (lib/races/nextrun).
  const nextrun = mentionNextrun(c as Parameters<typeof mentionNextrun>[0]);
  // Source PARTENAIRE : on compte les vues de la fiche et les clics vers son site, sans aucune donnée
  // personnelle (bilan promis à Top Chrono, migration 055) — SEULEMENT si sa mention ci-dessus est
  // affichée (mêmes valeurs ; deux mentions : celle chez qui mène le bouton, `sourceCreditee`).
  // Le bouton d'INSCRIPTION garde son lien DIRECT : `CompteurVueSource` écoute seulement son clic
  // (`data-compteur-clic`) et envoie une balise à /api/courses/clic, qui relit la course en base et ne
  // compte que si le bouton mène sur le site de la source. Une panne du compteur n'empêche donc jamais
  // une inscription. La mention « Source : … » garde aussi son lien direct (condition des accords).
  const suivie = sourceCreditee({
    topchrono: !!topchrono, sasdepart: !!(sasdepart && releveSas), tickrace: !!tickrace, chronometrage: !!chronometrage,
    nextrun: !!nextrun,
  }, insc?.url) ? String(c.id) : null;
  const classement = lienClassement(c, c);
  const editions = editionsAAfficher((c as { resultats_editions?: unknown }).resultats_editions, classement?.direct ? classement : null, c);
  const parcours = lienSortantPropre((c as { parcours_url?: unknown }).parcours_url);
  // Le champ « organisation » ne vaut que s'il ne désigne pas la source du lien.
  const organisateur = organisateurReel(c.organization, c.registration_url);
  // Trois articles utiles à qui prépare cette course (règles dans `blog/maillage`).
  const aLire = articlesPourCourse({ distanceKm: km, deniveleM: dplus, type: c.type, nom: c.name });
  const titresBlog = (BLOG[lang as keyof typeof BLOG] ?? BLOG.fr).posts;
  // ⚠️ `terrain` EST UN TABLEAU. `{c.terrain && …}` rendait donc une ligne « Terrain »
  // VIDE sur les ~15 000 courses où il vaut `[]` — un tableau vide est truthy. Et un
  // tableau plein s'affichait « single_track,forest », en anglais et sans espace.
  const terrains = (Array.isArray(c.terrain) ? c.terrain : [])
    .map((v) => t(`terrain.${String(v)}`))
    .filter(Boolean);

  // Données structurées : c'est ce qui permet à un moteur d'afficher la date et le lieu
  // directement dans ses résultats. On ne déclare QUE des champs qu'on possède.
  // ⚠️ AUCUNE DONNÉE STRUCTURÉE D'ÉVÉNEMENT SANS DATE. `SportsEvent` exige `startDate` :
  // en déclarer un sans date produirait une donnée invalide, et en inventer une serait
  // pire — un moteur affiche cette date dans ses résultats comme un fait vérifié.
  // ⚠️ NI UNE DATE ESTIMÉE (30/09/2026) : « ≈ 26 sept. 2027 » est une déduction de
  // l'édition précédente — Google l'aurait affichée comme la date officielle.
  const jsonLd: Record<string, unknown> | null = !aUneDate(c) || c.date_confirmee === false ? null : {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: nomAffichable(c.name),
    startDate: c.date,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: c.city,
      // ⚠️ LE NOM, PAS L'IDENTIFIANT. Ce champ partait en « provence-alpes-cote-d-azur »
      // vers Google, sur 17 153 pages — j'avais corrigé le fil d'Ariane et manqué celui-ci.
      address: { "@type": "PostalAddress", addressLocality: c.city, addressRegion: c.region ? nomRegion(c.region) : undefined, addressCountry: "FR" },
      ...(c.latitude != null && c.longitude != null
        ? { geo: { "@type": "GeoCoordinates", latitude: c.latitude, longitude: c.longitude } }
        : {}),
    },
    ...(c.registration_url ? { url: c.registration_url } : {}),
    // ⚠️ ON NE DÉCLARE PAS L'AGRÉGATEUR COMME ORGANISATEUR. Mesuré : 13 399 courses ont
    // « finishers.com » dans ce champ — c'est la SOURCE de la donnée, pas celui qui
    // organise l'épreuve. On l'annonçait pourtant à Google en `organizer`, et on
    // l'affichait sous « Organisation » : une information fausse sur 13 399 pages.
    ...(organisateur ? { organizer: { "@type": "Organization", name: organisateur } } : {}),
  };

  return (
    <main className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
      {suivie && <CompteurVueSource raceId={suivie} />}
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />}

      <nav className="mb-6 text-sm text-zinc-500">
        <Link href="/courses" className="hover:text-zinc-900">{t("fil.courses")}</Link>
        {c.region && <> · <Link href={`/courses?region=${encodeURIComponent(regionCanonique(c.region))}`} className="hover:text-zinc-900">{nomRegion(c.region)}</Link></>}
      </nav>

      <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl">{nomAffichable(c.name)}</h1>
      <p className="mt-2 text-lg text-zinc-600">
        {/* ⚠️ JAMAIS DE DATE INVENTÉE. « 2099-01-01 » est le repère interne de
            « prochaine édition non annoncée » : l'écrire tel quel donnerait
            « 1 janvier 2099 », et le taire laisserait croire à un oubli. */}
        {aUneDate(c) ? dateEnClair(String(c.date), lang) : t("sansDate.liste")}{lieu && ` · ${lieu}`}
      </p>

      <dl className="mt-8 rounded-2xl border border-zinc-200 bg-white p-5">
        {Number.isFinite(km) && km > 0 && <Ligne k={t("f.distance")} v={`${Math.round(km)} km`} />}
        {Number.isFinite(dplus) && dplus > 0 && <Ligne k={t("f.denivele")} v={`${Math.round(dplus)} m`} />}
        {terrains.length > 0 && <Ligne k={t("f.terrain")} v={terrains.join(", ")} />}
        {organisateur && <Ligne k={t("f.orga")} v={organisateur} />}
        {heureLisible(c.heure_depart) && <Ligne k={t("f.depart")} v={heureLisible(c.heure_depart) as string} />}
        {c.is_itra_certified && <Ligne k={t("f.itra")} v={c.itra_points ? t("f.points", { n: c.itra_points }) : t("f.oui")} />}
      </dl>

      {!aUneDate(c) && (
        <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <h2 className="text-sm font-semibold text-amber-900">{t("sansDate.titre")}</h2>
          <p className="mt-1 text-sm text-amber-900/80">{t("sansDate.texte")}</p>
        </div>
      )}

      {c.description && (
        <p className="mt-6 whitespace-pre-wrap leading-relaxed text-zinc-700">{c.description}</p>
      )}

      {c.date_confirmee === false && aUneDate(c) && (
        <p className="mt-6 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800">{t("date.aConfirmer")}</p>
      )}

      {sasdepart && releveSas && (
        <p className="mt-6 text-xs text-zinc-500" data-source="sasdepart">
          {t("sasdepart.avant")}{" "}
          <a href={sasdepart} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-700">Sas Depart</a>
          {t("sasdepart.apres", { date: releveSas })}
        </p>
      )}

      {topchrono && (
        <p className="mt-6 text-xs text-zinc-500" data-source="topchrono">
          {t("topchrono.source")}{" "}
          <a href={topchrono} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-700">Top Chrono</a>
        </p>
      )}

      {tickrace && (
        <p className="mt-6 text-xs text-zinc-500" data-source="tickrace">
          {t("tickrace.source")}{" "}
          <a href={tickrace.lien} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-700">TickRace</a>
        </p>
      )}

      {chronometrage && (
        <p className="mt-6 text-xs text-zinc-500" data-source="chronometrage">
          {t("chronometrage.source")}{" "}
          <a href={chronometrage} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-700">{SOURCE_CHRONOMETRAGE}</a>
        </p>
      )}

      {nextrun && (
        <p className="mt-6 text-xs text-zinc-500" data-source="nextrun">
          {t("nextrun.source")}{" "}
          <a href={nextrun} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-700">{SOURCE_NEXTRUN}</a>
        </p>
      )}

      {/* Inscription DIRECTE quand la source la donne, sinon le site officiel, sinon la fiche
          du calendrier — nommée comme telle (lib/races/liensCourse). */}
      {helloasso && (
        <InscriptionHelloAsso url={helloasso} bouton={t("helloasso.bouton")} mention={t("helloasso.mention")} note={t("helloasso.note")} />
      )}
      {insc && !helloasso && (
        <a href={insc.url} target="_blank" rel="noopener noreferrer nofollow" data-compteur-clic=""
          className="mt-8 inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 font-semibold text-white transition-colors hover:bg-emerald-700">
          {/* TickRace est la plateforme d'inscription, pas le site officiel : on la nomme. */}
          {estLienTickRacePacevo(insc.url) ? t("cta.tickrace")
            : insc.sorte === "inscription" ? t("cta.inscriptionDirecte")
            : insc.sorte === "officiel" ? t("cta.siteOfficiel")
            : insc.sorte === "recherche" ? t("cta.chercher")
            : t("cta.inscription", { site: nomDestination(insc.url) })}
        </a>
      )}
      {classement && (
        <a href={classement.url} target="_blank" rel="noopener noreferrer nofollow"
          className="ml-0 mt-3 inline-flex items-center gap-2 rounded-2xl border border-zinc-200 bg-white px-5 py-3 font-semibold text-zinc-700 transition-colors hover:border-amber-300 hover:bg-amber-50 sm:ml-3">
          {classement.direct
            ? (classement.annee ? t("resultats.direct", { a: classement.annee }) : t("resultats.voir"))
            : t("resultats.chercher")}
        </a>
      )}
      {/* Le tracé publié par l'organisateur (veille des pages officielles, migration 034). */}
      {parcours && (
        <a href={parcours} target="_blank" rel="noopener noreferrer nofollow"
          className="ml-0 mt-3 inline-flex items-center gap-2 rounded-2xl border border-zinc-200 bg-white px-5 py-3 font-semibold text-zinc-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 sm:ml-3">
          {t("parcours")}
        </a>
      )}
      {/* Classements des éditions PASSÉES, chacune vérifiée (lib/races/editionsResultats). */}
      {editions.length > 0 && (
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-500">
          <span>{t("resultats.editions")}</span>
          {editions.map((e) => (
            <a key={e.annee} href={e.url} target="_blank" rel="noopener noreferrer nofollow"
              className="rounded-full border border-zinc-200 bg-white px-3 py-1 font-semibold tabular-nums text-zinc-700 transition-colors hover:border-amber-300 hover:bg-amber-50">
              {e.annee}
            </a>
          ))}
        </p>
      )}
      {/* ⚠️ ON NE SE FAIT PAS PASSER POUR L'ORGANISATEUR — ET ON NE LE FAIT PAS CROIRE
          NON PLUS. Mesuré le 03/09/2026 : 78 % des liens mènent à finishers.com et 21 %
          à jogging-plus.com, deux CALENDRIERS de courses. La page annonçait pourtant
          « le site officiel de l'organisateur » : faux sur la quasi-totalité des
          17 153 fiches. On nomme la destination avant le clic. */}
      {insc?.sorte === "fiche" && c.registration_url && (
        <p className="mt-3 text-xs text-zinc-500">
          {t(estCalendrierTiers(c.registration_url) ? "cta.tiers" : "cta.direct",
            { site: nomDestination(c.registration_url) })}
        </p>
      )}
      {/* Licence Ouverte 2.0 : la réutilisation impose de CITER la source. */}
      {/* CGU DATAtourisme art. 65 : le CRÉATEUR de la fiche et sa DATE de mise à jour (migration 046),
          aussi quand seule la date de la course vient de DATAtourisme. */}
      {(() => {
        const m = mentionDATAtourisme(c as { organization?: string | null; source_createur?: string | null; source_date_maj?: string | null; source_id?: string | null });
        if (!m) return null;
        return <p className="mt-1 text-xs text-zinc-400">{m.createur ? t("source.datatourismeDetail", { c: m.createur, d: m.maj ?? "—" }) : t("source.datatourisme")}</p>;
      })()}
      <p className="mt-1 text-xs text-zinc-400">
        {t("cta.avertissement")}
      </p>

      {aLire.length > 0 && (
        <nav className="mt-12" aria-label={t("lire.titre")}>
          <h2 className="text-lg font-semibold text-zinc-900">{t("lire.titre")}</h2>
          <ul className="mt-3 divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white">
            {aLire.map((a) => (
              <li key={a.slug}>
                <Link href={a.href} className="block px-5 py-3.5 text-sm font-medium text-zinc-700 transition-colors hover:text-emerald-700">
                  {titresBlog[a.cle]?.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <section className="mt-8 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6">
        <h2 className="text-lg font-semibold text-zinc-900">{t("prep.titre")}</h2>
        <p className="mt-1.5 text-sm text-zinc-600">
          {t("prep.texte")}
        </p>
        <Link href="/signup" className="mt-4 inline-flex rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800">
          {t("prep.bouton")}
        </Link>
      </section>
    </main>
  );
}
