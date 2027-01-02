export const dynamic = "force-dynamic";
import { gardeAdmin } from "@/lib/admin/acces";
import { createAdminClient } from "@/lib/supabase/admin";
import { lirePhotosAControler } from "@/lib/moderation/filePhotos";
import { PhotosAdmin } from "@/components/admin/PhotosAdmin";

export const metadata = { title: "Photos à valider — Admin" };

/** LES PHOTOS DES COUREURS, à valider avant que les autres les voient (02/01/2027, Apple 1.2). */
export default async function AdminPhotosPage() {
  // Un layout ne protège pas ses pages : Next les rend en parallèle. Chaque page vérifie elle-même, avant toute lecture.
  if (!(await gardeAdmin())) return null;
  const f = await lirePhotosAControler(createAdminClient());
  return <PhotosAdmin initial={f.ok ? f.photos : []} total={f.ok ? f.total : 0} indisponible={f.ok ? null : f.raison} />;
}
