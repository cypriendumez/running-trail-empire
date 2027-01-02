export const dynamic = "force-dynamic";
import { gardeAdmin } from "@/lib/admin/acces";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireSignalements, lireSignalementsIa } from "@/lib/moderation/lireSignalements";
import { SignalementsAdmin } from "@/components/admin/SignalementsAdmin";

export const metadata = { title: "Signalements — Admin" };

/**
 * LES CONTENUS SIGNALÉS (30/11/2026, audit des stores B1). L'accès est restreint à l'admin
 * (et à l'appareil scellé) par `gardeAdmin` ; la route d'API refait le contrôle.
 */
export default async function AdminSignalementsPage() {
  // Un layout ne protège pas ses pages : Next les rend en parallèle. Chaque page vérifie elle-même, avant toute lecture.
  if (!(await gardeAdmin())) return null;
  const admin = createAdminClient();
  const [r, ia] = await Promise.all([lireSignalements(admin), lireSignalementsIa(admin)]);
  return <SignalementsAdmin initial={r.ok ? r.lignes : []} indisponible={r.ok ? null : r.raison}
    initialIa={ia.ok ? ia.lignes : []} indisponibleIa={ia.ok ? null : ia.raison} />;
}
