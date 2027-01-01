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
  // 29/12/2026 — demande de l’éditeur de Le-Sportif.com, et reprise de TOUS les refus du registre
  // `ops/courses/SOURCES.md`. Un refus s'écrit ICI, sinon les robots ne le connaissent pas.
  // Un LIEN vers ces sites reste permis (c'est là qu'on s'inscrit), sauf Le-Sportif ; c'est la
  // lecture qui est interdite.
  "lesportif.com", "le-sportif.app",
  // 30/12/2026 — sites de chaussures lus sans accord écrit pour l'ancien catalogue : par prudence.
  "runrepeat.com", "runningwarehouse.eu", "runningwarehouse.com",
  // Plateforme d'inscription sans accord écrit : jamais lue, le lien reste permis.
  "registration4all.com",
  // Refus écrits reçus le 30/11/2026.
  "raceup.org", "followmysport.com",
  // Conditions qui interdisent la reprise ou les robots (registre, section 3).
  "klikego.com", "breizhchrono.com", "njuko.com", "njuko.net", "protiming.fr", "ats-sport.com", "utmb.world",
  "chronopuces.fr", "yaka-chrono.com", "yaka-inscription.com", "timepulse.fr", "timepulsesports.com", "i-run.fr",
  "betrail.run", "jogging-international.net", "trail-endurance.com", "trails-endurance.com", "fsgt.org", "timeto.com", "preparun.com", "runrun.fr",
  // Aucune licence écrite, ou accès refusé aux robots (registre, section 3).
  "kikourou.net", "courseapied.net", "3wsport.com", "runtrail.run", "runtrail.fr", "sporkrono.fr", "sporkrono-inscriptions.fr", "milesrepublic.com",
  "ahotu.com", "ahotu.fr", "itra.run", "ipitos.com", "ufolep.org", "lequipe.fr",
  // FFA : `robots.txt` interdit tout (`Disallow: /`) ; ligues et comités sont sur le même domaine.
  "athle.fr",
  // Registre, section 1 bis : « accord écrit nécessaire », pas d'accord reçu. Retirer la ligne le
  // jour de l'accord (NextRun, Chronométrage.com, Ikinoa, Top Chrono et Sas Depart l'ont donné).
  "kourse.fr", "runningmap.org", "dusportif.fr", "worldsmarathons.com", "adeorun.com", "dossar.io", "active.com",
  "sportsnconnect.com", "ledossard.com", "sport-up.fr", "onsinscrit.com", "engage-sports.com", "ok-time.fr",
  "chrono-start.com", "chronoteam.org", "sportinnovation.fr", "chronoconsult.fr", "timingzone.com",
  "normandiecourseapied.com", "espace-competition.com", "chronopale.fr", "l-chrono.com", "logicourse.fr", "kms.fr",
  "sportips.fr", "pyreneeschrono.fr", "runchrono.fr", "chrono33.fr", "sportpro.re", "pb-organisation.com", "paysdelaloire-athletisme.fr",
  // Défi anti-robot (registre, section 1 bis) : un refus technique, jamais contourné.
  "gotiming.fr", "oxybol.fr",
];

/** Ce site a-t-il refusé d'être lu ? Une adresse illisible est traitée comme exclue (prudence). */
export function siteExclu(url: unknown, liste: readonly string[] = SITES_EXCLUS): boolean {
  const d = domaineDe(url);
  if (!d) return true;
  return liste.some((x) => domaineDe(`https://${x.replace(/^https?:\/\//, "")}`) === d);
}
