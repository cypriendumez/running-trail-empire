export const dynamic = "force-dynamic";
import { lireLigneAptitude, sansChronoDe } from "@/lib/health/testVmaAEviter";
import { getEffectiveVma } from "@/lib/ai/coachContext";
import { estCoupureReseau, fetchIntervals } from "@/lib/intervals/limite";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { envoyerDefiGarmin, montreGarmin, type Defi } from "@/lib/garmin/envoiDirect";
import { enteteIntervals } from "@/lib/intervals/auth";
import { idDefi, lireFcMaxMontre, montreDe } from "@/lib/watch/intervals";
import { etapeCardio, fenetreValide } from "@/lib/coach/fcCible";
import { pilotageSensation } from "@/lib/health/effortMaximal";
import { causeStable, journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { exigeAcces } from "@/lib/billing/guard";

const BASE = "https://intervals.icu/api/v1";

function authHeader(apiKey: string) {
  return {
    Authorization: enteteIntervals(apiKey),
    "Content-Type": "application/json",
  };
}

const paceStr = (secPerKm: number): string => {
  const m = Math.floor(Math.round(secPerKm) / 60);
  const s = Math.round(secPerKm) % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
};
const fmtClock = (sec: number): string => {
  const h = Math.floor(Math.round(sec) / 3600), m = Math.floor((Math.round(sec) % 3600) / 60), s = (Math.round(sec) % 60);
  return h ? `${h}h${String(m).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};

/**
 * POST /api/watch/push
 * Body: { distanceKm, targetSeconds, name?, date? (YYYY-MM-DD), elevationM? }
 *    ou { targetType: "hr", durationMin, hrZone, fcLo, fcHi } : la fenêtre AFFICHÉE, en battements
 * Construit une séance structurée à l'allure objectif et l'envoie dans le calendrier
 * intervals.icu de l'athlète → qui la pousse vers la montre (Garmin / Coros / Wahoo).
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const targetType: "pace" | "hr" = body.targetType === "hr" ? "hr" : "pace";
  const distanceKm = Number(body.distanceKm);
  const targetSeconds = Number(body.targetSeconds);
  const durationMin = Math.round(Number(body.durationMin) || 0);
  const hrZone = Math.min(5, Math.max(1, Math.round(Number(body.hrZone) || 0)));
  const elevationM = Number(body.elevationM ?? 0);
  const name: string = String(body.name ?? (targetType === "hr" ? "Séance cardio" : "Objectif course")).slice(0, 80);
  // Par défaut : DEMAIN (une séance « du jour » déjà entamée n'est pas poussée vers la montre).
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const date: string = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
    ? body.date
    : tomorrow;

  if (targetType === "pace" && (!(distanceKm > 0) || !(targetSeconds > 0))) {
    return NextResponse.json({ error: "Distance et objectif requis." }, { status: 400 });
  }
  if (targetType === "hr" && !(durationMin > 0)) {
    return NextResponse.json({ error: "Durée et zone FC requises." }, { status: 400 });
  }

  // Identifiants intervals.icu : ceux du profil de l'athlète, et rien d'autre.
  // ⚠️ UNE LECTURE EN PANNE N'EST PAS « PAS DE MONTRE » (17/12/2026). L'erreur n'était pas
  // lue : un coureur bien relié lisait « Connecte d'abord ta montre » pendant un hoquet de
  // la base. On répond « inconnu » (503, réessaie) et on journalise. `maybeSingle` : un
  // profil absent reste « non relié », pas une panne.
  const { data: profile, error: eProfil } = await supabase
    .from("profiles")
    .select("intervals_athlete_id, intervals_api_key, health_conditions")
    .eq("id", user.id)
    .maybeSingle();
  if (eProfil) {
    await journaliserEchecUneFois(null, { source: "montre-envoi", userId: user.id, url: "/api/watch/push", message: `Identifiants de montre illisibles : ${eProfil.code ?? "?"} ${causeStable(eProfil)}` });
    return NextResponse.json({ ok: false, inconnu: true, error: "Profil illisible pour le moment. Réessaie dans une minute." }, { status: 503, headers: { "Retry-After": "60" } });
  }
  // ⚠️ À LA SENSATION : NI ALLURE, NI FC, RIEN SUR LA MONTRE (décision de Cyprien, 20/11/2026). Le coach et les
  // envois de l'éditeur tenaient la règle ; cette route envoyait quand même une zone, puis une fenêtre de
  // 10 bpm tirée d'une FC que le catalogue santé dit faussée (23/12/2026). L'écran n'a plus le bouton : ce
  // refus couvre une page restée ouverte ou une appli pas encore mise à jour. L'antécédent n'est pas nommé.
  if (pilotageSensation((profile as { health_conditions?: unknown } | null)?.health_conditions)) {
    return NextResponse.json({ ok: false, sensation: true, error: "Ton plan se court à la sensation : aucune cible n'est envoyée à ta montre." }, { status: 200 });
  }
  // ⚠️ AVIS D'UN MÉDECIN ATTENDU : RIEN SUR LA MONTRE (24/12/2026). Le coach retire toute séance et l'écran n'a plus de
  // cible ; ce refus couvre une page restée ouverte. Questionnaire illisible : on ne sait pas, donc on n'envoie pas (503).
  const aptitude = await lireLigneAptitude(supabase, user.id);
  const sansChrono = sansChronoDe(aptitude, { data: profile });
  if (sansChrono === "illisible") {
    await journaliserEchecUneFois(null, { source: "montre-envoi", userId: user.id, url: "/api/watch/push", message: `Questionnaire de santé illisible, rien n'est envoyé : ${causeStable(aptitude.error)}` });
    return NextResponse.json({ ok: false, inconnu: true, sansChrono, error: "Informations de santé illisibles pour le moment. Réessaie dans une minute." }, { status: 503, headers: { "Retry-After": "60" } });
  }
  if (sansChrono) {
    return NextResponse.json({ ok: false, sansChrono, error: "En attendant l'avis d'un médecin, aucune cible n'est envoyée à ta montre." }, { status: 200 });
  }
  // ⚠️ L'ENVOI SUR LA MONTRE EST DANS PREMIUM ET L'ESSAI (25/12/2026), comme le plan (`lib/billing/access`) et la page des
  // tarifs le disent. Cette route était le seul envoi sans contrôle. Après la santé : un refus médical se dit d'abord.
  const refus = await exigeAcces(supabase, user.id, "plan");
  if (refus) return refus.reponse;
  // ⚠️ AUCUN REPLI SUR LES VARIABLES D'ENVIRONNEMENT — voir `lib/intervals/identifiants`.
  // Le `|| process.env.INTERVALS_ICU_*` qui était ici donnait le compte de l'ÉDITEUR à
  // tout athlète qui n'a pas branché sa montre : ses séances partaient sur le poignet
  // de l'éditeur, et il lisait les sorties de l'éditeur comme les siennes.
  const ids = identifiantsDe(profile);
  const ATHLETE_ID = ids?.athleteId;
  const API_KEY = ids?.apiKey;

  if (!ATHLETE_ID || !API_KEY) {
    // Sans intervals.icu : le compte Garmin relié en direct, s'il y en a un (25/12/2026).
    const g = await montreGarmin(user.id);
    if (g.etat === "illisible") return NextResponse.json({ ok: false, inconnu: true, error: "Liaison Garmin illisible pour le moment. Réessaie dans une minute." }, { status: 503, headers: { "Retry-After": "60" } });
    if (g.etat === "aRelier") return NextResponse.json({ ok: false, aRelier: true, error: "Garmin n'accepte plus l'accès de Pacevo : relie ton compte à nouveau, dans Sync Montre." }, { status: 200 });
    if (g.etat === "sansAccord") return NextResponse.json({ ok: false, sansAccordEnvoi: true, error: "Autorise d'abord l'envoi vers ta montre, dans Sync Montre." }, { status: 200 });
    if (g.etat === "prete") {
      const defi: Defi = targetType === "hr" ? { type: "hr", nom: name, durationMin, hrZone, fenetre: fenetreValide(body.fcLo, body.fcHi) } : { type: "pace", nom: name, distanceKm, targetSeconds };
      const r = await envoyerDefiGarmin(user.id, date, defi);
      if (!r.ok) return NextResponse.json({ ok: false, error: "Le défi n'a pas pu être envoyé à ta montre pour le moment. Réessaie dans un instant." }, { status: 502 });
      return NextResponse.json({ ok: true, date, name, marque: "Garmin", cible: r.cible, raison: null });
    }
    return NextResponse.json({
      ok: false,
      needsSetup: true,
      message: "Connecte d'abord ta montre via intervals.icu (onglet Sync Montre) pour envoyer tes objectifs.",
    }, { status: 200 });
  }

  // ── Pré-requis CRUCIAL : intervals.icu n'envoie l'allure cible à Garmin QUE si une allure
  //    seuil de course est définie. On la renseigne automatiquement (depuis la VMA) si absente,
  //    sinon la séance arrive sur la montre « sans allure » (inutile pour une cible FC).
  if (targetType === "pace") try {
    const ssRes = await fetchIntervals(`${BASE}/athlete/${ATHLETE_ID}/sport-settings`, { headers: authHeader(API_KEY) });
    if (ssRes.ok) {
      const settings = (await ssRes.json()) as { id: number; types?: string[]; threshold_pace?: number | null }[];
      const run = settings.find((s) => (s.types ?? []).some((t) => /Run/i.test(String(t))));
      if (run && (run.threshold_pace == null || run.threshold_pace <= 0)) {
        // LA VMA DE PARTOUT (`getEffectiveVma`, 16/12/2026) : un test périmé, ou « à remesurer » après une
        // coupure, n'écrit plus de seuil chez intervals.icu. Sans VMA, AUCUN seuil n'est écrit : l'ancien repli
        // (l'allure CIBLE de cette séance prise pour l'allure seuil) inscrivait un objectif comme une mesure.
        const vma = await getEffectiveVma(supabase, user.id).catch(async (e: unknown) => {
          await journaliserEchec(null, { source: "montre-envoi", userId: user.id, message: `VMA illisible, seuil non écrit : ${causeStable(e)}` });
          return null;
        });
        if (vma != null && vma > 0) {
          const thrMps = (vma * 0.88) / 3.6; // m/s ≈ allure seuil (88 % de la VMA)
          // La réponse est LUE (17/12/2026) : un refus durable laissait la séance sans allure.
          const put = await fetchIntervals(`${BASE}/athlete/${ATHLETE_ID}/sport-settings/${run.id}`, {
            method: "PUT",
            headers: authHeader(API_KEY),
            body: JSON.stringify({ threshold_pace: Math.round(thrMps * 1000) / 1000 }),
          }).catch((e: unknown) => (estCoupureReseau(e) ? null : Promise.reject(e)));
          if (put && !put.ok && !estErreurTransitoire(null, put.status)) {
            await journaliserEchecUneFois(null, { source: "montre-envoi", userId: user.id, url: "/api/watch/push", message: `Allure seuil non réglée chez intervals.icu : ${put.status}` });
          }
        }
      }
    }
  } catch (e) {
    // Best effort : la séance part même si le réglage échoue ; une coupure se tait, le reste se journalise.
    if (!estCoupureReseau(e)) await journaliserEchecUneFois(null, { source: "montre-envoi", userId: user.id, url: "/api/watch/push", message: `Réglage de l'allure seuil en exception : ${causeStable(e)}` });
  }

  // ── Construit la séance selon la cible : ALLURE (distance + allure) ou FC (durée + zone cardiaque).
  const HR_ZONE_LABEL = ["", "Z1 Récup", "Z2 Endurance", "Z3 Tempo", "Z4 Seuil", "Z5 VO2max"];
  let description: string;
  let eventName: string;
  let summary: string;
  // « zone » : la montre suivra SA zone. `raison` dit pourquoi, sans accuser le réglage du coureur à tort.
  let cible: "allure" | "bpm" | "zone" = "allure";
  let raison: "reglage" | "lecture" | null = null;

  if (targetType === "hr") {
    const zl = HR_ZONE_LABEL[hrZone] ?? `Z${hrZone}`;
    eventName = `❤️ ${name}`.slice(0, 90);
    // LA fenêtre que l'écran affiche (elle suit le coach), en % de la FC max réglée dans intervals.icu ; sans elle, sa zone.
    const fenetre = fenetreValide(body.fcLo, body.fcHi);
    const reglage = fenetre ? await lireFcMaxMontre({ athleteId: ATHLETE_ID, apiKey: API_KEY }) : null;
    const { etape, enBattements } = etapeCardio(durationMin, hrZone, fenetre, reglage?.max ?? null);
    cible = enBattements ? "bpm" : "zone";
    raison = enBattements || !reglage ? null : reglage.lue ? "reglage" : "lecture";
    const battements = enBattements && fenetre ? `, ${fenetre.lo}-${fenetre.hi} bpm` : "";
    description = [
      `❤️ ${name} — ${durationMin} min en ${zl} (fréquence cardiaque${battements})`,
      "",
      etape,
    ].join("\n");
    summary = `${durationMin} min en ${zl}`;
  } else {
    const targetPaceSec = targetSeconds / distanceKm;           // s/km
    const fast = paceStr(Math.max(120, targetPaceSec - 5));
    const slow = paceStr(targetPaceSec + 5);
    const km = Math.round(distanceKm * 1000) / 1000;
    const elevNote = elevationM > 0 ? ` · ${elevationM} m D+` : "";
    eventName = `🎯 ${name}`.slice(0, 90);
    // Syntaxe intervals.icu : « <dist>km <fast>-<slow> pace » → cible d'allure réelle envoyée à la montre.
    description = [
      `🎯 ${name} — ${distanceKm} km à ${paceStr(targetPaceSec)}/km (objectif ${fmtClock(targetSeconds)})${elevNote}`,
      "",
      `- ${km}km ${fast}-${slow} pace Allure objectif`,
    ].join("\n");
    summary = `${distanceKm} km à ${paceStr(targetPaceSec)}/km`;
  }

  const event = {
    category: "WORKOUT",
    start_date_local: `${date}T00:00:00`,
    type: "Run",
    name: eventName,
    description,
    external_id: idDefi(user.id, date),
  };

  // Remplace une éventuelle séance déjà envoyée pour cette date (évite les doublons).
  // ⚠️ RIEN N'EST ENVOYÉ TANT QU'ON NE SAIT PAS CE QUI EST DÉJÀ SUR LA MONTRE (relectures du
  // 02/12/2026). Une suppression refusée (429, panne) est une RÉPONSE, pas une exception : le
  // `.catch` seul ne la voyait pas. Et une liste illisible, lue comme vide, sautait la
  // suppression. Dans les deux cas le POST créait le défi par-dessus l'ancien : deux séances.
  // `bloque` : ce qui empêche l'envoi. `statut` 0 = pas de réponse HTTP ; `coupure` dit si
  // c'est une vraie coupure (passagère) ou une erreur de code (durable, journalisée).
  let bloque: { statut: number; quoi: string; coupure: boolean } | null = null;
  try {
    const existRes = await fetchIntervals(`${BASE}/athlete/${ATHLETE_ID}/events?oldest=${date}&newest=${date}`, { headers: authHeader(API_KEY) });
    const existing = existRes.ok ? ((await existRes.json().catch(() => null)) as { id: number; external_id?: string }[] | null) : null;
    if (!existRes.ok) bloque = { statut: existRes.status, quoi: "à la lecture des séances du jour", coupure: false };
    else if (!Array.isArray(existing)) bloque = { statut: existRes.status, quoi: "réponse inattendue à la lecture des séances du jour", coupure: false };
    else {
      // Remplace UNIQUEMENT le défi Ghost Runner du même jour (jamais la séance coach → elles coexistent).
      const statuts = await Promise.all(existing
        .filter((e) => e.external_id === event.external_id)
        .map((e) => fetchIntervals(`${BASE}/athlete/${ATHLETE_ID}/events/${e.id}`, { method: "DELETE", headers: authHeader(API_KEY) }).then((r) => r.status).catch(() => 0)));
      const rate = statuts.find((st) => !(st >= 200 && st < 300) && st !== 404);
      // `0` : le DELETE n'a reçu aucune réponse (le `.catch` ne voit que les coupures).
      if (rate !== undefined) bloque = { statut: rate, quoi: "à la suppression de l'ancien défi", coupure: rate === 0 };
    }
  } catch (e) {
    // Une coupure est passagère ; toute autre exception est une erreur de code : elle se
    // journalise, avec sa cause (relecture du 02/12/2026).
    bloque = { statut: 0, quoi: `à la lecture des séances du jour (${causeStable(e)})`, coupure: estCoupureReseau(e) };
  }
  if (bloque) {
    // Journal : tout ce qui n'est ni un 429/une passerelle (par le statut), ni une coupure.
    const passager = bloque.coupure || (bloque.statut !== 0 && estErreurTransitoire(null, bloque.statut));
    if (!passager) {
      await journaliserEchec(null, { source: "montre-envoi", userId: user.id, message: `intervals.icu ${bloque.statut ? `HTTP ${bloque.statut}` : "exception"} ${bloque.quoi}` });
    }
    // On ne dit pas « rien n'a changé » : une suppression a pu réussir avant qu'une autre échoue.
    return NextResponse.json({
      ok: false,
      error: `Le défi n'a pas pu être envoyé à ta montre pour le moment (intervals.icu ${bloque.statut ? `HTTP ${bloque.statut}` : bloque.coupure ? "injoignable" : "erreur"}). Réessaie dans un instant.`,
    }, { status: 502 });
  }

  const res = await fetchIntervals(`${BASE}/athlete/${ATHLETE_ID}/events`, {
    method: "POST",
    headers: authHeader(API_KEY),
    body: JSON.stringify(event),
  });

  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 200);
    // ⚠️ UN ENVOI RATÉ SE JOURNALISE (règle du projet, constat du 27/11/2026) : il ne
    // laissait aucune trace, et les journaux de Vercel ne gardent qu'une heure.
    // Un 429 (ou une pause qu'il a armée) n'est pas un défaut : intervals.icu demande
    // d'attendre. Il ne va pas au journal (relecture du 02/12/2026), l'écran le dit.
    if (!estErreurTransitoire(null, res.status)) {
      await journaliserEchec(null, { source: "montre-envoi", userId: user.id, message: `intervals.icu HTTP ${res.status} à l'envoi d'une séance`, meta: { detail } });
    }
    return NextResponse.json({
      ok: false,
      error: `Envoi vers la montre impossible (intervals.icu HTTP ${res.status}).`,
      detail,
    }, { status: 502 });
  }

  const created = await res.json().catch(() => ({}));
  // ⚠️ LA MARQUE RÉELLE, PAS « GARMIN » POUR TOUT LE MONDE (27/11/2026) : le message disait
  // « via Garmin » à un porteur de COROS ou de Suunto, et seulement en français. On renvoie
  // la montre qui recevra la séance (`montreDe`, la table qui décide aussi du format) ; le
  // TEXTE, lui, est composé côté écran dans la langue de l'athlète, avec où la trouver.
  let marque: string | null = null;
  try {
    const a = await fetchIntervals(`${BASE}/athlete/${ATHLETE_ID}`, { headers: authHeader(API_KEY), cache: "no-store" });
    if (a.ok) marque = montreDe(await a.json())?.nom ?? null;
  } catch { /* sans marque, l'écran donne la consigne générale */ }
  return NextResponse.json({
    ok: true,
    eventId: created?.id ?? null,
    date,
    summary,
    name,
    marque,
    cible,
    raison,
  });
}
