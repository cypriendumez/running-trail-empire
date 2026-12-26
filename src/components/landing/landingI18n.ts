import type { Lang } from "@/lib/i18n/translations";

// Dictionnaire de la landing publique (5 langues). Même pattern que les dicts par composant
// (races/trail). Les visuels (images, dégradés, prix, icônes) restent dans page.tsx ;
// ici uniquement les chaînes traduisibles.

export type LandingDict = {
  nav: { programs: string; features: string; pricing: string; blog: string; reviews: string; story: string; login: string; trial: string };
  // `badge` (« Nouveau · Ghost Runner vocal ») et `ctaSecondary` (« Voir la démo »,
  // qui menait à /login et non à une démo) ont été retirés du hero : une clé sans
  // rendu se traduit dans cinq langues et ne s'affiche nulle part.
  // ⚠️ LE TITRE EST UNE LIGNE DE MARQUE, IDENTIQUE DANS LES CINQ LANGUES : « Pace Your
  // Evolution ». Ce n'est pas un oubli de traduction — c'est le nom du produit déplié
  // (PAC·EVO), et le traduire le briserait. Seul le sous-titre change de langue. Effet de
  // bord heureux : le titre ne dépend plus de la longueur d'une langue, la contrainte de
  // mise en page qui imposait 64 px disparaît.
  // ⚠️ Le nom se découpe PAC·EVO (« Pace » + « Evo(lution) », qui partagent le E) — pas
  // « Pace + VO₂max », contresens d'une version antérieure de ce fichier.
  hero: { titleA: string; titleB: string; accent: string; subtitle: string; subtitleShort: string; ctaPrimary: string };
  // `sync` a quitté le hero, où ce n'était qu'un mot pâle (« Synchro ») suivi de cinq
  // marques sous le bouton. Devenue une bande à part entière, la synchronisation mérite
  // un titre ET une note : six logos sans explication posent plus de questions qu'ils
  // n'en règlent (« Pacevo a-t-il mon mot de passe Garmin ? » — non, et on le dit).
  // `read` / `readValue` / `push` disent les DEUX SENS de la synchronisation. Sept logos
  // sous un titre unique laissaient croire que chacun fait la même chose : or Strava est un
  // journal, il n'y a rien à lui envoyer.
  //
  // Polar est revenu dans la vitrine le 25/12/2026 (Cyprien) : il LIT sans recevoir la séance,
  // et `readOnly` / `readOnlyValue` le disent sur sa propre ligne. Les marques viennent de `SYNC`.
  sync: { title: string; read: string; readValue: string; push: string; pushBridge: string; pushBridgeValue: string; readOnly: string; readOnlyValue: string; pushApp: string; note: string };
  // Un libellé par chiffre VÉRIFIABLE. `runners`, `rating` et `satisfaction`
  // n'existent plus : ils n'avaient aucune source.
  stats: { routes: string; plan: string; races: string };
  programs: { eyebrow: string; title: string; subtitle: string; viewAll: string; cats: Record<string, string>; items: Record<string, { title: string; subtitle: string }> };
  // ⚠️ CE QUE LE COUREUR Y GAGNE, PAS NOTRE MÉCANIQUE (25/12/2026, accord de Cyprien). La section
  // annonçait « 10 min », « km / km », « CTL · ATL · TSB » en guise de chiffres, une voix qui dit le
  // chrono projeté (elle ne le dit pas), un palier « Élite » (il n'existe pas) et des segments
  // « détectés automatiquement » (rien ne lance la détection). L'ordre des deux listes est celui de
  // `PILIERS` et `LIGNES` dans la page, qui disent ce qui est payant.
  features: {
    eyebrow: string; title: string; subtitle: string;
    /** Repère posé sur chaque grande carte, et sur les lignes payantes. */
    gratuit: string; abonnement: string; premium: string;
    pillars: { title: string; desc: string }[];
    /** `{courses}`, `{parcours}` et `{chapitres}` viennent des compteurs, jamais écrits en dur. */
    items: { title: string; desc: string }[];
    /** La ligne des courses quand le compte est illisible : aucun nombre de repli. */
    coursesSansCompte: string;
    /** Éteint tant que `COMPARATEUR_ACTIF` est faux ; son titre est aussi une ligne du palier gratuit. */
    comparateur: { title: string; desc: string };
    /** `{n}` vient de `JOURS_ESSAI`. */
    note: string;
  };
  // « Annuel » n'est pas une formule mais une PÉRIODICITÉ. En faire une troisième carte
  // obligeait à lui inventer des exclusivités pour la remplir — c'est de là que venaient
  // « Posture Lab » et « Accès API développeur », qui n'existent pas. Deux formules, un
  // sélecteur, et l'essai annoncé au-dessus plutôt que déguisé en offre.
  pricing: {
    eyebrow: string; title: string; subtitle: string;
    mois: string; an: string; parMois: string; essai: string;
    /** « {n} mois offerts », au sélecteur et sur la carte : les mois
     *  viennent de `lib/billing/prix`, calculés sur les prix réels, jamais écrits en dur. */
    economie: string; moisOfferts: string;
    /** Sous le prix au mois (25/12/2026) : le mois est mis en avant, voici son argument. Jamais « sans engagement » (vente-conformite). */
    resiliable: string; parAn: string;
    /** Libellé du bouton d'une formule payante, ADAPTÉ aux jours réellement accordés.
     *  `ctaEssai` quand il reste des jours, `ctaAbo` quand l'essai est terminé : un
     *  « Essayer 7 jours » figé mentirait dès le lendemain de l'inscription. */
    ctaEssai: string; ctaAbo: string;
    /** ⚠️ SOUS CHAQUE BOUTON QUI OUVRE LE PAIEMENT (/pricing) : ce qui sera prélevé, et
     *  quand (audit du 30/11/2026, B5). L'essai par Stripe demande la carte et devient un
     *  abonnement payant sans résiliation : le bouton seul ne le disait pas. `{prix}` et
     *  `{rythme}` (« par mois » / « par an ») viennent de `lib/billing/prix`. */
    noteEssai: string; noteAbo: string; rythme: { mois: string; an: string };
    /** À la place du bouton tant que la vente est fermée (`lib/billing/vente`). */
    /** Au-dessus du bouton d'achat, à qui porte une Polar (`lib/watch/polarSansEnvoi`). */
    polar: string;
    venteFermee: string;
    gratuitNote: string;
    // ⚠️ `badge` énonce un FAIT VÉRIFIABLE (« Le plus complet » : Premium contient tout le
    // reste), jamais une popularité. « Le plus demandé » s'est affiché alors qu'aucun
    // abonnement n'avait été vendu (Stripe pas encore branché) : même faute que les faux
    // chiffres et les faux avis retirés du site (Cyprien, 23/10/2026).
    plans: { cle: "gratuit" | "premium"; name: string; pitch: string; badge?: string; cta: string; features: string[] }[];
    apres: string;
    /** Les prix sont TTC, et l'éditeur est en franchise en base de TVA (document de création, 08/12/2026). */
    taxes: string;
  };
  /** Bloc « derniers articles » : trois liens vers le blog (voir `app/blog/maillage`). */
  blog: { title: string; all: string };
  cta: { title: string; subtitle: string; primary: string; secondary: string; note: string };
};

export const PROGRAM_KEYS = ["km10", "endurance", "semi", "marathon", "trail", "beginner", "speed", "injury", "weightloss"] as const;
export const CATEGORY_CODES = ["ALL", "10KM", "ENDURANCE", "SEMI", "MARATHON", "TRAIL", "BEGINNER", "SPEED", "INJURY", "WEIGHT"] as const;

const fr: LandingDict = {
  nav: { programs: "Programmes", features: "Fonctionnalités", pricing: "Tarifs", blog: "Blog", reviews: "Avis", story: "Notre histoire", login: "Connexion", trial: "Essai gratuit" },
  hero: { titleA: "Pace Your", titleB: "", accent: "Evolution", subtitle: "Donne ton objectif, Pacevo prépare tes séances. Avec Premium, il lit aussi ton sommeil, ton rythme cardiaque et tes sorties pour les ajuster.", subtitleShort: "Ta séance du jour, recalculée chaque nuit.", ctaPrimary: "Commencer gratuitement" },
  sync: { title: "Synchronisation avec", read: "Lecture de tes données :", readValue: "les {n} plateformes.", push: "Envoi de la séance sur ta montre :", pushBridge: "Envoi sur {marque} :", pushBridgeValue: "via l'application iOS {app}.", readOnly: "{marque} :", readOnlyValue: "tes sorties arrivent, la séance se suit dans l'application.", pushApp: "Envoi vers une application d'entraînement :", note: "Les connexions passent par intervals.icu, qui gère les liaisons officielles des constructeurs. Polar peut aussi se relier directement à Pacevo. * Apple Watch n'a aucune connexion officielle — une application iOS tierce (Intervals Companion) fait les deux sens : elle envoie tes séances vers intervals.icu et convertit le plan pour ta montre." },
  stats: { routes: "Parcours cartographiés", plan: "De plan glissant", races: "Courses à venir" },
  programs: {
    eyebrow: "Entraînement", title: "Des programmes pour chaque objectif", subtitle: "Du premier 5 km à l'ultra-trail — chaque plan s'adapte ensuite à tes données réelles.", viewAll: "Voir tout",
    cats: { ALL: "Tout voir", "10KM": "5 km", SEMI: "Semi", MARATHON: "Marathon", TRAIL: "Trail", BEGINNER: "Débutant", SPEED: "Vitesse", ENDURANCE: "10 km", INJURY: "Blessure", WEIGHT: "Perte de poids" },
    items: {
      km10: { title: "5 kilomètres", subtitle: "De 6 semaines à 4 mois" },
      semi: { title: "Semi-marathon", subtitle: "De 8 semaines à 12 mois" },
      marathon: { title: "Marathon", subtitle: "De 8 semaines à 12 mois" },
      trail: { title: "Trail running", subtitle: "De 6 semaines à 12 mois" },
      beginner: { title: "Débuter en course", subtitle: "De 4 semaines à 3 mois" },
      speed: { title: "Améliorer sa vitesse", subtitle: "De 4 à 12 semaines" },
      endurance: { title: "10 kilomètres", subtitle: "De 6 semaines à 4 mois" },
      injury: { title: "Reprendre après blessure", subtitle: "De 4 à 16 semaines" },
      weightloss: { title: "Courir pour perdre du poids", subtitle: "Au maximum 0,75 % du poids par semaine" },
    },
  },
  features: {
    eyebrow: "Ce que fait Pacevo", title: "Ton plan suit ce que tu cours vraiment.",
    subtitle: "Donne ton objectif. Pacevo prépare tes sept prochains jours et les recalcule chaque nuit avec les kilomètres que tu as courus. Avec Premium, il tient aussi compte de ton sommeil et de ton cœur.",
    gratuit: "Gratuit", abonnement: "Avec Premium", premium: "Avec Premium",
    pillars: [
      { title: "Tu as raté une séance ?", desc: "Le plan se recalcule la nuit, et aussi quand une sortie arrive de ta montre. Tu n'as rien à déplacer." },
      { title: "Ta séance part sur ta montre", desc: "Garmin, COROS, Suunto, Wahoo, Amazfit ou Huawei : tu la lances au poignet, avec l'allure ou le cardio à tenir." },
      { title: "Prépare le jour de ta course", desc: "Sur route, ton allure et tes temps de passage. En trail, des consignes d'effort. Et quoi boire et manger." },
    ],
    items: [
      { title: "Ta sortie expliquée", desc: "Si tu l'acceptes, l'IA compare ce qui était prévu et ce que tu as vraiment fait." },
      { title: "Signale une douleur", desc: "Dis où tu as mal et à quel point. À partir de 4 sur 10, ton plan s'allège." },
      { title: "Une voix pendant ta sortie", desc: "Cours avec ton téléphone. Si tu vises un temps, elle te dit à chaque kilomètre où tu en es." },
      { title: "Trouve ta prochaine course", desc: "{courses} épreuves à venir, avec un lien pour t'inscrire ou te renseigner. Ton plan vise la date choisie." },
      { title: "Des parcours près de chez toi", desc: "{parcours} tracés en France, à pied ou à vélo, à voir en relief 3D. Tu peux aussi dessiner le tien." },
      { title: "Apprends à t'entraîner", desc: "{chapitres} chapitres courts, avec les études sur lesquelles ils s'appuient." },
    ],
    coursesSansCompte: "Les épreuves à venir, avec un lien pour t'inscrire ou te renseigner. Ton plan vise la date choisie.",
    comparateur: { title: "Comparateur de chaussures", desc: "Poids, drop, épaisseur et plaque carbone côte à côte, et ce qui convient à ton kilométrage et à ton terrain." },
    note: "Tout ce que contient Premium est ouvert pendant tes {n} jours d'essai, sans carte bancaire. Si ton niveau n'a jamais été mesuré, Pacevo te demande le plus souvent un test de 6 minutes avant de préparer ta semaine.",
  },
  pricing: {
    eyebrow: "Tarifs", title: "Ton plan est gratuit. Avec Premium, il s'adapte à toi.",
    subtitle: "Choisis une course, un temps ou une distance et reçois tes séances sans payer. Avec Premium, le coach lit aussi tes séances, ton sommeil et ton rythme cardiaque pour ajuster ton plan chaque jour.",
    mois: "Mensuel", an: "Annuel", economie: "{n} mois offerts", moisOfferts: "{n} mois offerts",
    resiliable: "Résiliable à tout moment", parAn: "par an",
    parMois: "/mois",
    essai: "{n} jours de Premium offerts à l'inscription, sans carte bancaire (10 échanges avec l'IA par jour)",
    ctaEssai: "Essai de {n} jours, puis abonnement payant", ctaAbo: "S'abonner et payer",
    noteEssai: "Carte bancaire demandée. Sans résiliation avant la fin des {n} jours d'essai, {prix} {rythme} prélevés automatiquement.",
    noteAbo: "{prix} {rythme}, prélevés dès aujourd'hui puis à chaque échéance, sauf résiliation.",
    rythme: { mois: "par mois", an: "par an" },
    polar: "Ta montre Polar : tes séances arrivent dans Pacevo, mais Polar ne permet pas d'envoyer la séance du jour sur la montre. Tu la suis dans l'application.",
    venteFermee: "Les abonnements payants ne sont pas encore ouverts. En attendant, crée ton compte gratuit et profite de l'essai offert à l'inscription.",
    gratuitNote: "Sans carte bancaire, sans limite de durée",
    plans: [
      { cle: "gratuit", name: "Gratuit", pitch: "Tes séances vers ton objectif, selon tes kilomètres et ton ressenti.", cta: "Créer mon compte",
        features: ["Séances vers une course, un temps ou une distance", "Plans d'entraînement tout prêts", "Plan allégé si tu signales une douleur", "Sorties importées de ta montre et historique", "Calendrier des courses et tous les parcours sur la carte", "Ghost Runner : ton allure annoncée à l'oreille", "Comparateur de chaussures", "Des cours pour apprendre à t'entraîner", "Série, ligues et trophées"] },
      { cle: "premium", name: "Premium", pitch: "Le coach qui lit tes séances et ton sommeil, et adapte ton plan jusqu'au jour de ta course.", cta: "Essayer 7 jours", badge: "Le plus complet",
        features: ["Tout le gratuit", "Un plan qui s'adapte à tes séances, ton sommeil, ton cœur et ta foulée", "Ta séance envoyée sur ta montre (Garmin, COROS, Suunto, Wahoo, Amazfit, Huawei ; Polar ne le permet pas), et export GPX des parcours", "Analyse de chaque course à pied, sans bouton à presser, si tu acceptes l'IA", "Séance du jour ajustée le matin, dès que ta montre a envoyé les données de ta nuit (sommeil, VFC)", "Alerte sur ton téléphone, si tu l'actives, quand ta séance change ou que ton entraînement monte trop vite", "Bilan de ta semaine chaque lundi, et par e-mail si tu l'actives", "L'avis de l'IA sur ta semaine, à appliquer en un geste", "Ton chrono prédit sur ta course, suivi semaine après semaine", "Jour de la course : temps de passage et allures sur route, consignes d'effort en trail, et ravitaillement", "20 échanges avec l'IA par jour, analyses comprises"] },
    ],
    apres: "À la fin de l'essai offert à l'inscription, rien n'est effacé et rien n'est prélevé : ton compte passe au palier gratuit. Tes activités continuent d'être synchronisées et ton plan continue, bâti sur ton objectif. Ce qui s'arrête : l'adaptation à tes données, l'analyse de tes séances, le bilan de la semaine, la préparation du jour de course, les alertes, l'envoi sur la montre, l'export GPX et les échanges avec l'IA. Si tu t'abonnes à Premium, ta carte bancaire est demandée : l'abonnement est prélevé automatiquement à la fin des jours d'essai qui te restent, puis chaque mois ou chaque année, sauf résiliation.",
    taxes: "Prix en euros, toutes taxes comprises. TVA non applicable, article 293 B du code général des impôts.",
  },
  blog: { title: "Derniers articles du blog", all: "Tous les articles" },
  cta: { title: "Prêt à performer ?", subtitle: "Rejoins les coureurs qui s'entraînent plus intelligemment avec Pacevo.", primary: "Créer un compte gratuit", secondary: "Se connecter", note: "Gratuit · Sans carte bancaire · Annulable à tout moment" },
};

const en: LandingDict = {
  nav: { programs: "Programs", features: "Features", pricing: "Pricing", blog: "Blog", reviews: "Reviews", story: "Our story", login: "Log in", trial: "Free trial" },
  hero: { titleA: "Pace Your", titleB: "", accent: "Evolution", subtitle: "Set your goal and Pacevo prepares your sessions. With Premium, it also reads your sleep, your heart rate and your runs to adjust them.", subtitleShort: "Your session of the day, recalculated every night.", ctaPrimary: "Start for free" },
  sync: { title: "Syncs with", read: "Reading your data:", readValue: "all {n} platforms.", push: "Sending the session to your watch:", pushBridge: "Sending to {marque}:", pushBridgeValue: "through the {app} iOS app.", readOnly: "{marque}:", readOnlyValue: "your runs come in, you follow the session in the app.", pushApp: "Sending to a training app:", note: "Connections go through intervals.icu, which handles the manufacturers' official links. Polar can also be linked directly to Pacevo. * Apple Watch has no official connection — a third-party iOS app (Intervals Companion) covers both directions: it sends your workouts to intervals.icu and converts the plan for your watch." },
  stats: { routes: "Mapped routes", plan: "Rolling plan", races: "Upcoming races" },
  programs: {
    eyebrow: "Training", title: "A program for every goal", subtitle: "From your first 5K to ultra-trail — each plan then adapts to your real data.", viewAll: "View all",
    cats: { ALL: "View all", "10KM": "5K", SEMI: "Half", MARATHON: "Marathon", TRAIL: "Trail", BEGINNER: "Beginner", SPEED: "Speed", ENDURANCE: "10K", INJURY: "Injury", WEIGHT: "Weight loss" },
    items: {
      km10: { title: "5 kilometres", subtitle: "From 6 weeks to 4 months" },
      semi: { title: "Half marathon", subtitle: "From 8 weeks to 12 months" },
      marathon: { title: "Marathon", subtitle: "From 8 weeks to 12 months" },
      trail: { title: "Trail running", subtitle: "From 6 weeks to 12 months" },
      beginner: { title: "Start running", subtitle: "From 4 weeks to 3 months" },
      speed: { title: "Improve your speed", subtitle: "From 4 to 12 weeks" },
      endurance: { title: "10 kilometres", subtitle: "From 6 weeks to 4 months" },
      injury: { title: "Return from injury", subtitle: "From 4 to 16 weeks" },
      weightloss: { title: "Run to lose weight", subtitle: "At most 0.75% of body weight per week" },
    },
  },
  features: {
    eyebrow: "What Pacevo does", title: "Your plan follows what you actually run.",
    subtitle: "Tell Pacevo your goal. It prepares your next seven days and works them out again every night from the distance you have run. With Premium, it also takes your sleep and your heart into account.",
    gratuit: "Free", abonnement: "With Premium", premium: "With Premium",
    pillars: [
      { title: "Missed a session?", desc: "The plan is worked out again at night, and also when a run comes in from your watch. You don't have to move anything." },
      { title: "Your session goes to your watch", desc: "Garmin, COROS, Suunto, Wahoo, Amazfit or Huawei: you start it from your wrist, with the pace or heart rate to hold." },
      { title: "Get ready for race day", desc: "On the road, your pace and your split times. On trails, effort guidance. And what to eat and drink." },
    ],
    items: [
      { title: "Your run explained", desc: "If you agree to it, the AI compares what was planned with what you actually did." },
      { title: "Report pain", desc: "Say where it hurts and how much. From 4 out of 10, your plan gets lighter." },
      { title: "A voice during your run", desc: "Run with your phone. If you are aiming for a time, it tells you where you stand at every kilometre." },
      { title: "Find your next race", desc: "{courses} upcoming events, with a link to sign up or find out more. Your plan aims for the date you pick." },
      { title: "Routes near you", desc: "{parcours} routes in France, on foot or by bike, viewable in 3D relief. You can also draw your own." },
      { title: "Learn how to train", desc: "{chapitres} short chapters, with the studies they are based on." },
    ],
    coursesSansCompte: "Upcoming events, with a link to sign up or find out more. Your plan aims for the date you pick.",
    comparateur: { title: "Shoe comparison", desc: "Weight, drop, stack and carbon plate side by side, and what suits your mileage and your terrain." },
    note: "Everything in Premium is open during your {n}-day trial, no bank card needed. If your level has never been measured, Pacevo usually asks you for a 6-minute test before preparing your week.",
  },
  pricing: {
    eyebrow: "Pricing", title: "Your plan is free. With Premium, it adapts to you.",
    subtitle: "Pick a race, a time or a distance and get your sessions without paying. With Premium, the coach also reads your sessions, your sleep and your heart rate to adjust your plan every day.",
    mois: "Monthly", an: "Yearly", economie: "{n} months free", moisOfferts: "{n} months free",
    resiliable: "Cancel anytime", parAn: "per year",
    parMois: "/month",
    essai: "{n} days of Premium free when you sign up, no card needed (10 AI exchanges per day)",
    ctaEssai: "{n}-day trial, then paid subscription", ctaAbo: "Subscribe and pay",
    noteEssai: "Card required. Unless you cancel before the {n}-day trial ends, {prix} {rythme} is charged automatically.",
    noteAbo: "{prix} {rythme}, charged today and then at each renewal, unless you cancel.",
    rythme: { mois: "per month", an: "per year" },
    polar: "Your Polar watch: your sessions reach Pacevo, but Polar does not allow the day's session to be sent to the watch. You follow it in the app.",
    venteFermee: "Paid subscriptions are not open yet. In the meantime, create your free account and enjoy the trial included at sign-up.",
    gratuitNote: "No card needed, no time limit",
    plans: [
      { cle: "gratuit", name: "Free", pitch: "Your sessions toward your goal, based on your distance and how you feel.", cta: "Create my account",
        features: ["Sessions toward a race, a time or a distance", "Ready-made training plans", "A lighter plan if you report pain", "Runs imported from your watch, and history", "Race calendar and every route on the map", "Ghost Runner: your pace called out in your ear", "Shoe comparison", "Lessons to learn how to train", "Streak, leagues and trophies"] },
      { cle: "premium", name: "Premium", pitch: "The coach that reads your sessions and your sleep, and adapts your plan right up to race day.", cta: "Try 7 days", badge: "Most complete",
        features: ["Everything in Free", "A plan that adapts to your sessions, your sleep, your heart and your stride", "Your session sent to your watch (Garmin, COROS, Suunto, Wahoo, Amazfit, Huawei; Polar does not allow it), and GPX export of the routes", "Analysis of every run, no button to press, if you agree to AI", "Today's session adjusted in the morning, once your watch has sent last night's data (sleep, HRV)", "A phone alert, if you turn it on, when your session changes or your training builds up too fast", "A review of your week every Monday, and by email if you turn it on", "The AI's view on your week, applied in one tap", "Your predicted race time, tracked week by week", "Race day: split times and paces on the road, effort guidance on trails, and fuelling", "20 AI exchanges per day, analyses included"] },
    ],
    apres: "When the sign-up trial ends nothing is deleted and nothing is charged: your account moves to the free tier. Your activities keep syncing and your plan carries on, built on your goal. What stops: adapting to your data, analysing your sessions, the weekly review, race-day preparation, alerts, sending to your watch, GPX export and the AI exchanges. If you subscribe to Premium, your card is required: the subscription is charged automatically when your remaining trial days end, then every month or every year, unless you cancel.",
    taxes: "Prices in euros, all taxes included. VAT not applicable, article 293 B of the French General Tax Code.",
  },
  blog: { title: "Latest from the blog", all: "All articles" },
  cta: { title: "Ready to perform?", subtitle: "Join the runners training smarter with Pacevo.", primary: "Create a free account", secondary: "Log in", note: "Free · No credit card · Cancel anytime" },
};

const de: LandingDict = {
  nav: { programs: "Programme", features: "Funktionen", pricing: "Preise", blog: "Blog", reviews: "Bewertungen", story: "Unsere Geschichte", login: "Anmelden", trial: "Gratis testen" },
  hero: { titleA: "Pace Your", titleB: "", accent: "Evolution", subtitle: "Nenne dein Ziel, Pacevo plant deine Einheiten. Mit Premium liest es auch deinen Schlaf, deinen Puls und deine Läufe, um sie anzupassen.", subtitleShort: "Deine Einheit des Tages, jede Nacht neu berechnet.", ctaPrimary: "Kostenlos starten" },
  sync: { title: "Synchronisiert mit", read: "Deine Daten lesen:", readValue: "alle {n} Plattformen.", push: "Einheit auf deine Uhr senden:", pushBridge: "Senden an {marque}:", pushBridgeValue: "über die iOS-App {app}.", readOnly: "{marque}:", readOnlyValue: "deine Läufe kommen an, die Einheit verfolgst du in der App.", pushApp: "An eine Trainings-App senden:", note: "Die Verbindungen laufen über intervals.icu, das die offiziellen Schnittstellen der Hersteller verwaltet. Polar lässt sich auch direkt mit Pacevo verbinden. * Die Apple Watch hat keine offizielle Verbindung — eine iOS-App von Drittanbietern (Intervals Companion) deckt beide Richtungen ab: Sie sendet deine Einheiten an intervals.icu und wandelt den Plan für deine Uhr um." },
  stats: { routes: "Kartierte Strecken", plan: "Rollierender Plan", races: "Kommende Rennen" },
  programs: {
    eyebrow: "Training", title: "Ein Programm für jedes Ziel", subtitle: "Vom ersten 5-km-Lauf bis zum Ultra-Trail — jeder Plan passt sich dann an deine echten Daten an.", viewAll: "Alle ansehen",
    cats: { ALL: "Alle", "10KM": "5 km", SEMI: "Halb", MARATHON: "Marathon", TRAIL: "Trail", BEGINNER: "Einsteiger", SPEED: "Tempo", ENDURANCE: "10 km", INJURY: "Verletzung", WEIGHT: "Abnehmen" },
    items: {
      km10: { title: "5 Kilometer", subtitle: "Von 6 Wochen bis 4 Monate" },
      semi: { title: "Halbmarathon", subtitle: "Von 8 Wochen bis 12 Monate" },
      marathon: { title: "Marathon", subtitle: "Von 8 Wochen bis 12 Monate" },
      trail: { title: "Trail running", subtitle: "Von 6 Wochen bis 12 Monate" },
      beginner: { title: "Laufen starten", subtitle: "Von 4 Wochen bis 3 Monate" },
      speed: { title: "Tempo verbessern", subtitle: "Von 4 bis 12 Wochen" },
      endurance: { title: "10 Kilometer", subtitle: "Von 6 Wochen bis 4 Monate" },
      injury: { title: "Comeback nach Verletzung", subtitle: "Von 4 bis 16 Wochen" },
      weightloss: { title: "Laufen, um abzunehmen", subtitle: "Höchstens 0,75 % des Körpergewichts pro Woche" },
    },
  },
  features: {
    eyebrow: "Was Pacevo tut", title: "Dein Plan folgt dem, was du wirklich läufst.",
    subtitle: "Nenne dein Ziel. Pacevo plant deine nächsten sieben Tage und berechnet sie jede Nacht neu, anhand der Kilometer, die du gelaufen bist. Mit Premium berücksichtigt es auch deinen Schlaf und dein Herz.",
    gratuit: "Kostenlos", abonnement: "Mit Premium", premium: "Mit Premium",
    pillars: [
      { title: "Eine Einheit verpasst?", desc: "Der Plan wird nachts neu berechnet, und auch, wenn ein Lauf von deiner Uhr ankommt. Du musst nichts verschieben." },
      { title: "Deine Einheit geht auf deine Uhr", desc: "Garmin, COROS, Suunto, Wahoo, Amazfit oder Huawei: Du startest sie am Handgelenk, mit dem Tempo oder dem Puls, den du halten sollst." },
      { title: "Bereite deinen Renntag vor", desc: "Auf der Straße dein Tempo und deine Zwischenzeiten. Im Trail Hinweise zur Anstrengung. Und was du trinken und essen solltest." },
    ],
    items: [
      { title: "Dein Lauf, erklärt", desc: "Wenn du zustimmst, vergleicht die KI, was geplant war und was du wirklich gemacht hast." },
      { title: "Melde einen Schmerz", desc: "Sag, wo es weh tut und wie stark. Ab 4 von 10 wird dein Plan leichter." },
      { title: "Eine Stimme bei deinem Lauf", desc: "Lauf mit deinem Handy. Wenn du eine Zeit anpeilst, sagt sie dir bei jedem Kilometer, wo du stehst." },
      { title: "Finde dein nächstes Rennen", desc: "{courses} kommende Wettbewerbe, mit einem Link zum Anmelden oder Informieren. Dein Plan richtet sich nach dem gewählten Datum." },
      { title: "Strecken in deiner Nähe", desc: "{parcours} Strecken in Frankreich, zu Fuß oder mit dem Rad, auch als 3D-Relief. Du kannst auch deine eigene zeichnen." },
      { title: "Lerne, richtig zu trainieren", desc: "{chapitres} kurze Kapitel, mit den Studien, auf die sie sich stützen." },
    ],
    coursesSansCompte: "Kommende Wettbewerbe, mit einem Link zum Anmelden oder Informieren. Dein Plan richtet sich nach dem gewählten Datum.",
    comparateur: { title: "Schuhvergleich", desc: "Gewicht, Sprengung, Sohlenhöhe und Carbonplatte im Vergleich, und was zu deinem Umfang und Gelände passt." },
    note: "Alles, was Premium enthält, ist während deiner {n} Probetage offen, ohne Kreditkarte. Wurde dein Niveau noch nie gemessen, bittet dich Pacevo meist um einen 6-Minuten-Test, bevor es deine Woche plant.",
  },
  pricing: {
    eyebrow: "Preise", title: "Dein Plan ist gratis. Mit Premium passt er sich dir an.",
    subtitle: "Wähle ein Rennen, eine Zeit oder eine Distanz und erhalte deine Einheiten, ohne zu zahlen. Mit Premium liest der Coach auch deine Einheiten, deinen Schlaf und deinen Puls und passt deinen Plan jeden Tag an.",
    mois: "Monatlich", an: "Jährlich", economie: "{n} Monate geschenkt", moisOfferts: "{n} Monate geschenkt",
    resiliable: "Jederzeit kündbar", parAn: "pro Jahr",
    parMois: "/Monat",
    essai: "{n} Tage Premium gratis ab der Registrierung, ohne Karte (10 KI-Dialoge pro Tag)",
    ctaEssai: "{n} Tage testen, dann kostenpflichtiges Abo", ctaAbo: "Zahlungspflichtig abonnieren",
    noteEssai: "Karte erforderlich. Ohne Kündigung vor Ende der {n} Testtage werden {prix} {rythme} automatisch abgebucht.",
    noteAbo: "{prix} {rythme}, ab heute und dann zu jeder Verlängerung abgebucht, sofern du nicht kündigst.",
    rythme: { mois: "pro Monat", an: "pro Jahr" },
    polar: "Deine Polar-Uhr: Deine Einheiten kommen in Pacevo an, aber Polar lässt nicht zu, dass die Einheit des Tages auf die Uhr gesendet wird. Du verfolgst sie in der App.",
    venteFermee: "Kostenpflichtige Abos sind noch nicht verfügbar. Erstelle bis dahin dein Gratis-Konto und nutze die Testphase ab der Registrierung.",
    gratuitNote: "Ohne Karte, ohne zeitliche Begrenzung",
    plans: [
      { cle: "gratuit", name: "Gratis", pitch: "Deine Einheiten zu deinem Ziel, nach deinen Kilometern und deinem Empfinden.", cta: "Konto erstellen",
        features: ["Einheiten für ein Rennen, eine Zeit oder eine Distanz", "Fertige Trainingspläne", "Ein leichterer Plan, wenn du Schmerzen meldest", "Läufe von deiner Uhr importiert, mit Verlauf", "Rennkalender und alle Strecken auf der Karte", "Ghost Runner: dein Tempo im Ohr", "Schuhvergleich", "Lektionen, um richtig trainieren zu lernen", "Serie, Ligen und Trophäen"] },
      { cle: "premium", name: "Premium", pitch: "Der Coach, der deine Einheiten und deinen Schlaf liest und deinen Plan bis zum Wettkampftag anpasst.", cta: "7 Tage testen", badge: "Das Komplettpaket",
        features: ["Alles aus Gratis", "Ein Plan, der sich an Einheiten, Schlaf, Herz und Laufstil anpasst", "Deine Einheit auf deine Uhr gesendet (Garmin, COROS, Suunto, Wahoo, Amazfit, Huawei; Polar lässt das nicht zu), dazu GPX-Export der Strecken", "Analyse jedes Laufs, ohne Knopfdruck, wenn du der KI zustimmst", "Die heutige Einheit morgens angepasst, sobald deine Uhr die Daten deiner Nacht gesendet hat (Schlaf, HRV)", "Auf Wunsch ein Hinweis aufs Handy, wenn sich deine Einheit ändert oder dein Training zu schnell zunimmt", "Bilanz deiner Woche jeden Montag, auf Wunsch auch per E-Mail", "Die Einschätzung der KI zu deiner Woche, mit einem Tipp übernommen", "Deine prognostizierte Wettkampfzeit, Woche für Woche verfolgt", "Wettkampftag: Zwischenzeiten und Tempo auf der Straße, Hinweise zur Belastung im Trail, dazu Verpflegung", "20 KI-Dialoge pro Tag, Analysen inbegriffen"] },
    ],
    apres: "Am Ende des Tests ab der Registrierung wird nichts gelöscht und nichts abgebucht: dein Konto wechselt auf die Gratis-Stufe. Deine Aktivitäten werden weiter synchronisiert und dein Plan läuft weiter, gebaut auf dein Ziel. Es enden: die Anpassung an deine Daten, die Analyse deiner Einheiten, die Wochenbilanz, die Vorbereitung auf den Wettkampftag, die Hinweise aufs Handy, das Senden auf die Uhr, der GPX-Export und die KI-Dialoge. Wenn du Premium abonnierst, wird deine Karte verlangt: Das Abo wird nach Ablauf deiner verbleibenden Testtage automatisch abgebucht, dann jeden Monat oder jedes Jahr, sofern du nicht kündigst.",
    taxes: "Preise in Euro, inklusive aller Steuern. Keine Umsatzsteuer gemäß Art. 293 B des französischen Steuergesetzbuchs (Kleinunternehmerregelung).",
  },
  blog: { title: "Neu im Blog", all: "Alle Artikel" },
  cta: { title: "Bereit für Leistung?", subtitle: "Schließe dich den Läufern an, die mit Pacevo smarter trainieren.", primary: "Kostenloses Konto erstellen", secondary: "Anmelden", note: "Gratis · Keine Kreditkarte · Jederzeit kündbar" },
};

const es: LandingDict = {
  nav: { programs: "Programas", features: "Funciones", pricing: "Precios", blog: "Blog", reviews: "Opiniones", story: "Nuestra historia", login: "Iniciar sesión", trial: "Prueba gratis" },
  hero: { titleA: "Pace Your", titleB: "", accent: "Evolution", subtitle: "Di cuál es tu objetivo y Pacevo prepara tus sesiones. Con Premium, también lee tu sueño, tu pulso y tus salidas para ajustarlas.", subtitleShort: "Tu sesión del día, recalculada cada noche.", ctaPrimary: "Empezar gratis" },
  sync: { title: "Sincroniza con", read: "Lectura de tus datos:", readValue: "las {n} plataformas.", push: "Envío de la sesión a tu reloj:", pushBridge: "Envío al {marque}:", pushBridgeValue: "a través de la app para iOS {app}.", readOnly: "{marque}:", readOnlyValue: "tus salidas llegan, la sesión se sigue en la aplicación.", pushApp: "Envío a una app de entrenamiento:", note: "Las conexiones pasan por intervals.icu, que gestiona los enlaces oficiales de los fabricantes. Polar también se puede vincular directamente a Pacevo. * El Apple Watch no tiene conexión oficial — una app iOS de terceros (Intervals Companion) cubre ambos sentidos: envía tus sesiones a intervals.icu y convierte el plan para tu reloj." },
  stats: { routes: "Rutas cartografiadas", plan: "De plan deslizante", races: "Próximas carreras" },
  programs: {
    eyebrow: "Entrenamiento", title: "Un programa para cada objetivo", subtitle: "Desde tu primer 5K hasta el ultra-trail — cada plan se adapta luego a tus datos reales.", viewAll: "Ver todo",
    cats: { ALL: "Ver todo", "10KM": "5 km", SEMI: "Media", MARATHON: "Maratón", TRAIL: "Trail", BEGINNER: "Principiante", SPEED: "Velocidad", ENDURANCE: "10 km", INJURY: "Lesión", WEIGHT: "Pérdida de peso" },
    items: {
      km10: { title: "5 kilómetros", subtitle: "De 6 semanas a 4 meses" },
      semi: { title: "Media maratón", subtitle: "De 8 semanas a 12 meses" },
      marathon: { title: "Maratón", subtitle: "De 8 semanas a 12 meses" },
      trail: { title: "Trail running", subtitle: "De 6 semanas a 12 meses" },
      beginner: { title: "Empezar a correr", subtitle: "De 4 semanas a 3 meses" },
      speed: { title: "Mejorar tu velocidad", subtitle: "De 4 a 12 semanas" },
      endurance: { title: "10 kilómetros", subtitle: "De 6 semanas a 4 meses" },
      injury: { title: "Volver tras una lesión", subtitle: "De 4 a 16 semanas" },
      weightloss: { title: "Correr para perder peso", subtitle: "Como máximo 0,75 % del peso por semana" },
    },
  },
  features: {
    eyebrow: "Lo que hace Pacevo", title: "Tu plan sigue lo que corres de verdad.",
    subtitle: "Di cuál es tu objetivo. Pacevo prepara tus próximos siete días y los recalcula cada noche con los kilómetros que has corrido. Con Premium, también tiene en cuenta tu sueño y tu corazón.",
    gratuit: "Gratis", abonnement: "Con Premium", premium: "Con Premium",
    pillars: [
      { title: "¿Te has saltado una sesión?", desc: "El plan se recalcula por la noche, y también cuando llega una salida desde tu reloj. No tienes que mover nada." },
      { title: "Tu sesión va a tu reloj", desc: "Garmin, COROS, Suunto, Wahoo, Amazfit o Huawei: la empiezas desde la muñeca, con el ritmo o el pulso que debes mantener." },
      { title: "Prepara el día de tu carrera", desc: "En ruta, tu ritmo y tus tiempos de paso. En trail, indicaciones de esfuerzo. Y qué beber y comer." },
    ],
    items: [
      { title: "Tu salida explicada", desc: "Si lo aceptas, la IA compara lo que estaba previsto con lo que has hecho de verdad." },
      { title: "Avisa de un dolor", desc: "Di dónde te duele y cuánto. A partir de 4 sobre 10, tu plan se aligera." },
      { title: "Una voz durante tu salida", desc: "Corre con tu teléfono. Si buscas un tiempo, te dice en cada kilómetro cómo vas." },
      { title: "Encuentra tu próxima carrera", desc: "{courses} pruebas próximas, con un enlace para inscribirte o informarte. Tu plan apunta a la fecha elegida." },
      { title: "Rutas cerca de ti", desc: "{parcours} rutas en Francia, a pie o en bici, con vista en relieve 3D. También puedes dibujar la tuya." },
      { title: "Aprende a entrenar", desc: "{chapitres} capítulos cortos, con los estudios en los que se basan." },
    ],
    coursesSansCompte: "Las próximas pruebas, con un enlace para inscribirte o informarte. Tu plan apunta a la fecha elegida.",
    comparateur: { title: "Comparador de zapatillas", desc: "Peso, drop, altura de suela y placa de carbono lado a lado, y lo que encaja con tu kilometraje y tu terreno." },
    note: "Todo lo que incluye Premium está abierto durante tus {n} días de prueba, sin tarjeta bancaria. Si nunca se ha medido tu nivel, Pacevo suele pedirte un test de 6 minutos antes de preparar tu semana.",
  },
  pricing: {
    eyebrow: "Precios", title: "Tu plan es gratis. Con Premium, se adapta a ti.",
    subtitle: "Elige una carrera, un tiempo o una distancia y recibe tus sesiones sin pagar. Con Premium, el entrenador lee también tus sesiones, tu sueño y tu pulso para ajustar tu plan cada día.",
    mois: "Mensual", an: "Anual", economie: "{n} meses gratis", moisOfferts: "{n} meses gratis",
    resiliable: "Cancela cuando quieras", parAn: "al año",
    parMois: "/mes",
    essai: "{n} días de Premium gratis al registrarte, sin tarjeta (10 intercambios con la IA al día)",
    ctaEssai: "Prueba de {n} días, luego suscripción de pago", ctaAbo: "Suscribirme y pagar",
    noteEssai: "Se pide tarjeta. Si no cancelas antes de que terminen los {n} días de prueba, se cobrarán automáticamente {prix} {rythme}.",
    noteAbo: "{prix} {rythme}, cobrados hoy y después en cada renovación, salvo cancelación.",
    rythme: { mois: "al mes", an: "al año" },
    polar: "Tu reloj Polar: tus sesiones llegan a Pacevo, pero Polar no permite enviar la sesión del día al reloj. La sigues en la aplicación.",
    venteFermee: "Las suscripciones de pago aún no están abiertas. Mientras tanto, crea tu cuenta gratuita y aprovecha la prueba incluida al registrarte.",
    gratuitNote: "Sin tarjeta y sin límite de tiempo",
    plans: [
      { cle: "gratuit", name: "Gratis", pitch: "Tus sesiones hacia tu objetivo, según tus kilómetros y tus sensaciones.", cta: "Crear mi cuenta",
        features: ["Sesiones para una carrera, un tiempo o una distancia", "Planes de entrenamiento ya hechos", "Un plan más suave si avisas de un dolor", "Salidas importadas de tu reloj e historial", "Calendario de carreras y todas las rutas en el mapa", "Ghost Runner: tu ritmo anunciado al oído", "Comparador de zapatillas", "Lecciones para aprender a entrenar", "Racha, ligas y trofeos"] },
      { cle: "premium", name: "Premium", pitch: "El entrenador que lee tus sesiones y tu sueño, y adapta tu plan hasta el día de tu carrera.", cta: "Probar 7 días", badge: "El más completo",
        features: ["Todo lo del plan Gratis", "Un plan que se adapta a tus sesiones, tu sueño, tu corazón y tu zancada", "Tu sesión enviada a tu reloj (Garmin, COROS, Suunto, Wahoo, Amazfit, Huawei; Polar no lo permite), y exportación GPX de las rutas", "Análisis de cada carrera a pie, sin pulsar ningún botón, si aceptas la IA", "La sesión de hoy ajustada por la mañana, cuando tu reloj ha enviado los datos de tu noche (sueño, VFC)", "Aviso en tu móvil, si lo activas, cuando tu sesión cambia o tu entrenamiento sube demasiado rápido", "Balance de tu semana cada lunes, y por e-mail si lo activas", "La opinión de la IA sobre tu semana, aplicada con un toque", "Tu marca prevista para la carrera, seguida semana a semana", "Día de la carrera: tiempos de paso y ritmos en asfalto, pautas de esfuerzo en trail, y avituallamiento", "20 intercambios con la IA al día, análisis incluidos"] },
    ],
    apres: "Al terminar la prueba incluida al registrarte no se borra nada y no se cobra nada: tu cuenta pasa al nivel gratuito. Tus actividades se siguen sincronizando y tu plan continúa, construido sobre tu objetivo. Lo que se detiene: la adaptación a tus datos, el análisis de tus sesiones, el balance de la semana, la preparación del día de la carrera, los avisos, el envío al reloj, la exportación GPX y los intercambios con la IA. Si te suscribes a Premium, se pide tu tarjeta: la suscripción se cobra automáticamente al terminar los días de prueba que te queden, y luego cada mes o cada año, salvo cancelación.",
    taxes: "Precios en euros, impuestos incluidos. IVA no aplicable, artículo 293 B del Código General de Impuestos francés.",
  },
  blog: { title: "Lo último del blog", all: "Todos los artículos" },
  cta: { title: "¿Listo para rendir?", subtitle: "Únete a los corredores que entrenan de forma más inteligente con Pacevo.", primary: "Crear cuenta gratis", secondary: "Iniciar sesión", note: "Gratis · Sin tarjeta · Cancela cuando quieras" },
};

const pt: LandingDict = {
  nav: { programs: "Programas", features: "Funcionalidades", pricing: "Preços", blog: "Blog", reviews: "Avaliações", story: "A nossa história", login: "Entrar", trial: "Teste grátis" },
  hero: { titleA: "Pace Your", titleB: "", accent: "Evolution", subtitle: "Diz qual é o teu objetivo e o Pacevo prepara os teus treinos. Com o Premium, lê também o teu sono, a tua frequência cardíaca e as tuas corridas para os ajustar.", subtitleShort: "O teu treino do dia, recalculado todas as noites.", ctaPrimary: "Começar grátis" },
  sync: { title: "Sincroniza com", read: "Leitura dos teus dados:", readValue: "as {n} plataformas.", push: "Envio do treino para o teu relógio:", pushBridge: "Envio para o {marque}:", pushBridgeValue: "através da app iOS {app}.", readOnly: "{marque}:", readOnlyValue: "as tuas corridas chegam, o treino segue-se na aplicação.", pushApp: "Envio para uma app de treino:", note: "As ligações passam pelo intervals.icu, que gere os acessos oficiais dos fabricantes. O Polar também se pode ligar diretamente ao Pacevo. * O Apple Watch não tem ligação oficial — uma app iOS de terceiros (Intervals Companion) cobre ambos os sentidos: envia os teus treinos para o intervals.icu e converte o plano para o teu relógio." },
  stats: { routes: "Percursos cartografados", plan: "De plano deslizante", races: "Próximas provas" },
  programs: {
    eyebrow: "Treino", title: "Um programa para cada objetivo", subtitle: "Do teu primeiro 5K ao ultra-trail — cada plano adapta-se depois aos teus dados reais.", viewAll: "Ver tudo",
    cats: { ALL: "Ver tudo", "10KM": "5 km", SEMI: "Meia", MARATHON: "Maratona", TRAIL: "Trail", BEGINNER: "Iniciante", SPEED: "Velocidade", ENDURANCE: "10 km", INJURY: "Lesão", WEIGHT: "Perda de peso" },
    items: {
      km10: { title: "5 quilómetros", subtitle: "De 6 semanas a 4 meses" },
      semi: { title: "Meia maratona", subtitle: "De 8 semanas a 12 meses" },
      marathon: { title: "Maratona", subtitle: "De 8 semanas a 12 meses" },
      trail: { title: "Trail running", subtitle: "De 6 semanas a 12 meses" },
      beginner: { title: "Começar a correr", subtitle: "De 4 semanas a 3 meses" },
      speed: { title: "Melhorar a velocidade", subtitle: "De 4 a 12 semanas" },
      endurance: { title: "10 quilómetros", subtitle: "De 6 semanas a 4 meses" },
      injury: { title: "Regressar de lesão", subtitle: "De 4 a 16 semanas" },
      weightloss: { title: "Correr para perder peso", subtitle: "No máximo 0,75 % do peso por semana" },
    },
  },
  features: {
    eyebrow: "O que o Pacevo faz", title: "O teu plano segue o que corres de verdade.",
    subtitle: "Diz qual é o teu objetivo. O Pacevo prepara os teus próximos sete dias e volta a calculá-los todas as noites com os quilómetros que correste. Com o Premium, também tem em conta o teu sono e o teu coração.",
    gratuit: "Grátis", abonnement: "Com o Premium", premium: "Com o Premium",
    pillars: [
      { title: "Falhaste um treino?", desc: "O plano é recalculado à noite, e também quando chega uma corrida do teu relógio. Não tens de mudar nada de sítio." },
      { title: "O teu treino vai para o relógio", desc: "Garmin, COROS, Suunto, Wahoo, Amazfit ou Huawei: inicia-lo no pulso, com o ritmo ou a frequência cardíaca a manter." },
      { title: "Prepara o dia da tua prova", desc: "Em estrada, o teu ritmo e os teus tempos de passagem. Em trail, indicações de esforço. E o que beber e comer." },
    ],
    items: [
      { title: "A tua corrida explicada", desc: "Se aceitares, a IA compara o que estava previsto com o que fizeste de verdade." },
      { title: "Assinala uma dor", desc: "Diz onde te dói e quanto. A partir de 4 em 10, o teu plano fica mais leve." },
      { title: "Uma voz durante a corrida", desc: "Corre com o teu telemóvel. Se tens um tempo em vista, diz-te a cada quilómetro como vais." },
      { title: "Encontra a tua próxima prova", desc: "{courses} próximas provas, com um link para te inscreveres ou informares. O teu plano aponta para a data escolhida." },
      { title: "Percursos perto de ti", desc: "{parcours} percursos em França, a pé ou de bicicleta, com vista em relevo 3D. Também podes desenhar o teu." },
      { title: "Aprende a treinar", desc: "{chapitres} capítulos curtos, com os estudos em que se baseiam." },
    ],
    coursesSansCompte: "As próximas provas, com um link para te inscreveres ou informares. O teu plano aponta para a data escolhida.",
    comparateur: { title: "Comparador de ténis", desc: "Peso, drop, altura da sola e placa de carbono lado a lado, e o que serve à tua quilometragem e ao teu terreno." },
    note: "Tudo o que o Premium inclui está aberto durante os teus {n} dias de teste, sem cartão bancário. Se o teu nível nunca foi medido, o Pacevo pede-te geralmente um teste de 6 minutos antes de preparar a tua semana.",
  },
  pricing: {
    eyebrow: "Preços", title: "O teu plano é grátis. Com o Premium, adapta-se a ti.",
    subtitle: "Escolhe uma prova, um tempo ou uma distância e recebe os teus treinos sem pagar. Com o Premium, o treinador lê também os teus treinos, o teu sono e a tua frequência cardíaca para ajustar o teu plano todos os dias.",
    mois: "Mensal", an: "Anual", economie: "{n} meses grátis", moisOfferts: "{n} meses grátis",
    resiliable: "Cancela quando quiseres", parAn: "por ano",
    parMois: "/mês",
    essai: "{n} dias de Premium grátis no registo, sem cartão (10 trocas com a IA por dia)",
    ctaEssai: "Teste de {n} dias, depois subscrição paga", ctaAbo: "Subscrever e pagar",
    noteEssai: "Cartão pedido. Se não cancelares antes do fim dos {n} dias de teste, são cobrados automaticamente {prix} {rythme}.",
    noteAbo: "{prix} {rythme}, cobrados hoje e depois em cada renovação, salvo cancelamento.",
    rythme: { mois: "por mês", an: "por ano" },
    polar: "O teu relógio Polar: os teus treinos chegam ao Pacevo, mas a Polar não permite enviar o treino do dia para o relógio. Segue-lo na aplicação.",
    venteFermee: "As subscrições pagas ainda não estão abertas. Entretanto, cria a tua conta gratuita e aproveita o teste incluído no registo.",
    gratuitNote: "Sem cartão e sem limite de tempo",
    plans: [
      { cle: "gratuit", name: "Grátis", pitch: "Os teus treinos rumo ao teu objetivo, conforme os teus quilómetros e as tuas sensações.", cta: "Criar a minha conta",
        features: ["Treinos para uma prova, um tempo ou uma distância", "Planos de treino prontos", "Um plano mais leve se indicares uma dor", "Corridas importadas do teu relógio e histórico", "Calendário de provas e todos os percursos no mapa", "Ghost Runner: o teu ritmo anunciado ao ouvido", "Comparador de ténis", "Lições para aprender a treinar", "Série, ligas e troféus"] },
      { cle: "premium", name: "Premium", pitch: "O treinador que lê os teus treinos e o teu sono, e adapta o teu plano até ao dia da prova.", cta: "Testar 7 dias", badge: "O mais completo",
        features: ["Tudo o que há no Grátis", "Um plano que se adapta aos teus treinos, sono, coração e passada", "O teu treino enviado para o teu relógio (Garmin, COROS, Suunto, Wahoo, Amazfit, Huawei; a Polar não o permite), e exportação GPX dos percursos", "Análise de cada corrida a pé, sem botão para carregar, se aceitares a IA", "O treino de hoje ajustado de manhã, assim que o relógio envia os dados da tua noite (sono, VFC)", "Alerta no telemóvel, se o ativares, quando o teu treino muda ou a carga sobe depressa demais", "Balanço da tua semana todas as segundas-feiras, e por e-mail se o ativares", "A opinião da IA sobre a tua semana, aplicada com um toque", "A tua marca prevista para a prova, acompanhada semana a semana", "Dia da prova: tempos de passagem e ritmos em estrada, indicações de esforço em trail, e abastecimento", "20 trocas com a IA por dia, análises incluídas"] },
    ],
    apres: "No fim do teste incluído no registo nada é apagado e nada é cobrado: a tua conta passa ao nível gratuito. As tuas atividades continuam a sincronizar e o teu plano continua, construído sobre o teu objetivo. O que para: a adaptação aos teus dados, a análise dos teus treinos, o balanço da semana, a preparação do dia da prova, os alertas, o envio para o relógio, a exportação GPX e as trocas com a IA. Se subscreveres o Premium, o teu cartão é pedido: a subscrição é cobrada automaticamente no fim dos dias de teste que te restam, e depois todos os meses ou todos os anos, salvo cancelamento.",
    taxes: "Preços em euros, impostos incluídos. IVA não aplicável, artigo 293 B do Código Geral dos Impostos francês.",
  },
  blog: { title: "Últimos artigos do blog", all: "Todos os artigos" },
  cta: { title: "Pronto para performar?", subtitle: "Junta-te aos corredores que treinam de forma mais inteligente com a Pacevo.", primary: "Criar conta grátis", secondary: "Entrar", note: "Grátis · Sem cartão · Cancela quando quiseres" },
};

export const LANDING: Record<Lang, LandingDict> = { fr, en, de, es, pt };
