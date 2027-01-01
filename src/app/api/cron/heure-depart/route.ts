export const dynamic = "force-dynamic";
export const maxDuration = 300;
/** Plus aucune recherche ne DÉMARRE après ce délai… */
const BUDGET_MS = 120_000;
/** …et aucun appel au modèle ne dure au-delà de cette échéance (`jusquA`), 30 s avant la coupure de
 *  la fonction (maxDuration) : la relecture et l'écriture du marqueur ont toujours le temps de passer. */
const ECHEANCE_MS = 270_000;
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateContent } from "@/lib/ai/gemini";
import { promptRecherche, promptExtraction, analyserReponse, objectifsAChercher, type ObjectifHeure } from "@/lib/races/heureWeb";
import { lireTousLesObjectifs } from "@/lib/coach/lireObjectifs";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { jourLocal } from "@/lib/streak/compute";
import { plusRecentParCoureur } from "@/lib/coach/objectifRecent";
import { accordIADuCompte } from "@/lib/ai/accordIA";
import { textesIAEnPause } from "@/lib/ai/pauseIA";

/**
 * L'HEURE DE DÉPART, CHERCHÉE SEULE SUR LE WEB.
 *
 * ⚠️ POURQUOI ELLE NE PEUT PAS VENIR DU CATALOGUE. finishers.com publie
 * `startDate: 2026-10-25` — une date, sans heure — son API répond 401, et sa fiche ne
 * pointe même pas vers le site de l'organisateur. jogging-plus est passé derrière un
 * défi anti-robot. L'information existe pourtant : sur le site de l'organisateur et
 * dans la presse locale. Elle est simplement hors de portée d'un import de catalogue.
 *
 * On la fait donc chercher par le modèle AVEC RECHERCHE WEB — une course à la fois,
 * celle que l'athlète prépare, pas les 17 027 du catalogue. Le coût est dérisoire
 * (quelques requêtes par jour) et s'arrête dès que l'heure est trouvée.
 *
 * ⚠️ ON N'ÉCRASE JAMAIS UNE HEURE SAISIE PAR L'ATHLÈTE. S'il l'a recopiée de son mail
 * d'inscription, il en sait plus que n'importe quelle recherche.
 */
export async function GET(req: Request) {
  const attendu = process.env.CRON_SECRET;
  if (!attendu || req.headers.get("authorization") !== `Bearer ${attendu}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const sb = createAdminClient();
  const aujourdhui = jourLocal();

  // TOUS les objectifs (page par page) : la borne de 200 lignes oubliait les suivants (06/12/2026).
  const debut = Date.now();
  const { data: lignes, error } = await lireTousLesObjectifs<{ id: number; user_id: string; data: unknown; created_at: string | null }>(
    sb, "id,user_id,data,created_at");
  if (error) {
    await journaliserEchecUneFois(sb, { source: "cron-heure-depart", message: `Objectifs illisibles, aucune recherche : ${causeStable(error)}` });
    return NextResponse.json({ error: "objectifs_illisibles" }, { status: 500 });
  }

  type Obj = ObjectifHeure;

  let cherchees = 0, trouvees = 0;
  // ⚠️ DES COMPTES, JAMAIS LE NOM D'UNE COURSE (25/12/2026) : GitHub Actions affiche cette réponse, et ses journaux sont
  // PUBLICS. La course objectif est un texte libre écrit par un coureur.
  const verdicts: Record<string, number> = {};
  const noter = (v: string) => { verdicts[v] = (verdicts[v] ?? 0) + 1; };

  // Un objectif par coureur (la ligne que lit tout le reste de l'application, lib/coach/objectifRecent),
  // puis ceux à chercher, jamais cherchés d'abord (règles et ordre : objectifsAChercher).
  const aChercher = objectifsAChercher(plusRecentParCoureur(lignes), aujourdhui);
  let restants = 0;
  for (const [i, l] of aChercher.entries()) {
    // Arrêt AVANT la limite de la fonction (maxDuration) : un passage coupé en plein milieu
    // n'écrirait pas son marqueur. Ceux qui restent passent en tête demain.
    if (Date.now() - debut > BUDGET_MS) { restants = aChercher.length - i; break; }
    const o = (l.data ?? {}) as Obj & { race: string; raceDate: string };

    // ⚠️ SANS ACCORD IA, RIEN NE PART CHEZ GEMINI (18/12/2026) : l'écran d'accord promet
    // « aucune de tes données n'est envoyée à Gemini » ; la course objectif d'un coureur en est une.
    // Une lecture impossible vaut NON (accordIADuCompte). Le coureur garde l'heure qu'il saisit lui-même.
    if (!(await accordIADuCompte(sb, l.user_id))) { noter(textesIAEnPause() ? "textes IA en pause, rien envoyé" : "pas d'accord IA, rien envoyé"); continue; }

    cherchees++;
    const demande = { race: o.race, raceDate: o.raceDate, distanceKm: o.distanceKm ?? null };

    // ── ÉTAPE 1 : chercher LARGE, et laisser répondre en clair ──────────────────
    //  Ma première version cadrait sur « le site officiel » et exigeait un HH:MM sec.
    //  Résultat : INCONNU sur le marathon de Lille, alors que l'heure — 11h15 — était
    //  annoncée depuis le 27 août. Le règlement officiel disait « Horaire à venir » ;
    //  l'annonce était ailleurs. Contraindre la forme de la réponse tue même la
    //  recherche : demander du JSON donne zéro source consultée. Vérifié.
    const rech = await generateContent(
      [{ role: "user", parts: [{ text: promptRecherche(demande) }] }],
      { temperature: 0, maxOutputTokens: 2000 },
      { tools: [{ google_search: {} }], jusquA: debut + ECHEANCE_MS },
    );

    const majBase: Obj = { ...o, heureCherchéeLe: aujourdhui };
    if (!rech.ok) {
      noter("modèle indisponible");
    } else {
      // ── ÉTAPE 2 : extraire l'heure DU FORMAT DEMANDÉ ─────────────────────────
      //  Le texte trouvé contient presque toujours plusieurs départs (« le marathon à
      //  11h15, le semi à 8h30 ») : prendre la première heure venue serait faux une
      //  fois sur deux. Appel court, sans recherche ni raisonnement.
      const ext = await generateContent(
        [{ role: "user", parts: [{ text: promptExtraction(rech.text, demande) }] }],
        { temperature: 0, maxOutputTokens: 40, thinkingConfig: { thinkingBudget: 0 } },
        { jusquA: debut + ECHEANCE_MS },
      );
      const v = ext.ok ? analyserReponse(ext.text, rech.sources) : { retenue: false as const, motif: "inconnu" as const };
      noter(v.retenue ? "heure trouvée" : v.motif);
      if (v.retenue) {
        majBase.heureDepart = v.heure;
        majBase.heureSource = v.sources;
        trouvees++;
      }
    }
    // ⚠️ C'EST CE MARQUEUR QUI ÉVITE DE RECHERCHER DEUX FOIS LA MÊME HEURE.
    // Son écriture n'était pas contrôlée : en échec, `heureCherchéeLe` n'est pas posé et
    // le passage suivant refait exactement le même travail — deux appels Gemini par
    // objectif, tous les jours, pour un résultat déjà obtenu. Le cron paraîtrait
    // fonctionner tout en n'avançant jamais.
    //
    // ⚠️ RELIRE AVANT D'ÉCRIRE (08/11/2026). `majBase` part de la copie lue au DÉBUT du
    // passage, plusieurs minutes et deux appels au modèle plus tôt : un objectif modifié
    // entre-temps par l'athlète (course, date, chrono, priorité) était écrasé par l'ancien,
    // sans un mot. On relit la ligne, on n'y ajoute QUE ce que ce passage a établi, et si la
    // course a changé, l'heure trouvée pour l'ancienne n'est pas posée sur la nouvelle.
    const { data: actuelle, error: eRelue } = await sb.from("notifications").select("data").eq("id", l.id).maybeSingle();
    if (eRelue || !actuelle) {
      noter(eRelue ? "relecture impossible, rien écrit" : "objectif supprimé entre-temps");
      continue;
    }
    const now = ((actuelle as { data?: Obj }).data ?? {}) as Obj;
    const memeCourse = now.race === o.race && now.raceDate === o.raceDate;
    if (!memeCourse) {
      // La recherche portait sur l'ANCIENNE course : rien n'est écrit, pas même « cherchée
      // aujourd'hui », pour que la nouvelle soit cherchée au prochain passage.
      if (majBase.heureDepart) trouvees--;
      noter("objectif modifié pendant la recherche, heure non posée");
      continue;
    }
    const ajout: Obj = { heureCherchéeLe: aujourdhui };
    if (!now.heureDepart && majBase.heureDepart) {
      ajout.heureDepart = majBase.heureDepart;
      ajout.heureSource = majBase.heureSource;
    } else if (majBase.heureDepart) {
      trouvees--; // une heure a été saisie entre-temps : la sienne prime, la nôtre n'est pas posée
    }
    const { error: eMarqueur } = await sb.from("notifications")
      .update({ data: { ...now, ...ajout } as unknown as Record<string, unknown> }).eq("id", l.id);
    if (eMarqueur) {
      console.error("[heure-depart] marqueur non écrit, la recherche sera refaite :", eMarqueur.message);
      // Dans le journal que Cyprien lit : un marqueur qui n'écrit jamais garderait le même objectif
      // en tête chaque jour, et ceux d'après ne seraient plus jamais cherchés.
      await journaliserEchecUneFois(sb, { source: "cron-heure-depart", message: `marqueur non écrit : ${eMarqueur.message}`, userId: l.user_id });
      noter("marqueur non enregistré");
    }
  }

  // Un passage tronqué se dit : s'il l'est tous les jours, la file ne se vide plus.
  if (restants > 0) await journaliserEchecUneFois(sb, { source: "cron-heure-depart", message: "passage arrêté avant la fin : objectifs reportés au lendemain", userId: null });
  return NextResponse.json({ ok: true, objectifs: lignes.length, aChercher: aChercher.length, cherchees, restants, trouvees, verdicts });
}
