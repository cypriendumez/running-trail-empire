"use client";

import Link from "next/link";
import { JOURS_ESSAI } from "@/lib/billing/access";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight, ChevronRight, Check, Menu, X,
  Bot, Heart, Trophy, Ghost, ShoppingBag, Zap, Watch, Mountain, MapPin, ClipboardList, GraduationCap, Medal,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Wordmark } from "@/components/brand/Wordmark";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";
import { Container, Section, SectionHeading } from "@/components/ui/Container";
import { Card } from "@/components/ui/Card";
import { btnClass } from "@/components/ui/Button";
import { useT } from "@/lib/i18n/LanguageProvider";
import { LANDING, CATEGORY_CODES } from "@/components/landing/landingI18n";
import { COMPARATEUR_ACTIF } from "@/lib/shop/comparateurActif";
import { CHIFFRES, chiffreAffiche } from "@/lib/brand/stats";
import { useCoursesAVenir } from "@/components/auth/CoursesAVenir";
import { fmtNombre } from "@/lib/i18n/nombres";
// Les montants et le formatage viennent de `lib/billing/prix` — ils étaient
// recopiés ici, dans /pricing, et une TROISIÈME fois (faux) dans les réglages.
import { fonctionsVisibles, RANG_COMPARATEUR } from "@/lib/shop/fonctionsFormule";
import { PRIX_AFFICHES as PRIX, euros, moisOfferts, MOIS_OFFERTS_MAX } from "@/lib/billing/prix";
import { StoreBadges } from "@/components/layout/StoreBadges";
import { OffreEtudiante } from "@/components/landing/OffreEtudiante";
import { WaitlistSection } from "@/components/WaitlistSection";
import { PHOTOS_PROGRAMMES } from "@/lib/brand/photosProgrammes";
import { SITE_URL, NOM_MARQUE, jsonLdMarque } from "@/lib/brand/entite";
import { derniersArticles } from "@/app/blog/maillage";
import { TITRES_BLOG } from "@/app/blog/titres";

// Données visuelles (non traduisibles). Les libellés viennent de LANDING[lang].
// ── PHOTOS DES PROGRAMMES ────────────────────────────────────────────────────
// Les identifiants et le motif de chaque choix vivent dans `lib/brand/photosProgrammes`,
// partagés avec la page Plans du tableau de bord. Ici, seulement l'ordre et la catégorie.
const PROGRAMS: { key: string; category: string; photo: string }[] = [
  { key: "km10", category: "10KM", photo: PHOTOS_PROGRAMMES.km10 },
  { key: "endurance", category: "ENDURANCE", photo: PHOTOS_PROGRAMMES.endurance },
  { key: "semi", category: "SEMI", photo: PHOTOS_PROGRAMMES.semi },
  { key: "marathon", category: "MARATHON", photo: PHOTOS_PROGRAMMES.marathon },
  { key: "trail", category: "TRAIL", photo: PHOTOS_PROGRAMMES.trail },
  { key: "beginner", category: "BEGINNER", photo: PHOTOS_PROGRAMMES.beginner },
  { key: "speed", category: "SPEED", photo: PHOTOS_PROGRAMMES.speed },
  { key: "injury", category: "INJURY", photo: PHOTOS_PROGRAMMES.injury },
  { key: "weightloss", category: "WEIGHT", photo: PHOTOS_PROGRAMMES.weightloss },
];

/**
 * URL Unsplash au format EXACT de la carte (3/4 portrait).
 *
 * La hauteur est IMPOSÉE : sans elle, `fit=crop` laisse Unsplash choisir son recadrage,
 * et il rend le plus souvent un panoramique. C'est ce qui rendait les cartes floues.
 */
const photoCarte = (id: string, largeur: number) =>
  `/img/unsplash/${id}?w=${largeur}&h=${Math.round((largeur * 4) / 3)}&fit=crop&q=82`;

/** Paliers du srcset : 1 colonne (mobile), 2 colonnes, puis 3 colonnes en Retina. */
const LARGEURS_CARTE = [400, 600, 900];

// Les icônes suivent l'ORDRE des dictionnaires. Elles ne sont plus posées sur une tuile
// menthe arrondie : c'est le motif le plus reconnaissable des pages « générées », et
// c'est lui qui faisait amateur bien plus que les textes.
const PILLAR_ICONS: LucideIcon[] = [Bot, Ghost, Zap];
// ⚠️ LA GRILLE SUIT LES ONGLETS DE L'APPLICATION (Cyprien, 22/10/2026 : « voici les
// principaux onglets de mon application, je pense que ça sera plus pertinent »), avec les
// MÊMES icônes que le menu (`components/layout/navigation.ts`) : ce qu'on voit ici, on le
// retrouve tel quel une fois connecté. « Météo réelle » et « Trail Builder » en sont sortis
// à sa demande ; « Smart Journal vocal » aussi, parce que l'écran n'existe plus depuis le
// 30/09/2026 — on ne vend pas ce qu'on a retiré.
const FEATURE_ICONS: LucideIcon[] = [Watch, Heart, Mountain, MapPin, ClipboardList, Trophy, GraduationCap, ShoppingBag, Medal];

// ⚠️ COMPARATEUR DE PRIX ÉTEINT (14/12/2026, `lib/shop/comparateurActif`) : « on ne vend
// pas ce qu'on a retiré ». La carte « Comparateur de chaussures » (rang 7, même rang dans
// les 5 langues, et même libellé que la ligne du palier gratuit — tests/comparateur-masque)
// promet le verdict « ce qui convient à ton kilométrage », qui vit dans la page éteinte.

// ── CHIFFRES DU BANDEAU — chacun est VÉRIFIABLE, aucun n'est décoratif ──────
//  « 10k+ coureurs actifs », « 4,9 ★ de note moyenne » et « 98 % de satisfaction »
//  ont été retirés : la base compte UN profil, et il n'existe ni note ni enquête de
//  satisfaction — trois chiffres inventés sur quatre, affichés au-dessus de la ligne
//  de flottaison d'un site qui vend de la mesure honnête.
//
//  Ce qui reste se recompte :
//   · les courses à venir, comptées en base chaque jour (`(accueil)/layout.tsx`, 25/12/2026 :
//     elles remplacent les « 300+ fiches chaussures ») ;
//   · data/parcours_certifies.json contient 39 000 parcours (relevé du 29/11/2026) ;
//   · buildWeekPlan pose 7 jours de plan glissant ;
//   · .github/workflows/sync-coach.yml demande deux passages par heure — et c'est bien
//     une DEMANDE : mesuré le 02/09/2026, GitHub n'en exécutait qu'un toutes les ~100
//     minutes alors que le fichier en réclamait six. La réactivité réelle vient des
//     alertes d'intervals.icu (athlètes reliés par OAuth ; la route ne lisait pas leur
//     format avant le 16/10/2026) et du sondage de l'onglet ouvert, pas de ce cron.
// Les valeurs vivent dans `lib/brand/stats` — elles étaient recopiées ici ET dans le
// panneau des pages d'auth, qui affichait encore trois chiffres INVENTÉS longtemps
// après leur retrait d'ici. Une seule source, importée des deux côtés.
// Plateformes réellement synchronisables — chacune est justifiée dans le commentaire de
// la section « SYNCHRONISATION » plus bas. Ne rien ajouter ici sans preuve dans le code :
// une marque affichée est une promesse d'intégration.
//
// `logo` désigne un fichier de `public/brands/`. Il reste OPTIONNEL : sans fichier, la
// pastille affiche le NOM en toutes lettres.
//
// ⚠️ CES FICHIERS SONT DES MARQUES DÉPOSÉES. Ils ont été retirés le 21/08/2026, puis
// REMIS le même jour sur décision explicite de Cyprien, après qu'il ait été informé du
// risque : citer le NOM d'une marque pour dire la compatibilité est un usage nominatif
// admis, reproduire son LOGO est encadré par la charte de chaque titulaire — Apple étant
// le plus strict des cinq sur son symbole. C'est un arbitrage assumé, pas un oubli : ne
// pas les retirer « pour bien faire » sans lui en reparler.
//
// Amazfit, Huawei et Polar ont le leur depuis le 25/12/2026 (Cyprien : « mets les vrais
// logos »), pris sur les sites officiels des trois marques, dessin et couleurs intacts
// (seule la marge vide autour d'Amazfit est rognée).
//
// ⚠️ SAUF APPLE, RETIRÉ LE 30/11/2026 (audit juridique, accord de Cyprien). La charte
// d'Apple (« Guidelines for Using Apple Trademarks and Copyrights », lue le 30/11/2026)
// interdit tout logo ou symbole Apple sur un site web : seul le NOM peut dire la
// compatibilité. L'Apple Watch s'affiche donc en toutes lettres, et le fichier
// `public/brands/apple-watch.svg` est supprimé du disque ET du dépôt
// (`tests/licences-cartes.test.ts`). Ne pas le remettre.
// `pousse` = la plateforme peut RECEVOIR la séance du jour, pas seulement livrer les
// données. Les deux sens sont distincts et la page les confondait : sous un titre unique,
/**
 * LES MONTRES, ET RIEN QUE LES MONTRES.
 *
 * ⚠️ DEUX CHANGEMENTS DU 21/08/2026, tous deux voulus par Cyprien avant publication.
 *
 * 1. PLUS DE FICHIERS DE LOGO (ANNULÉ le jour même par Cyprien, voir plus haut). Citer une marque pour dire la compatibilité est un usage
 *    nominatif admis ; reproduire son LOGO ne l'est pas de la même façon — Garmin, Apple
 *    et Suunto publient des chartes qui l'encadrent, et Apple est particulièrement strict
 *    sur son symbole. Le nom en toutes lettres dit exactement la même chose et ne demande
 *    l'autorisation de personne. Le site est mis en vente : ce risque ne vaut pas la
 *    brillance de quelques images.
 *
 * 2. STRAVA RETIRÉ. Ce n'est pas une montre — c'est un journal d'activités. Sa place dans
 *    une rangée de montres laissait croire à un poignet.
 *
 * 3. LES HUIT MARQUES RELIÉES SONT ANNONCÉES (Cyprien, 25/12/2026 : « il y en a d'autres »).
 *    Wahoo, Amazfit, Huawei et Polar avaient quitté la vitrine le 23/08/2026, alors que
 *    l'application continuait de les servir. Elles reviennent, chacune avec ce qu'elle fait
 *    vraiment : les trois premières reçoivent la séance, Polar non (ligne à part).
 *
 * ⚠️ INVARIANT : tout ce que la page promet doit être détecté par l'application
 * (`DESTINATIONS_MONTRE`), et tout ce que l'application sert est annoncé — ou nommé dans
 * `TUES_VOLONTAIREMENT` (`tests/coach.test.ts`), vide aujourd'hui.
 *
 * Zwift reste dans cette liste mais N'EST PAS une pastille (`appli: true`) : il reçoit la
 * séance sans se porter. Il est annoncé sur sa propre ligne.
 *
 * `pousse` = cette marque REÇOIT la séance. Vérifié le 21/08/2026 puis le 23/08/2026 sur
 * l'API intervals.icu elle-même (champs `*_upload_workouts`), pas sur le forum.
 */
const SYNC: { nom: string; logo?: string; passerelle?: boolean; passerelleApp?: string; appli?: boolean; pousse: boolean }[] = [
  { nom: "Garmin", logo: "garmin.svg", pousse: true },
  { nom: "COROS", logo: "coros.png", pousse: true },
  { nom: "Suunto", logo: "suunto.svg", pousse: true },
  { nom: "Wahoo", logo: "wahoo.svg", pousse: true },
  { nom: "Amazfit", logo: "amazfit.svg", pousse: true },
  { nom: "Huawei", logo: "huawei.svg", pousse: true },
  // ⚠️ POLAR LIT SANS RECEVOIR. Revenu dans la vitrine le 25/12/2026 (retiré le 23/08/2026) :
  // ses sorties arrivent, par intervals.icu ou par la liaison directe. `pousse` RESTE FAUX et
  // sa ligne dit que la séance se suit dans l'application.
  //
  // POURQUOI IL NE PEUT PAS RECEVOIR, vérifié sous quatre angles le 23/08/2026 :
  //  1. API intervals.icu : cinq champs `polar_*`, tous en lecture
  //     (`polar_sync_activities`, `polar_download_wellness`, `polar_scope`,
  //     `polar_sync_activity_types`, `polar_wellness_keys`). Aucun `polar_upload_workouts`,
  //     alors que SEPT autres plateformes l'exposent.
  //  2. ⚠️ LA PREUVE QUI COMPTE, chez POLAR et non chez intervals.icu : son API la plus
  //     récente — AccessLink Dynamic API v4 — est intégralement EN LECTURE SEULE. Toutes
  //     ses portées se terminent par `:read`. Il existe un `training_targets:read` : on
  //     peut LIRE les séances planifiées d'un athlète, jamais en créer une. Aucun point
  //     d'entrée d'écriture n'existe. Personne ne peut contourner ça.
  //  3. La seule chaîne qui marche est l'accord PRIVÉ Polar↔TrainingPeaks (mars 2025,
  //     toujours en bêta), négocié d'entreprise à entreprise comme ceux de Strava et
  //     komoot — pas une API ouverte. Ni intervals.icu ni Pacevo n'y ont accès. Et même
  //     là, Polar ne gère pas les PLAGES de cible, contrairement à Garmin, Suunto, COROS
  //     et Apple.
  //  4. Aucune passerelle tierce n'existe, et c'est STRUCTUREL : sur iOS, WorkoutKit est
  //     une API ouverte, donc un tiers a pu bâtir « Intervals Companion ». Polar n'a
  //     aucune porte équivalente côté montre. C'est toute la différence entre les deux.
  //
  // Passer `pousse` à vrai le jour où Polar publiera une API d'écriture, pas avant.
  { nom: "Polar", logo: "polar.svg", pousse: false },
  // Apple n'a AUCUN champ chez intervals.icu, dans aucun sens — revérifié sur l'API le
  // 23/08/2026 : 162 champs, pas un seul `apple*`. Mais « pas de champ » ne veut PAS dire
  // « ne reçoit pas », et la page l'a laissé croire jusqu'au 23/08/2026 : l'Apple Watch
  // n'apparaissait que dans la ligne de LECTURE, si bien qu'un porteur d'Apple Watch
  // pouvait conclure que sa montre ne recevrait jamais de séance. C'est faux depuis la v3
  // d'« Intervals Companion » (application iOS TIERCE, auteur `spmcewen`, annoncée le
  // 09/03/2026, v3.3.1 le 11/08/2026) : elle lit le calendrier intervals.icu, convertit la
  // séance planifiée et l'envoie à la montre — donc celle que Pacevo y écrit.
  //
  // `passerelleApp` porte le nom de l'application. Il est là pour que la ligne affichée et
  // la note du dessous ne puissent pas nommer deux applications différentes.
  //
  // ⚠️ `pousse` RESTE FAUX, et ce n'est pas une contradiction : ce drapeau dit « intervals.icu
  // sait pousser vers cette plateforme ». Le mettre à vrai ferait entrer Apple dans la ligne
  // des montres à côté de Garmin — une chaîne sans aucune étape à côté d'une chaîne qui
  // exige d'installer une application tierce que ni Pacevo ni intervals.icu ne contrôlent.
  { nom: "Apple Watch", passerelle: true, passerelleApp: "Intervals Companion", pousse: false },
  // Reçoit la séance sans être une montre : pas de pastille, ligne à part.
  { nom: "Zwift", appli: true, pousse: true },
];
export default function LandingPage() {
  const { lang, t } = useT();
  const L = LANDING[lang] ?? LANDING.fr;
  const [activeCategory, setActiveCategory] = useState("ALL");
  const [periode, setPeriode] = useState<"mois" | "an">("mois");
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // ⚠️ REPLI DE LA PHOTO D'ACCUEIL (30/11/2026, constat de Cyprien sous Safari : le hero
  // s'affichait parfois tout NOIR, texte présent, photo absente). Les fichiers sont sains
  // et se décodent ; c'est le décodage AVIF/WebP du navigateur qui échoue par moments. Si
  // l'image n'a rien pu peindre (`naturalWidth` à 0), on retire les sources AVIF/WebP et
  // le navigateur retombe sur le JPEG, que tous savent lire. Vérifié aussi après
  // l'hydratation : l'erreur a pu survenir AVANT que React n'écoute `onError`.
  const [heroRepli, setHeroRepli] = useState(false);
  const heroImg = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = heroImg.current;
    if (img && img.complete && img.naturalWidth === 0) setHeroRepli(true);
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Nav adaptative : transparente sur le hero, solide au scroll OU menu mobile ouvert.
  const solidNav = scrolled || menuOpen;
  // OMBRE PORTÉE SUR LE TEXTE DE LA BARRE, pas un voile plus sombre sur la photo. Le
  // bandeau du haut avait déjà été monté à 0,68 pour « Connexion », puis redescendu à 0,58
  // quand il a fallu éclaircir l'image : deux exigences qui se contredisent tant qu'on
  // traite le FOND. Une silhouette noire sur une piste rouge n'a de toute façon aucun
  // contraste stable — il change à chaque pixel, et aucun réglage de voile ne le rattrape
  // partout. L'ombre, elle, suit la lettre.
  const navOmbre = solidNav ? "" : "[text-shadow:0_1px_8px_rgba(0,0,0,0.75)]";
  const navLink = solidNav ? "hover:text-zinc-900 transition-colors" : `hover:text-white transition-colors ${navOmbre}`;

  const filtered = activeCategory === "ALL" ? PROGRAMS : PROGRAMS.filter((p) => p.category === activeCategory);
  // Compte illisible : la case disparaît, jamais une valeur de repli.
  const courses = useCoursesAVenir();
  const stats = [
    { valeur: CHIFFRES.parcours, nom: L.stats.routes },
    { valeur: chiffreAffiche(CHIFFRES.plan, lang), nom: L.stats.plan },
    ...(courses != null ? [{ valeur: fmtNombre(courses, lang, 0), nom: L.stats.races }] : []),
    { valeur: CHIFFRES.gratuit, nom: L.stats.gratuit },
  ];

  return (
    <div className="min-h-screen bg-white font-sans text-zinc-900 antialiased">
      {/* ── L'ENTITÉ « PACEVO » POUR LES MOTEURS (08/11/2026) ──
          Google corrigeait « pacevo » en « pancevo » (ville serbe) et pacevo.fr n'était pas
          en première page. L'accueil ne portait ni canonique ni donnée structurée : voir
          `lib/brand/entite`. La canonique est posée ICI parce que cette page est un
          composant client (pas d'export `metadata`) et qu'une canonique dans le layout
          racine serait HÉRITÉE par toutes les pages sans la leur : /contact, /avis ou
          /notre-histoire se déclareraient alors des doublons de l'accueil. React 19 remonte
          ce `<link>` dans le `<head>`, au rendu serveur compris. */}
      <link rel="canonical" href={SITE_URL} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdMarque() }} />

      {/* ── NAV ── */}
      {/* La barre reste TRANSPARENTE sur le hero. Un fond en verre dépoli sombre avait été
          essayé pour séparer le texte des silhouettes : il réglait la collision, mais posait
          un bandeau brun en travers du haut de l'image — le remède se voyait plus que le
          mal. Le décalage de « Connexion » ci-dessous suffit. */}
      {/* ⚠️ `transition` sur une barre FIXE animée AU DÉFILEMENT anime aussi la
          position et la taille : le navigateur recalcule à chaque image, pendant que
          l'utilisateur fait défiler. Seules la couleur de fond et la bordure changent
          ici — on ne déclare qu'elles, et le défilement redevient franc. */}
      <nav className={`fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300 ${solidNav ? "bg-white/90 backdrop-blur-xl border-b border-zinc-200/70" : "bg-transparent"}`}>
        {/* DEUX RÉGLAGES INDÉPENDANTS, à ne pas confondre — je les avais liés à tort.

            1. `max-w-none` + padding court : la barre ne suit PLUS la largeur de contenu
               du site. Le `Container` vaut `max-w-6xl` centré (1 152 px) ; sur un écran de
               1 440 il restait 144 px de marge AVANT les 32 px de padding, et le logo
               démarrait à 176 px du bord. Une barre de navigation n'est pas du contenu :
               elle borde la page, elle part donc du bord. Le logo tombe à 32 px.

            2. Les liens restent CENTRÉS SUR LA FENÊTRE, via une grille à trois colonnes
               dont les deux extérieures ont la même largeur (`1fr`). Les coller au logo
               les faisait dépendre de la longueur des libellés : « Fonctionnalités » (FR)
               contre « Features » (EN) déplaçait tout le bloc à chaque langue. Le centre
               géométrique, lui, ne bouge pas. */}
        <Container className="grid h-16 max-w-none grid-cols-[auto_1fr_auto] items-center gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 justify-self-start" onClick={() => setMenuOpen(false)}>
            <Logo size={30} />
            <Wordmark tone={solidNav ? "dark" : "light"} className={`text-xl ${navOmbre}`} />
          </Link>
          {/*
            LE BLOC DE LIENS EST ALIGNÉ SUR UNE FRONTIÈRE FIXE, JUSTE AVANT LA TOUR.

            ⚠️ LE CENTRAGE SUR LA FENÊTRE EST GÉOMÉTRIQUEMENT IMPOSSIBLE ICI, ET C'EST UN
            CALCUL, PAS UN AVIS. Le bord gauche de la tour est à ~60 % dans le pire cas. Un
            bloc centré sur 50 % est symétrique : pour finir avant 60 %, il doit faire moins
            de 20 % de large.

              6 liens (allemand)   42,5 %   →  28,8 % à 71,2 %   sur la tour
              6 liens (français)   40,0 %   →  30,0 % à 70,0 %   sur la tour
              4 liens (français)   26,4 %   →  36,8 % à 63,2 %   sur la tour
              3 liens              20,0 %   →  40,0 % à 60,0 %   à la limite

            Il faudrait descendre à TROIS liens.

            ⚠️ ET LE CENTRAGE PAR `justify-center` FAIT DÉPENDRE LA POSITION DE LA LANGUE.
            Un bloc centré s'étend des DEUX côtés : « Unsere Geschichte » finit 4 points
            plus à droite que « Notre histoire ». Régler la marge pour le français la
            rendait fausse en allemand, et l'inverse.

            ⚠️ UNE RÉSERVE CALCULÉE DEPUIS LE GROUPE DE DROITE DÉRIVE AUSSI, pour la même
            raison : ce groupe mesure 278 px en anglais et 354 px en espagnol. Toute mesure
            prise « depuis la droite » hérite donc de cet écart de 76 px.

            D'où le choix : le bloc est sorti du flux (`absolute`) et son bord DROIT est
            posé sur une frontière en `vw`. Cette frontière ne dépend ni de la langue, ni de
            la largeur de l'écran, ni des autres éléments de la barre. Le bloc grandit vers
            la gauche selon les libellés — du côté où il y a de la place.

            ⚠️ DEUX FRONTIÈRES, PARCE QUE LA TOUR BOUGE AVEC LA FORME DE LA FENÊTRE. Sur une
            fenêtre large (rapport ≥ 16/10) la tour reste à 62 % : le bloc peut aller
            jusqu'à 59,5 %. Sur une fenêtre haute, le rognage la tire jusqu'à 60,0 % : le
            bloc s'arrête alors à 58 %. Dans les deux cas il reste ~2 points de marge.
          */}
          <div className={`absolute top-0 right-[42vw] hidden h-16 items-center gap-6 text-sm font-medium xl:flex [@media(min-aspect-ratio:16/10)]:right-[40.5vw] ${solidNav ? "text-zinc-500" : "text-white/80"}`}>
            <a href="#programmes" className={navLink}>{L.nav.programs}</a>
            <a href="#features" className={navLink}>{L.nav.features}</a>
            <a href="#tarifs" className={navLink}>{L.nav.pricing}</a>
            <Link href="/blog" className={navLink}>{L.nav.blog}</Link>
            <Link href="/avis" className={navLink}>{L.nav.reviews}</Link>
            <Link href="/notre-histoire" className={navLink}>{L.nav.story}</Link>
          </div>
          {/* ORDRE : Connexion → Essai gratuit → Langue, comme sur les barres de nav qui
              fonctionnent (campus.coach entre autres). Le sélecteur de langue était
              coincé ENTRE les liens de navigation et les actions de compte : il coupait
              en deux un groupe qui doit se lire d'un bloc (« je me connecte / je
              m'inscris »), et donnait le premier rang à un réglage qu'on ouvre une fois
              dans sa vie. Il passe en bout de chaîne, après le bouton, où l'œil le
              trouve quand il le cherche sans le heurter quand il ne le cherche pas. */}
          <div className="flex items-center justify-self-end gap-2">
            {/* `mr-6` : « Connexion » tombait pile sur le bras levé d'une silhouette. On
                l'écarte du bouton, ce qui le décale d'autant vers la gauche et le sort de
                l'ombre. ⚠️ Ce réglage vaut pour une fenêtre large : la photo est en
                `object-cover`, donc la silhouette se déplace avec la taille de l'écran. Ce
                n'est pas une garantie à toutes les largeurs, c'est un cadrage. */}
            <Link href="/login" className={`hidden xl:inline-flex rounded-lg px-2.5 py-2 text-sm font-medium transition-colors xl:mr-4 2xl:mr-6 ${solidNav ? "text-zinc-600 hover:text-zinc-900" : `text-white hover:text-white ${navOmbre}`}`}>
              {L.nav.login}
            </Link>
            {/* Sur la photo, ce bouton était un rectangle BLANC PLEIN posé en haut à
                droite : il découpait un trou dans l'image et masquait l'ombre du coureur
                qui passe à cet endroit. En verre dépoli, il reste parfaitement lisible
                (bord blanc + flou) tout en laissant voir la piste au travers. Il ne
                devient plein — et sombre — qu'une fois la barre solide au défilement,
                là où il n'y a plus de photo à cacher. */}
            <Link
              href="/signup"
              // `whitespace-nowrap` : sur 375 px, la colonne de droite se resserrait
              // assez pour couper « Essai gratuit » en deux lignes, ce qui gonflait la
              // barre à 80 px de haut et écrasait tout le reste.
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition duration-300 sm:px-4 sm:py-2 sm:text-[13px] ${
                solidNav
                  ? "bg-zinc-900 text-white hover:bg-zinc-800"
                  : "border border-white/55 bg-white/15 text-white backdrop-blur-md hover:border-white/80 hover:bg-white/25"
              }`}
            >
              {L.nav.trial} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            {/* Le trait sépare les actions de compte du sélecteur de langue. Sous 1 280 px,
                « Connexion » est passé dans le menu déroulant : il ne sépare donc plus rien,
                et les ~24 px qu'il coûte (trait + deux espacements) poussaient le groupe de
                droite SUR la tour Eiffel — 0,6 point de marge à 1 024 × 1 000. */}
            <span aria-hidden className={`hidden xl:block h-4 w-px ${solidNav ? "bg-zinc-200" : "bg-white/25"}`} />
            <LanguageSwitcher light={!solidNav} />
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Menu"
              className={`xl:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${solidNav ? "text-zinc-700 hover:bg-zinc-100" : "text-white hover:bg-white/10"}`}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </Container>

        {/* Menu mobile */}
        {menuOpen && (
          <div className="xl:hidden border-t border-zinc-200 bg-white">
            <Container className="flex flex-col py-2 text-sm font-medium text-zinc-700">
              {[
                { href: "#programmes", label: L.nav.programs },
                { href: "#features", label: L.nav.features },
                { href: "#tarifs", label: L.nav.pricing },
                { href: "/blog", label: L.nav.blog },
                { href: "/avis", label: L.nav.reviews },
                { href: "/notre-histoire", label: L.nav.story },
                { href: "/login", label: L.nav.login },
              ].map((l) => (
                <a key={l.href} href={l.href} onClick={() => setMenuOpen(false)} className="py-2.5 hover:text-[#059669] transition-colors">
                  {l.label}
                </a>
              ))}
            </Container>
          </div>
        )}
      </nav>

      {/* ── HERO ── plein cadre, photo de piste immersive */}
      <section className="relative flex min-h-screen items-end overflow-hidden">
        {/* ⚠️ LA PHOTO A ÉTÉ REDRESSÉE DE −0,40°, ET C'EST MESURÉ, PAS ESTIMÉ.
            Sur la version précédente, l'immeuble central penchait de 1,00° pendant que la
            clôture du stade penchait de +1,55° dans l'AUTRE sens : 2,55° d'écart entre
            zones, donc des perspectives incompatibles qu'aucune rotation ne pouvait
            corriger. La photo régénérée en 2 752 px ramène cet écart à 0,65° — la
            perspective est enfin COHÉRENTE, et une rotation globale devient valable.
            −0,40° est l'angle qui minimise le résidu : 0,70° → 0,35°, pour 2,25 % de
            recadrage seulement.

            ⚠️ ON RÉDUIT PUIS ON RENFORCE, dans cet ordre. La source fait 2 741 px et les
            tailles servies 750 à 1 920 : la réduction adoucit, donc le masque flou
            s'applique à la taille de SORTIE. L'inverse — renforcer la grande puis réduire —
            gaspille le renforcement et crée de l'aliasing. (C'était le bon ordre sur
            l'ancienne image, dont la source était déjà à la taille finale ; il ne l'est
            plus ici.)

            ⚠️ ET LE 1 920 px EXISTE ENFIN. Il était impossible avec l'ancien fichier de
            1 399 px — le produire aurait été un agrandissement, donc une netteté inventée.
            Avec 2 741 px de source, c'est une vraie réduction. */}
        {/*
          ⚠️ LE 2 560 EXISTE PARCE QU'UN ÉCRAN RETINA DEMANDE DEUX FOIS PLUS DE PIXELS QUE
          SA LARGEUR CSS, ET C'EST MESURÉ SUR LE SITE EN LIGNE : sur une fenêtre de 1 280 px
          avec `devicePixelRatio: 2`, la dalle affiche 2 560 pixels physiques. On n'en
          servait que 1 920, que le navigateur ÉTIRAIT — il ne restituait alors que 82,2 %
          du détail fin du fichier maître (mesuré par l'énergie des hautes fréquences sur la
          zone la plus structurée de l'image). Le 2 560 en rend 100,3 %, POUR MOINS D'OCTETS :
          200 Ko contre 316. Plus net et plus léger à la fois, parce qu'un encodeur travaille
          mieux sur des pixels réels que sur un agrandissement.

          ⚠️ ET IL EST MOINS RENFORCÉ QUE LES AUTRES, VOLONTAIREMENT. Le masque flou compense
          l'adoucissement de la RÉDUCTION : de 2 741 à 750 px elle est brutale, de 2 741 à
          2 560 elle est presque nulle. Appliquer ici les 40 % utilisés pour les petites
          tailles poussait le détail à 130 % du maître — ce n'est pas de la netteté, c'est un
          liseré ajouté autour de chaque arête. 10 % ramène à 100,3 %.

          Le JPEG s'arrête à 1 920 : c'est le repli des navigateurs qui ne lisent ni AVIF ni
          WebP, et un 2 560 y pèserait 748 Ko. Leur servir trois quarts de mégaoctet pour
          gagner de la finesse serait un mauvais échange.
        */}
        <picture>
          {!heroRepli && <source type="image/avif" srcSet="/hero-paris-750.avif 750w, /hero-paris.avif 1400w, /hero-paris-1920.avif 1920w, /hero-paris-2560.avif 2560w" sizes="100vw" />}
          {!heroRepli && <source type="image/webp" srcSet="/hero-paris-750.webp 750w, /hero-paris.webp 1400w, /hero-paris-1920.webp 1920w, /hero-paris-2560.webp 2560w" sizes="100vw" />}
          <img
            ref={heroImg}
            onError={() => setHeroRepli(true)}
            src="/hero-paris.jpg"
            srcSet="/hero-paris-750.jpg 750w, /hero-paris.jpg 1400w, /hero-paris-1920.jpg 1920w"
            sizes="100vw"
            alt={t("alt.piste")}
            /*
              ⚠️ `object-[65%_50%]` ANCRE LA TOUR EIFFEL, ET C'EST DU CALCUL, PAS DU GOÛT.
              `object-cover` rogne l'image sur les côtés quand la fenêtre est plus « haute »
              que la photo, en gardant le CENTRE. Conséquence : un point de l'image se
              DÉPLACE à l'écran selon le format de la fenêtre. Mesuré sur la tour, qui
              occupe 62,0 % à 67,9 % de la largeur de l'image dans la bande de la nav :

                fenêtre      la tour se retrouve à     sous « Connexion » ?
                1920×1080    62,1 % → 68,1 %           non
                1280×800     63,4 % → 70,1 %           non
                1280×900     65,1 % → 72,6 %           OUI
                1100×900     67,6 % → 76,3 %           OUI

              Sous un rapport de 1,49, la tour passait donc sous les boutons de droite — et
              aucun agencement de la barre n'y pouvait rien, puisque la cible bougeait.

              Fixer l'ancrage à la fraction où vit la tour (65 %) la rend IMMOBILE à
              l'écran : un point à la fraction X reste à X quel que soit le rognage. Le
              cadrage change de 1,6 % de largeur sur une fenêtre courante — invisible.

              ⚠️ SEULEMENT À PARTIR DE `lg` (1 024 px), ET C'EST DÉLIBÉRÉ. Sous cette
              largeur, le rognage devient si fort qu'il ne reste qu'un tiers de la photo :
              ancrée à 65 %, la tour viendrait se planter au MILIEU de l'écran du téléphone,
              juste derrière le bouton d'essai. Au centrage par défaut elle glisse au
              contraire vers le bord droit, presque hors cadre — ce que les captures
              mobiles montrent, et qui fonctionne. On ne corrige donc que là où le défaut
              existe.
            */
            fetchPriority="high"
            /*
              ⚠️ `sync`, PAS `async` (30/11/2026). En décodage asynchrone, Safari peignait
              parfois le hero avant d'avoir décodé la grande variante, et la zone restait
              NOIRE (capture de Cyprien). C'est l'image principale de la page : la décoder
              avec la peinture ne retarde rien d'utile, elle est attendue de toute façon.
            */
            decoding="sync"
            /*
              ⚠️ MOBILE ANCRÉ À 70 %, ET C'EST UN CHOIX DE COMPOSITION DE CYPRIEN (14/09/2026).
              Au centrage par défaut, la bande verticale visible sur un téléphone tombait sur
              des immeubles anonymes : la TOUR EIFFEL et les DEUX COUREURS — tout l'intérêt de
              la photo — étaient rognés hors cadre. Vérifié en rendant l'image réelle en
              390×812 : à 70 %, la tour est cadrée en haut et les deux coureurs ENTIERS en bas
              (à 78 % le coureur de gauche est coupé, à 60 % la tour l'est). L'ancien commentaire
              redoutait la tour « au milieu, derrière le bouton Essai » : le bandeau sombre du
              haut la couvre déjà, et la composition iconique vaut ce léger recouvrement.
            */
            className="absolute inset-0 h-full w-full object-cover object-[64%_50%] lg:object-[65%_50%]"
          />
        </picture>
        {/* ⚠️ ALLÉGÉS DE NOUVEAU LE 10/09/2026, sur un constat de Cyprien : la nouvelle photo
            de Paris rendait trop sombre. Les voiles étaient calés sur l'ANCIENNE image — une
            piste vue du dessus, mate et sans ciel. La nouvelle a un ciel clair et une pelouse
            vive : le même voile qui asseyait le texte sur l'ancienne éteint celle-ci.

            0,70 → 0,45 en bas, 0,24 → 0,12 au milieu. Ce n'est pas un renoncement à la
            lisibilité : elle est REPORTÉE sur les ombres portées du titre et du paragraphe,
            renforcées d'autant juste en dessous. Une ombre suit la LETTRE ; un voile éteint
            toute la photo pour protéger trois lignes de texte. */}
        {/*
          ⚠️ LES OPACITÉS DE TAILWIND NE VONT QUE DE 5 EN 5, ET S'EN ÉCARTER NE PRODUIT
          RIEN — SANS ERREUR NI AVERTISSEMENT. Vérifié le 10/09/2026 sur le site en ligne :
          deux de ces trois voiles rendaient `background-image: none`.

            demandé          généré ?   effet réel
            from-black/44    NON        le voile du haut n'existait pas du tout
            via-black/14     NON
            from-black/52    NON        le voile mobile n'existait pas du tout
            to-black/28      NON
            via-black/12     NON        le voile du bas perdait son point milieu

          L'échelle `opacity` de Tailwind 3.4 vaut exactement 0, 5, 10 … 100. Une valeur
          hors échelle exige les crochets (`from-black/[0.44]`) ; écrite en clair, la classe
          n'est jamais engendrée et le dégradé disparaît. Le typage ne voit rien : une
          classe CSS est une chaîne de caractères.

          Conséquence concrète, celle que Cyprien a vue : en haut de la page, la barre de
          navigation en blanc reposait directement sur le ciel clair de la photo. Et sur
          téléphone, le texte du hero se posait sur la photo NUE, sans aucun voile.

          Toutes les valeurs ci-dessous sont désormais sur l'échelle, et `tests/opacites.test.ts`
          refuse toute classe hors échelle.
        */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/25 to-transparent" />
        {/* VOILE LATÉRAL — il manquait, et c'est toute l'explication du texte « qui dépasse
            sur les coureurs ». Le hero n'avait qu'un dégradé du BAS et un bandeau du HAUT :
            au milieu de l'image, à hauteur du titre et du paragraphe, la photo était à nu.
            Les silhouettes passent précisément là. Ce voile assombrit les deux tiers
            GAUCHES, où vit le texte, et s'éteint avant les coureurs — la photo n'est pas
            retouchée, on lui pose seulement un fond de lecture.

            ⚠️ SUR MOBILE il ne peut pas s'éteindre : à 375 px le texte occupe toute la
            largeur, donc il TOMBE sur les silhouettes quoi qu'on fasse. Le voile garde
            donc un plancher (`to-black/40`) en dessous de `sm`, et ne va vers le
            transparent qu'à partir du moment où la colonne de texte s'arrête avant les
            coureurs. */}
        {/* VOILE LATÉRAL RETIRÉ SUR GRAND ÉCRAN. C'était lui, et lui seul, qui rendait la
            gauche plus sombre que la droite : un dégradé noir de 70 % posé sur les deux
            tiers gauches pour asseoir le texte. Le titre et le paragraphe portent désormais
            leur propre ombre portée — elle suit la lettre au lieu d'éteindre un tiers de la
            photo, et c'est suffisant. La piste a la même lumière d'un bord à l'autre.
            ⚠️ Il reste SOUS `sm` : à 375 px le texte occupe toute la largeur et passe sur
            les silhouettes ; sans fond, une ligne sur deux devient illisible. */}
        {/* ⚠️ ALLÉGÉ AUSSI, MAIS MOINS QUE LE BUREAU — 0,70/0,55/0,40 → 0,52/0,40/0,28.
            Vu à l'écran : en n'éclaircissant que le bureau, le mobile restait franchement
            plus sombre et le site avait deux ambiances. Il garde néanmoins plus de voile,
            et ce n'est pas une inconséquence : à 375 px le texte occupe TOUTE la largeur,
            il passe donc sur les coureurs et sur la pelouse claire, sans le moindre endroit
            où s'écarter. Le bureau, lui, garde sa colonne de texte à gauche des silhouettes. */}
        <div className="absolute inset-y-0 left-0 w-full bg-gradient-to-r from-black/40 via-black/30 to-black/20 sm:hidden" />
        {/* Bandeau du haut : il donne au texte de la barre un fond assez sombre pour tenir,
            sans couvrir plus que la barre elle-même. */}
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/35 via-black/10 to-transparent" />

        <Container className="relative z-10 pb-[40vh] pt-28 sm:pb-24">
          {/* Le titre est désormais une LIGNE DE MARQUE identique dans les cinq langues, ce
              qui supprime la contrainte qui gouvernait cette mise en page : il fallait
              auparavant dimensionner sur le pire cas (l'allemand réclamait 872 px là où le
              français tenait dans 602), d'où un corps rabattu à 64 px. Deux mots courts et
              invariants tiennent partout — le titre peut donc reprendre la taille qu'un
              hero mérite. Le sous-titre, lui, change toujours de langue et garde sa
              largeur de lecture. */}
          <div className="max-w-xl lg:max-w-2xl">
            {/* Ombre portée sur le TEXTE plutôt qu'un voile plus sombre sur la photo : éclaircir
                l'image (demandé) et garder du contraste sont contradictoires tant qu'on
                traite le fond. L'ombre agit là où il faut — sous les lettres — et laisse la
                piste lumineuse partout ailleurs. */}
            <h1 className="text-[2.9rem] font-semibold leading-[1.03] tracking-tight text-white [text-shadow:0_2px_22px_rgba(0,0,0,0.72)] sm:text-6xl md:text-7xl lg:text-[5.25rem]">
              {/* Le nom de la marque, pour les lecteurs d'écran et les moteurs : le titre
                  visible est la ligne de marque (« Pace Your Evolution »), qui ne dit
                  jamais « Pacevo ». Invisible à l'écran, le dessin du hero ne bouge pas. */}
              <span className="sr-only">{NOM_MARQUE} — </span>
              {L.hero.titleA}<br />{L.hero.titleB}
              {/* Le mot accentué porte la seconde moitié du nom (« Evo ») : on lui donne
                  le vert du wordmark et une ombre portée, sans quoi l'émeraude sur une
                  piste rouge perd son contraste dès que le soleil de la photo passe
                  derrière. */}
              {/* Plus de point final : « Pace Your Evolution » est une ligne de marque,
                  pas une phrase. Un point la referme comme une affirmation banale. */}
              <span className="text-[#34d399] [text-shadow:0_2px_26px_rgba(0,0,0,0.55)]">{L.hero.accent}</span>
            </h1>
            {/* Largeur MESURÉE, pas choisie : à `lg:max-w-xl` la plus longue ligne finissait à
                750 px alors que la première silhouette commence vers 738. `max-w-lg` la
                ramène à 688 px — le texte s'arrête avant les coureurs, sans dépendre du
                voile pour rester lisible. */}
            {/* ⚠️ DEUX SOUS-TITRES, ET C'EST VOULU (retour de Cyprien, 14/09/2026). Sur mobile,
                le paragraphe complet couvrait les coureurs et « faisait chargé » : on n'affiche
                qu'UNE phrase courte, qui laisse le sujet respirer. Le paragraphe complet reste
                sur desktop, où la colonne de texte tient à gauche des silhouettes. */}
            <p className="mt-5 max-w-lg text-[16px] leading-relaxed text-white [text-shadow:0_1px_14px_rgba(0,0,0,0.88)] sm:hidden">
              {L.hero.subtitleShort}
            </p>
            <p className="mt-6 hidden max-w-lg text-[17px] leading-relaxed text-white [text-shadow:0_1px_14px_rgba(0,0,0,0.88)] sm:block">
              {L.hero.subtitle}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/signup" className="inline-flex items-center gap-2 rounded-xl bg-white px-7 py-3.5 text-base font-semibold text-zinc-900 transition-colors hover:bg-white/90">
                {L.hero.ctaPrimary} <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            {/* ⚠️ ICI, ET PAS SEULEMENT DANS LE PIED DE PAGE. Ils y étaient d'abord — à
                16 030 pixels du haut sur une page qui en fait 17 467. Personne ne les
                voyait, moi compris tant que je ne les avais pas cherchés au bon endroit.
                Un lien de téléchargement qu'il faut dérouler toute la page pour trouver
                ne sert à rien : sa place est sous le premier bouton. Ils restent AUSSI
                en pied de page, comme sur la plupart des sites. */}
            <StoreBadges className="mt-6" ton="clair" />
          </div>
        </Container>
        {/* Fondu du bas de la photo vers le vert de la liste d'attente.
            ⚠️ IL ÉTAIT LINÉAIRE, ET IL MANGEAIT LA PHOTO. `from-transparent to-emerald-600`
            sur 128 px : à mi-hauteur le voile était déjà à ~50 % d'opacité, donc la piste
            d'athlétisme — le sujet même de l'image — disparaissait sous une bande verte,
            sur téléphone comme sur ordinateur. Le fondu servait à supprimer une coupure
            nette ; il en créait une autre, juste plus large.
            La courbe monte donc TARD : quasi nulle sur les deux premiers tiers, elle ne
            ferme sur l'émeraude que dans les derniers pixels. Le raccord reste invisible
            parce que la dernière étape vaut EXACTEMENT #059669 — la couleur par laquelle
            commence `WaitlistSection`. Changer l'une sans l'autre rouvre la bande.
            ⚠️ ET LE DÉGRADÉ EST EN STYLE INLINE, PAS EN CLASSE TAILWIND. Première tentative
            écrite en `bg-[linear-gradient(...)]` : `getComputedStyle` rendait
            `background-image: none`. La classe existait dans le DOM, le compilateur n'en
            avait produit AUCUN CSS, et rien ne le signalait — même famille de panne que les
            opacités hors échelle qui ont motivé tests/opacites.test.ts. Un fondu qui ne rend
            rien ne se voit pas : il ramène juste la coupure nette qu'on cherchait à enlever.
            Un style inline ne passe par aucun compilateur, donc il ne peut pas disparaître.
            z entre la photo (z-0) et le contenu (z-10) → texte et badges restent lisibles. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-20 sm:h-32"
          style={{
            // Dernière étape = EXACTEMENT #059669, la couleur par laquelle commence
            // `WaitlistSection`. Les deux doivent bouger ensemble, sinon la bande revient.
            backgroundImage:
              "linear-gradient(to bottom, rgba(5,150,105,0) 0%, rgba(5,150,105,0.04) 62%, rgba(5,150,105,0.30) 85%, rgba(5,150,105,0.70) 95%, #059669 100%)",
          }}
        />
      </section>

      {/* ── LISTE D'ATTENTE (avant-lancement) ── juste après le hero, pour capter le visiteur
          tant qu'il est intéressé. Ne collecte que des e-mails (aucun paiement, aucune société
          requise) : bâtir l'audience à contacter le jour du lancement. */}
      <WaitlistSection />

      {/* ── SYNCHRONISATION ── une bande dédiée plutôt qu'une ligne de texte pâle noyée
          sous le CTA, où elle passait pour une mention légale.

          ⚠️ CHAQUE MARQUE EST VÉRIFIÉE À LA SOURCE, dans les DEUX SENS — voir le détail
          plateforme par plateforme sur `SYNC` en haut de ce fichier. Les preuves viennent
          du forum officiel intervals.icu et de notre propre code, jamais d'une supposition.
          Ne jamais ajouter une marque ici sans avoir vérifié les deux sens : afficher un
          logo, c'est promettre une intégration, et promettre l'envoi d'une séance à une
          plateforme qui ne peut pas la recevoir est le pire des deux mensonges. */}
      <Container className="pt-14 sm:pt-16">
        <p className="text-center text-[11px] font-semibold text-zinc-500 first-letter:uppercase">
          {L.sync.title}
        </p>
        {/* Grille 2 puis 4 colonnes : huit pastilles sur une ligne débordent, et la dernière restait seule. */}
        <div className="mx-auto mt-6 grid max-w-3xl grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {SYNC.filter((m) => !m.appli).map((m) => (
            <span
              key={m.nom}
              className="inline-flex h-14 items-center justify-center rounded-2xl border border-zinc-200 bg-white px-5 text-sm font-semibold text-zinc-700 shadow-sm transition-colors hover:border-zinc-300 first-letter:uppercase"
            >
              {m.logo
                // eslint-disable-next-line @next/next/no-img-element
                // Hauteur ET largeur bornées : les mots-symboles n'ont pas du tout le même
                // rapport (Suunto est deux fois plus ramassé que les plus longs). À hauteur
                // constante, le plus large paraîtrait deux fois plus imposant ; à largeur
                // constante, deux fois plus petit. Borner les DEUX avec `object-contain`
                // égalise la surface perçue, quelle que soit la marque affichée.
                ? <img src={`/brands/${m.logo}`} alt={m.nom} className="h-6 w-auto max-w-[112px] object-contain" loading="lazy" />
                : m.nom}
              {m.passerelle && <span className="ml-1 -translate-y-1 text-[11px] font-semibold text-zinc-500">*</span>}
            </span>
          ))}
        </div>
        {/* LES DEUX SENS, DITS SÉPARÉMENT. Sous un titre unique, les logos alignés laissaient
            croire que chacun fait la même chose. C'était faux dans un sens sur deux, et deux
            marques l'ont prouvé chacune à sa façon : Strava est un journal d'activités, il
            n'y a rien à lui envoyer ; Polar lit sans jamais pouvoir recevoir. Les taire,
            c'était promettre à leur porteur une séance qui n'arriverait jamais au poignet.
            Les lignes restent donc séparées : Polar a la sienne (depuis le 25/12/2026), et
            l'Apple Watch arrive au poignet par un chemin qui n'est pas celui de Garmin.
            La liste des marques est DÉRIVÉE de `SYNC`, jamais recopiée : ajouter demain une
            plateforme qui reçoit met la ligne à jour toute seule. */}
        <div className="mx-auto mt-7 max-w-2xl space-y-2 text-center text-xs leading-relaxed text-zinc-500">
          <p>
            <span className="font-semibold text-zinc-700">{L.sync.read}</span>{" "}
            {L.sync.readValue.replace("{n}", String(SYNC.filter((m) => !m.appli).length))}
          </p>
          <p>
            <span className="font-semibold text-zinc-700">{L.sync.push}</span>{" "}
            {SYNC.filter((m) => m.pousse && !m.appli).map((m) => m.nom).join(", ")}
          </p>
          {/* ── LA PASSERELLE, SUR SA PROPRE LIGNE ──────────────────────────────────
              Enterrer cette information dans la note grise revenait à la cacher : l'Apple
              Watch ne figurait que dans la ligne de LECTURE, et son porteur en déduisait
              que sa montre ne recevrait jamais rien. Elle reçoit — via une application
              iOS tierce, et c'est cette réserve qui justifie une ligne SÉPARÉE plutôt
              qu'une place dans la liste des montres : la chaîne dépend d'un tiers.
              La ligne est DÉRIVÉE de `passerelle`, et le nom de l'application vient de
              `passerelleApp` : rien n'est recopié, donc rien ne peut diverger. */}
          {SYNC.filter((m) => m.passerelle).map((m) => (
            <p key={m.nom}>
              <span className="font-semibold text-zinc-700">{L.sync.pushBridge.replace("{marque}", m.nom)}</span>{" "}
              {L.sync.pushBridgeValue.replace("{app}", m.passerelleApp ?? "")}
            </p>
          ))}
          {/* Lit sans recevoir (Polar) : le dire ici, sinon la pastille promet une séance au poignet. */}
          {SYNC.filter((m) => !m.pousse && !m.passerelle).map((m) => (
            <p key={m.nom}>
              <span className="font-semibold text-zinc-700">{L.sync.readOnly.replace("{marque}", m.nom)}</span>{" "}
              {L.sync.readOnlyValue}
            </p>
          ))}
          {/* Une ligne à part pour ce qui reçoit la séance SANS être une montre : Zwift
              la reçoit vraiment, mais l'annoncer « sur ta montre » serait faux. */}
          <p>
            <span className="font-semibold text-zinc-700">{L.sync.pushApp}</span>{" "}
            {SYNC.filter((m) => m.appli).map((m) => m.nom).join(", ")}
          </p>
        </div>
        <p className="mx-auto mt-4 max-w-2xl text-center text-xs leading-relaxed text-zinc-500">
          {L.sync.note}
        </p>
      </Container>

      {/* ── STATS ── */}
      <Container className="py-16 sm:py-20">
        <div className={`grid gap-px overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-200 ${stats.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "sm:grid-cols-3"}`}>
          {stats.map((s) => (
            <div key={s.nom} className="bg-white px-3 py-7 text-center sm:px-6">
              <div className="text-3xl font-semibold tracking-tight">{s.valeur}</div>
              <div className="mt-1 text-sm text-zinc-500">{s.nom}</div>
            </div>
          ))}
        </div>
      </Container>

      {/* ── PROGRAMMES ── */}
      <Section id="programmes" className="scroll-mt-20">
        <Container>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionHeading
              align="left"
              eyebrow={L.programs.eyebrow}
              title={L.programs.title}
              subtitle={L.programs.subtitle}
            />
            <Link href="/signup" className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 hover:text-[#059669] transition-colors">
              {L.programs.viewAll} <ChevronRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-10 flex flex-wrap gap-2">
            {CATEGORY_CODES.map((code) => (
              <button
                key={code}
                onClick={() => setActiveCategory(code)}
                aria-pressed={activeCategory === code}
                className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                  activeCategory === code ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                }`}
              >
                {L.programs.cats[code]}
              </button>
            ))}
          </div>

          {/* ⚠️ SUR TÉLÉPHONE, LES NEUF CARTES S'EMPILAIENT : la section mesurait 4 662 px à
              375 px de large (relevé en ligne le 02/12/2026), près de six écrans de photos
              à faire défiler AVANT de lire ce que fait Pacevo et combien il coûte. Sous
              640 px, les cartes défilent désormais de côté, à l'aimant, et la carte suivante
              dépasse du bord pour montrer qu'il y en a d'autres ; à partir de 640 px, la
              grille est inchangée. `key` : changer de filtre repart de la première carte. */}
          <div
            key={activeCategory}
            className="-mx-6 mt-8 flex snap-x snap-mandatory scroll-px-6 gap-4 overflow-x-auto px-6 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3"
          >
            {filtered.map((p) => {
              const it = L.programs.items[p.key];
              return (
                <Link href="/signup" key={p.key} className="group relative block aspect-[3/4] w-[78%] shrink-0 snap-start overflow-hidden rounded-2xl only:w-full sm:w-auto">
                  <img
                    src={photoCarte(p.photo, 900)}
                    srcSet={LARGEURS_CARTE.map((w) => `${photoCarte(p.photo, w)} ${w}w`).join(", ")}
                    sizes="(min-width:1024px) 32vw, (min-width:640px) 48vw, 72vw"
                    alt={it.title} loading="lazy" decoding="async"
                    className="h-full w-full object-cover transition-transform duration-700"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-6">
                    <h3 className="text-2xl font-semibold leading-tight text-white">{it.title}</h3>
                    <p className="mt-1 text-xs font-medium text-white/60 first-letter:uppercase">{it.subtitle}</p>
                  </div>
                  <span className="absolute right-4 top-4 flex h-8 w-8 translate-y-1 items-center justify-center rounded-full bg-white opacity-0 transition group-hover:translate-y-0 group-hover:opacity-100">
                    <ArrowRight className="h-4 w-4 text-zinc-900" />
                  </span>
                </Link>
              );
            })}
          </div>
        </Container>
      </Section>

      {/* ── FEATURES ── */}
      {/* ⚠️ `id` MANQUANT : la barre et le menu mobile pointaient tous deux sur
          « #features » alors qu'aucune section ne portait cet identifiant. Le clic
          changeait l'URL et ne défilait NULLE PART — le visiteur restait sur la section
          des programmes, en croyant que le lien était cassé. Les deux voisines,
          « #programmes » et « #tarifs », avaient bien le leur : c'est le genre d'oubli
          qu'aucun typage ne voit, puisqu'une ancre morte est du HTML parfaitement
          valide. `tests/chiffres.test.ts` vérifie désormais que toute ancre interne
          vise un `id` qui existe. */}
      <Section id="features" className="scroll-mt-20 bg-zinc-50">
        <Container>
          <SectionHeading
            eyebrow={L.features.eyebrow}
            title={L.features.title}
            subtitle={L.features.subtitle}
          />
          {/* ── TROIS PILIERS ─────────────────────────────────────────────────
              Douze cartes de poids RIGOUREUSEMENT identique ne hiérarchisent rien :
              l'œil ne sait pas par où commencer et la page se lit comme du papier
              peint. On met donc en avant ce qui distingue réellement le produit, avec
              un chiffre vérifiable par pilier, et la première carte en sombre pour
              créer le point d'entrée qui manquait. */}
          <div className="mt-14 grid gap-4 lg:grid-cols-3">
            {L.features.pillars.map((p, i) => {
              const Icon = PILLAR_ICONS[i];
              const sombre = i === 0;
              return (
                <div key={p.title}
                  className={`rounded-2xl border p-7 ${sombre ? "surface-brand border-transparent" : "border-zinc-200 bg-white"}`}>
                  <Icon className={sombre ? "h-5 w-5 text-[#34d399]" : "h-5 w-5 text-[#059669]"} strokeWidth={1.6} />
                  <div className="mt-7 text-[1.75rem] font-semibold leading-none tracking-tight">{p.metric}</div>
                  <div className={`mt-2 text-[11px] font-semibold ${sombre ? "text-white/45" : "text-zinc-500"}`}>
                    {p.metricLabel}
                  </div>
                  <h3 className="mt-6 text-[17px] font-semibold tracking-tight">{p.title}</h3>
                  <p className={`mt-2 text-sm leading-relaxed ${sombre ? "text-white/65" : "text-zinc-500"}`}>{p.desc}</p>
                </div>
              );
            })}
          </div>

          {/* ── LE RESTE : UNE LISTE, PAS DES CARTES ──────────────────────────
              Neuf cadres de plus rejoueraient exactement le défaut qu'on vient de
              corriger. Des filets et de l'air suffisent — et l'ancienne pastille d'un
              mot (« Essentiel », « Santé », « Exclusif »…) disparaît : douze catégories
              employées chacune UNE fois ne classent rien, elles décorent. */}
          <div className="mt-12 grid border-t border-zinc-200 sm:grid-cols-2 sm:gap-x-12 lg:grid-cols-3">
            {L.features.items.map((f, i) => {
              if (!COMPARATEUR_ACTIF && i === RANG_COMPARATEUR) return null;
              const Icon = FEATURE_ICONS[i];
              return (
                <div key={f.title} className="flex gap-3.5 border-b border-zinc-200 py-5">
                  <Icon className="mt-0.5 h-[18px] w-[18px] flex-shrink-0 text-[#059669]" strokeWidth={1.7} />
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold tracking-tight text-zinc-900">{f.title}</h3>
                    <p className="mt-1 text-[13px] leading-relaxed text-zinc-500">{f.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </Container>
      </Section>

      {/* La section « Coaching IA » vivait ici. Elle a été SUPPRIMÉE : ses trois
          encarts répétaient mot pour mot les trois piliers ci-dessus — « Ghost Runner
          vocal » apparaissait deux fois à l'identique en un seul écran, et « Plan
          adaptatif » redisait « Le plan se replanifie seul ». Son titre
          (« L'intelligence au cœur de ta préparation ») ne portait aucune information,
          et son argument (« plus réactif qu'un coach humain ») était une comparaison
          invérifiable. Deux aplats sombres s'enchaînaient en prime. Une page qui dit
          chaque chose UNE fois convainc mieux qu'une page qui se répète. */}

      {/* ── TARIFS ── */}
      <Section id="tarifs" className="scroll-mt-20 bg-zinc-50">
        <Container>
          <SectionHeading
            eyebrow={L.pricing.eyebrow}
            title={L.pricing.title}
            subtitle={L.pricing.subtitle}
          />
          {/* Sélecteur de périodicité — « Annuel » n'est pas une formule. En faire une
              troisième carte obligeait à lui inventer des exclusivités pour la remplir :
              c'est de là que venaient « Posture Lab » et « Accès API développeur ». */}
          <div className="mt-12 flex justify-center">
            <div className="inline-flex items-center rounded-full border border-zinc-200 bg-white p-1">
              {(["mois", "an"] as const).map((p) => (
                <button key={p} onClick={() => setPeriode(p)}
                  className={`rounded-full px-5 py-2 text-sm font-semibold transition-colors ${
                    periode === p ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"}`}>
                  {p === "mois" ? L.pricing.mois : L.pricing.an}
                  {p === "an" && <span className={`ml-2 text-[11px] font-semibold ${periode === "an" ? "text-[#34d399]" : "text-[#047857]"}`}>{L.pricing.economie.replace("{n}", String(MOIS_OFFERTS_MAX))}</span>}
                </button>
              ))}
            </div>
          </div>

          <p className="mt-4 text-center text-sm text-zinc-500">{L.pricing.essai.replace("{n}", String(JOURS_ESSAI))}</p>

          <div className="mx-auto mt-10 grid max-w-5xl gap-6 md:grid-cols-3">
            {L.pricing.plans.map((plan) => {
              const centimes = PRIX[plan.cle][periode];
              // À l'année on affiche l'équivalent MENSUEL en grand et le total en dessous :
              // c'est le chiffre que l'acheteur compare, et le masquer derrière un total
              // annuel fait paraître l'offre plus chère qu'elle n'est.
              const grand = periode === "an" ? Math.round(centimes / 12) : centimes;
              const vedette = plan.cle === "premium";
              return (
                <div key={plan.cle}
                  className={`relative flex flex-col rounded-2xl p-8 ${vedette ? "surface-brand ring-2 ring-[#059669]" : "bg-white ring-1 ring-inset ring-zinc-200"}`}>
                  {plan.badge && (
                    <span className="absolute -top-3 left-8 rounded-full bg-[#10b981] px-3 py-1 text-[11px] font-semibold text-[#04120c]">
                      {plan.badge}
                    </span>
                  )}
                  <div className={`text-sm font-semibold ${vedette ? "text-white/50" : "text-zinc-500"}`}>{plan.name}</div>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-5xl font-semibold tracking-tight">{plan.cle === "gratuit" ? euros(0, lang) : euros(grand, lang)}</span>
                    <span className={`text-sm ${vedette ? "text-white/40" : "text-zinc-500"}`}>{plan.cle === "gratuit" ? "" : L.pricing.parMois}</span>
                  </div>
                  <div className={`mt-1 h-5 text-xs ${vedette ? "text-white/40" : "text-zinc-500"}`}>
                    {plan.cle === "gratuit" ? L.pricing.gratuitNote : periode === "an" ? `${euros(centimes, lang)} / ${L.pricing.an.toLowerCase()} · ${L.pricing.moisOfferts.replace("{n}", String(moisOfferts(plan.cle as "starter" | "premium")))}` : ""}
                  </div>
                  <p className={`mt-4 text-sm ${vedette ? "text-white/70" : "text-zinc-500"}`}>{plan.pitch}</p>
                  <ul className="mt-6 flex-1 space-y-3">
                    {fonctionsVisibles(plan.features, L.features.items).map((f) => (
                      <li key={f} className={`flex items-start gap-2.5 text-sm ${vedette ? "text-white/75" : "text-zinc-600"}`}>
                        <Check className={`mt-0.5 h-4 w-4 flex-shrink-0 ${vedette ? "text-[#34d399]" : "text-[#059669]"}`} />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <Link href={plan.cle === "gratuit" ? "/signup" : `/signup?formule=${plan.cle}&periode=${periode}`}
                    className={btnClass(vedette ? "secondary" : "primary", "md", "mt-8 w-full")}>
                    {plan.cta}
                  </Link>
                </div>
              );
            })}
          </div>

          <OffreEtudiante texte={L.pricing.etudiant} cta={L.pricing.etudiantCta} sujet={L.pricing.etudiantSujet} />

          {/* Ce qui se passe APRÈS l'essai, écrit noir sur blanc. Une app qui coupe tout
              sans prévenir se fait désinstaller ; le dire à l'avance rassure, et c'est vrai. */}
          <p className="mx-auto mt-8 max-w-2xl text-center text-sm leading-relaxed text-zinc-500">
            {L.pricing.apres}
          </p>
        </Container>
      </Section>

      {/* ── DERNIERS ARTICLES ──
          Trois liens depuis la page la plus visitée du site : sans eux, un article n'était
          lié que depuis /blog, et Google n'en avait exploré que 4 sur 17 (13/11/2026).
          Des liens de texte, pas des cartes à photo. ⚠️ CE BLOC A UN COÛT, et il est
          borné : il n'importe que `blog/maillage` (les règles) et `blog/titres` (les seuls
          titres, environ 7 Ko de source). Un premier jet importait tout `blogI18n.ts`,
          26 Ko, pour trois titres : `tests/blog-maillage.test.ts` l'interdit désormais. */}
      <Section>
        <Container className="max-w-3xl">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-2xl font-semibold tracking-tight text-zinc-900">{L.blog.title}</h2>
            <Link href="/blog" className="shrink-0 text-sm font-semibold text-emerald-700 hover:text-emerald-800">
              {L.blog.all} <ArrowRight className="inline h-4 w-4" />
            </Link>
          </div>
          <ul className="mt-6 divide-y divide-zinc-200 border-y border-zinc-200">
            {derniersArticles(3).map((a) => (
              <li key={a.slug}>
                <Link href={a.href} className="group flex items-start justify-between gap-4 py-4 text-lg font-medium leading-snug text-zinc-800 transition-colors hover:text-emerald-700">
                  {(TITRES_BLOG[lang] ?? TITRES_BLOG.fr)[a.cle]}
                  <ArrowRight className="mt-1.5 h-4 w-4 shrink-0 text-zinc-300 transition-colors group-hover:text-emerald-700" />
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </Section>

      {/* ── CTA FINAL ── */}
      <Section>
        <Container>
          <div className="surface-brand relative overflow-hidden rounded-2xl px-8 py-20 text-center sm:py-24">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_120%_at_50%_0%,rgba(16,185,129,.16),transparent_60%)]" />
            <div className="relative">
              <h2 className="mx-auto max-w-2xl text-4xl sm:text-5xl font-semibold leading-[1.05] tracking-tight text-white">
                {L.cta.title}
              </h2>
              <p className="mx-auto mt-4 max-w-md text-lg text-white/55">
                {L.cta.subtitle}
              </p>
              <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
                <Link href="/signup" className={btnClass("brand", "lg")}>
                  {L.cta.primary} <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/login" className="inline-flex items-center gap-2 rounded-xl px-7 py-3.5 text-base font-semibold text-white ring-1 ring-inset ring-white/25 hover:bg-white/10 transition-colors">
                  {L.cta.secondary}
                </Link>
              </div>
              <p className="mt-6 text-sm text-white/35">{L.cta.note}</p>
            </div>
          </div>
        </Container>
      </Section>

      {/* ── FOOTER ── */}
      <SiteFooter />
    </div>
  );
}
