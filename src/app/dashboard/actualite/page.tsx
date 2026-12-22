export const dynamic = "force-dynamic";
import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CommunityFeed, FilSquelette } from "@/components/community/CommunityFeed";
import { filActualitesDate, filAppliDate, sansTexte, DELAI_TOTAL_MS } from "@/lib/news/actualites";
import { estAppliNativeUA } from "@/lib/natif/appli";
import type { Lang } from "@/lib/i18n/base";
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
  // Le fil de LA LANGUE DU COUREUR (6/12/2026) : un fil allemand pour un compte en allemand.
  // ⚠️ Même règle que le layout (`preferred_language`, sinon le français) : un repli sur la
  // langue du navigateur ferait collecter un fil que l'interface, restée en français, jette.
  const { lang } = await langueDuCompte(sb, user.id, async () => "fr");
  // Dans l'appli des stores, le fil est lu sans Google Actualités (voir `collecterFilAppli`).
  const appli = estAppliNativeUA((await headers()).get("user-agent"));
  // ⚠️ RENDU EN FLUX (16/12/2026). La page attendait le fil jusqu'à 2,5 s avant d'envoyer
  // le moindre octet, puis abandonnait et laissait le navigateur relancer une seconde
  // collecte. Désormais l'en-tête et un squelette à la forme du fil partent aussitôt, et
  // le fil les remplace dans la MÊME réponse dès qu'il est prêt : d'ordinaire tout de
  // suite (le dernier fil connu, voir `filActualitesDate`).
  return (
    <>
      {/* Plus de `preconnect` vers Pexels, Unsplash ni DuckDuckGo (03/12/2026) : une pré-connexion
          ouvre déjà une connexion depuis le navigateur du coureur, donc lui donne son adresse IP.
          Les photos passent par l'optimiseur d'images, depuis notre domaine ; les sources n'ont plus d'icône. */}
      <Suspense fallback={<FilSquelette />}>
        <FilDuServeur lang={lang} appli={appli} />
      </Suspense>
    </>
  );
}

/** Le fil « Tout » rendu par le serveur ; au-delà du délai de collecte, le navigateur prend le relais. */
async function FilDuServeur({ lang, appli }: { lang: Lang; appli: boolean }) {
  const fil = await Promise.race([
    (appli ? filAppliDate("all", lang) : filActualitesDate("all", lang)).then((f) => ({ items: sansTexte(f.items), at: f.at })).catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), DELAI_TOTAL_MS + 500)),
  ]);
  const initial = fil?.items ?? null;
  return <CommunityFeed initial={initial} initialAt={fil?.at} langueInitiale={lang} />;
}
