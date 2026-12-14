export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Les deux sources sont bornées à 20 s au total : la fonction doit vivre au-delà, sinon Vercel la
// coupe AVANT la réponse 503 et la journalisation (relecture du 09/11/2026).
export const maxDuration = 30;

import { NextRequest, NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { denyIfAnonymous } from "@/lib/api/adminGuard";
import { geometrieVerifiee, refusDefinitif, causes, ErreurSource, echecPassager } from "@/lib/parcours/geometrie";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { estDuCatalogue, distanceDuCatalogue, cleabsDuCatalogue, cleHauteLoireDuCatalogue } from "@/lib/parcours/catalogue";
import { traceMasque } from "@/lib/parcours/hauteLoire";
import { etatsHauteLoire } from "@/lib/parcours/etatHauteLoire";
import { geometrieIgn, ErreurIgn } from "@/lib/parcours/geometrieIgn";
import { tracePartiel } from "@/lib/parcours/trace";
import { MemoireJournal } from "@/lib/parcours/journalTraces";
import { traceStockee } from "@/lib/parcours/tracesStockees";

/**
 * GÉOMÉTRIE GPS RÉELLE D'UN PARCOURS, chargée à la demande depuis OpenStreetMap (ODbL).
 *
 * ⚠️ PLUS D'UNE MINUTE D'ATTENTE (Cyprien, 09/11/2026, capture : « Chargement du tracé… » depuis
 * une minute). On n'interrogeait QUE Overpass, un serveur après l'autre, 30 s chacun ; mesuré ce
 * jour-là : overpass-api.de répondait 502, kumi.systems et private.coffee ne répondaient plus
 * après 70 s. Et la mémoire du serveur se perdait à chaque redémarrage de la fonction.
 *  · DEUX SOURCES EN MÊME TEMPS : l'API officielle d'OpenStreetMap (`/full`, 0,3 s mesurée le
 *    même jour) et Overpass ; la première géométrie valable gagne, chacune bornée à DELAI_MS.
 *  · CACHE PERSISTANT (`unstable_cache`, 30 jours) : un tracé chargé une fois l'est pour tous,
 *    d'une instance à l'autre. La mémoire locale reste la première marche.
 */
const CACHE = new Map<string, [number, number][]>();

// ⚠️ « v2 » (09/11/2026) : les tronçons sont désormais chaînés dans un ordre fixe (identifiant OSM).
// Garder « v1 » aurait servi 30 jours encore les tracés chaînés selon l'ancien ordre. Toute règle qui
// change le tracé rendu change cette version.
// « v3 » (09/11/2026) : un MORCEAU de parcours n'est plus mis en cache — « v2 » en gardait peut-être.
/** Un tracé trop court pour la distance du catalogue : refusé, et jamais mis en cache. */
class TraceIncomplet extends Error {
  readonly partiel = true;
  /** `transitoire` : l'autre source a échoué par une PANNE — le parcours n'est peut-être pas troué. */
  constructor(message: string, readonly echecs: unknown[], readonly transitoire: boolean) { super(message); }
}
const tracePourCache = async (type: "relation" | "way", id: string, distanceKm: number) => {
  const v = await geometrieVerifiee(type, id, distanceKm);
  // Une exception n'est pas gardée par `unstable_cache` : le coureur pourra réessayer.
  if (v.partiel) throw new TraceIncomplet(`tracé incomplet : ${type} ${id}`, v.echecs, v.echecs.some(echecPassager));
  return v.coords;
};
const geometrieEnCache = unstable_cache(tracePourCache, ["parcours-geometrie-v3"], { revalidate: 60 * 60 * 24 * 30 });
/**
 * Un morceau vu récemment : on le redit sans réinterroger OpenStreetMap (service gratuit, quotas
 * stricts) — sans cette mémoire, chaque clic relançait les deux sources. 10 min pour un parcours
 * troué ; 1 min seulement quand l'autre source était en PANNE (le coureur va réessayer).
 */
const PARTIELS = new Map<string, { jusqua: number; transitoire: boolean }>();
const PARTIEL_MS = 10 * 60_000;
const PARTIEL_PASSAGER_MS = 60_000;
/**
 * Plafond des lignes « Tracé incomplet » par instance et par heure : au-delà, UNE ligne de synthèse —
 * si OpenStreetMap se trouait sur des centaines de parcours, /admin ne serait plus lisible.
 */
const INCOMPLETS_MAX_HEURE = 20;
/** Gardes synchrones du journal (voir `MemoireJournal`) : rien ne part en double, même en rafale. */
const MEMOIRE = new MemoireJournal(INCOMPLETS_MAX_HEURE);
/**
 * Deux clics (ou deux coureurs) sur le même parcours au même moment : UNE seule recherche, et UN seul
 * journal — c'est la recherche qui journalise, pas chaque requête qui l'attend (sinon N requêtes
 * simultanées écrivaient N lignes : relecture du 09/11/2026). `verifie` : faux si le catalogue était
 * illisible (tracé non confronté à sa distance, donc gardé nulle part).
 */
const EN_COURS = new Map<string, Promise<{ coords: [number, number][]; verifie: boolean }>>();

/** Nom court et stable d'une cause, pour le message du journal (jamais d'identifiant ni d'extrait de page). */
const nomCause = (c: unknown) => c instanceof ErreurSource
  // Statut 0 = pas de réponse HTTP (délai, réseau, nœud manquant, trop de relations) : on garde le
  // libellé, sans chiffre, pour ne pas confondre « délai » et « tracé troué » sous « api-osm:0 ».
  ? (c.status ? `${c.source}:${c.status}` : `${c.source}:${c.message.replace(/^[^:]*:\s*/, "").replace(/\d+/g, "N").slice(0, 40)}`)
  // Une réponse illisible (page HTML au lieu de JSON) : un libellé FIXE, pas un extrait de la page.
  : c instanceof SyntaxError ? "réponse illisible"
  : (c as Error)?.message?.replace(/\d+/g, "N").slice(0, 40) || "inconnu";

/** Ce que /admin doit savoir d'une recherche ratée. Appelé UNE fois par recherche. */
async function journaliserRecherche(e: unknown, type: "relation" | "way", id: string) {
  const base = { source: "parcours-geometrie", url: "/api/parcours/geometry" };
  if ((e as { partiel?: unknown })?.partiel === true) {
    const p = e as TraceIncomplet;
    // L'autre source en PANNE : peut-être pas un morceau du tout — c'est une panne, dite comme telle
    // plus bas (une ligne par cause et par jour), pas un parcours à retirer du catalogue.
    if (p.transitoire) e = new AggregateError(p.echecs, "autre source en panne");
    else {
      // Un MORCEAU de parcours (OpenStreetMap troué) : une ligne par parcours et par jour (seuls les
      // parcours du catalogue ont une distance), au plus INCOMPLETS_MAX_HEURE par heure et par instance.
      const decision = MEMOIRE.incomplet(`${type}/${id}`, Date.now());
      if (decision === "rien") return;
      if (decision === "synthese") {
        await journaliserEchecUneFois(null, {
          ...base, message: `Tracés incomplets : plus de ${INCOMPLETS_MAX_HEURE} parcours en une heure, les suivants ne sont pas listés`,
          meta: { premierNonListe: { type, id } },
        });
        return;
      }
      await journaliserEchecUneFois(null, {
        ...base, message: `Tracé incomplet sur OpenStreetMap : ${type} ${id}`,
        meta: { type, id, autreSource: [...new Set(p.echecs.flatMap((x) => causes(x)).map(nomCause))] },
      });
      return;
    }
  } else if (refusDefinitif(e)) {
    // Un parcours MORT dans le catalogue : listé dans /admin (une ligne par parcours et par jour) pour
    // pouvoir le retirer — SEULEMENT s'il y est vraiment : un identifiant inventé ne doit pas pouvoir
    // remplir error_logs (relecture du 09/11/2026).
    const auCatalogue = estDuCatalogue(type, id);
    if (auCatalogue) await journaliserEchecUneFois(null, {
      ...base, message: `Parcours supprimé d'OpenStreetMap : ${type} ${id}`, meta: { type, id },
    });
    // Catalogue illisible dans la fonction : on ne peut plus repérer les parcours morts, on le DIT.
    else if (auCatalogue === null && MEMOIRE.uneFois("catalogue illisible (supprimés)", Date.now())) await journaliserEchecUneFois(null, {
      ...base, message: "Catalogue des parcours illisible : parcours supprimés non repérés",
    });
    return;
  }
  // Les deux sources en panne : JOURNALISÉ, une fois par jour et par cause — sinon un blocage durable
  // (adresse bannie, User-Agent refusé) n'arrivait jamais à /admin. La CAUSE dans le message
  // (« api-osm:429 · overpass:403 »), sans identifiant : une panne du matin ne masque plus un
  // blocage de l'après-midi (relecture du 09/11/2026).
  const statuts = causes(e).map((c) => (c as { message?: string })?.message ?? String(c));
  const cause = [...new Set(causes(e).map(nomCause))].sort().join(" · ");
  // Plusieurs parcours en panne au même moment : une seule ligne par cause (garde synchrone).
  if (!MEMOIRE.uneFois(`panne ${cause}`, Date.now())) return;
  await journaliserEchecUneFois(null, {
    ...base, message: `Tracé de parcours indisponible : ${cause}`, meta: { type, id, statuts },
  });
}
/**
 * UN ITINÉRAIRE DE L'IGN (BD TOPO, 27/11/2026) : relu au service WFS de l'IGN, gardé 30 jours.
 * Mêmes règles que pour OSM : un morceau n'est ni montré ni gardé ; un itinéraire retiré de l'IGN
 * est un refus définitif ; une panne se dit comme telle.
 */
const ignPourCache = async (cleabs: string, distanceKm: number) => {
  const { coords } = await geometrieIgn(cleabs);
  if (distanceKm > 0 && tracePartiel(coords, distanceKm)) throw new TraceIncomplet(`tracé IGN incomplet : ${cleabs}`, [], false);
  return coords;
};
const ignEnCache = unstable_cache(ignPourCache, ["parcours-geometrie-ign-v1"], { revalidate: 60 * 60 * 24 * 30 });

async function traceIgn(id: string): Promise<NextResponse> {
  const cleabs = cleabsDuCatalogue(id);
  const base = { source: "parcours-geometrie", url: "/api/parcours/geometry", meta: { id, type: "ign" } };
  if (cleabs === null) {
    // Catalogue illisible : AUCUN parcours IGN ne s'ouvre. On le dit (relecture du 28/11/2026).
    if (MEMOIRE.uneFois("catalogue illisible (ign)", Date.now())) await journaliserEchecUneFois(null, { ...base, message: "Catalogue des parcours illisible : tracés IGN indisponibles" });
    return NextResponse.json({ error: "Géométrie indisponible pour le moment." }, { status: 503, headers: { "Retry-After": "60" } });
  }
  if (!cleabs) return NextResponse.json({ error: "Parcours inconnu." }, { status: 404 });
  // Un tracé IGN incomplet, déjà vu : pas de nouvelle requête au WFS à chaque clic.
  const vu = PARTIELS.get(`ign/${id}`);
  if (vu && Date.now() < vu.jusqua) return NextResponse.json({ error: "Tracé incomplet.", partiel: true, transitoire: false }, { status: 422 });
  try {
    const coords = await ignEnCache(cleabs, distanceDuCatalogue("ign", id) ?? 0);
    return NextResponse.json({ coordinates: coords }, { headers: { "Cache-Control": "private, max-age=86400" } });
  } catch (e) {
    if ((e as { partiel?: unknown })?.partiel === true) {
      if (PARTIELS.size > 2000) PARTIELS.clear();
      PARTIELS.set(`ign/${id}`, { jusqua: Date.now() + PARTIEL_MS, transitoire: false });
      if (MEMOIRE.uneFois(`ign incomplet ${id}`, Date.now())) await journaliserEchecUneFois(null, { ...base, message: `Tracé IGN incomplet : ${cleabs}` });
      return NextResponse.json({ error: "Tracé incomplet.", partiel: true, transitoire: false }, { status: 422 });
    }
    if (e instanceof ErreurIgn && e.status === 404) {
      // Retiré de la BD TOPO (ou réponse vide du service) : Cyprien doit le savoir pour retirer le
      // parcours du catalogue — une fois par parcours (relecture du 28/11/2026).
      if (MEMOIRE.uneFois(`ign absent ${id}`, Date.now())) await journaliserEchecUneFois(null, { ...base, message: `Tracé IGN absent de la BD TOPO : ${cleabs} (parcours à retirer du catalogue ?)` });
      return NextResponse.json({ error: "Ce parcours n'a plus de tracé à l'IGN.", definitif: true }, { status: 404 });
    }
    const statut = e instanceof ErreurIgn ? e.status : null;
    // Passager (5xx, 429, réseau) : « réessaie ». Un refus du service (4xx) : réessayer ne peut pas
    // réussir, on ne le promet pas — et le journal dit lequel des deux.
    const passager = estErreurTransitoire({ message: (e as Error)?.message ?? String(e) }, statut) || statut === null;
    if (MEMOIRE.uneFois(`panne ign ${statut ?? "réseau"}`, Date.now())) {
      await journaliserEchecUneFois(null, { ...base, message: passager ? `Tracé IGN indisponible : ${statut ? `ign:${statut}` : "réseau"}` : `Tracé IGN refusé par le service WFS (ign:${statut}) : requête à revoir, pas une panne` });
    }
    return passager
      ? NextResponse.json({ error: "Géométrie indisponible pour le moment." }, { status: 503, headers: { "Retry-After": "60" } })
      : NextResponse.json({ error: "Tracé indisponible.", definitif: false }, { status: 502 });
  }
}

/**
 * Le tracé gardé d'un parcours du catalogue : `coords`, ou rien (pas de tracé gardé pour ce
 * parcours), ou `panne` (tranche illisible ou absente — journalisé ; la route ne doit PAS le dire
 * « définitif », relecture du 28/11/2026).
 */
async function traceGardee(type: string, id: string): Promise<{ coords?: [number, number][]; panne?: true }> {
  if (estDuCatalogue(type, id) !== true) return {};
  try {
    return { coords: traceStockee(Number(id)) ?? undefined };
  } catch (e) {
    if (MEMOIRE.uneFois("tranche de tracés illisible", Date.now())) await journaliserEchecUneFois(null, { source: "parcours-geometrie", url: "/api/parcours/geometry", message: `Tracés gardés illisibles : ${(e as Error)?.name ?? "erreur"}`, meta: { id } });
    return { panne: true };
  }
}

export async function GET(req: NextRequest) {
  // Interroge Overpass, un service communautaire GRATUIT aux quotas stricts. Laisser la
  // route ouverte aux requêtes anonymes, c'est risquer de faire bannir l'adresse IP de
  // l'application pour tout le monde.
  const denied = await denyIfAnonymous();
  if (denied) return NextResponse.json({ error: denied }, { status: 401 });
  const id = req.nextUrl.searchParams.get("id");
  if (!id || !/^\d+$/.test(id)) return NextResponse.json({ error: "id invalide" }, { status: 400 });
  const typeParam = req.nextUrl.searchParams.get("type");
  // 1. LE TRACÉ GARDÉ PAR PACEVO (28/11/2026) : aucun appel réseau, ni chez OSM ni à l'IGN. Seulement
  //    pour un parcours DU CATALOGUE, sous son type (un chemin n° X n'est pas la relation n° X).
  const typeCatalogue = typeParam === "ign" || typeParam === "ouvert" || typeParam === "metropole" || typeParam === "way" ? typeParam : "relation";
  // Une source sans service à relire (source ouverte, Métropole de Rouen) : jamais d'appel à Overpass
  // pour un identifiant qui n'est pas d'OpenStreetMap.
  const sansSource = typeCatalogue === "ouvert" || typeCatalogue === "metropole";
  // Haute-Loire (accord du Département du 07/12/2026) : un itinéraire que la relecture hebdomadaire a masqué
  // (impraticable, retiré, dépublié, republié) ne se télécharge plus, même par son identifiant. Définitif tant
  // que le Département ne le republie pas.
  const cleHL = typeCatalogue === "ouvert" ? cleHauteLoireDuCatalogue(id) : undefined;
  if (cleHL && traceMasque(cleHL, await etatsHauteLoire())) {
    return NextResponse.json({ error: "Ce parcours n'est plus proposé par le Département de la Haute-Loire.", definitif: true }, { status: 404 });
  }
  const gardee = await traceGardee(typeCatalogue, id);
  if (gardee.coords) return NextResponse.json({ coordinates: gardee.coords }, { headers: { "Cache-Control": "private, max-age=86400" } });
  // Une source ouverte n'a pas de service à relire. Tranche en PANNE : « réessaie » (503) ;
  // tranche lue mais sans ce parcours : définitif (404), et on le dit.
  if (sansSource && gardee.panne) return NextResponse.json({ error: "Géométrie indisponible pour le moment." }, { status: 503, headers: { "Retry-After": "60" } });
  if (sansSource) {
    if (MEMOIRE.uneFois(`ouvert sans tracé ${id}`, Date.now())) await journaliserEchecUneFois(null, { source: "parcours-geometrie", url: "/api/parcours/geometry", message: `Parcours de source ouverte sans tracé gardé : ${id}`, meta: { id } });
    return NextResponse.json({ error: "Tracé indisponible pour ce parcours.", definitif: true }, { status: 404 });
  }
  if (typeParam === "ign") return traceIgn(id);
  const type = typeParam === "way" ? "way" : "relation";

  const key = `${type}/${id}`;
  // Le navigateur garde aussi le tracé : il ne change pour ainsi dire jamais.
  const garde = { "Cache-Control": "private, max-age=86400" };
  const cached = CACHE.get(key);
  if (cached) return NextResponse.json({ coordinates: cached, cached: true }, { headers: garde });

  const vuPartiel = PARTIELS.get(key);
  if (vuPartiel && Date.now() < vuPartiel.jusqua) return NextResponse.json({ error: "Tracé incomplet sur OpenStreetMap.", partiel: true, transitoire: vuPartiel.transitoire }, { status: 422 });

  let enCours = EN_COURS.get(key);
  if (!enCours) {
    const distance = distanceDuCatalogue(type, id);
    // Catalogue illisible : le tracé ne peut plus être confronté à sa distance. On ne le garde NULLE
    // PART (ni cache persistant, ni mémoire, ni navigateur) et on le DIT dans /admin.
    const signaler = distance === null && MEMOIRE.uneFois("catalogue illisible (tracés)", Date.now());
    enCours = (async () => {
      if (signaler) await journaliserEchecUneFois(null, {
        source: "parcours-geometrie", url: "/api/parcours/geometry",
        message: "Catalogue des parcours illisible : tracés non vérifiés, cache coupé",
      });
      try {
        const coords = await (distance === null ? tracePourCache(type, id, 0) : geometrieEnCache(type, id, distance));
        return { coords, verifie: distance !== null };
      } catch (e) {
        if ((e as { partiel?: unknown })?.partiel === true) {
          // Purge des entrées expirées ; tout vider d'un coup relançait toutes les recherches.
          if (PARTIELS.size > 2000) for (const [k, v] of PARTIELS) if (Date.now() >= v.jusqua) PARTIELS.delete(k);
          if (PARTIELS.size > 2000) PARTIELS.clear();
          const transitoire = (e as TraceIncomplet).transitoire === true;
          PARTIELS.set(key, { jusqua: Date.now() + (transitoire ? PARTIEL_PASSAGER_MS : PARTIEL_MS), transitoire });
        }
        await journaliserRecherche(e, type, id);
        throw e;
      }
    })();
    EN_COURS.set(key, enCours);
    enCours.finally(() => EN_COURS.delete(key)).catch(() => {});
  }

  try {
    const { coords, verifie } = await enCours;
    // Non vérifié (catalogue illisible) : peut-être un morceau — gardé nulle part, réessayable.
    if (!verifie) return NextResponse.json({ coordinates: coords }, { headers: { "Cache-Control": "no-store" } });
    if (CACHE.size > 2000) CACHE.clear();
    CACHE.set(key, coords);
    return NextResponse.json({ coordinates: coords }, { headers: garde });
  } catch (e) {
    // Le journal est déjà écrit par la recherche : ici, seulement la réponse.
    // Un MORCEAU de parcours (OpenStreetMap incomplet) : ni montré, ni gardé 30 jours.
    if ((e as { partiel?: unknown })?.partiel === true) {
      // `transitoire` : l'autre source était en panne — le navigateur dit « réessaie », pas « troué ».
      return NextResponse.json({ error: "Tracé incomplet sur OpenStreetMap.", partiel: true, transitoire: (e as TraceIncomplet).transitoire === true }, { status: 422 });
    }
    // La relation n'existe plus sur OpenStreetMap : un refus DÉFINITIF, pas « réessaie plus tard ».
    if (refusDefinitif(e)) {
      return NextResponse.json({ error: "Ce parcours n'a plus de tracé sur OpenStreetMap.", definitif: true }, { status: 404 });
    }
    // Les deux sources en panne : on le DIT, sans rien inventer.
    return NextResponse.json({ error: "Géométrie indisponible pour le moment." }, { status: 503, headers: { "Retry-After": "60" } });
  }
}
