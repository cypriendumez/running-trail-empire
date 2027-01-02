export const dynamic = "force-dynamic";
import { gardeAdmin } from "@/lib/admin/acces";
import { createAdminClient } from "@/lib/supabase/admin";
import { TYPE_PROPOSITION, litProposition, type Proposition } from "@/lib/races/proposition";
import { listerConnexions } from "@/lib/races/helloassoConnexions";
import { CoursesProposees } from "@/components/admin/CoursesProposees";
import { ConnexionsHelloAsso } from "@/components/admin/ConnexionsHelloAsso";

export const metadata = { title: "Courses proposées — Admin" };

export default async function AdminCoursesProposeesPage() {
  // Un layout ne protège pas ses pages : Next les rend en parallèle. Chaque page vérifie elle-même, avant toute lecture.
  if (!(await gardeAdmin())) return null;
  const admin = createAdminClient();
  const [{ data, error }, connexions] = await Promise.all([
    admin.from("notifications").select("id, data, created_at")
      .eq("type", TYPE_PROPOSITION).order("created_at", { ascending: false }),
    // Sans aucun secret (voir `listerConnexions`). Table absente : message clair, pas une liste vide.
    listerConnexions(admin),
  ]);

  // Une panne n'est pas « aucune course » : le dire, plutôt qu'un écran vide trompeur.
  if (error) {
    return (
      <p role="alert" className="mx-auto max-w-4xl px-5 py-8 text-sm text-red-800">
        Propositions momentanément illisibles ({error.message}). Recharge la page dans un instant.
      </p>
    );
  }

  const lignes = (data ?? [])
    .map((r) => ({ id: String(r.id), p: litProposition(r.data) }))
    .filter((x): x is { id: string; p: Proposition } => Boolean(x.p));

  return (
    <>
      <CoursesProposees initial={lignes} />
      <ConnexionsHelloAsso initial={connexions.ok ? connexions.connexions : []} erreurInitiale={connexions.ok ? null : connexions.erreur} />
    </>
  );
}
