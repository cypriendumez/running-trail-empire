/**
 * L'ÉDITEUR NE PUBLIE NI N'ENVOIE RIEN À UN COUREUR DONT LA COURSE EST SUSPENDUE (24/12/2026).
 *
 * Quand l'avis d'un médecin est attendu, le coach automatique retire toute séance. Les outils de l'éditeur
 * l'ignoraient : publier effaçait ce plan sans course, et publier, attribuer ou renvoyer posaient encore des
 * allures sur la montre. L'analyse IA (`analyze-session`) refusait déjà par le cadre de santé, sauf quand la lecture
 * du profil échouait. Appelé AVANT toute écriture, et avant Gemini, par chaque route qui publie, envoie ou fait
 * rédiger une séance depuis /admin. Santé illisible : on ne sait pas, donc rien ne part (503), et la panne est journalisée.
 *
 * L'ACCORD SANTÉ D'ABORD (01/01/2027) : la synchro, le coach de nuit et les alertes ne traitent que les comptes dont
 * l'accord est en vigueur (`lib/auth/accordsComptes`) ; ces routes-ci ne le lisaient pas, et une séance pouvait partir
 * chez intervals.icu pour un compte sans accord. Il se lit avant le dossier de santé, et sans réponse rien ne part.
 *
 * Le message ne dit pas à l'éditeur qu'un motif de santé est en cause : il n'en a pas besoin pour ne rien envoyer.
 */
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lireLigneAptitude, sansChronoDe } from "@/lib/health/testVmaAEviter";
import { accordDuCompte } from "@/lib/auth/accordsComptes";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

export const ENVOI_SUSPENDU = "Rien n'est parti : le coach a suspendu les séances de ce coureur. La raison est dans son appli.";
export const ENVOI_ILLISIBLE = "Rien n'est parti : le dossier de ce coureur est illisible pour le moment. Réessaie dans une minute.";

export const ENVOI_SANS_ACCORD = "Rien n'est parti : ce coureur n'a pas d'accord en vigueur pour l'usage de ses données. L'appli le lui demandera à sa prochaine visite.";

/** La réponse de refus à rendre telle quelle, ou `null` : la publication et l'envoi peuvent se faire. */
export async function refusEnvoiSuspendu(admin: SupabaseClient, userId: string, url: string): Promise<NextResponse | null> {
  const illisible = async (cause: unknown) => {
    await journaliserEchecUneFois(admin, { source: "envoi-editeur", userId, url, message: `Dossier illisible, rien n'est publié ni envoyé : ${causeStable(cause)}` });
    return NextResponse.json({ ok: false, inconnu: true, error: ENVOI_ILLISIBLE }, { status: 503, headers: { "Retry-After": "60" } });
  };
  const accord = await accordDuCompte(admin, userId);
  if (accord.etat === "panne") return illisible({ message: accord.error });
  if (accord.etat === "sans_accord") return NextResponse.json({ ok: false, sansAccord: true, error: ENVOI_SANS_ACCORD }, { status: 409 });
  const [aptitude, profil] = await Promise.all([
    lireLigneAptitude(admin, userId),
    admin.from("profiles").select("health_conditions").eq("id", userId).maybeSingle(),
  ]);
  const raison = sansChronoDe(aptitude, profil);
  if (!raison) return null;
  if (raison === "attente") return NextResponse.json({ ok: false, suspendu: true, error: ENVOI_SUSPENDU }, { status: 409 });
  return illisible(aptitude.error ?? profil.error);
}
