// ─────────────────────────────────────────────────────────────────────────────
//  UNE CARTE DU FIL D'ACTIVITÉS.
//
//  07/12/2026, « façon Strava, en mieux » (vidéo de Cyprien) : en tête l'athlète, la date,
//  la montre et la commune de départ ; puis le titre et la description qu'il a écrits, les
//  chiffres en grand, et un BANDEAU qu'on fait défiler : la carte, puis ses photos.
//
//  Disposition reprise de Strava, capture à l'appui : la date, le titre, la rangée de
//  chiffres, PUIS la carte en pleine largeur. La première version mettait une vignette
//  de 176 px à gauche — trop petite pour reconnaître quoi que ce soit, et ce n'était
//  pas la disposition demandée.
//
//  La carte est composée de ses quelques tuiles (voir `lib/activities/tuiles`), pas
//  d'une image statique : l'API « cartes statiques » de MapTiler répond 403 sur la clé
//  du projet, alors que les tuiles répondent 200.
//
//  Ce qui fait la différence entre « un trait » et « une carte » :
//   • le tracé est DOUBLÉ — liseré blanc dessous, couleur au-dessus — sans quoi il
//     disparaît sur les zones claires ;
//   • la carte va bord à bord sous les chiffres, en tuiles nettes (@2x) ;
//   • départ et arrivée sont marqués : un aller-retour se lit enfin comme tel.
// ─────────────────────────────────────────────────────────────────────────────
import Link from "next/link";
import type { ReactNode } from "react";
import {
  MapPin, Footprints, Bike, Waves, Sailboat, Snowflake, Mountain,
  Dumbbell, HeartPulse, Flower2, Dribbble, Activity, Watch,
} from "lucide-react";
import type { Sport } from "@/lib/intervals/sport";
import type { PlanCarte } from "@/lib/activities/tuiles";
import { Bandeau } from "./Bandeau";

/** Icône par sport. La liste des sports vient de `lib/intervals/sport` — on ne
 *  redéclare pas une seconde nomenclature à côté de celle qui fait autorité, et un
 *  sport inconnu retombe sur une icône neutre plutôt que sur une chaussure. */
const ICONE_SPORT: Record<Sport, typeof Footprints> = {
  run: Footprints, bike: Bike, swim: Waves, row: Sailboat, ski: Snowflake,
  hike: Mountain, walk: Footprints, strength: Dumbbell, cardio: HeartPulse,
  mobility: Flower2, ballsport: Dribbble, other: Activity,
};

export type Auteur = { id: string; nom: string; avatar: string | null };

export type LigneFil = {
  /** La page de la séance (`/dashboard/activites?seance=<id>`). */
  href: string;
  titre: string;
  dateLisible: string;
  sport: Sport;
  /** Nom du sport dans la langue de l'athlète — sert de libellé accessible à l'icône. */
  sportLisible: string;
  /** Plan de la carte + URL déjà construites : le composant ne connaît aucune clé. */
  carte: { plan: PlanCarte; urls: string[] } | null;
  chiffres: { label: string; valeur: string }[];
  /** L'athlète, en tête de carte : soi-même compris, comme sur Strava. */
  auteur: Auteur;
  /** Ce que l'athlète a écrit sous sa séance. Absent : rien (jamais un texte inventé). */
  description?: string | null;
  /** La montre, telle qu'intervals.icu la nomme. Inconnue : rien. */
  appareil?: string | null;
  /** « Lambersart, France », déjà mise en forme ; inconnue ou masquée : rien. */
  lieu?: string | null;
  photos?: { id: string; url: string; statut?: "attente" | "refusee" }[];
  /** La carte, les photos ou le texte n'ont pas pu être lus : on le dit, jamais « rien ». */
  panne?: boolean;
};

const initiales = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

export function Avatar({ a, taille = 44 }: { a: Auteur; taille?: number }) {
  const s = { width: taille, height: taille };
  // eslint-disable-next-line @next/next/no-img-element
  if (a.avatar) return <img src={a.avatar} alt="" style={s} className="shrink-0 rounded-full object-cover ring-1 ring-zinc-200" />;
  return (
    <span style={s} className="flex shrink-0 items-center justify-center rounded-full bg-emerald-700 text-sm font-semibold text-white">
      {initiales(a.nom)}
    </span>
  );
}

/** En tête : qui, quand, avec quelle montre, d'où. Commun au fil et à la page d'une séance. */
export function EnTeteSeance({ ligne }: { ligne: LigneFil }) {
  return (
    <div className="flex items-start gap-3">
      {/* Le même lien que le nom, juste dessous : hors du clavier et du lecteur d'écran. */}
      <Link href={`/dashboard/athletes/${ligne.auteur.id}`} className="shrink-0" aria-hidden="true" tabIndex={-1}><Avatar a={ligne.auteur} /></Link>
      <div className="min-w-0 flex-1">
        <Link href={`/dashboard/athletes/${ligne.auteur.id}`} className="block truncate text-[15px] font-semibold text-zinc-900 hover:underline">
          {ligne.auteur.nom}
        </Link>
        <p className="flex min-w-0 flex-wrap items-center gap-x-2.5 text-xs text-zinc-500">
          <span className="first-letter:uppercase">{ligne.dateLisible}</span>
          {ligne.appareil && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <Watch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{ligne.appareil}</span>
            </span>
          )}
        </p>
        {ligne.lieu && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-zinc-500">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{ligne.lieu}</span>
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Les chiffres en grand, séparés d'un filet, comme sur la montre. Jamais coupés : à 375 px,
 * quatre valeurs en grand ne tiennent pas sur une ligne (« 5:12 /km » demande ~80 px), elles
 * passent alors en deux rangées de deux ; trois tiennent sur une ligne. Classes ÉCRITES EN
 * ENTIER : Tailwind lit le source, une classe assemblée à l'exécution n'existerait pas.
 */
export function Chiffres({ chiffres, grand = false }: { chiffres: LigneFil["chiffres"]; grand?: boolean }) {
  const quatre = chiffres.length >= 4;
  return (
    <dl className={quatre
      ? "grid grid-cols-2 gap-y-3 sm:grid-cols-4 sm:gap-y-0 sm:divide-x sm:divide-zinc-200"
      : chiffres.length === 2 ? "grid grid-cols-2 divide-x divide-zinc-200" : "grid grid-cols-3 divide-x divide-zinc-200"}>
      {chiffres.map((c) => (
        <div key={c.label} className={quatre ? "min-w-0 pr-3 sm:px-3 sm:first:pl-0" : "min-w-0 px-3 first:pl-0"}>
          <dt className="text-xs text-zinc-500 first-letter:uppercase">{c.label}</dt>
          <dd className={`mt-0.5 whitespace-nowrap font-semibold leading-tight tracking-tight text-zinc-900 tabular-nums ${grand ? "text-2xl" : "text-xl"}`}>{c.valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

function Carte({ plan, urls }: { plan: PlanCarte; urls: string[] }) {
  // TOUT est dans un SVG, tuiles comprises (`<image>`), et pas dans des <img> posés en
  // absolu. La raison n'est pas esthétique : un SVG a un `viewBox`, donc il se met À
  // L'ÉCHELLE de la place disponible. La version précédente rendait la carte à une
  // largeur fixe et centrait le parcours dans une bande étroite pour qu'un téléphone ne
  // le coupe pas — le prix étant qu'il n'occupait plus que la moitié du cadre sur un
  // écran large. Ici le parcours remplit le cadre partout, et la carte suit.
  //
  // ⚠️ CE QUE ÇA COÛTE, dit franchement : `loading="lazy"` n'existe pas sur `<image>`
  // (React le refuse, et il n'est pas standard), donc les tuiles ne sont plus chargées
  // au défilement. Mesuré sur 15 sorties réelles : 52 tuiles demandées mais seulement
  // 22 URL distinctes — l'athlète court au même endroit — soit ~1,1 Mo, mis en cache
  // ensuite. C'est le prix d'une carte qui remplit son cadre sur tous les écrans ;
  // c'est la pagination (PAR_PAGE) qui borne la facture, pas le différé.
  const { depart, arrivee } = plan;
  // Départ et arrivée confondus (une boucle, un aller-retour) : un seul repère, sinon
  // le second masque le premier et on croit voir une erreur.
  const memePoint = Math.hypot(depart.x - arrivee.x, depart.y - arrivee.y) < 12;
  return (
    <svg viewBox={`0 0 ${plan.largeur} ${plan.hauteur}`}
      className="block h-full w-full bg-zinc-100"
      preserveAspectRatio="xMidYMid slice" role="presentation">
      {plan.tuiles.map((t, i) => (
        <image key={`${t.z}/${t.x}/${t.y}`} href={urls[i]} x={t.gauche} y={t.haut}
          width={plan.tailleTuile} height={plan.tailleTuile} preserveAspectRatio="none" />
      ))}
      {/* Le tracé est DOUBLÉ : sans le liseré blanc il disparaît sur les zones claires. */}
      <path d={plan.chemin} fill="none" stroke="#ffffff" strokeWidth={10} strokeOpacity={0.95}
        strokeLinecap="round" strokeLinejoin="round" />
      <path d={plan.chemin} fill="none" stroke="#059669" strokeWidth={5}
        strokeLinecap="round" strokeLinejoin="round" />
      {/* Repères comme sur Strava : arrivée en sombre, départ en vert, posé par-dessus. */}
      {!memePoint && <circle cx={arrivee.x} cy={arrivee.y} r={7} fill="#18181b" stroke="#ffffff" strokeWidth={3} />}
      <circle cx={depart.x} cy={depart.y} r={7} fill="#10b981" stroke="#ffffff" strokeWidth={3} />
    </svg>
  );
}

/** Les diapos du bandeau : la carte (si elle existe et n'est pas masquée), puis les photos. */
export function diaposDe(ligne: LigneFil, textes: { carte: string; photoN: string }, lien: string | null): { diapos: ReactNode[]; libelles: string[] } {
  const photos = ligne.photos ?? [];
  const habiller = (n: ReactNode, k: string) => lien
    ? <Link key={k} href={lien} className="block h-full w-full" tabIndex={-1}>{n}</Link>
    : <div key={k} className="h-full w-full">{n}</div>;
  const diapos: ReactNode[] = [];
  const libelles: string[] = [];
  if (ligne.carte) {
    diapos.push(habiller(<Carte plan={ligne.carte.plan} urls={ligne.carte.urls} />, "carte"));
    libelles.push(textes.carte);
  }
  photos.forEach((p, k) => {
    // eslint-disable-next-line @next/next/no-img-element
    diapos.push(habiller(<img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover" />, p.id));
    libelles.push(textes.photoN.replace("{n}", String(k + 1)).replace("{t}", String(photos.length)));
  });
  return { diapos, libelles };
}

/**
 * Une séance du fil. `pied` : la barre aimer, commenter, partager, posée HORS des liens (un
 * bouton dans un lien ouvrirait la séance à chaque like).
 */
export { ICONE_SPORT };

export function FeedCard({ ligne, sansTrace, pied, textes }: {
  ligne: LigneFil; sansTrace: string; pied?: ReactNode; textes: { carte: string; photoN: string; panne: string };
}) {
  const I = ICONE_SPORT[ligne.sport] ?? Activity;
  const { diapos, libelles } = diaposDe(ligne, textes, ligne.href);
  return (
    <article className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
      <div className="px-4 pt-4 sm:px-5">
        <EnTeteSeance ligne={ligne} />
      </div>
      <Link href={ligne.href} className="group block px-4 pb-4 pt-3 sm:px-5">
        <h2 className="flex items-start gap-2 text-xl font-bold leading-snug tracking-tight text-zinc-900 group-hover:text-emerald-700">
          {/* Toutes les sorties de la montre s'appellent « Rouen Course à pied » : l'icône
              du sport les distingue d'un coup d'œil. */}
          <I className="mt-1 h-5 w-5 shrink-0 text-emerald-600" strokeWidth={2.2} aria-hidden="true" />
          <span className="sr-only">{ligne.sportLisible} : </span>
          <span className="min-w-0 line-clamp-2 break-words">{ligne.titre}</span>
        </h2>
        {ligne.description && (
          <p className="mt-1.5 line-clamp-3 whitespace-pre-line break-words text-[15px] leading-relaxed text-zinc-700">{ligne.description}</p>
        )}
        <div className="mt-4"><Chiffres chiffres={ligne.chiffres} /></div>
      </Link>

      {ligne.panne && (
        <p className="border-t border-amber-100 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 sm:px-5">{textes.panne}</p>
      )}
      {diapos.length ? <Bandeau diapos={diapos} libelles={libelles} /> : sansTrace && !ligne.panne ? (
        // Sans tracé ni photo, une simple ligne : un grand cadre vide ferait croire à une
        // carte qui n'a pas chargé.
        <div className="flex items-center justify-center gap-1.5 border-t border-zinc-100 bg-zinc-50 py-3 text-xs font-medium text-zinc-500">
          <MapPin className="h-4 w-4" aria-hidden="true" />
          {sansTrace}
        </div>
      ) : null}
      {pied}
    </article>
  );
}
