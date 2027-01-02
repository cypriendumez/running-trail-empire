export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estLigneDeSeance } from "@/lib/social/seances";
import { cleanBody, isPublishable, MAX_BODY, type Visibility } from "@/lib/social/feed";
import { verdictGrossierete } from "@/lib/social/moderation";
import { photosDePublication } from "@/lib/social/photosClub";
import { cheminDeUrl } from "@/lib/messages/piecesJointes";
import { prevenirPhotoAControler } from "@/lib/moderation/filePhotos";

const VISIBILITIES: Visibility[] = ["public", "followers", "private"];
/**
 * Photos : seulement celles que l'auteur a lui-même déposées (`photosDePublication`). Avant le
 * 07/12/2026, le filtre n'acceptait que le stockage PUBLIC alors que l'envoi renvoie l'adresse
 * du seau privé : chaque photo était retirée sans un mot.
 */
/** POST { workoutId?, body?, visibility? } → publie une séance ou un billet. */
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const raw = await req.json().catch(() => ({})) as Record<string, unknown>;
  const body = cleanBody(raw.body, MAX_BODY);
  const workoutId = typeof raw.workoutId === "string" && raw.workoutId ? raw.workoutId : null;
  const visibility: Visibility = VISIBILITIES.includes(raw.visibility as Visibility)
    ? raw.visibility as Visibility
    : "followers"; // défaut prudent : une trace GPS part du domicile

  const photoUrls = photosDePublication(raw.photoUrls, user.id);

  // Une photo reste cachée aux autres jusqu'à la validation de l'éditeur : on le prévient.
  const prevenir = async () => {
    const chemins = visibility === "private" ? [] : photoUrls.map(cheminDeUrl).filter((c): c is string => !!c);
    if (chemins.length) await prevenirPhotoAControler(createAdminClient(), user.id, chemins);
  };

  if (!isPublishable(body, workoutId) && photoUrls.length === 0) {
    return NextResponse.json({ error: "Écris quelque chose, ajoute une photo ou choisis une séance" }, { status: 400 });
  }

  // Grossièretés : même règle qu'en commentaire. Filtrer les commentaires en laissant
  // passer les publications aurait été une demi-mesure — c'est la publication qui est
  // la plus vue.
  // ⚠️ La porte est `verdictGrossierete`, pas `premierGrosMot` seul : celui-ci ne
  // rattrape PAS les lettres espacées (« m e r d e »), qui passaient donc en entier.
  const v = body ? verdictGrossierete(body) : { propre: true as const };
  if (!v.propre) {
    return NextResponse.json(
      { error: v.mot
          ? `Publication refusée : « ${v.mot} » n'a pas sa place ici.`
          : "Publication refusée : elle contient une grossièreté.", motif: "grossierete" },
      { status: 422 },
    );
  }

  if (workoutId) {
    // On vérifie que la séance appartient bien au publiant. Sans ce contrôle, il
    // suffirait de deviner un identifiant pour publier la sortie de quelqu'un d'autre
    // sous son propre nom — et la carte irait avec.
    const { data: w } = await sb.from("workouts")
      .select("id").eq("id", workoutId).eq("user_id", user.id).maybeSingle();
    if (!w) return NextResponse.json({ error: "Séance introuvable" }, { status: 404 });
    // Une séance est déjà partagée à mes abonnés (onglet « Amis ») : la publier dans le
    // Club n'a de sens qu'avec un mot ou une photo. Une ligne sans rien serait prise pour
    // le social de la séance (`estLigneDeSeance`) et n'apparaîtrait nulle part.
    if (!body && photoUrls.length === 0) {
      return NextResponse.json({ error: "Ajoute un mot ou une photo : ta séance est déjà visible par tes abonnés." }, { status: 400 });
    }
    // Un like ou un commentaire a pu créer la ligne de la séance (vide) : on la complète,
    // sinon l'index unique sur `workout_id` refuserait la publication (409 à tort).
    const admin = createAdminClient();
    const { data: ligne, error: eL } = await admin.from("activity_posts")
      .select("id, user_id, body, photo_urls").eq("workout_id", workoutId).maybeSingle();
    if (eL) return NextResponse.json({ error: "Publication impossible" }, { status: 500 });
    if (ligne && String(ligne.user_id) === user.id && estLigneDeSeance(ligne)) {
      const { error: eU } = await admin.from("activity_posts")
        .update({ body, visibility, photo_urls: photoUrls }).eq("id", ligne.id).eq("user_id", user.id);
      if (eU) return NextResponse.json({ error: "Publication impossible" }, { status: 500 });
      await prevenir();
      return NextResponse.json({ id: ligne.id });
    }
  }

  const { data, error } = await sb.from("activity_posts")
    .insert({ user_id: user.id, workout_id: workoutId, body, visibility, photo_urls: photoUrls })
    .select("id").single();

  if (error) {
    // L'index unique sur `workout_id` empêche de publier deux fois la même séance.
    // On le traduit en message clair plutôt qu'en erreur technique.
    const dejaPublie = /duplicate key|unique/i.test(error.message);
    return NextResponse.json(
      { error: dejaPublie ? "Cette séance est déjà publiée" : "Publication impossible" },
      { status: dejaPublie ? 409 : 500 },
    );
  }
  await prevenir();
  return NextResponse.json({ id: data.id });
}

/** DELETE ?id=… → retire sa publication. */
export async function DELETE(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Publication manquante" }, { status: 400 });

  // Le `eq("user_id")` est la vraie garde : sans lui, un identifiant deviné
  // supprimerait la publication d'autrui. La RLS le couvre aussi, on ne s'en remet
  // pas à une seule barrière pour une suppression.
  const { error } = await sb.from("activity_posts").delete().eq("id", id).eq("user_id", user.id);
  if (error) return NextResponse.json({ error: "Suppression impossible" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
