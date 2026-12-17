export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sniffImage } from "@/lib/upload/sniff";
import { sansMetadonnees } from "@/lib/images/sansMetadonnees";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";

export const runtime = "nodejs";

const MAX_SIZE = 5 * 1024 * 1024; // 5 Mo

export async function POST(req: NextRequest) {
  // 1. Session
  const supabase = await createClient();
  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  // 2. Multipart
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  }

  const file = formData.get("avatar") as File | null;
  if (!file) {
    return NextResponse.json({ error: "Aucun fichier fourni" }, { status: 400 });
  }
  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: "Fichier trop volumineux (max 5 Mo)", code: "trop_lourd", max: MAX_SIZE / (1024 * 1024) }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  // 3. ⚠️ LE TYPE RÉEL, D'APRÈS LES OCTETS — jamais `file.type`, que le client fixe librement
  //    (constat d'audit M5). Un fichier qui n'est pas une vraie image (HTML, SVG, polyglotte)
  //    est refusé, et c'est ce type reniflé qui sert d'extension ET de Content-Type stocké
  //    (le seau `avatars` est PUBLIC et servi avec ce type). Même garde que /api/upload.
  const contentType = sniffImage(buffer);
  if (!contentType) {
    return NextResponse.json({ error: "Format non accepté (JPEG, PNG, WebP, GIF uniquement).", code: "format" }, { status: 415 });
  }
  // ⚠️ SANS LA POSITION GPS (17/12/2026) : le seau est PUBLIC, et une photo de téléphone porte
  //    dans son EXIF l'endroit de la prise de vue, souvent le domicile. Les métadonnées partent
  //    AVANT l'envoi ; une image qu'on ne sait pas nettoyer est refusée, jamais envoyée telle quelle.
  const propre = sansMetadonnees(buffer, contentType);
  if (!propre) {
    return NextResponse.json({ error: "Image illisible (JPEG, PNG, WebP, GIF uniquement).", code: "format" }, { status: 415 });
  }
  const ext = contentType.split("/")[1].replace("jpeg", "jpg");
  const path = `${user.id}/avatar.${ext}`;

  // 4. Upload via le client admin (contourne la RLS)
  const { error: upErr } = await createAdminClient().storage
    .from("avatars")
    .upload(path, Buffer.from(propre), {
      contentType,
      upsert: true,
    });

  // ⚠️ JAMAIS le texte du Storage ou de Postgres à l'écran (16/12/2026) : « Erreur upload : » suivi
  // de l'anglais brut partait dans le toast. Le détail va dans error_logs.
  if (upErr) {
    await journaliserEchec(null, { source: "avatar", userId: user.id, url: "/api/profile/upload-avatar", message: `Photo de profil non envoyée : ${causeStable(upErr)}` });
    return NextResponse.json({ error: "Photo non enregistrée. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
  }

  // 5. URL publique
  const { data: { publicUrl } } = createAdminClient().storage
    .from("avatars")
    .getPublicUrl(path);

  // 6. profiles.avatar_url
  const { error: dbErr } = await createAdminClient()
    .from("profiles")
    .update({ avatar_url: publicUrl })
    .eq("id", user.id);

  if (dbErr) {
    await journaliserEchec(null, { source: "avatar", userId: user.id, url: "/api/profile/upload-avatar", message: `Photo de profil non reliée au profil : ${causeStable(dbErr)}` });
    return NextResponse.json({ error: "Photo non enregistrée. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
  }

  // URL avec cache-buster
  return NextResponse.json({ url: `${publicUrl}?t=${Date.now()}` });
}
