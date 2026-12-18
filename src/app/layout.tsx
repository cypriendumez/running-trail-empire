export const dynamic = "force-dynamic";
import type { Metadata, Viewport } from "next";
import { T, normLang } from "@/lib/i18n/translations";
import { Inter, Anton } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/layout/Providers";
import { ErrorReporter } from "@/components/ErrorReporter";
import { Visite } from "@/components/Visite";
import { LanguageProvider } from "@/lib/i18n/LanguageProvider";
import { getPublicLang } from "@/lib/i18n/serverLang";
import { PwaClient } from "@/components/pwa/PwaClient";
import { SITE_URL, TITRE_ACCUEIL } from "@/lib/brand/entite";
import { CLE_SESSION_LANCEMENT } from "@/lib/ui/lancement";
import { headers } from "next/headers";
import { estAppliNativeUA } from "@/lib/natif/appli";

// Polices réellement chargées (avant : variables jamais définies → tout en system-ui).
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-anton", display: "swap" });

export const metadata: Metadata = {
  /**
   * ⚠️ SANS `metadataBase`, NEXT DEVINAIT LE DOMAINE — ET SE TROMPAIT. L'image de partage de
   * chaque page partait en `https://pacevo.app/opengraph-image` (constaté le 08/11/2026 dans
   * le HTML servi), un domaine qui ne fait que rediriger, et les canoniques relatives
   * (`/courses`) restaient à résoudre par le moteur. Toute adresse relative des métadonnées
   * se résout désormais sur le domaine réellement servi.
   */
  metadataBase: new URL(SITE_URL),
  title: {
    // ⚠️ C'EST LE TITRE DE L'ACCUEIL (page cliente, sans `metadata` à elle). Il se résumait
    // à « Pacevo » : rien ne disait au moteur que ce nom désigne un coach de course, et
    // Google corrigeait la requête « pacevo » en « pancevo » (08/11/2026). Voir
    // `lib/brand/entite`.
    default: TITRE_ACCUEIL,
    template: "%s | Pacevo",
  },
  // La marque en tête : c'est la ligne que Google affiche sous le titre, et elle doit dire
  // à la fois QUI (Pacevo) et QUOI (coach de course et de trail), puis ce que l'app FAIT.
  description:
    "Pacevo, coach de running et de trail. Ta montre mesure déjà tout : VFC, sommeil, charge, allures. Pacevo en fait une séance recalculée à chaque synchronisation.",
  /**
   * ⚠️ LE JETON DE VÉRIFICATION SE POSE SUR L'HÉBERGEMENT, PAS DANS LE CODE. La Search
   * Console de Google exige de prouver qu'on possède le domaine ; la méthode la plus
   * simple est une balise dans l'en-tête. En la lisant dans l'environnement, Cyprien —
   * ou un acheteur — colle son propre jeton depuis le tableau de bord Vercel, sans
   * modification du code ni redéploiement. Même raisonnement qu'`ADMIN_EMAILS` et
   * `EDITEUR_STATUT`. Absente, la balise n'est simplement pas émise.
   */
  verification: process.env.GOOGLE_SITE_VERIFICATION
    ? { google: process.env.GOOGLE_SITE_VERIFICATION }
    : undefined,
  keywords: [
    "running", "trail", "course à pied", "entraînement", "plan d'entraînement",
    "VMA", "biomécanique", "GPX", "Garmin", "Coros", "UTMB",
  ],
  authors: [{ name: "Pacevo" }],
  creator: "Pacevo",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.png",
    apple: "/apple-icon.png",
  },
  openGraph: {
    type: "website",
    locale: "fr_FR",
    url: process.env.NEXT_PUBLIC_APP_URL,
    title: "Pacevo — Pace Your Evolution",
    // « L'application hégémonique du running et du trail » : une affirmation que rien ne
    // soutient, servie à chaque partage de lien. Remplacée par ce que fait le produit.
    description: "Ta montre mesure déjà tout : VFC, sommeil, charge, allures. Pacevo en fait une séance — durée, intensité, récupération — recalculée à chaque synchronisation.",
    siteName: "Pacevo",
  },
  twitter: {
    card: "summary_large_image",
    title: "Pacevo — Pace Your Evolution",
    // « L'application hégémonique du running et du trail » : une affirmation que rien ne
    // soutient, servie à chaque partage de lien. Remplacée par ce que fait le produit.
    description: "Ta montre mesure déjà tout : VFC, sommeil, charge, allures. Pacevo en fait une séance — durée, intensité, récupération — recalculée à chaque synchronisation.",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAFAFA" },
    { media: "(prefers-color-scheme: dark)", color: "#09090B" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const lang = await getPublicLang();
  // L'APPLI DES STORES (02/12/2026) se reconnaît à sa signature d'agent utilisateur. L'attribut
  // est posé ICI, par le serveur : ce qui n'a pas sa place dans l'appli (la connexion Google, que
  // Google refuse dans une fenêtre intégrée ; l'espace de facturation du site, règle 3.1.1
  // d'Apple) est masqué AVANT la première peinture par `html[data-appli] [data-hors-appli]`
  // (globals.css), sans attendre le JavaScript ni risquer un rendu différent au téléphone.
  const appli = estAppliNativeUA((await headers()).get("user-agent"));
  return (
    <html lang={lang} data-appli={appli ? "" : undefined} className={`${inter.variable} ${anton.variable}`} suppressHydrationWarning>
      {/* ÉCRAN DE LANCEMENT déjà vu dans cette session → masqué AVANT la moindre peinture
          (règle `html[data-lancement-vu] #lancement` de globals.css). Ce script vit ICI et non
          dans le layout du tableau de bord : le layout racine n'est rendu que par le serveur,
          alors qu'un <script> du tableau de bord était recréé par React à chaque arrivée sans
          rechargement (après la connexion), où il ne s'exécute jamais et déclenche l'alerte
          « Encountered a script tag » (constaté le 09/11/2026). `suppressHydrationWarning` sur
          <html> : l'attribut posé avant l'hydratation est voulu. */}
      <head>
        {/* impact.com (réseau d'affiliation, programme New Balance EMEA) prouve la propriété de
            pacevo.fr par cette balise, recopiée telle quelle (attribut `value`, pas `content`).
            Valeur publique, sans secret : la retirer fait perdre la vérification du compte. */}
        <meta name="impact-site-verification" {...{ value: "0017b620-6f54-4aed-bb4b-96395df28108" }} />
        <script dangerouslySetInnerHTML={{ __html: `try{if(sessionStorage.getItem(${JSON.stringify(CLE_SESSION_LANCEMENT)}))document.documentElement.setAttribute("data-lancement-vu","")}catch(e){}` }} />
      </head>
      <body className="font-sans">
        <ErrorReporter />
        <Visite />
        <LanguageProvider initialLang={lang} dict={T[normLang(lang)]}>
          <Providers>{children}</Providers>
          <PwaClient />
        </LanguageProvider>
      </body>
    </html>
  );
}
