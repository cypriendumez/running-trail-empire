import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aAccordIA, aConsenti } from "@/lib/auth/consentement";
import { textesIAEnPause } from "@/lib/ai/pauseIA";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/**
 * LA PORTE DE GEMINI : AUCUNE DONNÉE D'UN COUREUR N'EST ENVOYÉE À GOOGLE SANS SES DEUX ACCORDS.
 *
 * ⚠️ AUDIT DU 06/12/2026 (gardien des données de santé, C1 ; juriste, point 2) : l'accord santé
 * n'était vérifié que par les PAGES (`dashboard/layout`). Un compte connecté qui ne l'avait pas
 * donné (créé par Google, resté sur l'ancienne case) appelait `/api/ai/cours` et voyait son
 * poids, sa FC, sa VFC et son sommeil partir chez Gemini. Et l'envoi à Google n'avait pas
 * d'accord à lui : il est désormais facultatif (`aAccordIA`, lib/auth/consentement).
 *
 * Chaque route qui appelle Gemini avec les données d'un coureur appelle `refusSansAccordIA`
 * juste après avoir identifié le compte. Le code d'erreur dit à l'écran quoi proposer :
 * `accord_sante_requis` (repasser par /consentement), `accord_ia_requis` (la carte d'accord).
 */
export function refusSansAccordIA(appMetadata: Record<string, unknown> | null | undefined): NextResponse | null {
  if (!aConsenti(appMetadata)) return NextResponse.json({ ok: false, error: "accord_sante_requis" }, { status: 403 });
  // En pause : même code, l'écran affiche la pause au lieu du bouton d'activation (`AccordIA`).
  if (textesIAEnPause()) return NextResponse.json({ ok: false, error: "accord_ia_requis", pause: true }, { status: 403 });
  if (!aAccordIA(appMetadata)) return NextResponse.json({ ok: false, error: "accord_ia_requis" }, { status: 403 });
  return null;
}

/**
 * Pour un traitement SANS le coureur (relecture Premium de nuit, outils de l'admin) : son
 * accord IA, relu dans Auth. Une lecture impossible vaut NON : sans preuve d'accord, rien ne
 * part chez Google (le plan, lui, est fait sans IA et part quand même).
 */
export async function accordIADuCompte(admin: SupabaseClient, userId: string): Promise<boolean> {
  if (textesIAEnPause()) return false;
  try {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error) {
      // Une panne d'Auth fait disparaître la relecture en silence : elle s'écrit au journal, une fois par jour.
      await journaliserEchecUneFois(admin, { source: "accord-ia", userId, message: `accord IA illisible : ${error.message}` });
      return false;
    }
    return aAccordIA(data?.user?.app_metadata);
  } catch (e) {
    await journaliserEchecUneFois(admin, { source: "accord-ia", userId, message: `accord IA illisible : ${e instanceof Error ? e.message : String(e)}` });
    return false;
  }
}

/** Ce que l'éditeur lit quand `accordIADuCompte` dit non : la pause n'est pas un refus du coureur. */
export function motifSansIA(): string {
  return textesIAEnPause()
    ? "Les textes rédigés par IA sont en pause pour tout le monde : rien n'est envoyé à Gemini."
    : "Ce coureur n'a pas donné son accord pour les textes rédigés par IA : rien n'est envoyé à Gemini.";
}
