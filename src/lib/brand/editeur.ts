import type { Lang } from "@/lib/i18n/translations";

/**
 * L'IDENTITÉ DE L'ÉDITEUR ET DE SES HÉBERGEURS — une seule fiche.
 *
 * ⚠️ CES FAITS ÉTAIENT RECOPIÉS ~35 FOIS : mentions légales, CGU et politique de
 * confidentialité, en cinq langues, plus la page contact, le pied des lettres
 * d'information et le texte RGPD des réglages. Une identité légale qui vit en trente-cinq
 * exemplaires ne se met pas à jour : elle se met à jour À MOITIÉ. Le jour d'une cession,
 * d'un déménagement ou d'une immatriculation, il reste des pages qui désignent encore
 * l'ancien éditeur — et ce sont des pages qui ENGAGENT.
 *
 * Ici : les FAITS. Les phrases qui les entourent restent dans `legalI18n.ts`, à leur
 * place, traduites. Un test interdit à toute page légale de réécrire un de ces faits.
 */
export const EDITEUR = {
  nom: "Cyprien Dumez",
  /**
   * ⚠️ À COMPLÉTER, ET VOLONTAIREMENT VISIBLE TANT QUE ÇA NE L'EST PAS. L'article 6-III
   * de la LCEN impose de publier le statut et, si l'éditeur est immatriculé, son numéro
   * SIREN/SIRET. Afficher un blanc discret laisserait croire que la page est complète.
   *
   * ⚠️ ET IL SE RENSEIGNE SANS TOUCHER AU CODE. La variable `EDITEUR_STATUT`, posée sur
   * l'hébergement, remplace ce repère partout — mentions légales, CGU et politique de
   * confidentialité, dans les cinq langues. C'est le même raisonnement que pour
   * `ADMIN_EMAILS` : le jour d'une cession, l'acheteur doit pouvoir publier SA propre
   * identité légale sans disposer du dépôt ni savoir redéployer. Une identité qui exige
   * un développeur pour changer est une identité qui restera fausse.
   *
   * ⚠️ LE STATUT N'EST PLUS UNE PROPRIÉTÉ DE CET OBJET, ET C'EST VOULU. Il l'a été,
   * sous un commentaire qui affirmait « vérifié : aucun composant `use client` ne les
   * importe ». C'ÉTAIT FAUX : `ProfileSettings.tsx` porte « use client » et importe
   * cette fiche pour y lire l'adresse de contact. Un composant client embarque tout son
   * arbre d'imports — l'appel `statutEditeur()`, placé ici au chargement du module, se
   * retrouvait donc DANS LE NAVIGATEUR (constaté dans .next/static/chunks/, pas déduit).
   *
   * Or le navigateur ne reçoit que les variables `NEXT_PUBLIC_*`. Le jour où l'éditeur
   * pose `EDITEUR_STATUT` sur l'hébergement, la page légale aurait affiché le vrai
   * statut au premier rendu (serveur) puis l'aurait remplacé par « [À COMPLÉTER] » à
   * l'hydratation — avec une erreur React #418 au passage, et une mention légale fausse
   * sur un site en vente. Le défaut dormait : tant que la variable est vide, serveur et
   * navigateur produisent le même repère, donc rien ne se voyait.
   *
   * Le statut se lit désormais LÀ OÙ IL S'AFFICHE, par `statutEditeur()`, dans du code
   * serveur. Et ce n'est plus un commentaire qui le garantit : `tests/bundle.test.ts`
   * refuse qu'un composant client atteigne une variable d'environnement non publique.
   */
  /** Sans le pays : il est TRADUIT (France / Frankreich / Francia / França) — voir PAYS_EDITEUR. */
  adresse: "28 avenue Pasteur, 59130 Lambersart",
  email: "contact@pacevo.fr",
  /**
   * Obligatoire (LCEN art. 1-1 et 6-III, Code de la consommation R111-1 : un moyen de contact
   * DIRECT, téléphone compris). Numéro choisi et donné par Cyprien le 30/11/2026, en sachant
   * qu'il devient public. Écrit au format international : il se lit dans les cinq langues.
   */
  telephone: "+33 7 49 88 20 56",
  directeurPublication: "Cyprien Dumez",
} as const;

/**
 * LE DÉBUT D'ACTIVITÉ DÉCLARÉ (AAAA-MM-JJ, jour de Paris) — la micro-entreprise démarre le
 * 1er janvier 2027 (dépôt au guichet du 03/12/2026).
 *
 * ⚠️ AUCUNE VENTE AVANT CE JOUR, MÊME SI LE SIREN EST DÉJÀ PUBLIÉ (`lib/billing/vente`).
 * L'Insee attribue le numéro dès l'immatriculation, souvent avant la date de début déclarée :
 * encaisser entre les deux, c'est exercer avant l'activité déclarée (audit du 30/11/2026,
 * B1). Si la date déclarée change, la changer ICI.
 */
export const DEBUT_ACTIVITE = "2027-01-01";

/**
 * Hébergeur de l'application.
 *
 * Adresse relevée le 23/08/2026 sur les pages légales de Vercel elles-mêmes
 * (vercel.com/legal/privacy-policy et /legal/terms), pas de mémoire.
 *
 * ⚠️ `region` VÉRIFIÉE EN PRODUCTION : jusqu'au 22/09/2026 l'en-tête `x-vercel-id`
 * renvoyait `cdg1::iad1::…` — `cdg1` n'est que le point d'entrée parisien, `iad1` la
 * région où le CODE SERVEUR S'EXÉCUTAIT, en Virginie du Nord. Depuis le 22/09/2026
 * (`vercel.json` → `regions: ["fra1"]`, accepté sur le plan Hobby), il renvoie
 * `cdg1::fra1::…` : les fonctions tournent à FRANCFORT, dans la même ville que la
 * base — chaque requête vers Supabase ne traverse plus l'Atlantique (≈ 90 ms de
 * moins par aller-retour, plusieurs par page). Les pages légales en découlent.
 *
 * ⚠️ DEUX PAYS DISTINCTS, à ne pas confondre dans les textes : le SIÈGE de Vercel Inc.
 * (États-Unis, c'est l'adresse ci-dessous) et le LIEU D'EXÉCUTION du code (Allemagne).
 */
export const HEBERGEUR_APP = {
  nom: "Vercel Inc.",
  adresse: "440 N Barranca Avenue #4133, Covina, CA 91723",
  /**
   * Le téléphone que la loi exige pour l'hébergeur (LCEN, art. 6, III). Vercel n'en publie
   * aucun sur ses pages légales : celui-ci est celui que Vercel déclare au registre ARIN
   * (contacts administratif et abus, https://rdap.arin.net/registry/entity/ZEITI, lu le
   * 18/12/2026). À relire si ce registre change.
   */
  telephone: "+1 415 980 8007",
  site: "vercel.com",
  region: "fra1",
  ville: { fr: "Francfort", en: "Frankfurt", de: "Frankfurt", es: "Fráncfort", pt: "Frankfurt" } as Record<Lang, string>,
} as const;

/**
 * Hébergeur de la base de données.
 *
 * ⚠️ RÉGION NON VÉRIFIABLE DEPUIS LE CODE — et il ne faut pas croire l'inverse. L'API
 * Supabase répond derrière Cloudflare (`cf-ray: …-CDG` désigne le point d'entrée
 * parisien, PAS la base), aucun en-tête ne nomme la région, `db.<ref>.supabase.co` ne
 * résout pas, et tous les poolers régionaux existent quel que soit le projet.
 *
 * ✅ CONFIRMÉE LE 23/08/2026 par l'éditeur, dans le tableau de bord Supabase
 * (Project Settings → General → Region) : `eu-central-1`. La phrase publiée dans les
 * mentions légales et la politique de confidentialité est donc exacte.
 *
 * Si la base est un jour migrée, corriger ICI seulement — les cinq langues en découlent.
 */
export const HEBERGEUR_BDD = {
  nom: "Supabase",
  region: "eu-central-1",
  ville: { fr: "Francfort", en: "Frankfurt", de: "Frankfurt", es: "Fráncfort", pt: "Frankfurt" } as Record<Lang, string>,
} as const;

/** Le pays de l'éditeur, dans chaque langue publiée. */
export const PAYS_EDITEUR: Record<Lang, string> = {
  fr: "France", en: "France", de: "Frankreich", es: "Francia", pt: "França",
};

/** Le pays d'EXÉCUTION de l'application (région `fra1`), dans chaque langue publiée. */
export const PAYS_APP: Record<Lang, string> = {
  fr: "Allemagne", en: "Germany", de: "Deutschland", es: "Alemania", pt: "Alemanha",
};

/** Le pays du SIÈGE de l'hébergeur de l'application (l'adresse de `HEBERGEUR_APP`). */
export const PAYS_SIEGE_APP: Record<Lang, string> = {
  fr: "États-Unis", en: "United States", de: "USA", es: "Estados Unidos", pt: "Estados Unidos",
};

/**
 * Les sous-traitants déclarés dans la politique de confidentialité.
 *
 * `preuve` est le marqueur qui atteste, DANS LE CODE, qu'on s'adresse vraiment à ce
 * tiers. Un test le cherche. Déclarer un tiers qu'on n'appelle jamais trompe le lecteur
 * d'une page qui engage ; appeler un tiers qu'on ne déclare pas est une faute au sens du
 * RGPD. Les deux dérives se produisent en silence : personne ne relit une politique de
 * confidentialité.
 *
 * ⚠️ LA PREUVE N'EST PAS TOUJOURS UNE URL, et le supposer rendait le test faux. Supabase
 * et Stripe n'apparaissent nulle part sous forme d'adresse : l'un est joint via
 * `NEXT_PUBLIC_SUPABASE_URL`, l'autre par sa bibliothèque officielle. Le test les a
 * signalés « déclarés mais jamais appelés » alors qu'ils sont au cœur du service —
 * c'était la preuve qui était mal choisie, pas la déclaration.
 *
 * `heberge: true` = l'entreprise nous héberge ; il n'y a rien à appeler.
 */
export const SOUS_TRAITANTS: { nom: string; preuve?: string; heberge?: boolean }[] = [
  { nom: "Supabase", preuve: "@supabase/supabase-js" },
  { nom: "Vercel", heberge: true },
  { nom: "Google", preuve: "generativelanguage.googleapis.com" },
  { nom: "intervals.icu", preuve: "intervals.icu" },
  { nom: "Stripe", preuve: 'from "stripe"' },
  { nom: "Resend", preuve: "api.resend.com" },
  // Appli des stores (03/12/2026) : le module natif d'achat de RevenueCat, appelé par le pont.
  { nom: "RevenueCat", preuve: 'moduleNatif<ModuleAchats>("Purchases")' },
  // Notifications de l'appli iPhone. Nommé parmi les destinataires (§5), sans trancher s'il
  // est sous-traitant au sens du RGPD (fiche du store, section 6).
  { nom: "Apple", preuve: ': "api.push.apple.com"' },
];
