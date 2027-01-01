export const dynamic = "force-dynamic";
import TirerPourActualiser from "@/components/layout/TirerPourActualiser";
import { stripProfileSecrets } from "@/lib/profile/safe";
import { T, normLang } from "@/lib/i18n/translations";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { vmaAffichee } from "@/lib/dashboard/vmaAffichee";
import { fcMaxDeLAthlete } from "@/lib/coach/fcMaxServeur";
import { niveauDeVma } from "@/lib/running/niveau";
import { MobileTabBar } from "@/components/layout/MobileTabBar";
import { FileAttenteCourses } from "@/components/courses/FileAttenteCourses";
import { MedicalDisclaimer } from "@/components/layout/MedicalDisclaimer";
import { AutoSync } from "@/components/AutoSync";
import { AutoSyncPolar } from "@/components/polar/AutoSyncPolar";
import { AutoSyncAppleSante } from "@/components/appleSante/AutoSyncAppleSante";
import { ReprendreInvitation } from "@/components/social/ReprendreInvitation";
import { MessageNotifier } from "@/components/messages/MessageNotifier";
import { SupportBubble } from "@/components/support/SupportBubble";
import { LanguageProvider } from "@/lib/i18n/LanguageProvider";
import { FuseauProvider } from "@/lib/time/FuseauProvider";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { AttributionGarmin } from "@/components/legal/AttributionGarmin";
import { estAdmin } from "@/lib/admin/acces";
import { EcranLancement } from "@/components/layout/EcranLancement";
import { SansReseau } from "@/components/pwa/SansReseau";
import { MiseAJour } from "@/components/layout/MiseAJour";
import PushNatif from "@/components/natif/PushNatif";
import RetourAndroid from "@/components/natif/RetourAndroid";
import { DecorLancement } from "@/components/layout/DecorLancement";
import { aConsenti } from "@/lib/auth/consentement";
import { signalerLectures } from "@/lib/dashboard/lecturesServeur";
import { lireSeancesVma } from "@/lib/dashboard/seancesVma";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  // Pas de tableau de bord sans accord ENREGISTRÉ aux données de santé (RGPD art. 9) :
  // compte ouvert avec Google depuis la connexion, ou créé avant le 11/10/2026.
  if (!aConsenti(user.app_metadata)) redirect("/consentement");

  // ⚠️ LE FUSEAU EST LU ICI, CÔTÉ SERVEUR, ET DESCENDU DANS L'ARBRE. C'est la seule
  // façon que le serveur et le navigateur écrivent le MÊME texte : le serveur tourne à
  // iad1 (États-Unis), donc tout ce qu'il date sans fuseau explicite est décalé. Mesuré :
  // 23 erreurs React #418, dont 96 % entre minuit et 6 h à Paris — la fenêtre où les
  // deux machines ne sont pas le même jour.
  const fuseau = decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "");

  const [{ data: profile, error: eProfil }, { count: unreadMessages }, { data: settingsRow }, { data: seancesVma, error: eSeancesVma, blessureAu, blessureNonGuerieAu }, { data: testVma, error: eTestVma }, fcMaxVma] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("notifications").select("id", { count: "exact", head: true })
      // La pastille compte AUSSI les messages d'athlètes : un message qu'on ne voit pas
      // arriver est un message auquel on ne répond pas.
      .eq("user_id", user.id).in("type", ["coach_message", "athlete_message"]).eq("read", false),
    supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", "user_settings").maybeSingle(),
    // Le NIVEAU affiché sous le nom se déduit de la VMA effective (lib/running/niveau) :
    // les mêmes séances et le même calcul que la carte VMA du tableau de bord.
    // `sport` : la VMA ne lit que la course à pied (12/11/2026) — sans la colonne, tout passait pour de la course.
    lireSeancesVma(supabase, user.id),
    supabase.from("performance_baselines").select("vma_kmh,tested_at").eq("user_id", user.id)
      .order("tested_at", { ascending: false }).limit(1).maybeSingle(),
    // La FC max COMMUNE trie les efforts de la VMA (12/11/2026), comme partout.
    fcMaxDeLAthlete(supabase, user.id),
  ]);
  // Une panne de lecture n'est pas « aucune donnée » : le niveau affiché retomberait en silence.
  // Journalisée dans error_logs (12/11/2026) ; « aucune ligne » n'est pas une panne.
  await signalerLectures("entete", user.id, [["profil", { error: eProfil }], ["seances", { error: eSeancesVma }], ["repere", { error: eTestVma }]]);
  const niveau = niveauDeVma(vmaAffichee({
    seances: (seancesVma ?? []) as Parameters<typeof vmaAffichee>[0]["seances"],
    baseline: testVma,
    profil: profile as Parameters<typeof vmaAffichee>[0]["profil"],
    fcMax: fcMaxVma, blessureAu, blessureNonGuerieAu,
  }).vma);
  const avatarColor = String(((settingsRow?.data ?? {}) as Record<string, unknown>).avatarColor ?? "emerald");
  const brutMasquees = ((settingsRow?.data ?? {}) as Record<string, unknown>).notifsMasquees;
  const notifsMasquees = Array.isArray(brutMasquees) ? brutMasquees.filter((x): x is string => typeof x === "string") : [];

  if (profile && !profile.onboarding_completed) redirect("/onboarding");
  const langue = normLang(String(profile?.preferred_language ?? "fr"));
  // L'heure de ce rendu : sans réseau, la page gardée dit de quand datent ses données.
  const renduA = Date.now();

  return (
    <LanguageProvider initialLang={langue} dict={T[langue]} userId={user.id}>
      <FuseauProvider fuseau={fuseau}>
      {/* ── ÉCRAN DE LANCEMENT ─────────────────────────────────────────────────────
          Rendu ICI, par le serveur, pour être visible dès la première image ; sa sortie
          est décidée par <EcranLancement />. S'il a déjà été vu dans cette session, le
          script du layout RACINE le masque avant la moindre peinture (pas de <script> ici :
          React le recréerait à chaque arrivée sans rechargement, sans jamais l'exécuter). */}
      <DecorLancement langue={langue} />
      <EcranLancement />
      {/* ⚠️ C'EST LA PAGE QUI DÉFILE, PAS UNE ZONE INTÉRIEURE (27/11/2026, Cyprien : « pourquoi
          je peux pas actualiser sur mon téléphone quand je suis sur le dashboard »). La page
          était figée à la hauteur de l'écran (`h-screen overflow-hidden`) et seul <main>
          défilait : Safari et Chrome ne lancent le « tirer pour actualiser » que sur la page
          elle-même, le geste ne faisait donc rien. La barre latérale et l'entête restent en
          place par `sticky`. `overflow-x-clip` et non `overflow-hidden` : ce dernier ferait
          de ce bloc une zone de défilement, et plus rien ne collerait. */}
      <div data-tableau-de-bord className="flex min-h-screen bg-[#FAFAFA] overflow-x-clip">
        {/* L'application installée n'a pas ce geste (iPhone, Android) : il est refait ici. */}
        <TirerPourActualiser />
        <AutoSync />
        <AutoSyncPolar />
        <AutoSyncAppleSante moi={user.id} />
        {/* Un QR code scanné avant l'inscription : ouvre le profil de celui qui a invité. */}
        <ReprendreInvitation moi={user.id} />
        {/* Un onglet resté ouvert pendant une mise en ligne passe à la nouvelle version. */}
        <MiseAJour />
        {/* L'appli iPhone : jeton des notifications renouvelé, toucher une notification ouvre sa page. */}
        <PushNatif />
        {/* L'appli Android : le bouton retour ferme d'abord la fenêtre ouverte, et ne tue jamais l'appli. */}
        <RetourAndroid />
        <MessageNotifier />
        {/* Les courses enregistrées sans réseau repartent dès que le réseau revient. */}
        <FileAttenteCourses />
        <Sidebar profile={stripProfileSecrets(profile)} unreadMessages={unreadMessages ?? 0} estEditeur={estAdmin(user.email)} />
        <div className="flex-1 flex flex-col min-w-0">
          <TopBar profile={stripProfileSecrets(profile)} avatarColor={avatarColor} notifsMasquees={notifsMasquees} niveau={niveau} />
          <main className="flex-1 p-3 md:p-6">
            {/* Sans 4G : garde trois pages sur le téléphone, le dit, et bloque ce qui exige Internet. */}
            <SansReseau compte={user.id} renduA={renduA} />
            {children}
            {/* ⚠️ EN FIN DE CONTENU, PLUS FIXÉ SOUS L'ÉCRAN (30/09/2026). Cyprien : « ce qu'il y
                a en bas, on perd trop de place ». Fixé hors de la zone qui défile, ce pied
                occupait EN PERMANENCE ~100 px sur ordinateur et ~22 px sur téléphone, sur
                chaque page. Il reste sur toutes les pages — l'attribution Garmin est une
                obligation (conditions d'API d'intervals.icu, art. 1.1) — mais au bout du
                contenu, là où l'on arrive en défilant, sans prendre de place au travail. */}
            <div className="mt-8 border-t border-zinc-100 pt-2">
              <AttributionGarmin className="px-2 py-1 text-[11px] leading-tight text-zinc-400 md:text-[11px] md:leading-relaxed" />
              <div className="hidden md:block">
                <MedicalDisclaimer lang={langue} />
              </div>
            </div>
          </main>
          {/* ⚠️ L'ATTRIBUTION GARMIN VIT DANS CE LAYOUT, PAS PAGE PAR PAGE (voir le pied de
              <main> ci-dessus) : l'article 1.1 des conditions d'API d'intervals.icu impose
              d'attribuer à Garmin toute information dérivée de ses données, et huit vues
              l'avaient oubliée quand elle était posée à la main. Sur téléphone,
              l'avertissement médical est aussi dans la feuille « Plus ». */}
          {/* Téléphone seulement : la barre d'onglets (Accueil · Carte · Enregistrer ·
              Calendrier · Plus) et la cale qui lui réserve sa place sous le pied de page. */}
          {/* L'avertissement médical est rendu ICI, côté serveur, et passé en nœud : importé
              depuis la barre (composant client), il aurait embarqué le dictionnaire entier
              (183 kB) dans le JavaScript de chaque page. */}
          <MobileTabBar unreadMessages={unreadMessages ?? 0} estEditeur={estAdmin(user.email)} avertissement={<MedicalDisclaimer lang={langue} />} />
        </div>
        {/* Bulle d'aide : hors du flux, disponible sur TOUTES les pages — une question de
            support naît devant l'écran qui pose problème, pas dans un menu séparé. */}
        <SupportBubble />
      </div>
      </FuseauProvider>
    </LanguageProvider>
  );
}
