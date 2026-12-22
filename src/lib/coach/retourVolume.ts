// ─────────────────────────────────────────────────────────────────────────────
//  REVENIR À SON VOLUME D'AVANT, après une douleur de plusieurs semaines ou un long arrêt.
//
//  ⚠️ CONSTAT (simulations du 22/12/2026, coureur à 56 km par semaine, plan suivi à la lettre) :
//   · six semaines de douleur : le plan pose déjà MOINS que ce qu'il vise, et la semaine suivante se calait
//     sur cette semaine réduite. 41, 34, 30, 30, 24, 24 km, puis 34 km pendant deux mois une fois guéri ;
//   · 35 jours d'arrêt : l'échelle de Daniels permet 50 puis 75 % du volume d'avant, mais le coach visait 10 %
//     de plus que la médiane des petites semaines de reprise. 20 km encore, quatorze semaines plus tard.
//
//  LA RÈGLE : le repère redevient le volume d'AVANT l'épisode, tant que les huit semaines qui servent
//  d'habitude contiennent encore des semaines réduites (`RETOUR_JOURS`). Il n'est jamais dépassé, et la montée reste bornée par
//  ce qui vient d'être couru : 1,25 fois la plus grosse des deux dernières semaines. Ce 1,25 est un choix de
//  prudence de Pacevo, pas une valeur publiée.
//  ⚠️ APRÈS PLUS DE HUIT SEMAINES D'ARRÊT, 1,1 SEULEMENT : les parts de Daniels sont des plafonds, pas des cibles. Un
//  coureur qui reprend doucement (24 km quand 30 sont permis) ne doit pas y être poussé d'une semaine à l'autre.
// ─────────────────────────────────────────────────────────────────────────────
import { decaleJour } from "@/lib/streak/compute";
import { etatDe, PEREMPTION_JOURS, type Douleur } from "@/lib/health/douleurs";
import { AUCUNE_DOULEUR, douleursDeclarees } from "@/lib/coach/painZonesI18n";
import type { RessentiDouleur } from "@/lib/health/douleursSeance";

/** Hausse au plus, d'une semaine à l'autre, pendant le retour. */
export const HAUSSE_RETOUR = 1.25;
/** La même, après plus de 56 jours d'arrêt. */
export const HAUSSE_RETOUR_TRES_LONG = 1.1;
/**
 * Douze semaines : la remontée en prend quatre à cinq, et ses semaines réduites restent ensuite huit semaines dans la
 * médiane. À huit semaines en tout, 40 km en quatre sorties revenaient à 43 puis retombaient à 30 (22/12/2026).
 */
export const RETOUR_JOURS = 84;
/**
 * Avec une douleur, le plan pose moins que ce qu'il vise : il faut viser plus que la semaine courue pour la TENIR. Mesuré
 * le 22/12/2026 en rejouant le plan de 2 à 7 sorties : jusqu'à cinq sorties, il pose de 53 à 70 % de sa cible ; à partir de
 * six, 80 %. On part de la plus PETITE des deux dernières semaines, sinon le volume remonte cran par cran. (Une marge
 * unique de 1,67 sur la dernière semaine proposait 41 km à un coureur descendu de lui-même à 30 parce qu'il a mal.)
 */
export const margeTenueDouleur = (sorties: number) => (sorties >= 6 ? 1.25 : 1.6);
/** Une gêne signalée puis levée en moins d'une semaine n'a rien réduit : elle n'ouvre pas de période de retour. */
export const EPISODE_MIN_JOURS = 7;
/** Au-delà de 5/10, on ne tient plus : le volume continue de baisser. Choix de prudence de Pacevo, pas une valeur publiée. */
export const DOULEUR_TENUE_MAX = 5;
/** Avant une semaine de douleur, le plan n'a encore rien réduit : il n'y a rien à tenir. */
export const DOULEUR_TENUE_APRES_JOURS = 7;
/** Deux déclarations séparées d'une semaine au plus au-delà de leur durée font un seul épisode. */
const ECART_EPISODE_JOURS = 7;

/**
 * LES ZONES OÙ L'OS PEUT ÊTRE EN CAUSE : tibia, pied, talon, cheville, hanche (22/12/2026, avis du directeur scientifique).
 * On n'y TIENT jamais le volume malgré la douleur, avec ou sans niveau : après une lésion osseuse, les reprises publiées
 * demandent de courir sans douleur (George 2024), et l'essai sur la périostite n'avance pas à partir de 4 sur 10
 * (PMC3352296). Pour la cheville et la hanche, c'est un choix de prudence de Pacevo. Lu sur le LIBELLÉ, dans les cinq
 * langues : la clé enregistrée ne suffit pas, `dos:shinL` est le MOLLET et `dos:ankleL` le tendon d'Achille.
 */
const ZONE_OSSEUSE = /(^|[^\p{L}])(tibia|périoste|shin|schienbein|espinilla|canela|pied|foot|fuß|pie|pé|talon|heel|ferse|talón|calcanhar|cheville|ankle|knöchel|tobillo|tornozelo|hanche|hip|hüfte|cadera|anca)(?=$|[^\p{L}])/iu;
export const zoneSansTenue = (douleur: string) => ZONE_OSSEUSE.test(douleur);

const DATE = /^\d{4}-\d{2}-\d{2}/;
const jourDe = (v: unknown) => (DATE.test(String(v ?? "")) ? String(v).slice(0, 10) : null);

export type EpisodeDouleur = { debut: string; fin: string };

/**
 * Le dernier épisode de douleur : du premier jour déclaré au jour où la dernière cesse de compter (« c'est passé »,
 * « Aucune douleur », ou quatorze jours), ou `null`. Des déclarations qui se suivent ne font qu'un épisode.
 * @param dureeMinJours ignore les épisodes plus courts : une gêne d'un jour ne doit pas masquer la longue douleur d'avant elle
 */
export function dernierEpisodeDouleur(declarees: readonly Douleur[], ressentis: readonly RessentiDouleur[], aujourdhui: string, dureeMinJours = 0): EpisodeDouleur | null {
  const sansDouleur = ressentis.filter((r) => Array.isArray(r?.pain) && r.pain.includes(AUCUNE_DOULEUR)).map((r) => jourDe(r.date)).filter((d): d is string => d != null).sort();
  const periodes: EpisodeDouleur[] = [];
  const ajouter = (debut: string | null, fin: string | null) => { if (debut && debut <= aujourdhui) periodes.push({ debut, fin: fin && fin > debut ? fin : debut }); };
  for (const d of declarees) {
    const debut = jourDe(d?.date);
    if (!debut) continue;
    const expire = decaleJour(debut, PEREMPTION_JOURS), passee = etatDe(d) === "resolu" ? jourDe(d.majA) ?? debut : null;
    ajouter(debut, passee && passee < expire ? passee : expire);
  }
  for (const r of ressentis) {
    const debut = jourDe(r?.date);
    if (!debut) continue;
    const passees = Array.isArray(r.painPasse) ? r.painPasse.map(String) : [];
    if (!douleursDeclarees(r.pain).some((z) => !passees.includes(z))) { if (douleursDeclarees(r.pain).length) ajouter(debut, debut); continue; }
    const expire = decaleJour(debut, PEREMPTION_JOURS), levee = sansDouleur.find((d) => d > debut);
    ajouter(debut, levee && levee < expire ? levee : expire);
  }
  periodes.sort((a, b) => b.fin.localeCompare(a.fin));
  for (const derniere of periodes) {
    const episode = { ...derniere };
    // Jusqu'à ce que plus rien ne s'y rattache : une période longue peut commencer avant une plus récente.
    for (let change = true; change;) {
      change = false;
      for (const q of periodes) if (q.debut < episode.debut && q.fin >= decaleJour(episode.debut, -ECART_EPISODE_JOURS)) { episode.debut = q.debut; change = true; }
    }
    if (episode.fin >= decaleJour(episode.debut, dureeMinJours)) return episode;
  }
  return null;
}

/**
 * Le volume visé au titre du retour, en km, ou 0 quand rien n'est à relever. Il ne dépasse JAMAIS le volume d'avant.
 * @param avantKm       volume habituel d'avant l'épisode (0 = inconnu : rien n'est relevé)
 * @param part          part permise du volume d'avant (échelle de Daniels après un arrêt, 1 sinon)
 * @param semaineKm     les sept derniers jours pleins
 * @param semaineAvantKm les sept jours d'avant
 * @param hausse        hausse permise d'une semaine à l'autre (`HAUSSE_RETOUR` par défaut)
 * @param sorties       sorties par semaine, pour tenir le volume malgré la douleur
 * @param douleurActive avec une douleur encore active, on TIENT le volume, on ne remonte pas
 */
export function volumeDeRetour(e: { avantKm: number; part?: number; semaineKm: number; semaineAvantKm: number; douleurActive?: boolean; sorties?: number; hausse?: number }): number {
  if (!(e.avantKm > 0)) return 0;
  const permis = e.avantKm * (e.part ?? 1);
  return e.douleurActive
    ? Math.min(permis, Math.min(e.semaineKm, e.semaineAvantKm) * margeTenueDouleur(e.sorties ?? 7))
    : Math.min(permis, Math.max(e.semaineKm, e.semaineAvantKm) * (e.hausse ?? HAUSSE_RETOUR));
}
