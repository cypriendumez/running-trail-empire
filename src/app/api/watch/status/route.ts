export const dynamic = "force-dynamic";
import { estCoupureReseau, fetchIntervals, pauseRestante } from "@/lib/intervals/limite";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { montreDe, lectureDe, type Lecture } from "@/lib/watch/intervals";
import { liaisonDe, type Liaison } from "@/lib/watch/liaison";
import { marqueConnue } from "@/app/onboarding/marquesMontre";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { montreGarmin } from "@/lib/garmin/envoiDirect";
import { enteteIntervals } from "@/lib/intervals/auth";

const BASE = "https://intervals.icu/api/v1";
const auth = (k: string) => ({ Authorization: enteteIntervals(k) });

/**
 * GET /api/watch/status
 * Renvoie l'état de la connexion montre (intervals.icu → montre du client).
 *  - connected : identifiants intervals.icu valides
 *  - pushReady : « envoyer les entraînements planifiés » est activé pour au moins une montre
 *  - device    : la montre prête
 *  - lecture   : ce qui ARRIVE quand rien ne peut recevoir (appareil, canal, date)
 *  - liaison   : seulement avec `?marque=coros` (carte « Relie ta montre » de Sync Montre) : ce que
 *                l'API dit de la carte de cette marque, voir `lib/watch/liaison`. Un appel de plus
 *                (`/connections`), fait à la demande de la personne, jamais en boucle.
 *
 * ⚠️ `lecture` existe parce qu'une seule réponse couvrait DEUX situations opposées. Un
 * porteur d'Apple Watch ayant payé et installé HealthFit voyait « pastille orange,
 * configure ta montre » : on lui demandait de faire une chose déjà faite — et impossible,
 * Apple n'ayant aucun champ d'envoi chez intervals.icu. Idem pour Polar et Strava.
 * L'appel supplémentaire n'a lieu QUE si aucune montre ne peut recevoir.
 *
 * ⚠️ SUUNTO MANQUAIT, et ça se voyait à l'écran. Le Ghost Runner allume une pastille VERTE
 * quand `pushReady` est vrai, ORANGE sinon avec une invitation à configurer sa montre. Un
 * porteur de Suunto ayant activé l'envoi côté intervals.icu voyait donc orange, et un
 * message lui demandant de faire une chose déjà faite.
 *
 * LA LISTE EST CELLE DE L'API intervals.icu, relevée sur un compte réel le 17/08/2026 :
 * les champs `*_upload_workouts` existent pour garmin, coros, wahoo, suunto et zwift.
 *  · POLAR N'EN A PAS — cohérent avec la réponse du développeur d'intervals.icu (23/12/2023,
 *    « l'API Polar ne permet pas d'envoyer des séances planifiées »), encore vraie fin 2025.
 *  · STRAVA N'EN A PAS non plus : c'est un journal d'activités, pas une montre.
 *  · ZWIFT en a un, et figure désormais dans la table — mais avec `montre: false`, si bien
 *    que `montreDe` le SAUTE. Il reçoit la séance (la page d'accueil l'annonce sur une
 *    ligne à part), il n'allume pas « ta montre est prête » : ce n'est pas une montre, et
 *    le dire à quelqu'un qui court sur tapis sans rien au poignet serait faux.
 *  · AMAZFIT (`zepp_*`) ET HUAWEI ont été AJOUTÉS le 21/08/2026 après relevé direct de
 *    l'API. Leur absence ne provoquait aucune erreur : la pastille restait orange et la
 *    séance partait au format Garmin, que ces montres ne savent pas lire.
 */
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ connected: false, pushReady: false, device: null });

  // ⚠️ UNE LECTURE EN PANNE N'EST PAS « PAS DE MONTRE » (17/12/2026) : `connected: false`
  // allumait « configure ta montre » chez un coureur relié. Même réponse que pour un 429 :
  // état inconnu, l'écran n'affiche aucun voyant. `maybeSingle` : profil absent = non relié.
  const { data: profile, error: eProfil } = await supabase
    .from("profiles")
    .select("intervals_athlete_id, intervals_api_key")
    .eq("id", user.id)
    .maybeSingle();
  if (eProfil) {
    await journaliserEchecUneFois(null, { source: "montre-etat", userId: user.id, url: "/api/watch/status", message: `Identifiants de montre illisibles : ${eProfil.code ?? "?"} ${causeStable(eProfil)}` });
    return NextResponse.json({ inconnu: true }, { status: 503, headers: { "Retry-After": "60" } });
  }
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
    if (g.etat === "illisible") return NextResponse.json({ inconnu: true }, { status: 503, headers: { "Retry-After": "60" } });
    if (g.etat !== "nonReliee") return NextResponse.json({ connected: true, direct: true, aRelier: g.etat === "aRelier", pushReady: g.etat === "prete", device: "Garmin", lastUpload: null, lecture: null });
    return NextResponse.json({ connected: false, pushReady: false, device: null });
  }

  try {
    const res = await fetchIntervals(`${BASE}/athlete/${ATHLETE_ID}`, { headers: auth(API_KEY), cache: "no-store" });
    // 429 (ou la pause qu'il arme) et passerelle : on NE SAIT PAS, ce n'est pas « pas de
    // montre ». Répondre `connected: false` faisait dire « configure ta montre » à un coureur
    // bien relié pendant toute la pause (relecture du 02/12/2026). L'écran n'affiche alors
    // aucun voyant plutôt qu'un faux.
    // Une panne d'intervals.icu (tout 5xx, 500 compris) ne dit rien de la montre non plus.
    if (!res.ok && (res.status >= 500 || estErreurTransitoire(null, res.status))) {
      return NextResponse.json({ inconnu: true }, { status: 503, headers: { "Retry-After": String(pauseRestante() || 60) } });
    }
    if (!res.ok) return NextResponse.json({ connected: false, pushReady: false, device: null });
    const a = await res.json();
    // La table des destinations vit dans `lib/watch/intervals.ts` : la MÊME sert à décider
    // du format de la séance envoyée. Deux copies auraient divergé — c'est précisément
    // comme ça que Suunto était annoncé sur la landing et absent d'ici.
    const ready = montreDe(a);

    // Rien ne peut recevoir : on va voir ce qui ARRIVE, pour ne pas réclamer un réglage
    // qui n'existe pas. Trois semaines suffisent — quelqu'un qui n'a rien synchronisé
    // depuis trois semaines n'a de toute façon pas de flux à décrire.
    let lecture: Lecture | null = null;
    if (!ready) {
      try {
        const jour = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
        const r = await fetchIntervals(
          `${BASE}/athlete/${ATHLETE_ID}/activities?oldest=${jour(-21)}&newest=${jour(1)}`,
          { headers: auth(API_KEY), cache: "no-store" },
        );
        if (r.ok) lecture = lectureDe(await r.json());
      } catch { /* l'état de base reste juste sans ce détail */ }
    }

    // La marque à relier, si la carte la demande. Sans `/connections` (refusé, en panne ou mal formé),
    // AUCUN verdict : les cases de l'athlète seules ne prouvent rien (`lib/watch/liaison`).
    const marque = marqueConnue(new URL(req.url).searchParams.get("marque"));
    let liaison: Liaison | null = null;
    if (marque) {
      let connexions: Record<string, unknown> | null = null;
      try {
        const rc = await fetchIntervals(`${BASE}/athlete/${ATHLETE_ID}/connections`, { headers: auth(API_KEY), cache: "no-store" });
        if (rc.ok) { const c = await rc.json(); if (c && typeof c === "object") connexions = c as Record<string, unknown>; }
        // Un REFUS (401, 403, 404) n'est pas un incident passager : la carte ne répondrait plus jamais, sans que personne le voie.
        else if (rc.status < 500 && !estErreurTransitoire(null, rc.status)) await journaliserEchecUneFois(null, { source: "montre-liaison", userId: user.id, url: "/api/watch/status", message: `Lecture des connexions intervals.icu refusée : HTTP ${rc.status}` });
      } catch { /* sans cette lecture, aucun verdict : la carte garde son texte d'attente */ }
      liaison = liaisonDe(marque, a, connexions);
    }

    return NextResponse.json({
      connected: true,
      ...(liaison ? { liaison } : {}),
      pushReady: !!ready,
      device: ready?.nom ?? null,
      lastUpload: ready?.dernier ?? null,
      lecture,
    });
  } catch (e) {
    // ⚠️ Une exception ne dit PAS « pas de montre » (relecture du 02/12/2026). Coupure
    // d'intervals.icu : état inconnu, l'écran n'affiche aucun voyant. Autre exception (réponse
    // mal formée, erreur de code) : même réponse, mais journalisée, sinon elle se répéterait
    // sans que personne le voie. Dans les deux cas, plus de faux « configure ta montre ».
    if (!estCoupureReseau(e)) {
      await journaliserEchecUneFois(null, { source: "montre-etat", userId: user.id, url: "/api/watch/status", message: `État de la montre illisible : ${causeStable(e)}` });
    }
    return NextResponse.json({ inconnu: true }, { status: 503, headers: { "Retry-After": "60" } });
  }
}
