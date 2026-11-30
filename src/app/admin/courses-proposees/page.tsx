export const dynamic = "force-dynamic";
import { createAdminClient } from "@/lib/supabase/admin";
import { TYPE_PROPOSITION, litProposition, type Proposition } from "@/lib/races/proposition";
import { CoursesProposees } from "@/components/admin/CoursesProposees";

export const metadata = { title: "Courses proposées — Admin" };

export default async function AdminCoursesProposeesPage() {
  // L'accès est déjà restreint à l'admin (et à l'appareil de confiance) par le layout /admin.
  const { data, error } = await createAdminClient()
    .from("notifications").select("id, data, created_at")
    .eq("type", TYPE_PROPOSITION).order("created_at", { ascending: false });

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

  return <CoursesProposees initial={lignes} />;
}
