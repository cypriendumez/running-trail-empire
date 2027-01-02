export const dynamic = "force-dynamic";
import { gardeAdmin } from "@/lib/admin/acces";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { Metadata } from "next";
import { Automatisation } from "@/components/admin/Automatisation";
import { lirePhotosAControler } from "@/lib/moderation/filePhotos";
import { identifiantsDe } from "@/lib/intervals/identifiants";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  // Un layout ne protège pas ses pages : Next les rend en parallèle. Chaque page vérifie elle-même, avant toute lecture.
  if (!(await gardeAdmin())) return null;
  const supabase = createAdminClient();

  // Fetch all profiles
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, email, age, gender, subscription_tier, league, discipline_score, onboarding_completed, created_at, intervals_athlete_id, intervals_api_key, avatar_url, mode")
    .order("created_at", { ascending: false });

  // Fetch workout counts per user
  const { data: workoutCounts } = await supabase
    .from("workouts")
    .select("user_id")
    .then(({ data }) => {
      const counts: Record<string, number> = {};
      for (const w of data ?? []) counts[w.user_id] = (counts[w.user_id] ?? 0) + 1;
      return { data: counts };
    });

  // La clé ne part JAMAIS au navigateur : elle ne sert qu'à juger la montre, comme partout
  // (`identifiantsDe` : une clé API collée ne relie plus la montre à partir du 31/12/2026).
  const users = (profiles ?? []).map(({ intervals_api_key: _cle, ...p }) => ({
    ...p,
    intervals_athlete_id: identifiantsDe({ intervals_athlete_id: p.intervals_athlete_id, intervals_api_key: _cle }) ? p.intervals_athlete_id : null,
    workout_count: (workoutCounts as Record<string, number>)?.[p.id] ?? 0,
  }));

  const photos = await lirePhotosAControler(supabase);

  return (
    <div className="space-y-5">
      {/* L'état de l'automatisation en tête : c'est la première question qu'on se pose
          en ouvrant cet écran, et la seule à laquelle rien ne répondait. */}
      <Automatisation />
      <AdminDashboard users={users} photosAValider={photos.ok ? photos.total : null} />
    </div>
  );
}
