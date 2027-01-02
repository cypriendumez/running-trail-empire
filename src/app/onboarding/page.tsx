"use client";

import { useState, useEffect, useRef, useId, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import { ArrowLeft, Check, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Wordmark } from "@/components/brand/Wordmark";
import { useT } from "@/lib/i18n/LanguageProvider";
import { OB } from "./onboardingI18n";
import { FOCUS, SEGMENT, TUILE, TUILE_PHRASE, CHAMP } from "./habillage";
import { EtapeMontre } from "./EtapeMontre";
import type { MarqueId } from "./marquesMontre";
import { HEALTH_CONDITIONS, INJURY_ZONES, healthLabel } from "@/data/healthCatalog";
import { TERRAINS, terrainLabel } from "@/data/terrainCatalog";
import { ageEntier, estMajeur } from "@/lib/legal/age";
import { QUESTIONS_APTITUDE, TYPE_APTITUDE, validerAptitude, pathologieMaladieConnue, clicAptitude, reponduAptitude, type CasesAptitude, type QuestionAptitude } from "@/lib/health/aptitude";
import { APTITUDE_UI } from "@/lib/health/aptitudeI18n";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import type { Lang } from "@/lib/i18n/translations";
import { causeSansValeur } from "@/lib/journal/causeSansValeur";
import { ecrireLangueInscription } from "@/lib/i18n/langueInscription";
import { SupprimerInscription } from "@/components/auth/SupprimerInscription";
import { AUTH } from "@/components/auth/authI18n";
import { COLONNES_REPRISE, BORNES_MESURE, brouillon, kmAEnregistrer, kmDemandes, kmSaisis, longueDemandee, longueSaisie, defautJours, mesureValide, nombreSaisi, mesuresAEnregistrer, refusEncoreVrais, reprendre, SEANCES_MIN, type EtapeReponses } from "@/lib/onboarding/reprise";

/**
 * LE QUESTIONNAIRE D'INSCRIPTION — refondu le 11/10/2026.
 *
 * Ce qui a changé, et pourquoi (Cyprien : « ça ne rend pas professionnel, ça fait IA ») :
 *  · QUATRE ÉTAPES ÉQUILIBRÉES au lieu d'une première page de douze questions suivie de deux
 *    pages presque vides : Profil, Entraînement, Santé, Montre.
 *  · DE VRAIS BOUTONS RADIO ET CASES À COCHER (clavier, lecteurs d'écran), dessinés en
 *    contrôles segmentés ou en tuiles neutres. Avant : chaque choix était une pastille verte
 *    pleine — douze rangées de pastilles identiques, la signature d'une page générée.
 *  · Une seule feuille blanche à filets fins plutôt qu'une carte par bloc, des aides lisibles
 *    (plus de gris en 11 px), l'unité DANS le champ, une barre d'actions fixe avec « Retour »
 *    à chaque étape — l'étape Montre était un cul-de-sac.
 *  · Plus d'animation de glissement à chaque étape, plus d'emoji ni de fausse fenêtre de
 *    navigateur dans l'étape Montre : une liste numérotée, parce que c'en est une.
 *
 * Décisions du 11/10/2026 : le chronotype est retiré (il ne changeait aucune séance) ; le
 * volume visé est désormais ENREGISTRÉ (il était jeté) et sert de plafond de progression ;
 * le dénivelé agit sur le plan (lib/coach/denivele).
 *
 * La montre est en DERNIER et FACULTATIVE : exiger un compte intervals.icu avant tout usage
 * de l'app est ce qui fait le plus abandonner à l'inscription. Aucune VMA n'est demandée : la
 * toute première séance prescrite EST le test VMA (voir le verrou dans lib/ai/autoCoach).
 */
type Step = "profile" | "training" | "health" | "watch" | "done";
const STEPS: Step[] = ["profile", "training", "health", "watch", "done"];
const ETAPES = 4;
/** « Relier ma montre plus tard » : une sortie discrète, jamais à la place du bouton principal. */
const LIEN_SORTIE = "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-zinc-600 underline underline-offset-2 hover:text-zinc-900 disabled:opacity-50";

/** Une question de la feuille : intitulé, aide d'une phrase, contrôle. */
function Question({ id, titre, aide, marque, children }: {
  id: string; titre: string; aide?: string;
  /** Petite mention à droite de l'intitulé (« Facultatif », « À renseigner »). */
  marque?: { texte: string; ton: "neutre" | "alerte" };
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-32 px-5 py-6 sm:px-7">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={`${id}-t`} className="text-[15px] font-semibold text-zinc-900">{titre}</h2>
        {marque && (
          <span className={`shrink-0 text-xs font-medium ${marque.ton === "alerte" ? "text-amber-700" : "text-zinc-500"}`}>{marque.texte}</span>
        )}
      </div>
      {aide && <p id={`${id}-a`} className="mt-1 max-w-prose text-sm leading-relaxed text-zinc-500">{aide}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/**
 * La case dessinée devant une phrase à cocher. Décorative (`aria-hidden`) : l'état est porté par l'`input` voisin.
 * La coche double la couleur (un daltonien doit voir la différence), et le contour de la case vide se voit sur blanc.
 */
function CaseDessinee({ coche }: { coche: boolean }) {
  return (
    <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${coche ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-500 bg-white"}`}>
      {coche && <Check className="h-3.5 w-3.5" />}
    </span>
  );
}

/** Choix UNIQUE : de vrais boutons radio (flèches du clavier, lecteur d'écran). */
function Choix<V extends string | number>({ id, options, valeur, onChange, variante, grille, aide }: {
  id: string; options: readonly { v: V; l: string }[]; valeur: V | null | "";
  onChange: (v: V) => void; variante: "segment" | "tuiles";
  /** Classes de grille, écrites en entier (Tailwind ne génère pas les classes composées). */
  grille: string; aide?: boolean;
}) {
  const segment = variante === "segment";
  return (
    <div role="radiogroup" aria-labelledby={`${id}-t`} aria-describedby={aide ? `${id}-a` : undefined}
      className={`grid ${grille} ${segment ? "gap-1 rounded-xl bg-zinc-100 p-1" : "gap-2"}`}>
      {options.map((o) => {
        const oid = `${id}-${o.v}`;
        const coche = valeur === o.v;
        return (
          <label key={String(o.v)} htmlFor={oid} className="relative cursor-pointer">
            <input id={oid} type="radio" name={id} value={String(o.v)} checked={coche}
              onChange={() => onChange(o.v)} className="peer sr-only" />
            <span className={segment ? SEGMENT : TUILE}>
              {!segment && coche && <Check aria-hidden="true" className="h-4 w-4 shrink-0" />}
              {o.l}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** Choix MULTIPLE : de vraies cases à cocher, la coche double la couleur. */
function Cases({ id, options, valeurs, onToggle, disposition, aide, erreur, phrases }: {
  id: string; options: readonly { v: string; l: string; sr?: string }[]; valeurs: readonly string[];
  onToggle: (v: string) => void; disposition: string; aide?: boolean;
  /** Identifiant de la phrase qui explique un refus, quand elle est affichée. */
  erreur?: string;
  /** Les options sont des phrases entières : alignées à gauche, une case visible devant le texte. */
  phrases?: boolean;
}) {
  return (
    <div role="group" aria-labelledby={`${id}-t`} aria-describedby={[aide ? `${id}-a` : "", erreur ?? ""].filter(Boolean).join(" ") || undefined} className={disposition}>
      {options.map((o) => {
        const oid = `${id}-${o.v}`;
        const coche = valeurs.includes(o.v);
        return (
          <label key={o.v} htmlFor={oid} className="relative cursor-pointer">
            <input id={oid} type="checkbox" checked={coche} onChange={() => onToggle(o.v)} className="peer sr-only" />
            <span className={phrases ? TUILE_PHRASE : TUILE}>
              {phrases ? <CaseDessinee coche={coche} /> : coche && <Check aria-hidden="true" className="h-4 w-4 shrink-0" />}
              <span aria-hidden={o.sr ? true : undefined}>{o.l}</span>
              {o.sr && <span className="sr-only">{o.sr}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** Mesure chiffrée, unité DANS le champ (16 px sur mobile : iOS ne zoome pas). */
/**
 * ⚠️ `type="text"`, PAS `type="number"` (23/12/2026). Un champ « nombre » ne livre jamais la virgule :
 * selon la langue du navigateur il rend « 72.5 » ou une chaîne VIDE, et l'écran disait alors « Poids à
 * renseigner » devant un champ rempli. Il change aussi de valeur sous la molette et pose ses flèches
 * sur l'unité. Le clavier chiffré du téléphone vient de `inputMode` ; le filtre ne garde que les chiffres
 * (et un séparateur pour le poids).
 */
function Mesure({ id, label, unite, valeur, onChange, decimal, invalide, decritPar, onEntree, dernier }: {
  id: string; label: string; unite: string; valeur: string; onChange: (v: string) => void;
  /** Clavier à virgule sur téléphone (le poids) ; sinon chiffres seuls. */
  decimal?: boolean;
  /** Vrai après un « Continuer » refusé, tant que la valeur manque ou reste refusée. */
  invalide?: boolean;
  /** L'identifiant de la phrase qui explique le refus, s'il y en a une. */
  decritPar?: string;
  /** Entrée : au premier champ vide parmi les suivants, sinon comme « Continuer ». */
  onEntree?: () => void;
  /** Dernier champ de la rangée : la touche du clavier du téléphone dit « OK », pas « Suivant ». */
  dernier?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-zinc-700">{label}</label>
      <div className="relative mt-1.5">
        <input id={id} type="text" inputMode={decimal ? "decimal" : "numeric"} autoComplete="off" enterKeyHint={dernier ? "done" : "next"}
          value={valeur} onChange={(e) => onChange(decimal ? e.target.value.replace(/[^\d.,]/g, "").slice(0, 6) : e.target.value.replace(/\D/g, "").slice(0, 4))}
          onKeyDown={(e) => { if (e.key === "Enter" && onEntree) { e.preventDefault(); onEntree(); } }}
          aria-invalid={invalide ? true : undefined} aria-describedby={decritPar}
          className={CHAMP} />
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-zinc-500">{unite}</span>
      </div>
    </div>
  );
}

/** Au journal de /admin › Bugs, sans bloquer : la console du navigateur n'est lue par personne. */
function journaliser(quoi: string, cause: string) {
  fetch("/api/log-error", {
    method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
    body: JSON.stringify({ source: "onboarding", message: `${quoi}: ${cause}`, url: location.href }),
  }).catch(() => {});
}

/** Le jour du coureur (AAAA-MM-JJ), lu dans son navigateur. */
const jourLocal = () => new Date().toLocaleDateString("sv-SE");

/** « Taille (cm) » → « Taille » : l'unité est désormais affichée dans le champ. */
const sansUnite = (s: string) => s.replace(/\s*\([^)]*\)\s*$/, "");

export default function OnboardingPage() {
  // ⚠️ Les libellés visibles n'étaient reliés à aucun champ : un lecteur d'écran
  // annonçait le `placeholder` à leur place. `useId()` évite toute collision.
  const cid = useId();
  const router = useRouter();
  const { lang } = useT();
  // `?confirme=1` (compte créé sur le site) ou `=appli` (créé dans l'appli) : posé par /auth/confirm.
  // Lu après le montage, sans écart d'hydratation.
  const [confirme, setConfirme] = useState<"site" | "appli" | null>(null);
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("confirme");
    setConfirme(c === "appli" ? "appli" : c === "1" ? "site" : null);
  }, []);
  const tr = (k: string, v?: Record<string, string | number>) => {
    let s = (OB[lang] ?? OB.fr)[k] ?? OB.fr[k] ?? k;
    // `split/join` et non `replace` : une phrase peut citer deux fois la même variable
    // (« une fenêtre {m} s'ouvre : connecte-toi avec ton compte {m} »).
    if (v) for (const key in v) s = s.split(`{${key}}`).join(String(v[key]));
    return s;
  };

  const [step, setStep] = useState<Step>("profile");
  const [loading, setLoading] = useState(false);
  /** Le plan n'a pas pu être calculé à la fin du questionnaire : l'écran de fin le dit. */
  const [planEnAttente, setPlanEnAttente] = useState(false);
  // L'étape où l'on a tenté de continuer avec des réponses manquantes : on ne signale
  // un manque qu'APRÈS cette tentative, pas en rouge dès l'arrivée sur la page.
  const [tente, setTente] = useState<Step | null>(null);
  /** Ce qui manquait ou était refusé AU MOMENT du dernier « Continuer » refusé. */
  const [refus, setRefus] = useState<{ id: string; label: string; phrase: boolean }[]>([]);
  const titreRef = useRef<HTMLHeadingElement>(null);

  const [profile, setProfile] = useState({
    age: "",
    height_cm: "",
    weight_kg: "",
    // Pas de valeur par défaut sur le sexe : un défaut « male » silencieux fausserait tout le
    // coaching d'une athlète qui n'aurait pas touché au champ. Vide = pas répondu (facultatif depuis le 01/01/2027).
    gender: "" as "" | "male" | "female" | "other",
    // Contexte d'entraînement : aucun défaut, ces réponses changent radicalement la prescription.
    running_years: null as number | null,
    // « Peux-tu courir 30 min sans t'arrêter ? » — posée seulement à moins d'un an de pratique.
    // « non » ouvre le programme marche-course (lib/coach/marcheCourse) au lieu du test VMA.
    peut_courir_30min: "" as "" | "oui" | "non",
    // Terrains MULTIPLES : beaucoup alternent route en semaine et sentier/sable le week-end.
    main_terrains: [] as string[],
    elevation_pref: "" as "" | "evite" | "modere" | "aime" | "specialiste",
    // Santé : contraint la prescription (la santé prime sur la performance).
    health_conditions: [] as string[],
    injury_zones: [] as string[],
    health_notes: "",
    // Disponibilités : sans elles le plan remplit 7 jours pour tout le monde.
    days_per_week: null as number | null,
    available_days: [0, 1, 2, 3, 4, 5, 6] as number[],
    // Ce qu'il court EN CE MOMENT : le départ du plan, faute de séances d'avant la montre (lib/coach/volumeDeclare).
    km_semaine: "",
    km_inconnu: false,
    longue_sortie: "",
    longue_inconnue: false,
  });
  // « Rien à signaler » coché explicitement — on distingue « pas de problème de santé »
  // de « l'utilisateur a survolé la question sans répondre ».
  const [healthNone, setHealthNone] = useState(false);

  // Bascule d'une case santé. Cocher une pathologie annule « rien à signaler ».
  const toggleHealth = (key: "health_conditions" | "injury_zones", slug: string) => {
    setHealthNone(false);
    setProfile(p => ({ ...p, [key]: p[key].includes(slug) ? p[key].filter(s => s !== slug) : [...p[key], slug] }));
  };
  // Une réponse santé est donnée soit en cochant au moins une entrée, soit « rien à signaler ».
  const healthAnswered = healthNone || profile.health_conditions.length > 0 || profile.injury_zones.length > 0;
  // LE QUESTIONNAIRE D'APTITUDE (Santé, lot 3) : réponse OBLIGATOIRE — au moins une situation
  // cochée, ou « aucune » explicitement. Une situation cochée → plus aucune course jusqu'à l'avis
  // d'un médecin (lib/health/aptitude).
  const [aptCases, setAptCases] = useState<CasesAptitude>({ coche: [], aucune: false });
  // « Antécédent cardiaque » ou « Hypertension » cochée plus haut demande DÉJÀ l'avis d'un médecin (lib/health/aptitude,
  // 23/12/2026) : une phrase le dit sous le questionnaire. Aucune case n'est cochée ni verrouillée d'office : la
  // personne répond elle-même aux sept situations (`reponduAptitude`), et seul ce qu'elle coche est enregistré.
  const aptLie = pathologieMaladieConnue(profile.health_conditions);
  const aptOui = aptCases.coche;
  const aptAucune = aptCases.aucune;
  const aptRepondu = reponduAptitude(aptCases);

  // Étape Montre (le détail vit dans EtapeMontre.tsx) : la page ne garde que ce dont sa
  // barre d'actions a besoin — la marque choisie et « la clé est enregistrée ».
  const [marque, setMarque] = useState<MarqueId | null>(null);
  // « Autoriser Pacevo » existe-t-il dans la page ? Faux tant qu'on ne sait pas, et si la liaison est indisponible.
  const [boutonMontre, setBoutonMontre] = useState(false);
  // « Précédent » depuis la page d'intervals.icu : le navigateur peut ressortir cette page telle qu'il l'a
  // quittée, en plein enregistrement. Sans ceci, « Autoriser Pacevo » et toute la barre resteraient éteints.
  useEffect(() => {
    const rouvrir = (e: PageTransitionEvent) => { if (e.persisted) setLoading(false); };
    window.addEventListener("pageshow", rouvrir);
    return () => window.removeEventListener("pageshow", rouvrir);
  }, []);

  // ── LE QUESTIONNAIRE SE REPREND (22/12/2026, lib/onboarding/reprise) ──
  // On relit d'abord ce qui est déjà enregistré ; le formulaire s'affiche ensuite. Sans réponse
  // du serveur au bout de 4 s, il s'affiche vide, et une réponse tardive n'écrase plus la saisie.
  const [pret, setPret] = useState(false);
  const [repris, setRepris] = useState(false);
  /** Les réponses en base ont été relues et affichées : une case vide est alors un choix. `repris`, lui, s'éteint avec le bandeau. */
  const repriseReussie = useRef(false);
  // Vrai seulement quand le serveur a répondu « pas encore terminé ». Questionnaire déjà fini et page
  // rouverte, ou lecture en échec : le profil ne change qu'à « Terminer », pas en route.
  const brouillonPermis = useRef(false);
  useEffect(() => {
    let fini = false;
    const ouvrir = () => { if (!fini) { fini = true; setPret(true); } };
    const delai = setTimeout(ouvrir, 4000);
    void (async () => {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const lire = (colonnes: string) => supabase.from("profiles").select(colonnes).eq("id", user.id).maybeSingle();
        const [{ data: principal, error }, { data: d30, error: e30 }, { data: dKm, error: eKm }] = await Promise.all([lire(COLONNES_REPRISE), lire("peut_courir_30min"), lire("km_semaine_declare,km_semaine_declare_le,longue_declaree_km")]);
        if (eKm) { kmIllisibles.current = true; journaliser("reprise des kilomètres", causeSansValeur(eKm)); }
        if (e30) journaliser("reprise marche-course", causeSansValeur(e30));
        const data = principal && { ...(principal as unknown as Record<string, unknown>), ...(d30 as unknown as Record<string, unknown> | null), ...(dKm as unknown as Record<string, unknown> | null) };
        if (error) { journaliser("reprise du questionnaire", causeSansValeur(error)); return; }
        const r = reprendre(data, !!eKm);
        // Réseau lent : le formulaire s'est ouvert vide. S'il y avait des réponses à reprendre, un brouillon
        // les remplacerait par du vide (une note de santé, par exemple) : seul « Terminer » écrira.
        const termine = (data as { onboarding_completed?: boolean | null } | null)?.onboarding_completed === true;
        brouillonPermis.current = !termine && (!r || !fini);
        if (!r || fini) return;
        setProfile(r.reponses);
        setHealthNone(r.rienASignaler);
        setStep(r.etape);
        setRepris(true);
        repriseReussie.current = true;
      } catch { /* hors ligne : le questionnaire s'ouvre vide, comme avant */ }
      finally { ouvrir(); }
    })();
    return () => { fini = true; clearTimeout(delai); };
  }, []);

  // Une écriture à la fois : « Terminer » attend le brouillon en cours, qui ne peut donc pas
  // arriver après lui et remettre une ancienne réponse.
  /** La réponse déjà en base n'a pas pu être relue : un champ resté vide ne l'efface pas. */
  const kmIllisibles = useRef(false);
  const garderKm = () => kmIllisibles.current && !profile.km_semaine && !profile.km_inconnu;
  const brouillonEnCours = useRef<Promise<void>>(Promise.resolve());
  /** Enregistre les réponses de l'étape. Jamais bloquant : « Terminer » réécrit tout et, lui, signale ses échecs. */
  function enregistrerEtape(etape: EtapeReponses) {
    if (!brouillonPermis.current) return;
    // `peut_courir_30min` à part : colonne ajoutée à la main, une absence ne doit pas emporter le reste.
    const { peut_courir_30min, ...champs } = brouillon(etape, profile);
    brouillonEnCours.current = brouillonEnCours.current.then(async () => {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { error } = await supabase.from("profiles").update(champs as never).eq("id", user.id);
        if (error) journaliser(`brouillon ${etape}`, causeSansValeur(error));
        if (peut_courir_30min === undefined) return;
        const { error: e30 } = await supabase.from("profiles").update({ peut_courir_30min } as never).eq("id", user.id);
        if (e30) journaliser("brouillon marche-course", causeSansValeur(e30));
        // À part aussi : colonnes de la migration 067, passée à la main.
        const { error: eKm } = garderKm() ? { error: null } : await supabase.from("profiles").update(kmAEnregistrer(profile, jourLocal()) as never).eq("id", user.id);
        if (eKm) journaliser("brouillon des kilomètres", causeSansValeur(eKm));
      } catch { /* hors ligne : les réponses restent à l'écran, « Terminer » les enverra */ }
    });
  }

  const stepIdx = STEPS.indexOf(step);

  // Nouvelle étape : on remonte en haut et le focus va au titre (lecteur d'écran, clavier).
  useEffect(() => {
    window.scrollTo({ top: 0 });
    titreRef.current?.focus({ preventScroll: true });
  }, [step, pret]);

  // ── Ce qui manque, étape par étape (l'identifiant sert à y amener la personne) ──
  const sansEmoji = (s: string) => s.replace(/^[^\p{L}\p{N}]+/u, "");
  const manquants = (s: Step): { id: string; label: string; phrase: boolean }[] => {
    const ageLu = ageEntier(profile.age);
    const ageIllisible = !!profile.age && (ageLu == null || ageLu >= 120);
    // Deux causes, deux phrases : aucun jour coché, ou moins de jours que de séances.
    const defaut = defautJours(profile.days_per_week, profile.available_days);
    const phraseJours = defaut === "aucun" ? tr("joursAucun") : tr("joursInsuffisants", { n: profile.days_per_week ?? 0 });
    const m: [boolean, string, string][] =
      s === "profile" ? [
        // Dans l'ORDRE DE L'ÉCRAN : le curseur va au premier champ de la liste.
        [!profile.age, `${cid}-age`, tr("age")],
        // « 1978 » ou « 150 » : une faute de frappe, pas un mineur. Chaque cause a sa phrase.
        [ageIllisible, `${cid}-age`, tr("ageIllisible")],
        // Réservé aux personnes majeures (lib/legal/age : conditions de Gemini, 09/11/2026).
        [!!profile.age && !ageIllisible && !estMajeur(profile.age), `${cid}-age`, tr("ageMin")],
        // Taille, poids et genre FACULTATIFS (01/01/2027) : l'écran dit qu'ils ne servent qu'à la nutrition,
        // et Apple interdit d'exiger une donnée qui n'est pas nécessaire au service (règle 5.1.1(v)).
        // Une valeur hors bornes (une taille de « 17 ») passait, puis faisait échouer TOUTE l'écriture.
        [!!profile.height_cm && !mesureValide(profile.height_cm, BORNES_MESURE.taille), `${cid}-taille`, tr("tailleBornes")],
        [!!profile.weight_kg && !mesureValide(profile.weight_kg, BORNES_MESURE.poids), `${cid}-poids`, tr("poidsBornes")],
      ] : s === "training" ? [
        // Des NOMS COURTS dans la barre du bas : « Il reste à renseigner : Depuis combien de temps cours-tu ?,
        // Séances de course par semaine, … » ne se lisait pas (24/12/2026). Toujours dans l'ordre de l'écran.
        [profile.running_years == null, `${cid}-anciennete`, tr("cAnciennete")],
        [profile.running_years === 0 && !profile.peut_courir_30min, `${cid}-trente`, tr("c30")],
        [kmDemandes(profile) && !profile.km_inconnu && !profile.km_semaine, `${cid}-km`, tr("cKm")],
        [kmDemandes(profile) && !profile.km_inconnu && !!profile.km_semaine && kmSaisis(profile.km_semaine) == null, `${cid}-km`, tr("kmBornes")],
        [longueDemandee(profile) && !profile.longue_inconnue && !profile.longue_sortie, `${cid}-longue`, tr("cLongue")],
        [longueDemandee(profile) && !profile.longue_inconnue && !!profile.longue_sortie && longueSaisie(profile.longue_sortie) == null, `${cid}-longue`, tr("longueBornes")],
        [profile.days_per_week == null, `${cid}-frequence`, tr("cSeances")],
        // Cinq séances et deux jours cochés : le plan n'en placerait que deux (`defautJours`).
        [defaut != null, `${cid}-jours`, phraseJours],
        [profile.main_terrains.length === 0, `${cid}-terrains`, tr("cTerrains")],
        [!profile.elevation_pref, `${cid}-denivele`, tr("cCotes")],
      ] : s === "health" ? [
        // « Santé & antécédents » ne correspondait à aucun intitulé de l'écran (24/12/2026).
        [!healthAnswered, `${cid}-sante`, tr("cSante")],
        [!aptRepondu, `${cid}-aptitude`, APTITUDE_UI[(lang as Lang) in APTITUDE_UI ? (lang as Lang) : "fr"].titre],
      ] : [];
    // Une valeur refusée s'explique par une PHRASE entière ; une réponse absente, par son intitulé dans la liste.
    const phrases = new Set([tr("ageIllisible"), tr("ageMin"), tr("tailleBornes"), tr("poidsBornes"), tr("kmBornes"), tr("longueBornes"), phraseJours]);
    return m.filter(([manque]) => manque).map(([, id, label]) => ({ id, label: sansEmoji(label), phrase: phrases.has(label) }));
  };
  // FIGÉS AU CLIC : sans cela, retaper « 175 » après un refus affichait la phrase dès le « 1 », et un
  // lecteur d'écran relisait le bloc à chaque chiffre. Un refus s'efface dès qu'il est corrigé, et le
  // refus d'un champ chiffré s'OUBLIE dès que sa valeur change (`oublier`) : effacer puis retaper ne le
  // fait pas revenir. Aucune question NOUVELLE n'est signalée avant le « Continuer » suivant ; une
  // question déjà refusée garde sa phrase tant qu'elle est fausse, avec les chiffres du moment (`refusEncoreVrais`).
  const manqueIci = tente === step ? refusEncoreVrais(refus, manquants(step)) : [];
  const manque = (id: string) => manqueIci.some(x => x.id === id);
  /** La phrase qui explique le refus d'un champ (étape 1), affichée sous la rangée et reliée au champ. */
  const texteDe = (id: string) => manqueIci.find(x => x.id === id && x.phrase)?.label;
  const phraseDe = (id: string) => (manqueIci.some(x => x.id === id && x.phrase) ? `${id}-erreur` : undefined);
  const oublier = (id: string) => setRefus(r => (r.some(x => x.id === id) ? r.filter(x => x.id !== id) : r));
  /** Entrée dans un champ : au premier champ VIDE parmi les suivants, sinon comme « Continuer ». */
  const entree = (...suivants: string[]) => () => {
    const vide = suivants.map(id => document.getElementById(id) as HTMLInputElement | null).find(el => el && !el.value);
    if (vide) vide.focus(); else continuer();
  };
  const marqueManque = (id: string) => (manque(id) ? { texte: tr("missingShort"), ton: "alerte" as const } : undefined);

  // Le bandeau d'arrivée (« adresse confirmée ») ne vaut que pour l'écran où l'on arrive.
  function next() { if (stepIdx < STEPS.length - 1) { setConfirme(null); setStep(STEPS[stepIdx + 1]); } }
  function prev() { if (stepIdx > 0) { setTente(null); setStep(STEPS[stepIdx - 1]); } }

  /** « Continuer » reste cliquable : il dit ce qui manque et y amène, plutôt qu'un bouton mort. */
  function continuer() {
    const m = manquants(step);
    if (m.length) {
      setRefus(m);
      setTente(step);
      const cible = document.getElementById(m[0].id);
      const doux = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // Un bloc haut (les deux listes de santé) centré sur son MILIEU laissait son intitulé, son aide et la case
      // qui reçoit le focus au-dessus de l'écran : il se cale sur son début (24/12/2026).
      const haut = !!cible && cible.getBoundingClientRect().height > window.innerHeight * 0.6;
      cible?.scrollIntoView({ behavior: doux ? "smooth" : "auto", block: haut ? "start" : "center" });
      (cible?.querySelector("input") ?? cible)?.focus?.({ preventScroll: true });
      return;
    }
    setTente(null);
    if (step === "profile" || step === "training" || step === "health") enregistrerEtape(step);
    setRepris(false);
    next();
  }

  /**
   * @param ensuite `"oauth"` : après l'enregistrement, partir vers l'écran d'autorisation
   * d'intervals.icu (étape Montre, bouton « Autoriser Pacevo »). Les réponses n'existent
   * qu'ici, en mémoire : on ne quitte la page qu'une fois TOUT enregistré.
   * `unknown` parce que les boutons « Terminer » passent la fonction telle quelle à `onClick`
   * (un test le vérifie) : React y glisse l'événement du clic, qui n'est jamais `"oauth"`.
   */
  async function handleFinish(ensuite?: unknown) {
    setLoading(true);
    // La montre n'est plus bloquante : le plan d'entraînement fonctionne sans elle, la
    // synchro peut être branchée plus tard depuis l'onglet Sync Montre.
    await brouillonEnCours.current;
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.push("/login"); return; }

    const { error: profileError } = await supabase.from("profiles").update({
      age: ageEntier(profile.age), // la valeur contrôlée par `estMajeur`, pas un autre parseInt
      ...mesuresAEnregistrer(profile, repriseReussie.current),
      // Pas de VMA à l'inscription → mode par défaut prudent ; le coach l'affine ensuite.
      mode: "ludique",
      onboarding_completed: true,
    }).eq("id", user.id);

    // ⚠️ CETTE ÉCRITURE ÉTAIT MUETTE (relevé le 11/10/2026) : son résultat n'était pas lu.
    // Elle porte l'ancienneté, le dénivelé et la santé — trois réponses qui changent la
    // prescription. Un échec doit se voir, comme pour les disponibilités plus bas.
    const { error: eContexte } = await supabase.from("profiles").update({
      // `|| null` : les contraintes CHECK en base refusent la chaîne vide.
      running_years: profile.running_years,
      elevation_pref: profile.elevation_pref || null,
      health_conditions: profile.health_conditions,
      injury_zones: profile.injury_zones,
      health_notes: profile.health_notes.trim() || null,
      health_declared: healthAnswered,
    }).eq("id", user.id);

    /**
     * ⚠️ CES ÉCRITURES ÉTAIENT MUETTES, SOUS UNE RAISON QUI N'EXISTE PLUS.
     *
     * Elles sont ISOLÉES pour de bonnes raisons — une colonne manquante ne doit pas
     * emporter la sauvegarde de l'ancienneté, du dénivelé et de la santé. Mais les
     * commentaires les justifiaient par « ces colonnes arrivent avec la migration 011 »
     * et « avec la migration 009 » : les quatre ont été VÉRIFIÉES en base le
     * 04/09/2026, elles existent. Isolées, oui ; muettes, non.
     *
     * Ce que coûtait le silence, ici précisément : le plan d'entraînement est généré
     * JUSTE APRÈS, à partir de ces disponibilités. Un athlète qui déclare courir trois
     * jours par semaine et dont l'écriture échoue reçoit un plan bâti sur autre chose,
     * dès sa première minute dans l'application — et rien, nulle part, ne le dit.
     */
    const echecs: string[] = [];
    // ⚠️ Le CODE et la colonne, jamais `message` : Postgres y recopie la valeur saisie (17/12/2026).
    const noter = (e: { code?: string; message: string } | null, quoi: string) => { if (e) echecs.push(`${quoi}: ${causeSansValeur(e)}`); };
    noter(eContexte, "contexte et santé");

    // Le questionnaire d'aptitude, écrit AVANT que le plan ne soit bâti (plus bas) : sinon le
    // premier plan d'un coureur qui a coché une situation contiendrait des séances dures.
    // Ce que la personne a coché : la situation imposée par ses pathologies se lit sur le profil (`avisAttenduAvecProfil`).
    const apt = validerAptitude({ oui: aptCases.coche }, aujourdhui(FUSEAU_DEFAUT));
    if (apt.ok) {
      const { error: eApt } = await supabase.from("notifications").insert({
        user_id: user.id, type: TYPE_APTITUDE, title: "Questionnaire d'aptitude", body: "", data: apt.aptitude,
      });
      noter(eApt, "questionnaire d'aptitude");
    }

    const { error: eDispo } = await supabase.from("profiles").update({
      days_per_week: profile.days_per_week,
      available_days: profile.available_days,
    }).eq("id", user.id);
    noter(eDispo, "disponibilités");

    // Terrains multiples — écriture ISOLÉE, avec repli sur l'ancienne colonne mono-choix.
    const { error: eTer } = await supabase.from("profiles")
      .update({ main_terrains: profile.main_terrains }).eq("id", user.id);
    noter(eTer, "terrains");
    const { error: eTer1 } = await supabase.from("profiles")
      .update({ main_terrain: profile.main_terrains[0] ?? null }).eq("id", user.id);
    noter(eTer1, "terrain principal");

    // ⚠️ AUCUNE VMA N'EST PLUS ÉCRITE À L'INSCRIPTION. La VMA se mesure via le test que le
    // coach prescrit en première séance, et l'athlète en saisit le résultat depuis son
    // tableau de bord (/api/vma, client de service). L'inscription n'a donc plus rien à
    // dire sur `performance_baselines` — elle ne l'écrit plus depuis le navigateur.

    // Échauffement, retour au calme, sortie longue à vélo, volume visé et FC déclarées ne sont plus
    // demandés ici (22/12/2026) : ils se règlent dans le profil (components/profile/ProfileSettings).
    // Marche-course : écriture ISOLÉE et non bloquante, la colonne
    // `peut_courir_30min` vient d'un SQL lancé à la main. Plus d'un an de pratique : la
    // question n'est pas posée et la colonne se vide (null = court déjà 30 minutes).
    if (profile.running_years === 0 && profile.peut_courir_30min) {
      const { error: e30 } = await supabase.from("profiles")
        .update({ peut_courir_30min: profile.peut_courir_30min === "oui" }).eq("id", user.id);
      if (e30) journaliser("marche-course", causeSansValeur(e30));
    } else if (profile.running_years) {
      // Un ancien « pas encore », gardé par un brouillon, ne doit pas prescrire la marche-course à quelqu'un d'expérimenté.
      const { error: e30 } = await supabase.from("profiles").update({ peut_courir_30min: null }).eq("id", user.id);
      if (e30) journaliser("marche-course", causeSansValeur(e30));
    }
    // Kilomètres par semaine en ce moment : écriture ISOLÉE et non bloquante (migration 067, passée à la main).
    const { error: eKm } = garderKm() ? { error: null } : await supabase.from("profiles").update(kmAEnregistrer(profile, jourLocal()) as never).eq("id", user.id);
    if (eKm) journaliser("kilomètres par semaine", causeSansValeur(eKm));
    // LA LANGUE DU COMPTE (17/12/2026) : celle dans laquelle le questionnaire vient d'être rempli.
    // Sans elle, la colonne gardait son défaut « fr » et le tableau de bord s'ouvrait en français.
    // Écriture séparée, qui n'écrase pas une langue déjà choisie ; non bloquante, jamais muette.
    const { error: eLangue } = await ecrireLangueInscription(supabase as unknown as Parameters<typeof ecrireLangueInscription>[0], user.id, lang);
    if (eLangue) journaliser("langue du compte", causeSansValeur(eLangue));

    if (profileError || echecs.length) {
      if (profileError) echecs.unshift(`profil: ${causeSansValeur(profileError)}`);
      console.error("[inscription] champs non enregistrés :", echecs);
      // ⚠️ LA CONSOLE DU NAVIGATEUR N'EST LUE PAR PERSONNE. Le premier vrai inscrit a vu ce
      // toast le 14/09/2026 (politique RLS absente sur performance_baselines) : l'échec n'a
      // existé que sur son écran. Il est désormais journalisé, visible dans l'espace coach.
      try {
        fetch("/api/log-error", {
          method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
          body: JSON.stringify({ source: "onboarding", message: echecs.join(" · "), url: location.href, meta: { echecs } }),
        }).catch(() => {});
      } catch { /* le journal ne doit pas ajouter une erreur à l'erreur */ }
      toast.error(tr("tSaveError"));
      setLoading(false);
      return;
    }

    // ── PLAN GÉNÉRÉ TOUT DE SUITE, sans attendre le cron de 3 h 30 ──────────────
    //
    // Deux problèmes réglés d'un coup. D'abord l'expérience : un athlète inscrit à 10 h
    // découvrait un calendrier VIDE jusqu'au lendemain matin. Ensuite le quota : tant
    // qu'aucune séance n'existe, le tableau de bord interroge Gemini à chaque affichage
    // pour proposer une séance de remplacement — et le palier gratuit ne tolère que
    // 20 requêtes par jour. Quelques inscriptions le même après-midi épuisaient tout.
    //
    // `await` volontaire : la génération est déterministe et rapide, et on veut que le
    // calendrier soit prêt AVANT que l'athlète n'y arrive. Un échec ne retient pas l'écran de
    // fin : le profil est déjà enregistré, et le cron de la nuit rattrapera. Mais il se DIT
    // (23/12/2026) : l'écran annonçait « ton premier plan t'attend » devant un calendrier vide.
    const planPret = await fetch("/api/coach/generate", { method: "POST" })
      .then(async (r) => r.ok && ((await r.json()) as { ok?: boolean }).ok === true)
      .catch(() => false);
    setPlanEnAttente(!planPret);

    if (ensuite === "oauth") {
      // `loading` reste vrai : le bouton garde son indicateur jusqu'au changement de page.
      window.location.assign(`/api/intervals/oauth/start?retour=inscription${marque ? `&marque=${marque}` : ""}`);
      return;
    }
    setConfirme(null);
    setStep("done");
    setLoading(false);
  }

  // ── Contenu ─────────────────────────────────────────────────────────────────────
  const titres: Record<Exclude<Step, "done">, [string, string]> = {
    profile: [tr("t1"), tr("d1")],
    training: [tr("t2"), tr("d2")],
    health: [tr("t3"), tr("d3")],
    watch: [tr("t4"), tr("d4")],
  };
  // Les jours, du lundi au dimanche ; les valeurs restent au format JS (0 = dimanche).
  // Le nom complet du jour, dans la langue de la personne, pour les lecteurs d'écran.
  const jourLong = (d: number) => new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + d)));

  return (
    <div className="min-h-screen bg-[#FAFAFA]">
      {/* En-tête fixe : la marque, l'étape, la progression. */}
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <Logo size={26} />
            <Wordmark className="text-lg" />
          </div>
          {step !== "done" && (
            <span className="text-sm tabular-nums text-zinc-500">{tr("stepOf", { n: stepIdx + 1, t: ETAPES })}</span>
          )}
        </div>
        {step !== "done" && (
          <div role="progressbar" aria-valuemin={1} aria-valuemax={ETAPES} aria-valuenow={stepIdx + 1}
            aria-label={tr("stepOf", { n: stepIdx + 1, t: ETAPES })}
            className="mx-auto flex max-w-2xl gap-1 px-4 pb-3 sm:px-6">
            {Array.from({ length: ETAPES }, (_, i) => (
              <div key={i} className={`h-1 flex-1 rounded-full transition-colors ${i <= stepIdx ? "bg-emerald-600" : "bg-zinc-200"}`} />
            ))}
          </div>
        )}
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-44 pt-8 sm:px-6 sm:pt-12">
        {/* Arrivée par le lien de confirmation du mail, ouvert dans le navigateur : un compte créé
            dans l'appli peut y revenir (17/12/2026). Pas dans l'appli elle-même (`data-hors-appli`). */}
        {confirme && (
          <p data-hors-appli role="status" className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {confirme === "appli" ? (AUTH[lang as Lang] ?? AUTH.fr).signup.confirmeAppli : (AUTH[lang as Lang] ?? AUTH.fr).signup.confirme}
          </p>
        )}
        {!pret && (
          <p role="status" className="mt-16 flex items-center justify-center gap-2 text-sm text-zinc-500">
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />{tr("chargement")}
          </p>
        )}
        {pret && repris && (
          <p role="status" className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{tr("reprise")}</p>
        )}
        {pret && step !== "done" && (
          <>
            <h1 ref={titreRef} tabIndex={-1} className="text-[26px] font-semibold leading-tight tracking-tight text-zinc-900 outline-none sm:text-3xl">
              {titres[step][0]}
            </h1>
            <p className="mt-2 max-w-prose text-[15px] leading-relaxed text-zinc-600">{titres[step][1]}</p>
          </>
        )}

        {/* ── 1. PROFIL ── */}
        {pret && step === "profile" && (
          <div className="mt-8 divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
            <div className="px-5 py-6 sm:px-7">
              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                <Mesure id={`${cid}-age`} label={tr("age")} unite={tr("uAns")} valeur={profile.age}
                  onChange={(v) => { if (v !== profile.age) oublier(`${cid}-age`); setProfile(p => ({ ...p, age: v })); }}
                  invalide={manque(`${cid}-age`)} decritPar={phraseDe(`${cid}-age`)} onEntree={entree(`${cid}-taille`, `${cid}-poids`)} />
                <Mesure id={`${cid}-taille`} label={sansUnite(tr("height"))} unite={tr("uCm")} valeur={profile.height_cm}
                  onChange={(v) => { if (v !== profile.height_cm) oublier(`${cid}-taille`); setProfile(p => ({ ...p, height_cm: v })); }}
                  invalide={manque(`${cid}-taille`)} decritPar={phraseDe(`${cid}-taille`)} onEntree={entree(`${cid}-poids`)} />
                <Mesure id={`${cid}-poids`} label={sansUnite(tr("weight"))} unite={tr("uKg")} valeur={profile.weight_kg}
                  onChange={(v) => { if (v !== profile.weight_kg) oublier(`${cid}-poids`); setProfile(p => ({ ...p, weight_kg: v })); }}
                  decimal dernier invalide={manque(`${cid}-poids`)} decritPar={phraseDe(`${cid}-poids`)} onEntree={entree()} />
              </div>
              {/* Une valeur refusée s'explique ICI, sous les champs : dans la barre du bas, le clavier du téléphone la couvrait. */}
              {manqueIci.some(m => m.phrase) && (
                <div role="alert" className="mt-3 space-y-2">
                  {manqueIci.filter(m => m.phrase).map(m => <p key={m.id} id={`${m.id}-erreur`} className="text-sm text-amber-800">{m.label}</p>)}
                </div>
              )}
            </div>
            <Question id={`${cid}-genre`} titre={tr("gender")} marque={marqueManque(`${cid}-genre`)}>
              <Choix id={`${cid}-genre`} variante="segment" grille="grid-cols-3" valeur={profile.gender}
                onChange={(v) => setProfile(p => ({ ...p, gender: v }))}
                options={[{ v: "male" as const, l: tr("male") }, { v: "female" as const, l: tr("female") }, { v: "other" as const, l: tr("other") }]} />
            </Question>
          </div>
        )}

        {/* ── 2. ENTRAÎNEMENT ── */}
        {step === "training" && (
          <div className="mt-8 divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
            {/* Ancienneté — plafonne la charge que le coach se permet de prescrire. */}
            <Question id={`${cid}-anciennete`} titre={tr("expTitle")} aide={tr("expHint2")} marque={marqueManque(`${cid}-anciennete`)}>
              <Choix id={`${cid}-anciennete`} variante="tuiles" grille="grid-cols-2 sm:grid-cols-3" aide
                valeur={profile.running_years} onChange={(v) => setProfile(p => ({ ...p, running_years: v }))}
                options={([[0, "exp0"], [1, "exp1"], [2, "exp2"], [4, "exp4"], [8, "exp8"], [12, "exp12"]] as const).map(([v, k]) => ({ v, l: tr(k) }))} />
            </Question>
            {/* Débutant complet ? Décide entre la marche-course et le plan habituel (test VMA d'abord). */}
            {profile.running_years === 0 && (
              <Question id={`${cid}-trente`} titre={tr("q30Title")} aide={tr("q30Hint")} marque={marqueManque(`${cid}-trente`)}>
                <Choix id={`${cid}-trente`} variante="segment" grille="grid-cols-2" aide
                  valeur={profile.peut_courir_30min} onChange={(v) => setProfile(p => ({ ...p, peut_courir_30min: v }))}
                  options={[{ v: "oui" as const, l: tr("q30Oui") }, { v: "non" as const, l: tr("q30Non") }]} />
              </Question>
            )}
            {/* Le volume d'aujourd'hui : la montre ne donne pas les séances d'avant sa liaison. */}
            {kmDemandes(profile) && (
              <Question id={`${cid}-km`} titre={tr("kmTitle")} aide={tr("kmHint")} marque={marqueManque(`${cid}-km`)}>
                <ChampKm id={`${cid}-km`} valeur={profile.km_semaine} inconnu={profile.km_inconnu} libelleInconnu={tr("kmInconnu")} erreur={texteDe(`${cid}-km`)} invalide={manque(`${cid}-km`)}
                  onValeur={(v) => { oublier(`${cid}-km`); setProfile(p => ({ ...p, km_semaine: v, km_inconnu: false })); }}
                  onInconnu={(v) => { oublier(`${cid}-km`); setProfile(p => ({ ...p, km_inconnu: v, km_semaine: v ? "" : p.km_semaine })); }} />
              </Question>
            )}
            {/* Sa plus longue sortie : la première sortie longue du plan part d'elle, au lieu d'une supposition. */}
            {longueDemandee(profile) && (
              <Question id={`${cid}-longue`} titre={tr("longueTitle")} aide={tr("longueHint")} marque={marqueManque(`${cid}-longue`)}>
                <ChampKm id={`${cid}-longue`} valeur={profile.longue_sortie} inconnu={profile.longue_inconnue} libelleInconnu={tr("kmInconnu")} erreur={texteDe(`${cid}-longue`)} invalide={manque(`${cid}-longue`)}
                  onValeur={(v) => { oublier(`${cid}-longue`); setProfile(p => ({ ...p, longue_sortie: v, longue_inconnue: false })); }}
                  onInconnu={(v) => { oublier(`${cid}-longue`); setProfile(p => ({ ...p, longue_inconnue: v, longue_sortie: v ? "" : p.longue_sortie })); }} />
              </Question>
            )}
            {/* Disponibilités — le plan n'a de valeur que s'il est tenable. */}
            <Question id={`${cid}-frequence`} titre={tr("dpwShort")} aide={tr("dpwHint")} marque={marqueManque(`${cid}-frequence`)}>
              <Choix id={`${cid}-frequence`} variante="segment" grille="grid-cols-6" aide
                valeur={profile.days_per_week} onChange={(v) => setProfile(p => ({ ...p, days_per_week: v }))}
                options={[SEANCES_MIN, 3, 4, 5, 6, 7].map(n => ({ v: n, l: String(n) }))} />
            </Question>
            <Question id={`${cid}-jours`} titre={tr("daysShortTitle")} aide={tr("daysHint")} marque={marqueManque(`${cid}-jours`)}>
              <Cases id={`${cid}-jours`} disposition="grid grid-cols-4 gap-2 sm:grid-cols-7" aide erreur={manque(`${cid}-jours`) ? `${cid}-jours-erreur` : undefined}
                valeurs={profile.available_days.map(String)}
                onToggle={(v) => { const d = Number(v); setProfile(p => ({ ...p, available_days: p.available_days.includes(d) ? p.available_days.filter(x => x !== d) : [...p.available_days, d] })); }}
                options={[1, 2, 3, 4, 5, 6, 0].map(d => ({ v: String(d), l: tr("dayShort").split(",")[d], sr: jourLong(d) }))} />
              {/* Le refus se dit ICI, sous les jours : c'est là qu'il se corrige. Tant qu'il est vrai il reste, avec les chiffres du moment. */}
              {manqueIci.filter(m => m.id === `${cid}-jours`).map(m => <p key={m.id} id={`${m.id}-erreur`} role="alert" className="mt-3 text-sm text-amber-800">{m.label}</p>)}
            </Question>
            {/* Terrains — CHOIX MULTIPLE : décide si les séances se pilotent à l'allure ou à la FC. */}
            <Question id={`${cid}-terrains`} titre={tr("terrTitle")} aide={tr("terrHint2")} marque={marqueManque(`${cid}-terrains`)}>
              <Cases id={`${cid}-terrains`} disposition="grid grid-cols-2 gap-2 sm:grid-cols-4" aide
                valeurs={profile.main_terrains}
                onToggle={(v) => setProfile(p => ({ ...p, main_terrains: p.main_terrains.includes(v) ? p.main_terrains.filter(s => s !== v) : [...p.main_terrains, v] }))}
                options={TERRAINS.map(t => ({ v: t.slug, l: terrainLabel(t, lang) }))} />
            </Question>
            {/* Dénivelé — place des côtes et du D+ dans le plan (lib/coach/denivele). */}
            <Question id={`${cid}-denivele`} titre={tr("elevTitle")} aide={tr("elevHint2")} marque={marqueManque(`${cid}-denivele`)}>
              {/* Deux colonnes à toutes les largeurs : sur quatre, « Oui, j'aime ça » se coupait en deux lignes une fois coché. */}
              <Choix id={`${cid}-denivele`} variante="tuiles" grille="grid-cols-2" aide
                valeur={profile.elevation_pref} onChange={(v) => setProfile(p => ({ ...p, elevation_pref: v }))}
                options={([["evite", "elevEvite"], ["modere", "elevModere"], ["aime", "elevAime"], ["specialiste", "elevSpec"]] as const).map(([v, k]) => ({ v, l: tr(k) }))} />
            </Question>
            <p className="px-5 py-4 text-sm leading-relaxed text-zinc-500 sm:px-7">{tr("reglagesApres")}</p>
          </div>
        )}

        {/* ── 3. SANTÉ ── la seule section où « rien » est une réponse parfaitement valable. */}
        {step === "health" && (
          <div className="mt-8 divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
            <div id={`${cid}-sante`} className="scroll-mt-32">
              {([["health_conditions", "condTitle", HEALTH_CONDITIONS, "pathologies"], ["injury_zones", "injTitle", INJURY_ZONES, "blessures"]] as const).map(([key, titreKey, catalogue, suffixe]) => (
                <Question key={key} id={`${cid}-${suffixe}`} titre={tr(titreKey)}
                  // « Rien à signaler » est sous les DEUX listes, loin du premier intitulé : la personne en bonne santé le cherchait.
                  aide={key === "health_conditions" ? tr("condHint", { rien: tr("healthNoneLong") }) : undefined}
                  marque={manque(`${cid}-sante`) ? { texte: tr("missingShort"), ton: "alerte" } : undefined}>
                  <Cases id={`${cid}-${suffixe}`} disposition="flex flex-wrap gap-2" aide={key === "health_conditions"}
                    valeurs={profile[key]} onToggle={(v) => toggleHealth(key, v)}
                    options={catalogue.map(item => ({ v: item.slug, l: healthLabel(item, lang) }))} />
                </Question>
              ))}
              {/* Réponse explicite « rien à signaler » — sans quoi on ne saurait pas distinguer
                  un athlète en pleine forme d'un athlète qui a sauté la question. */}
              <div className="px-5 pb-6 sm:px-7">
                <label htmlFor={`${cid}-rien`} className="relative block cursor-pointer">
                  <input id={`${cid}-rien`} type="checkbox" checked={healthNone}
                    onChange={() => { setHealthNone(v => !v); setProfile(p => ({ ...p, health_conditions: [], injury_zones: [] })); }}
                    className="peer sr-only" />
                  <span className={`${TUILE_PHRASE} w-full`}>
                    <CaseDessinee coche={healthNone} />
                    {tr("healthNoneLong")}
                  </span>
                </label>
              </div>
            </div>
            {/* ── LE QUESTIONNAIRE D'APTITUDE (lot 3) ── */}
            <div id={`${cid}-aptitude`} className="scroll-mt-32">
              <Question id={`${cid}-apt`} titre={APTITUDE_UI[(lang as Lang) in APTITUDE_UI ? (lang as Lang) : "fr"].titre}
                aide={APTITUDE_UI[(lang as Lang) in APTITUDE_UI ? (lang as Lang) : "fr"].aide} marque={marqueManque(`${cid}-aptitude`)}>
                <Cases id={`${cid}-apt`} disposition="flex flex-col gap-2" valeurs={aptOui}
                  onToggle={(v) => setAptCases((e) => clicAptitude(e, v as QuestionAptitude))}
                  options={QUESTIONS_APTITUDE.map((q) => ({ v: q, l: APTITUDE_UI[(lang as Lang) in APTITUDE_UI ? (lang as Lang) : "fr"].questions[q] }))} phrases />
                {/* Conteneur toujours présent : la phrase est annoncée quand elle apparaît, loin sous la pathologie cochée. */}
                <div role="status">
                  {aptLie && <p className="mt-3 text-[13px] font-medium leading-relaxed text-zinc-800">{APTITUDE_UI[(lang as Lang) in APTITUDE_UI ? (lang as Lang) : "fr"].lie}</p>}
                </div>
                <p className={`mt-3 text-[13px] ${aptOui.length > 0 ? "font-medium text-red-800" : "text-zinc-500"}`}>{APTITUDE_UI[(lang as Lang) in APTITUDE_UI ? (lang as Lang) : "fr"].urgence}</p>
              </Question>
              <div className="px-5 pb-6 sm:px-7">
                <label htmlFor={`${cid}-apt-aucune`} className="relative block cursor-pointer">
                  <input id={`${cid}-apt-aucune`} type="checkbox" checked={aptAucune}
                    onChange={() => setAptCases((e) => clicAptitude(e, "aucune"))} className="peer sr-only" />
                  <span className={`${TUILE_PHRASE} w-full`}>
                    <CaseDessinee coche={aptAucune} />
                    {APTITUDE_UI[(lang as Lang) in APTITUDE_UI ? (lang as Lang) : "fr"].aucune}
                  </span>
                </label>
              </div>
            </div>
            <div className="px-5 py-6 sm:px-7">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor={`${cid}-notes`} className="text-[15px] font-semibold text-zinc-900">{tr("notesTitle")}</label>
                <span id={`${cid}-notes-facultatif`} className="shrink-0 text-xs font-medium text-zinc-500">{tr("facultatif")}</span>
              </div>
              <textarea id={`${cid}-notes`} value={profile.health_notes}
                onChange={e => setProfile(p => ({ ...p, health_notes: e.target.value }))}
                placeholder={tr("notesPh")} rows={3} maxLength={500} aria-describedby={`${cid}-notes-facultatif ${cid}-notes-aide`}
                className="mt-3 w-full resize-none rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 sm:text-[15px]" />
              <p id={`${cid}-notes-aide`} className="mt-2 text-[13px] leading-relaxed text-zinc-500">{tr("notesAide")}</p>
            </div>
            <p className="px-5 py-4 text-sm leading-relaxed text-zinc-500 sm:px-7">{tr("healthDisc")} {tr("healthIa")}</p>
          </div>
        )}

        {/* ── 4. MONTRE ── on choisit sa marque, puis on ne lit que ses gestes (12/10/2026). */}
        {step === "watch" && (
          <EtapeMontre tr={tr} cid={cid} marque={marque} onMarque={setMarque}
            onOAuth={() => handleFinish("oauth")} oauthEnCours={loading} onBoutonPret={setBoutonMontre} />
        )}

        {/* ── FIN ── */}
        {step === "done" && (
          <div className="mx-auto mt-6 max-w-md text-center sm:mt-16">
            <CheckCircle2 aria-hidden="true" className="mx-auto h-12 w-12 text-emerald-600" />
            <h1 className="mt-5 text-[26px] font-semibold tracking-tight text-zinc-900 sm:text-3xl">{tr(planEnAttente ? "planAttenteTitre" : "doneTitle2")}</h1>
            <p className="mt-2 text-[15px] text-zinc-600">{tr(planEnAttente ? "planAttente" : "doneSub2")}</p>
            <button type="button" onClick={() => router.push("/dashboard")} className="btn-brand mt-8 w-full justify-center py-3 text-base">
              {tr("doneCta2")}
            </button>
          </div>
        )}
        {/* Partir, ou tout supprimer, sans finir le questionnaire (22/12/2026, règle 5.1.1(v) d'Apple). */}
        {step !== "done" && <SupprimerInscription lang={lang as Lang} avecDeconnexion />}
      </main>

      {/* Barre d'actions FIXE : « Retour » à chaque étape après la première, l'action principale à droite. */}
      {pret && step !== "done" && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-zinc-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
          <div className="mx-auto max-w-2xl px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] sm:px-6">
            {manqueIci.some(m => !m.phrase) && (
              <p role="alert" className="mb-3 flex items-start gap-2 text-sm text-amber-800">
                <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{tr("missing")} {manqueIci.filter(m => !m.phrase).map(m => m.label).join(", ")}</span>
              </p>
            )}
            <div className="flex items-center justify-between gap-3">
              {stepIdx > 0 ? (
                <button type="button" onClick={prev} disabled={loading} className="btn-secondary disabled:opacity-50">
                  <ArrowLeft aria-hidden="true" className="h-4 w-4" /> {tr("back")}
                </button>
              ) : <span />}
              {step !== "watch" ? (
                <button type="button" onClick={continuer} className="btn-brand min-w-[9rem] justify-center">{tr("continuer")}</button>
              ) : marque === "aucune" ? (
                <button type="button" onClick={handleFinish} disabled={loading} className="btn-brand min-w-[9rem] justify-center disabled:opacity-60">
                  {loading && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                  {loading ? tr("saving") : tr("wFinish")}
                </button>
              ) : (
                // Sortie facultative : on termine sans montre et on synchronisera plus tard.
                // C'est l'écran qui coûte le plus d'inscriptions — il ne doit jamais être un mur.
                // Marque choisie ET bouton vert « Autoriser Pacevo » présent dans la page, sous l'explication
                // (clause 5.2 d'intervals.icu) : ici, à la place où les étapes 1 à 3 mettent « Continuer », un
                // bouton à contour faisait sauter l'étape par habitude ; la sortie devient un simple lien
                // (24/12/2026). Liaison indisponible : aucun bouton vert, la sortie reste un vrai bouton.
                <button type="button" onClick={handleFinish} disabled={loading}
                  className={marque && boutonMontre ? LIEN_SORTIE : "btn-secondary justify-center disabled:opacity-60"}>
                  {loading && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                  {loading ? tr("saving") : marque ? tr("wLater") : tr("wSkip2")}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Un nombre de kilomètres, ou « Je ne sais pas ». */
function ChampKm({ id, valeur, inconnu, libelleInconnu, erreur, invalide, onValeur, onInconnu }: {
  id: string; valeur: string; inconnu: boolean; libelleInconnu: string; erreur?: string | null; invalide: boolean; onValeur: (v: string) => void; onInconnu: (v: boolean) => void;
}) {
  return (
    <>
      <div role="group" aria-labelledby={`${id}-t`} className="grid grid-cols-2 items-center gap-3">
        <div className="relative">
          <input id={`${id}-champ`} type="text" inputMode="decimal" autoComplete="off" enterKeyHint="done" value={valeur}
            onChange={(e) => onValeur(e.target.value.slice(0, 7))}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
            aria-labelledby={`${id}-t`} aria-describedby={`${id}-a${erreur ? ` ${id}-erreur` : ""}`} aria-invalid={invalide ? true : undefined} className={CHAMP} />
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-zinc-500">km</span>
        </div>
        <label htmlFor={`${id}-inconnu`} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg text-sm text-zinc-800 focus-within:ring-2 focus-within:ring-emerald-500">
          <input id={`${id}-inconnu`} type="checkbox" checked={inconnu} className="peer sr-only" onChange={(e) => onInconnu(e.target.checked)} />
          <CaseDessinee coche={inconnu} />{libelleInconnu}
        </label>
      </div>
      {erreur && <p id={`${id}-erreur`} role="alert" className="mt-3 text-sm text-amber-800">{erreur}</p>}
    </>
  );
}
