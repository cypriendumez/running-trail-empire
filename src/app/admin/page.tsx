export const dynamic = "force-dynamic";
import { gardeAdmin } from "@/lib/admin/acces";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { Metadata } from "next";
import { Automatisation } from "@/components/admin/Automatisation";
import { lirePhotosAControler } from "@/lib/moderation/filePhotos";
import { compterSeances } from "@/lib/admin/lectureSante";
import { comptesAvecAccord } from "@/lib/auth/accordsComptes";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { identifiantsDe } from "@/lib/intervals/identifiants";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  // Un layout ne protège pas ses pages : Next les rend en parallèle. Chaque page vérifie elle-même, avant toute lecture.
  if (!(await gardeAdmin())) return null;
  const supabase = createAdminClient();

  const profilsRes = await supabase
    .from("profiles")
    .select("id, full_name, email, age, gender, subscription_tier, league, onboarding_completed, created_at, intervals_athlete_id, intervals_api_key, avatar_url, mode")
    .order("created_at", { ascending: false });
  const profiles = profilsRes.data ?? [];

  // L'ACCORD D'ABORD (02/01/2027) : les séances ne se comptent que pour les comptes dont l'accord santé est en vigueur.
  const accords = await comptesAvecAccord(supabase, profiles.map((p) => p.id as string));
  const avecAccord = accords.ok ? accords.ids : new Set<string>();
  const seances = await compterSeances(supabase, [...avecAccord]);

  // Une lecture en panne n'est pas un zéro : elle se dit, et se journalise.
  const panne = profilsRes.error ?? (accords.ok ? null : { message: accords.error }) ?? seances.error;
  if (panne) await journaliserEchecUneFois(supabase, { source: "lecture-editeur", userId: null, url: "lib/admin/accueil", message: `Accueil de l'admin incomplet : ${causeStable(panne)}` });

  // La clé ne part JAMAIS au navigateur : elle ne sert qu'à juger la montre, comme partout
  // (`identifiantsDe` : une clé API collée ne relie plus la montre à partir du 31/12/2026).
  const users = profiles.map(({ intervals_api_key: _cle, ...p }) => ({
    ...p,
    intervals_athlete_id: identifiantsDe({ intervals_athlete_id: p.intervals_athlete_id, intervals_api_key: _cle }) ? p.intervals_athlete_id : null,
    // La ligue se calcule sur les séances : elle suit le même accord.
    league: avecAccord.has(p.id) ? p.league : null,
    accord: (avecAccord.has(p.id) ? "oui" : accords.ok ? "non" : "inconnu") as "oui" | "non" | "inconnu",
    workout_count: seances.parCompte.get(p.id) ?? null,
  }));

  const photos = await lirePhotosAControler(supabase);

  return (
    <div className="space-y-5">
      {/* L'état de l'automatisation en tête : c'est la première question qu'on se pose
          en ouvrant cet écran, et la seule à laquelle rien ne répondait. */}
      <Automatisation />
      <AdminDashboard users={users} panne={!!panne} profilsIllisibles={!!profilsRes.error} photosAValider={photos.ok ? photos.total : null} />
    </div>
  );
}
