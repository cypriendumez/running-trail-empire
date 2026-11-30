// ─────────────────────────────────────────────────────────────────────────────
//  UNE DOULEUR DANS LA POITRINE N'EST PAS UNE DOULEUR MUSCULAIRE (audit santé du 30/11/2026, B1).
//
//  Dans Santé › Douleurs, la zone « Poitrine » se déclarait comme un mollet : « ton plan réduit
//  l'intensité », footings maintenus, et rien d'enregistré sous 4/10. Le questionnaire d'aptitude
//  de la même application traite pourtant ce signal comme un arrêt de la course (`poitrine`).
//
//  Désormais, quelle que soit l'intensité (même 1/10) :
//   · la douleur est enregistrée (`pain_report`), comme les autres ;
//   · le questionnaire d'aptitude reçoit la situation `poitrine`, SANS avis de médecin : c'est le
//     mécanisme existant (`avisAttendu`) qui retire toute course du plan (`appliquerAptitude`), le
//     test VMA, les séances proposées par l'IA, et qui affiche dans Santé le bouton « J'ai vu un
//     médecin, il m'autorise à courir ». Aucun mécanisme parallèle, aucune règle recopiée ;
//   · l'écran dit d'arrêter l'effort et d'appeler le 15 ou le 112 (texte de `APTITUDE_UI`, le même
//     que celui du questionnaire).
//  Pacevo n'interprète rien : il oriente vers un médecin, il ne nomme aucune maladie.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import { TYPE_APTITUDE, lireAptitude, type Aptitude } from "@/lib/health/aptitude";
import { journaliserEchec } from "@/lib/journal/echecServeur";
// La règle de zone vit dans le module sans dépendance serveur : l'écran Santé la lit aussi.
import { estDouleurPoitrine, ZONES_POITRINE } from "@/lib/health/seuilDouleur";

export { estDouleurPoitrine, ZONES_POITRINE };

/**
 * Le questionnaire d'aptitude après une douleur dans la poitrine : la situation `poitrine` cochée et
 * l'avis du médecin REMIS à zéro (un feu vert d'avant ne couvre pas une douleur nouvelle). Les autres
 * réponses et la date du questionnaire sont gardées (la date règle seulement son renouvellement annuel).
 * Sans questionnaire lisible, une réponse est créée au jour de la déclaration.
 */
export function aptitudeApresDouleurPoitrine(avant: Aptitude | null, jour: string): Aptitude {
  if (!avant) return { oui: ["poitrine"], date: jour, avisMedecin: null };
  return { oui: avant.oui.includes("poitrine") ? avant.oui : [...avant.oui, "poitrine"], date: avant.date, avisMedecin: null };
}

/**
 * Inscrit la douleur dans la poitrine au questionnaire d'aptitude. `true` : c'est fait (ou c'était
 * déjà le cas) ; `false` : rien n'est sûr, l'écran doit le dire. Une lecture en échec ne vaut pas
 * « pas de questionnaire » : on n'écrit rien (sinon un doublon), on journalise et on le dit.
 */
export async function signalerDouleurPoitrine(
  sb: SupabaseClient,
  d: { userId: string; jour: string },
  journal: SupabaseClient | null = null,
): Promise<boolean> {
  const echec = (cause: string) => journaliserEchec(journal, {
    source: "douleur", userId: d.userId, url: "/api/health/declarer",
    message: `Douleur dans la poitrine non reportée au questionnaire d'aptitude : ${cause}`,
  }).then(() => false);
  try {
    const { data: lignes, error: eLecture } = await sb.from("notifications").select("id, data")
      .eq("user_id", d.userId).eq("type", TYPE_APTITUDE).order("created_at", { ascending: false }).limit(1);
    if (eLecture) return echec(`lecture ${eLecture.code ?? "?"} ${eLecture.message}`);
    const existante = ((lignes ?? []) as { id: string; data?: unknown }[])[0] ?? null;
    const avant = lireAptitude(existante?.data);
    if (avant && avant.oui.includes("poitrine") && !avant.avisMedecin) return true;
    const ligne = { title: "Questionnaire d'aptitude", body: "", data: aptitudeApresDouleurPoitrine(avant, d.jour) };
    const { error } = existante?.id
      ? await sb.from("notifications").update(ligne).eq("id", existante.id).eq("user_id", d.userId).eq("type", TYPE_APTITUDE)
      : await sb.from("notifications").insert({ ...ligne, user_id: d.userId, type: TYPE_APTITUDE });
    if (error) return echec(`écriture ${error.code ?? "?"} ${error.message}`);
    return true;
  } catch (e) {
    return echec(e instanceof Error ? e.message : String(e));
  }
}
