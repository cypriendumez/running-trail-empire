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
  stats: { routes: string; plan: string; races: string; gratuit: string };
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
    /** « jusqu'à {n} mois offerts » (sélecteur) et « {n} mois offerts » (carte) : les mois
     *  viennent de `lib/billing/prix`, calculés sur les prix réels, jamais écrits en dur. */
    economie: string; moisOfferts: string;
    /** Le tarif étudiant : « {pct} » vient de `REMISE_ETUDIANTE_PCT`. */
    etudiant: string; etudiantCta: string; etudiantSujet: string;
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
    venteFermee: string;
    gratuitNote: string;
    // ⚠️ `badge` énonce un FAIT VÉRIFIABLE (« Le plus complet » : Premium contient tout le
    // reste), jamais une popularité. « Le plus demandé » s'est affiché alors qu'aucun
    // abonnement n'avait été vendu (Stripe pas encore branché) : même faute que les faux
    // chiffres et les faux avis retirés du site (Cyprien, 23/10/2026).
    plans: { cle: "gratuit" | "starter" | "premium"; name: string; pitch: string; badge?: string; cta: string; features: string[] }[];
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
  hero: { titleA: "Pace Your", titleB: "", accent: "Evolution", subtitle: "Ta montre mesure déjà tout : VFC, sommeil, charge, allures. Pacevo en fait une séance — durée, intensité, récupération — recalculée à chaque synchronisation.", subtitleShort: "Ta séance du jour, recalculée à chaque synchro.", ctaPrimary: "Commencer gratuitement" },
  sync: { title: "Synchronisation avec", read: "Lecture de tes données :", readValue: "les {n} plateformes.", push: "Envoi de la séance sur ta montre :", pushBridge: "Envoi sur {marque} :", pushBridgeValue: "via l'application iOS {app}.", readOnly: "{marque} :", readOnlyValue: "tes sorties arrivent, la séance se suit dans l'application.", pushApp: "Envoi vers une application d'entraînement :", note: "Les connexions passent par intervals.icu, qui gère les liaisons officielles des constructeurs. Polar peut aussi se relier directement à Pacevo. * Apple Watch n'a aucune connexion officielle — une application iOS tierce (Intervals Companion) fait les deux sens : elle envoie tes séances vers intervals.icu et convertit le plan pour ta montre." },
  stats: { routes: "Parcours cartographiés", plan: "De plan glissant", races: "Courses à venir", gratuit: "Pour commencer" },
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
    subtitle: "Donne ton objectif. Pacevo prépare tes sept prochains jours et les recalcule chaque nuit avec les kilomètres que tu as courus. Avec l'abonnement, il tient aussi compte de ton sommeil et de ton cœur.",
    gratuit: "Gratuit", abonnement: "Avec l'abonnement", premium: "Avec Premium",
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
    note: "Tout ce qui demande l'abonnement est ouvert pendant tes {n} jours d'essai, sans carte bancaire. Si ton niveau n'a jamais été mesuré, Pacevo te demande le plus souvent un test de 6 minutes avant de préparer ta semaine.",
  },
  pricing: {
    eyebrow: "Tarifs", title: "Ton plan est gratuit. Le coach qui l'adapte s'abonne.",
    subtitle: "Fixe ton objectif — une course, un chrono, une distance — et reçois tes séances sans payer. Le coach qui lit tes séances, ton sommeil et ta physiologie pour adapter chaque jour, lui, est dans les formules.",
    mois: "Mensuel", an: "Annuel", economie: "jusqu'à {n} mois offerts", moisOfferts: "{n} mois offerts",
    etudiant: "Étudiant ? −{pct} % sur Starter et Premium. Écris-nous depuis ton adresse e-mail étudiante, ou avec ton certificat de scolarité : tu reçois un code à saisir au moment du paiement.",
    etudiantCta: "Demander mon code étudiant", etudiantSujet: "Tarif étudiant Pacevo", parMois: "/mois",
    essai: "{n} jours d'essai du coach IA offerts à l'inscription, sans carte bancaire",
    ctaEssai: "Essai de {n} jours, puis abonnement payant", ctaAbo: "S'abonner et payer",
    noteEssai: "Carte bancaire demandée. Sans résiliation avant la fin des {n} jours d'essai, {prix} {rythme} prélevés automatiquement.",
    noteAbo: "{prix} {rythme}, prélevés dès aujourd'hui puis à chaque échéance, sauf résiliation.",
    rythme: { mois: "par mois", an: "par an" },
    venteFermee: "Les abonnements payants ne sont pas encore ouverts. En attendant, le compte gratuit et l'essai du coach IA offert à l'inscription sont disponibles.",
    gratuitNote: "Aucune carte bancaire pour le palier gratuit.",
    plans: [
      { cle: "gratuit", name: "Gratuit", pitch: "Tes séances vers ton objectif, à l'écoute de ton ressenti, sans analyse de tes données.", cta: "Créer mon compte",
        features: ["Séances vers ton objectif : course, chrono ou distance", "Plans d'entraînement tout construits", "Carte et accès à tous les parcours", "Ghost Runner : ton allure annoncée à l'oreille", "Comparateur de chaussures", "Sync montre, historique, calendrier des courses", "Série, ligues et trophées"] },
      { cle: "starter", name: "Starter", pitch: "Le coach qui lit tes séances et adapte ton plan après chaque sortie.", cta: "Essayer 7 jours",
        features: ["Tout le gratuit", "Plan adapté à tes séances, ton sommeil, ta FC et ta charge", "Analyse IA de la séance de ton choix, d'un geste : l'essentiel (intensité réelle, séance prévue)", "Séances poussées sur la montre", "Export GPX de tes tracés et des parcours", "10 échanges avec l'IA par jour"] },
      { cle: "premium", name: "Premium", pitch: "Le coach qui lit tout, de ta VFC à ta foulée, jusqu'au jour J.", badge: "Le plus complet", cta: "Essayer 7 jours",
        features: ["Tout le Starter", "Le coach lit aussi ta VFC, ta dérive cardiaque et ta foulée pour ajuster ton plan", "Plan du matin : ta séance du jour recalée dès que ta nuit (VFC, sommeil) arrive", "Alertes sur ton téléphone : séance du jour changée, entraînement qui monte trop vite", "Ton chrono prédit sur ta course, suivi semaine après semaine", "Analyse complète de chaque séance, sans bouton à presser : elle part d'elle-même dès que ta sortie arrive, même appli fermée (avec ton accord IA) : tes répétitions une par une, l'écart chiffré au prévu, zones, foulée, dérive cardiaque", "L'avis de l'IA sur ta semaine, appliqué en un geste jusqu'à ta montre", "Bilan de la semaine chaque lundi, aussi par e-mail : tes séances lues ensemble (prévu contre réalisé, tendances, dérive cardiaque, objectif)", "Pack jour J : ton chrono réaliste, ton tableau de marche, tes allures selon la météo, ton ravitaillement", "IA avancée : séances clés relues, 30 échanges avec l'IA par jour"] },
    ],
    apres: "À la fin de l'essai offert à l'inscription, rien n'est effacé et rien n'est prélevé : ton compte passe au palier gratuit. Tes activités continuent d'être synchronisées et ton plan continue, bâti sur ton objectif. Ce qui s'arrête : l'adaptation à tes données, l'analyse de tes séances, l'envoi sur la montre et les échanges avec l'IA. Si tu t'abonnes à Starter ou Premium, ta carte bancaire est demandée : l'abonnement est prélevé automatiquement à la fin des jours d'essai qui te restent, puis chaque mois ou chaque année, sauf résiliation.",
    taxes: "Prix en euros, toutes taxes comprises. TVA non applicable, article 293 B du code général des impôts.",
  },
  blog: { title: "Derniers articles du blog", all: "Tous les articles" },
  cta: { title: "Prêt à performer ?", subtitle: "Rejoins les coureurs qui s'entraînent plus intelligemment avec Pacevo.", primary: "Créer un compte gratuit", secondary: "Se connecter", note: "Gratuit · Sans carte bancaire · Annulable à tout moment" },
};

const en: LandingDict = {
  nav: { programs: "Programs", features: "Features", pricing: "Pricing", blog: "Blog", reviews: "Reviews", story: "Our story", login: "Log in", trial: "Free trial" },
  hero: { titleA: "Pace Your", titleB: "", accent: "Evolution", subtitle: "Your watch already measures everything: HRV, sleep, load, paces. Pacevo turns it into a session — duration, intensity, recovery — recalculated on every sync.", subtitleShort: "Your session of the day, recalculated on every sync.", ctaPrimary: "Start for free" },
  sync: { title: "Syncs with", read: "Reading your data:", readValue: "all {n} platforms.", push: "Sending the session to your watch:", pushBridge: "Sending to {marque}:", pushBridgeValue: "through the {app} iOS app.", readOnly: "{marque}:", readOnlyValue: "your runs come in, you follow the session in the app.", pushApp: "Sending to a training app:", note: "Connections go through intervals.icu, which handles the manufacturers' official links. Polar can also be linked directly to Pacevo. * Apple Watch has no official connection — a third-party iOS app (Intervals Companion) covers both directions: it sends your workouts to intervals.icu and converts the plan for your watch." },
  stats: { routes: "Mapped routes", plan: "Rolling plan", races: "Upcoming races", gratuit: "To get started" },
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
    subtitle: "Tell Pacevo your goal. It prepares your next seven days and works them out again every night from the distance you have run. With the subscription, it also takes your sleep and your heart into account.",
    gratuit: "Free", abonnement: "With the subscription", premium: "With Premium",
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
    note: "Everything that needs the subscription is open during your {n}-day trial, no bank card needed. If your level has never been measured, Pacevo usually asks you for a 6-minute test before preparing your week.",
  },
  pricing: {
    eyebrow: "Pricing", title: "Your plan is free. The coach that adapts it is a subscription.",
    subtitle: "Set your goal — a race, a finish time, a distance — and get your sessions without paying. The coach that reads your sessions, your sleep and your physiology to adapt every day lives in the paid tiers.",
    mois: "Monthly", an: "Yearly", economie: "up to {n} months free", moisOfferts: "{n} months free",
    etudiant: "Student? {pct}% off Starter and Premium. Email us from your student address, or with your enrolment certificate: you'll get a code to enter at checkout.",
    etudiantCta: "Request my student code", etudiantSujet: "Pacevo student discount", parMois: "/month",
    essai: "{n}-day trial of the AI coach included when you sign up, no card needed",
    ctaEssai: "{n}-day trial, then paid subscription", ctaAbo: "Subscribe and pay",
    noteEssai: "Card required. Unless you cancel before the {n}-day trial ends, {prix} {rythme} is charged automatically.",
    noteAbo: "{prix} {rythme}, charged today and then at each renewal, unless you cancel.",
    rythme: { mois: "per month", an: "per year" },
    venteFermee: "Paid subscriptions are not open yet. In the meantime, the free account and the AI coach trial included at sign-up are available.",
    gratuitNote: "No card needed for the free tier.",
    plans: [
      { cle: "gratuit", name: "Free", pitch: "Your sessions toward your goal, tuned to how you feel, with no analysis of your data.", cta: "Create my account",
        features: ["Sessions toward your goal: race, time or distance", "Ready-made training plans", "Map and access to every route", "Ghost Runner: your pace called out in your ear", "Shoe comparison", "Watch sync, history, race calendar", "Streak, leagues and trophies"] },
      { cle: "starter", name: "Starter", pitch: "The coach that reads your sessions and adapts your plan after every run.", cta: "Try 7 days",
        features: ["Everything in Free", "Plan adapted to your sessions, sleep, heart rate and load", "AI analysis of any session you choose, in one tap: the essentials (real intensity, planned session)", "Sessions pushed to your watch", "GPX export of your routes and of the trails", "10 AI exchanges per day"] },
      { cle: "premium", name: "Premium", pitch: "The coach that reads everything, from your HRV to your stride, right up to race day.", badge: "Most complete", cta: "Try 7 days",
        features: ["Everything in Starter", "The coach also reads your HRV, cardiac drift and stride to adjust your plan", "Morning plan: today's session adjusted as soon as last night's data (HRV, sleep) arrives", "Phone alerts: today's session changed, training load rising too fast", "Your predicted race time, tracked week by week", "Full analysis of every session, no button to press: it starts by itself as soon as your run comes in, even with the app closed (with your AI consent): each rep, the exact gap to the plan, zones, stride, cardiac drift", "The AI's view on your week, applied in one tap, right to your watch", "Weekly review every Monday, also by email: your sessions read together (planned vs done, trends, cardiac drift, goal)", "Race-day pack: your realistic time, pacing chart, paces by weather and fuelling", "Advanced AI: key sessions reviewed, 30 AI exchanges per day"] },
    ],
    apres: "When the sign-up trial ends nothing is deleted and nothing is charged: your account moves to the free tier. Your activities keep syncing and your plan carries on, built on your goal. What stops: adapting to your data, analysing your sessions, sending to your watch and the AI exchanges. If you subscribe to Starter or Premium, your card is required: the subscription is charged automatically when your remaining trial days end, then every month or every year, unless you cancel.",
    taxes: "Prices in euros, all taxes included. VAT not applicable, article 293 B of the French General Tax Code.",
  },
  blog: { title: "Latest from the blog", all: "All articles" },
  cta: { title: "Ready to perform?", subtitle: "Join the runners training smarter with Pacevo.", primary: "Create a free account", secondary: "Log in", note: "Free · No credit card · Cancel anytime" },
};

const de: LandingDict = {
  nav: { programs: "Programme", features: "Funktionen", pricing: "Preise", blog: "Blog", reviews: "Bewertungen", story: "Unsere Geschichte", login: "Anmelden", trial: "Gratis testen" },
  hero: { titleA: "Pace Your", titleB: "", accent: "Evolution", subtitle: "Deine Uhr misst längst alles: HRV, Schlaf, Belastung, Tempo. Pacevo macht daraus eine Einheit — Dauer, Intensität, Erholung — bei jeder Synchronisation neu berechnet.", subtitleShort: "Deine Einheit des Tages, bei jeder Synchronisation neu berechnet.", ctaPrimary: "Kostenlos starten" },
  sync: { title: "Synchronisiert mit", read: "Deine Daten lesen:", readValue: "alle {n} Plattformen.", push: "Einheit auf deine Uhr senden:", pushBridge: "Senden an {marque}:", pushBridgeValue: "über die iOS-App {app}.", readOnly: "{marque}:", readOnlyValue: "deine Läufe kommen an, die Einheit verfolgst du in der App.", pushApp: "An eine Trainings-App senden:", note: "Die Verbindungen laufen über intervals.icu, das die offiziellen Schnittstellen der Hersteller verwaltet. Polar lässt sich auch direkt mit Pacevo verbinden. * Die Apple Watch hat keine offizielle Verbindung — eine iOS-App von Drittanbietern (Intervals Companion) deckt beide Richtungen ab: Sie sendet deine Einheiten an intervals.icu und wandelt den Plan für deine Uhr um." },
  stats: { routes: "Kartierte Strecken", plan: "Rollierender Plan", races: "Kommende Rennen", gratuit: "Zum Einstieg" },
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
    subtitle: "Nenne dein Ziel. Pacevo plant deine nächsten sieben Tage und berechnet sie jede Nacht neu, anhand der Kilometer, die du gelaufen bist. Mit dem Abo berücksichtigt es auch deinen Schlaf und dein Herz.",
    gratuit: "Kostenlos", abonnement: "Mit dem Abo", premium: "Mit Premium",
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
    note: "Alles, wofür du das Abo brauchst, ist während deiner {n} Probetage offen, ohne Kreditkarte. Wurde dein Niveau noch nie gemessen, bittet dich Pacevo meist um einen 6-Minuten-Test, bevor es deine Woche plant.",
  },
  pricing: {
    eyebrow: "Preise", title: "Dein Plan ist gratis. Der Coach, der ihn anpasst, ist ein Abo.",
    subtitle: "Leg dein Ziel fest — ein Rennen, eine Zielzeit, eine Distanz — und erhalte deine Einheiten, ohne zu zahlen. Der Coach, der deine Einheiten, deinen Schlaf und deine Physiologie liest, um jeden Tag anzupassen, steckt in den Abos.",
    mois: "Monatlich", an: "Jährlich", economie: "bis zu {n} Monate geschenkt", moisOfferts: "{n} Monate geschenkt",
    etudiant: "Student? {pct} % Rabatt auf Starter und Premium. Schreib uns von deiner Hochschul-E-Mail-Adresse oder mit deiner Immatrikulationsbescheinigung: Du erhältst einen Code für den Bezahlvorgang.",
    etudiantCta: "Studentencode anfordern", etudiantSujet: "Pacevo Studentenrabatt", parMois: "/Monat",
    essai: "{n} Tage KI-Coach gratis ab der Registrierung, ohne Karte",
    ctaEssai: "{n} Tage testen, dann kostenpflichtiges Abo", ctaAbo: "Zahlungspflichtig abonnieren",
    noteEssai: "Karte erforderlich. Ohne Kündigung vor Ende der {n} Testtage werden {prix} {rythme} automatisch abgebucht.",
    noteAbo: "{prix} {rythme}, ab heute und dann zu jeder Verlängerung abgebucht, sofern du nicht kündigst.",
    rythme: { mois: "pro Monat", an: "pro Jahr" },
    venteFermee: "Kostenpflichtige Abos sind noch nicht verfügbar. Bis dahin stehen dir das Gratis-Konto und der KI-Coach-Test ab der Registrierung offen.",
    gratuitNote: "Keine Karte nötig für die Gratis-Stufe.",
    plans: [
      { cle: "gratuit", name: "Gratis", pitch: "Deine Einheiten zu deinem Ziel, nach deinem Empfinden, ohne Analyse deiner Daten.", cta: "Konto erstellen",
        features: ["Einheiten zu deinem Ziel: Rennen, Zeit oder Distanz", "Fertige Trainingspläne", "Karte und Zugang zu allen Strecken", "Ghost Runner: dein Tempo im Ohr", "Schuhvergleich", "Uhr-Sync, Verlauf, Rennkalender", "Serie, Ligen und Trophäen"] },
      { cle: "starter", name: "Starter", pitch: "Der Coach, der deine Einheiten liest und deinen Plan nach jedem Lauf anpasst.", cta: "7 Tage testen",
        features: ["Alles aus Gratis", "Plan angepasst an Einheiten, Schlaf, Puls und Belastung", "KI-Analyse der Einheit deiner Wahl, mit einem Tipp: das Wesentliche (echte Intensität, geplante Einheit)", "Einheiten direkt auf die Uhr", "GPX-Export deiner Runden und der Strecken", "10 KI-Dialoge pro Tag"] },
      { cle: "premium", name: "Premium", pitch: "Der Coach, der alles liest, von deiner HRV bis zu deinem Laufstil, bis zum Wettkampftag.", badge: "Das Komplettpaket", cta: "7 Tage testen",
        features: ["Alles aus Starter", "Der Coach liest auch deine HRV, kardiale Drift und Laufdynamik, um deinen Plan anzupassen", "Morgenplan: die heutige Einheit angepasst, sobald deine Nachtdaten (HRV, Schlaf) ankommen", "Hinweise aufs Handy: heutige Einheit geändert, Trainingsbelastung steigt zu schnell", "Deine prognostizierte Wettkampfzeit, Woche für Woche verfolgt", "Vollständige Analyse jeder Einheit, ohne Knopfdruck: sie startet von selbst, sobald dein Lauf ankommt, auch bei geschlossener App (mit deiner KI-Zustimmung): jede Wiederholung, die genaue Abweichung vom Plan, Zonen, Laufdynamik, kardiale Drift", "Die Einschätzung der KI zu deiner Woche, mit einem Tipp übernommen, bis auf deine Uhr", "Wochenbilanz jeden Montag, auch per E-Mail: deine Einheiten zusammen gelesen (geplant vs. gelaufen, Trends, kardiale Drift, Ziel)", "Wettkampf-Paket: realistische Zielzeit, Zwischenzeiten, Tempo je nach Wetter und Verpflegung", "Erweiterte KI: Schlüsseleinheiten geprüft, 30 KI-Dialoge pro Tag"] },
    ],
    apres: "Am Ende des Tests ab der Registrierung wird nichts gelöscht und nichts abgebucht: dein Konto wechselt auf die Gratis-Stufe. Deine Aktivitäten werden weiter synchronisiert und dein Plan läuft weiter, gebaut auf dein Ziel. Es enden: die Anpassung an deine Daten, die Analyse deiner Einheiten, das Senden auf die Uhr und die KI-Dialoge. Wenn du Starter oder Premium abonnierst, wird deine Karte verlangt: Das Abo wird nach Ablauf deiner verbleibenden Testtage automatisch abgebucht, dann jeden Monat oder jedes Jahr, sofern du nicht kündigst.",
    taxes: "Preise in Euro, inklusive aller Steuern. Keine Umsatzsteuer gemäß Art. 293 B des französischen Steuergesetzbuchs (Kleinunternehmerregelung).",
  },
  blog: { title: "Neu im Blog", all: "Alle Artikel" },
  cta: { title: "Bereit für Leistung?", subtitle: "Schließe dich den Läufern an, die mit Pacevo smarter trainieren.", primary: "Kostenloses Konto erstellen", secondary: "Anmelden", note: "Gratis · Keine Kreditkarte · Jederzeit kündbar" },
};

const es: LandingDict = {
  nav: { programs: "Programas", features: "Funciones", pricing: "Precios", blog: "Blog", reviews: "Opiniones", story: "Nuestra historia", login: "Iniciar sesión", trial: "Prueba gratis" },
  hero: { titleA: "Pace Your", titleB: "", accent: "Evolution", subtitle: "Tu reloj ya lo mide todo: VFC, sueño, carga, ritmos. Pacevo lo convierte en una sesión — duración, intensidad, recuperación — recalculada en cada sincronización.", subtitleShort: "Tu sesión del día, recalculada en cada sincronización.", ctaPrimary: "Empezar gratis" },
  sync: { title: "Sincroniza con", read: "Lectura de tus datos:", readValue: "las {n} plataformas.", push: "Envío de la sesión a tu reloj:", pushBridge: "Envío al {marque}:", pushBridgeValue: "a través de la app para iOS {app}.", readOnly: "{marque}:", readOnlyValue: "tus salidas llegan, la sesión se sigue en la aplicación.", pushApp: "Envío a una app de entrenamiento:", note: "Las conexiones pasan por intervals.icu, que gestiona los enlaces oficiales de los fabricantes. Polar también se puede vincular directamente a Pacevo. * El Apple Watch no tiene conexión oficial — una app iOS de terceros (Intervals Companion) cubre ambos sentidos: envía tus sesiones a intervals.icu y convierte el plan para tu reloj." },
  stats: { routes: "Rutas cartografiadas", plan: "De plan deslizante", races: "Próximas carreras", gratuit: "Para empezar" },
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
    subtitle: "Di cuál es tu objetivo. Pacevo prepara tus próximos siete días y los recalcula cada noche con los kilómetros que has corrido. Con la suscripción, también tiene en cuenta tu sueño y tu corazón.",
    gratuit: "Gratis", abonnement: "Con la suscripción", premium: "Con Premium",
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
    note: "Todo lo que requiere la suscripción está abierto durante tus {n} días de prueba, sin tarjeta bancaria. Si nunca se ha medido tu nivel, Pacevo suele pedirte un test de 6 minutos antes de preparar tu semana.",
  },
  pricing: {
    eyebrow: "Precios", title: "Tu plan es gratis. El entrenador que lo adapta se suscribe.",
    subtitle: "Fija tu objetivo — una carrera, un tiempo, una distancia — y recibe tus sesiones sin pagar. El entrenador que lee tus sesiones, tu sueño y tu fisiología para adaptar cada día está en las fórmulas.",
    mois: "Mensual", an: "Anual", economie: "hasta {n} meses gratis", moisOfferts: "{n} meses gratis",
    etudiant: "¿Estudiante? −{pct} % en Starter y Premium. Escríbenos desde tu correo de estudiante o con tu certificado de matrícula: recibirás un código para introducir al pagar.",
    etudiantCta: "Pedir mi código de estudiante", etudiantSujet: "Descuento de estudiante Pacevo", parMois: "/mes",
    essai: "{n} días de prueba del coach IA incluidos al registrarte, sin tarjeta",
    ctaEssai: "Prueba de {n} días, luego suscripción de pago", ctaAbo: "Suscribirme y pagar",
    noteEssai: "Se pide tarjeta. Si no cancelas antes de que terminen los {n} días de prueba, se cobrarán automáticamente {prix} {rythme}.",
    noteAbo: "{prix} {rythme}, cobrados hoy y después en cada renovación, salvo cancelación.",
    rythme: { mois: "al mes", an: "al año" },
    venteFermee: "Las suscripciones de pago aún no están abiertas. Mientras tanto, tienes la cuenta gratuita y la prueba del coach IA incluida al registrarte.",
    gratuitNote: "Sin tarjeta para el nivel gratuito.",
    plans: [
      { cle: "gratuit", name: "Gratis", pitch: "Tus sesiones hacia tu objetivo, según tus sensaciones, sin análisis de tus datos.", cta: "Crear mi cuenta",
        features: ["Sesiones hacia tu objetivo: carrera, tiempo o distancia", "Planes de entrenamiento ya hechos", "Mapa y acceso a todas las rutas", "Ghost Runner: tu ritmo anunciado al oído", "Comparador de zapatillas", "Sync del reloj, historial, calendario de carreras", "Racha, ligas y trofeos"] },
      { cle: "starter", name: "Starter", pitch: "El entrenador que lee tus sesiones y adapta tu plan tras cada salida.", cta: "Probar 7 días",
        features: ["Todo lo gratuito", "Plan adaptado a tus sesiones, sueño, FC y carga", "Análisis IA de la sesión que elijas, con un toque: lo esencial (intensidad real, sesión prevista)", "Sesiones enviadas al reloj", "Exportación GPX de tus trazados y de las rutas", "10 intercambios con la IA al día"] },
      { cle: "premium", name: "Premium", pitch: "El entrenador que lo lee todo, de tu VFC a tu zancada, hasta el día D.", badge: "El más completo", cta: "Probar 7 días",
        features: ["Todo lo de Starter", "El coach lee también tu VFC, tu deriva cardiaca y tu zancada para ajustar tu plan", "Plan de la mañana: la sesión de hoy se ajusta en cuanto llegan los datos de tu noche (VFC, sueño)", "Avisos en tu móvil: sesión de hoy cambiada, carga de entrenamiento que sube demasiado rápido", "Tu marca prevista para la carrera, seguida semana a semana", "Análisis completo de cada sesión, sin pulsar ningún botón: arranca solo en cuanto llega tu salida, incluso con la app cerrada (con tu consentimiento IA): cada repetición, el desvío exacto respecto a lo previsto, zonas, zancada, deriva cardiaca", "La opinión de la IA sobre tu semana, aplicada con un toque hasta tu reloj", "Balance de la semana cada lunes, también por e-mail: tus sesiones leídas en conjunto (previsto frente a realizado, tendencias, deriva cardiaca, objetivo)", "Pack día D: tu marca realista, tabla de pasos, ritmos según el tiempo y avituallamiento", "IA avanzada: sesiones clave revisadas, 30 intercambios con la IA al día"] },
    ],
    apres: "Al terminar la prueba incluida al registrarte no se borra nada y no se cobra nada: tu cuenta pasa al nivel gratuito. Tus actividades se siguen sincronizando y tu plan continúa, construido sobre tu objetivo. Lo que se detiene: la adaptación a tus datos, el análisis de tus sesiones, el envío al reloj y los intercambios con la IA. Si te suscribes a Starter o Premium, se pide tu tarjeta: la suscripción se cobra automáticamente al terminar los días de prueba que te queden, y luego cada mes o cada año, salvo cancelación.",
    taxes: "Precios en euros, impuestos incluidos. IVA no aplicable, artículo 293 B del Código General de Impuestos francés.",
  },
  blog: { title: "Lo último del blog", all: "Todos los artículos" },
  cta: { title: "¿Listo para rendir?", subtitle: "Únete a los corredores que entrenan de forma más inteligente con Pacevo.", primary: "Crear cuenta gratis", secondary: "Iniciar sesión", note: "Gratis · Sin tarjeta · Cancela cuando quieras" },
};

const pt: LandingDict = {
  nav: { programs: "Programas", features: "Funcionalidades", pricing: "Preços", blog: "Blog", reviews: "Avaliações", story: "A nossa história", login: "Entrar", trial: "Teste grátis" },
  hero: { titleA: "Pace Your", titleB: "", accent: "Evolution", subtitle: "O teu relógio já mede tudo: VFC, sono, carga, ritmos. A Pacevo transforma isso num treino — duração, intensidade, recuperação — recalculado a cada sincronização.", subtitleShort: "O teu treino do dia, recalculado a cada sincronização.", ctaPrimary: "Começar grátis" },
  sync: { title: "Sincroniza com", read: "Leitura dos teus dados:", readValue: "as {n} plataformas.", push: "Envio do treino para o teu relógio:", pushBridge: "Envio para o {marque}:", pushBridgeValue: "através da app iOS {app}.", readOnly: "{marque}:", readOnlyValue: "as tuas corridas chegam, o treino segue-se na aplicação.", pushApp: "Envio para uma app de treino:", note: "As ligações passam pelo intervals.icu, que gere os acessos oficiais dos fabricantes. O Polar também se pode ligar diretamente ao Pacevo. * O Apple Watch não tem ligação oficial — uma app iOS de terceiros (Intervals Companion) cobre ambos os sentidos: envia os teus treinos para o intervals.icu e converte o plano para o teu relógio." },
  stats: { routes: "Percursos cartografados", plan: "De plano deslizante", races: "Próximas provas", gratuit: "Para começar" },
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
    subtitle: "Diz qual é o teu objetivo. O Pacevo prepara os teus próximos sete dias e volta a calculá-los todas as noites com os quilómetros que correste. Com a subscrição, também tem em conta o teu sono e o teu coração.",
    gratuit: "Grátis", abonnement: "Com a subscrição", premium: "Com Premium",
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
    note: "Tudo o que precisa da subscrição está aberto durante os teus {n} dias de teste, sem cartão bancário. Se o teu nível nunca foi medido, o Pacevo pede-te geralmente um teste de 6 minutos antes de preparar a tua semana.",
  },
  pricing: {
    eyebrow: "Preços", title: "O teu plano é grátis. O treinador que o adapta é uma subscrição.",
    subtitle: "Define o teu objetivo — uma prova, um tempo, uma distância — e recebe os teus treinos sem pagar. O treinador que lê os teus treinos, o teu sono e a tua fisiologia para adaptar cada dia está nas fórmulas.",
    mois: "Mensal", an: "Anual", economie: "até {n} meses grátis", moisOfferts: "{n} meses grátis",
    etudiant: "Estudante? −{pct} % no Starter e no Premium. Escreve-nos a partir do teu e-mail de estudante ou com o teu comprovativo de matrícula: recebes um código para introduzir no pagamento.",
    etudiantCta: "Pedir o meu código de estudante", etudiantSujet: "Desconto de estudante Pacevo", parMois: "/mês",
    essai: "{n} dias de teste do coach IA incluídos no registo, sem cartão",
    ctaEssai: "Teste de {n} dias, depois subscrição paga", ctaAbo: "Subscrever e pagar",
    noteEssai: "Cartão pedido. Se não cancelares antes do fim dos {n} dias de teste, são cobrados automaticamente {prix} {rythme}.",
    noteAbo: "{prix} {rythme}, cobrados hoje e depois em cada renovação, salvo cancelamento.",
    rythme: { mois: "por mês", an: "por ano" },
    venteFermee: "As subscrições pagas ainda não estão abertas. Entretanto, tens a conta gratuita e o teste do coach IA incluído no registo.",
    gratuitNote: "Sem cartão para o nível gratuito.",
    plans: [
      { cle: "gratuit", name: "Grátis", pitch: "Os teus treinos rumo ao teu objetivo, conforme as tuas sensações, sem análise dos teus dados.", cta: "Criar a minha conta",
        features: ["Treinos rumo ao teu objetivo: prova, tempo ou distância", "Planos de treino prontos", "Mapa e acesso a todos os percursos", "Ghost Runner: o teu ritmo anunciado ao ouvido", "Comparador de ténis", "Sync do relógio, histórico, calendário de provas", "Série, ligas e troféus"] },
      { cle: "starter", name: "Starter", pitch: "O treinador que lê os teus treinos e adapta o teu plano após cada saída.", cta: "Testar 7 dias",
        features: ["Tudo o gratuito", "Plano adaptado aos teus treinos, sono, FC e carga", "Análise IA do treino que escolheres, com um toque: o essencial (intensidade real, treino previsto)", "Treinos enviados para o relógio", "Exportação GPX dos teus traçados e dos percursos", "10 trocas com a IA por dia"] },
      { cle: "premium", name: "Premium", pitch: "O treinador que lê tudo, da tua VFC à tua passada, até ao dia D.", badge: "O mais completo", cta: "Testar 7 dias",
        features: ["Tudo o do Starter", "O coach lê também a tua VFC, a tua deriva cardíaca e a tua passada para ajustar o teu plano", "Plano da manhã: o treino de hoje ajustado assim que chegam os dados da tua noite (VFC, sono)", "Alertas no telemóvel: treino de hoje alterado, carga de treino a subir depressa demais", "A tua marca prevista para a prova, acompanhada semana a semana", "Análise completa de cada treino, sem botão para carregar: arranca sozinha assim que o treino chega, mesmo com a app fechada (com o teu consentimento IA): cada repetição, o desvio exato face ao previsto, zonas, passada, deriva cardíaca", "A opinião da IA sobre a tua semana, aplicada com um toque até ao teu relógio", "Balanço da semana todas as segundas-feiras, também por e-mail: as tuas sessões lidas em conjunto (previsto vs. realizado, tendências, deriva cardíaca, objetivo)", "Pack dia D: a tua marca realista, tabela de passagens, ritmos conforme o tempo e abastecimento", "IA avançada: sessões-chave revistas, 30 trocas com a IA por dia"] },
    ],
    apres: "No fim do teste incluído no registo nada é apagado e nada é cobrado: a tua conta passa ao nível gratuito. As tuas atividades continuam a sincronizar e o teu plano continua, construído sobre o teu objetivo. O que para: a adaptação aos teus dados, a análise dos teus treinos, o envio para o relógio e as trocas com a IA. Se subscreveres Starter ou Premium, o teu cartão é pedido: a subscrição é cobrada automaticamente no fim dos dias de teste que te restam, e depois todos os meses ou todos os anos, salvo cancelamento.",
    taxes: "Preços em euros, impostos incluídos. IVA não aplicável, artigo 293 B do Código Geral dos Impostos francês.",
  },
  blog: { title: "Últimos artigos do blog", all: "Todos os artigos" },
  cta: { title: "Pronto para performar?", subtitle: "Junta-te aos corredores que treinam de forma mais inteligente com a Pacevo.", primary: "Criar conta grátis", secondary: "Entrar", note: "Grátis · Sem cartão · Cancela quando quiseres" },
};

export const LANDING: Record<Lang, LandingDict> = { fr, en, de, es, pt };
