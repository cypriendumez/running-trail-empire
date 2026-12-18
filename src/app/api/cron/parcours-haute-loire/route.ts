export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { UA_PACEVOBOT } from "@/lib/races/robot";
import { lireListe, lireChemins, semaineDe, modifiees, etatsHL, arretSiTropDeMasques, seuilMasques, ErreurLectureHL } from "@/lib/parcours/hauteLoire";
import { fichesHauteLoireDuCatalogue, oublierEtatsHauteLoire } from "@/lib/parcours/etatHauteLoire";

/**
 * RELECTURE HEBDOMADAIRE DES PARCOURS DE LA HAUTE-LOIRE (accord écrit du Département du 07/12/2026, condition 3 :
 * reprendre ses mises à jour). Déclenchée le lundi par `.github/workflows/parcours-haute-loire.yml`.
 *
 * Lit la liste allégée de l'API du Département (une requête), puis le chemin des seuls itinéraires modifiés depuis
 * l'import (au plus 30, une pause entre deux). Écrit dans `parcours_etat_source`, pour chaque fiche : masquée ou non
 * (impraticable, retirée, dépubliée ou sortie des listes relues, nouvelle version publiée), et le nom ou le
 * propriétaire changés. /api/parcours masque ces fiches ; `scripts/parcours-haute-loire-reprendre.ts` reprend
 * ensuite la nouvelle version dans data/ (jamais un chemin ni une distance modifiés par Pacevo).
 *
 * Garde-fous (comme scripts/garde-fous.ts) : une lecture ratée, tronquée ou vide n'écrit RIEN (l'état de la semaine
 * précédente reste) ; au-delà de `?max=` fiches à masquer (10 % par défaut), rien n'est écrit non plus.
 * Réponses : 200 avec le bilan ; 200 `ok: false` pour un incident passager (journalisé une fois par jour) ;
 * 500 pour ce qui ne passera pas seul (forme de l'API changée, seuil dépassé, refus de la base).
 */
const MAX_CHEMINS = 30;
/** Budget de temps des lectures de chemins, compté depuis l'appel : sous `maxDuration` (60 s), avec la marge de
 *  l'écriture. Une lecture de chemin dure au plus 10 s : la dernière commencée finit avant 45 s. */
const BUDGET_MS = 35_000;
const SOURCE = "parcours-haute-loire";
const URL_ROUTE = "/api/cron/parcours-haute-loire";

export async function GET(req: Request) {
  const debut = Date.now();
  const attendu = process.env.CRON_SECRET;
  if (!attendu || req.headers.get("authorization") !== `Bearer ${attendu}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const admin = createAdminClient();
  const grave = async (message: string) => {
    await journaliserEchec(admin, { source: SOURCE, url: URL_ROUTE, message: message.slice(0, 500) });
    return NextResponse.json({ ok: false, erreur: message }, { status: 500 });
  };

  let fiches;
  try { fiches = fichesHauteLoireDuCatalogue(); } catch (e) { return grave(`catalogue illisible : ${(e as Error).message}`); }
  if (!fiches.length) return grave("aucune fiche de la Haute-Loire dans le catalogue déployé");
  const maxParam = Number(new URL(req.url).searchParams.get("max"));
  const max = Number.isInteger(maxParam) && maxParam >= 0 ? maxParam : seuilMasques(fiches.length);

  const lire = (u: string) => fetch(u, { headers: { "User-Agent": UA_PACEVOBOT, Accept: "application/json" }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  let liste;
  try {
    liste = await lireListe(lire);
  } catch (e) {
    if (!(e instanceof ErreurLectureHL)) return grave(`lecture de l'API : ${(e as Error).message}`);
    if (!e.passager) return grave(`lecture de l'API : ${e.message}`);
    await journaliserEchecUneFois(admin, { source: SOURCE, url: URL_ROUTE, message: `lecture de l'API (passager) : ${e.message}`.slice(0, 500) });
    return NextResponse.json({ ok: false, passager: true, erreur: e.message, ecrit: 0 });
  }

  const aRelire = modifiees(fiches, liste);
  const lireChemin = (u: string) => fetch(u, { headers: { "User-Agent": UA_PACEVOBOT, Accept: "application/json" }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  const { chemins, nonRelus, interrompu, rates } = await lireChemins(lireChemin, aRelire, MAX_CHEMINS, 500,
    { semaine: semaineDe(new Date(debut)), echeance: debut + BUDGET_MS });
  // Un chemin du lot de la semaine non relu ne masque rien (la fiche reste visible) : on le DIT, pour qu'une lecture
  // ratée ou un budget trop court se voie dans /admin. Ceux hors du lot attendent leur tour : pas un avertissement.
  if (interrompu || rates > 0) {
    await journaliserEchecUneFois(admin, { source: SOURCE, url: URL_ROUTE,
      message: `avertissement : ${rates} chemin(s) du lot de la semaine non relu(s)${interrompu ? ` (arrêt propre : budget de ${BUDGET_MS / 1000} s atteint)` : " (lecture ratée)"} ; ${nonRelus} en attente sur ${aRelire.length} modifiés`.slice(0, 500) });
  }
  const etats = etatsHL(fiches, liste, chemins);
  const arret = arretSiTropDeMasques(etats, max);
  if (arret) return grave(arret);

  const releve = new Date().toISOString();
  const { error, status } = await admin.from("parcours_etat_source").upsert(etats.map((e) => ({ ...e, releve_le: releve })), { onConflict: "cle_source" });
  if (error) {
    const message = `écriture de l'état : ${error.message}`;
    if (estErreurTransitoire(error, status)) {
      await journaliserEchecUneFois(admin, { source: SOURCE, url: URL_ROUTE, message: message.slice(0, 500) });
      return NextResponse.json({ ok: false, passager: true, erreur: message, ecrit: 0 });
    }
    return grave(message);
  }
  oublierEtatsHauteLoire();

  const masques: Record<string, number> = {};
  for (const e of etats) if (e.raison) masques[e.raison] = (masques[e.raison] ?? 0) + 1;
  return NextResponse.json({
    ok: true, fiches: fiches.length, itineraires: liste.length, ecrit: etats.length, masques,
    nomsChanges: etats.filter((e) => e.nom).length, proprietairesChanges: etats.filter((e) => e.proprietaire).length,
    modifiees: aRelire.length, cheminsNonRelus: nonRelus, cheminsRates: rates, budgetAtteint: interrompu,
    aReprendre: etats.filter((e) => e.raison === "nouvelle version à reprendre" || e.nom || e.proprietaire).length,
  });
}
