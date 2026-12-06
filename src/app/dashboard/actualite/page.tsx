export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CommunityFeed } from "@/components/community/CommunityFeed";
import { filActualites, sansTexte } from "@/lib/news/actualites";
import { metadataTitre } from "@/lib/i18n/titresPages";
import { langueDuCompte } from "@/lib/i18n/serverLang";

export const generateMetadata = metadataTitre("actualite");

/**
 * L'agrégateur d'actualités running, sur sa propre page.
 *
 * Il vivait en second onglet du « Club » ; le 22/09/2026, cet onglet est devenu
 * « Ajouter des amis » (suggestions, contacts, QR code) et Cyprien a demandé de mettre
 * l'actualité « autre part ». Rien n'est supprimé : le composant est le même, il a
 * simplement une adresse à lui, et une entrée de menu.
 */
export default async function ActualitePage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  // Le fil « Tout » est rendu PAR LE SERVEUR : les titres sont là dès l'affichage, sans
  // attendre que le navigateur les demande. Collecte du quart d'heure déjà faite → instantané ; sinon
  // → on n'attend pas plus de 2,5 s, le navigateur prendra le relais.
  // Le fil de LA LANGUE DU COUREUR (6/12/2026) : un fil allemand pour un compte en allemand.
  // ⚠️ Même règle que le layout (`preferred_language`, sinon le français) : un repli sur la
  // langue du navigateur ferait collecter un fil que l'interface, restée en français, jette.
  const { lang } = await langueDuCompte(sb, user.id, async () => "fr");
  const initial = await Promise.race([
    filActualites("all", lang).then(sansTexte).catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), 2500)),
  ]);
  return (
    <>
      {/* Plus de `preconnect` vers Pexels, Unsplash ni DuckDuckGo (03/12/2026) : une pré-connexion
          ouvre déjà une connexion depuis le navigateur du coureur, donc lui donne son adresse IP.
          Les photos passent par l'optimiseur d'images, depuis notre domaine ; les sources n'ont plus d'icône. */}
      <CommunityFeed initial={initial} langueInitiale={lang} />
    </>
  );
}
