export const dynamic = "force-dynamic";
export const maxDuration = 300;
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateContent } from "@/lib/ai/gemini";
import { promptRecherche, promptExtraction, analyserReponse } from "@/lib/races/heureWeb";
import { jourLocal } from "@/lib/streak/compute";
import { plusRecentParCoureur } from "@/lib/coach/objectifRecent";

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

  const { data: lignes, error } = await sb.from("notifications")
    .select("id,user_id,data,created_at").eq("type", "race_objective").order("id").limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  type Obj = { race?: string; raceDate?: string; distanceKm?: number; heureDepart?: string | null; officielle?: boolean;
               heureSource?: string[] | null; heureCherchéeLe?: string | null };

  let cherchees = 0, trouvees = 0;
  const details: { race: string; verdict: string }[] = [];

  // Un objectif par coureur : la ligne que lit tout le reste de l'application (lib/coach/objectifRecent).
  for (const l of plusRecentParCoureur(lignes)) {
    const o = (l.data ?? {}) as Obj;
    if (!o.race || !o.raceDate) continue;
    // Course passée : plus rien à chercher.
    if (o.raceDate < aujourdhui) continue;
    // Défi personnel : aucun organisateur ne publie son heure, et chercher « Chrono 5 km »
    // sur le web dépenserait le quota du modèle pour une réponse inventée.
    if (o.officielle === false) continue;
    // Déjà connue — saisie par l'athlète ou trouvée précédemment.
    if (o.heureDepart) continue;
    // Une seule recherche par jour et par objectif : l'organisateur ne publie pas
    // deux fois dans la même journée, et on ne veut pas brûler le quota du modèle.
    if (o.heureCherchéeLe === aujourdhui) continue;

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
      { tools: [{ google_search: {} }] },
    );

    const majBase: Obj = { ...o, heureCherchéeLe: aujourdhui };
    if (!rech.ok) {
      details.push({ race: o.race, verdict: "modèle indisponible" });
    } else {
      // ── ÉTAPE 2 : extraire l'heure DU FORMAT DEMANDÉ ─────────────────────────
      //  Le texte trouvé contient presque toujours plusieurs départs (« le marathon à
      //  11h15, le semi à 8h30 ») : prendre la première heure venue serait faux une
      //  fois sur deux. Appel court, sans recherche ni raisonnement.
      const ext = await generateContent(
        [{ role: "user", parts: [{ text: promptExtraction(rech.text, demande) }] }],
        { temperature: 0, maxOutputTokens: 40, thinkingConfig: { thinkingBudget: 0 } },
      );
      const v = ext.ok ? analyserReponse(ext.text, rech.sources) : { retenue: false as const, motif: "inconnu" as const };
      details.push({ race: o.race, verdict: v.retenue ? v.heure : v.motif });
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
      details.push({ race: o.race, verdict: eRelue ? "relecture impossible, rien écrit" : "objectif supprimé entre-temps" });
      continue;
    }
    const now = ((actuelle as { data?: Obj }).data ?? {}) as Obj;
    const memeCourse = now.race === o.race && now.raceDate === o.raceDate;
    if (!memeCourse) {
      // La recherche portait sur l'ANCIENNE course : rien n'est écrit, pas même « cherchée
      // aujourd'hui », pour que la nouvelle soit cherchée au prochain passage.
      if (majBase.heureDepart) trouvees--;
      details.push({ race: o.race, verdict: "objectif modifié pendant la recherche, heure non posée" });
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
      details.push({ race: o.race, verdict: "marqueur non enregistré" });
    }
  }

  return NextResponse.json({ ok: true, objectifs: (lignes ?? []).length, cherchees, trouvees, details });
}
