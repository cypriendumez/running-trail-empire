/**
 * L'IDENTITÉ DE PACEVOBOT, ET LES SITES QUI ONT REFUSÉ D'ÊTRE LUS (01/10/2026).
 *
 * Cyprien : « je vais vendre mon application, reste dans la légalité ». Tous les robots de
 * Pacevo — veille des pages officielles, éditions passées, contrôle des liens, collecte du
 * comparateur — partagent :
 *   - UNE identité déclarée, qui renvoie à une page publique (`/robot`) disant ce qu'ils
 *     lisent et comment s'y opposer. Quatre anciens scripts du comparateur se présentaient
 *     comme un navigateur Chrome : une pratique qu'un audit de reprise relèverait ;
 *   - le respect de robots.txt, par l'agent `PacevoBot` ou `*` (`robotsAutorise`) ;
 *   - une liste d'OPPOSITION : un site qui demande à ne plus être lu y est ajouté, et plus
 *     aucun robot ne s'en approche.
 */
import { domaineDe } from "./destination";

export const PAGE_ROBOT = "https://pacevo.fr/robot";
export const UA_PACEVOBOT = `Mozilla/5.0 (compatible; PacevoBot/1.0; +${PAGE_ROBOT})`;

/**
 * Sites qui ont demandé à ne plus être lus — par DOMAINE (« exemple.fr » couvre
 * « www.exemple.fr » et « inscriptions.exemple.fr »). Ajouter une ligne, avec la date de la
 * demande en commentaire, suffit : la prochaine exécution les ignore.
 */
export const SITES_EXCLUS: readonly string[] = [
  // finishers.com : ses CGU (MAJ 09/02/2024) interdisent l'extraction automatisée ; mis en
  // pause le 02/10/2026, puis RETIRÉ de cette liste le 03/10/2026 sur décision de Cyprien,
  // informé : la mise à jour reprend jusqu'au lancement, et la demande d'accord écrit part
  // au lancement (messages rédigés). Remettre « "finishers.com", » ici arrête tout.
  // 29/11/2026 — REMIS ICI : les CGU de finishers ont changé le 27/10/2026 (art. 13.2 droit
  // du producteur sur le calendrier, 13.3 opposition à la fouille de données, 13.4 « sauf
  // accord écrit préalable », robots et constitution d'un calendrier interdits). La décision
  // du 03/10 portait sur la version du 09/02/2024 ; verdict @Trésorier du 29/11 : REFUSÉ.
  // La collecte du mardi s'arrête sans requête. On ne relance qu'avec un accord ÉCRIT.
  "finishers.com",
  // 02/10/2026 — jogging-plus.com oppose un défi anti-robot à toute requête automatique
  // depuis juin 2026 : un refus technique explicite. Rien ne le contourne ; on ne réessaie
  // plus jusqu'à un accord.
  "jogging-plus.com",
  // 29/11/2026 — running.life a repris jogging-plus.com : aucune licence écrite.
  "running.life",
  // 30/11/2026 — le-sportif.com : ses conditions refusent la reprise de ses données
  // (registre `ops/courses/SOURCES.md`, section 3). La tâche `races-types` le lisait
  // encore deux fois par jour pour corriger des types et AJOUTER des formats : elle
  // s'arrête désormais sans requête. Décision de Cyprien : seules les sources légales.
  "le-sportif.com",
  // 14/12/2026 — tickrace.com : leur accord écrit (lib/races/tickrace) n'autorise la lecture QUE de
  // la liste llms-full.txt, lue par `lireListeTickRace` sans passer par cette porte. Aucun autre robot
  // de Pacevo (veille, contrôle des liens, sites officiels) n'ouvre une page de course chez eux.
  "tickrace.com",
];

/** Ce site a-t-il refusé d'être lu ? Une adresse illisible est traitée comme exclue (prudence). */
export function siteExclu(url: unknown, liste: readonly string[] = SITES_EXCLUS): boolean {
  const d = domaineDe(url);
  if (!d) return true;
  return liste.some((x) => domaineDe(`https://${x.replace(/^https?:\/\//, "")}`) === d);
}
