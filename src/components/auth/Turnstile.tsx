"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";
import { creerAttenteJeton, type ResultatJeton } from "@/lib/auth/attenteJeton";
import { estAppliNative } from "@/lib/natif/appli";
import { JETON_APPLI } from "@/lib/auth/jetonAppli";
import { AUTH } from "@/components/auth/authI18n";
import type { Lang } from "@/lib/i18n/translations";

/**
 * LE WIDGET CLOUDFLARE TURNSTILE (anti-robots), en sommeil sans clé.
 *
 * `NEXT_PUBLIC_TURNSTILE_SITE_KEY` absente → le composant ne rend RIEN et ne charge aucun script :
 * connexion et inscription fonctionnent exactement comme avant. Posée → le script de Cloudflare
 * est chargé (autorisé dans la CSP de `next.config.ts` seulement dans ce cas), le widget reste
 * INVISIBLE sauf si Cloudflare a un doute (`appearance: "interaction-only"`), et le jeton obtenu
 * remonte par `onJeton`. Un envoi passe par `jetonPourEnvoi`, qui l'attend s'il n'est pas encore là.
 *
 * ⚠️ UN JETON NE SERT QU'UNE FOIS (et expire en 5 minutes). Après chaque envoi, réussi ou non,
 * l'appelant doit appeler `reinitialiser()` : sinon le second essai part avec un jeton déjà
 * consommé et Cloudflare le refuse.
 */

export const CLE_TURNSTILE = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

type ApiTurnstile = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
  isExpired?: (id: string) => boolean;
};
declare global { interface Window { turnstile?: ApiTurnstile } }

let chargement: Promise<ApiTurnstile> | null = null;
function chargerScript(): Promise<ApiTurnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (chargement) return chargement;
  chargement = new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => {
      if (window.turnstile) { ok(window.turnstile); return; }
      chargement = null; // « Réessayer » doit pouvoir redemander le script
      ko(new Error("turnstile absent"));
    };
    s.onerror = () => { chargement = null; ko(new Error("script Turnstile non chargé")); };
    document.head.appendChild(s);
  });
  return chargement;
}

/**
 * DANS L'APPLI DES STORES, PAS DE CASE (22/12/2026, choix de Cyprien ; le site la garde). Ni script de
 * Cloudflare, ni widget : l'envoi part avec `JETON_APPLI`, que le serveur accepte dans la limite de
 * plafonds (`lib/auth/antiRobotAppli`). Plafond atteint → le serveur répond `captcha_refuse`, la page
 * appelle `exigerCaptchaAppli`, et la case revient jusqu'à la fermeture de l'appli.
 */
let caseExigee = false;
const abonnesCase = new Set<() => void>();
export function captchaDispense(): boolean {
  return estAppliNative() && !caseExigee;
}
export function exigerCaptchaAppli(): void {
  if (caseExigee || !estAppliNative()) return;
  caseExigee = true;
  abonnesCase.forEach((f) => f());
}

/**
 * `attendreJeton` : le jeton, dès qu'il est là (`delaiMs` au plus). `bloque` : le script de
 * Cloudflare ne s'est pas chargé (bloqueur de publicité, réseau d'entreprise) — rien ne viendra.
 */
export type { ResultatJeton };
export type TurnstileRef = {
  reinitialiser: () => void;
  attendreJeton: (delaiMs: number) => Promise<ResultatJeton>;
  /** Recrée le widget, cette fois VISIBLE (voir `jetonPourEnvoi`). */
  relancer: () => void;
  /** Le widget a déjà été relancé (il est visible) : le relancer encore effacerait une case en cours. */
  estVisible: () => boolean;
  /** Le jeton du widget s'il est encore valable (ni expiré chez Cloudflare, ni reçu il y a plus de 270 s). */
  jetonFrais: () => string | null;
  /** Cloudflare montre sa case « Vérifiez que vous êtes humain » : seule une coche donnera le jeton. */
  caseAffichee: () => boolean;
  /** Amène le widget (et sa case) au milieu de l'écran : sur téléphone, le clavier ou la notification la cachaient. */
  montrer: () => void;
  /** L'attente a échoué (aucun jeton) : le widget montre « Réessayer » sous lui. */
  signalerEchec?: () => void;
  /** Cloudflare affiche un échec confirmé : ce widget ne donnera plus rien. */
  enEchec?: () => boolean;
  /** Recrée le widget, visible, même s'il l'a déjà été (après un échec confirmé). */
  recommencer?: () => void;
};

/**
 * L'identifiant de LA notification « vérification anti-robot en cours » (09/11/2026, capture de
 * Cyprien sur iPhone). Touchée du doigt, une notification Sonner met son compte à rebours en pause
 * et ne le reprend jamais sur téléphone : celle-ci restait collée sur le tableau de bord après la
 * connexion. Un seul identifiant pour les quatre pages (connexion, inscription, oubli, Réglages) :
 * elles ne s'empilent plus, et le widget la retire lui-même dès que son jeton arrive.
 */
export const TOAST_CAPTCHA = "captcha-attente";

/**
 * Combien de temps un envoi attend le jeton du widget INVISIBLE avant de le relancer, visible.
 * D'ordinaire, le jeton arrive en 1 à 3 s ; au-delà de 6 s, le widget ne répond plus.
 */
export const PREMIERE_ATTENTE_MS = 6_000;
/** Puis combien de temps il attend le jeton du widget relancé avant de dire que la vérification n'aboutit pas. */
export const ATTENTE_JETON_MS = 15_000;
/**
 * Combien de temps un envoi attend qu'une personne coche la case de Cloudflare. Elle doit la
 * trouver, la lire, la cocher : 15 s ne suffisaient pas. Au-delà, Cloudflare la renouvelle seul
 * (`refresh-timeout`) et l'envoi rend la main avec un message qui dit quoi faire.
 */
export const ATTENTE_CASE_MS = 90_000;

type TextesAppli = { refuse: string; indisponible: string; delai: string; reessayer: string };
type MessagesCaptcha = { attente: string; cocher: string; indisponible: string; delai: string; refuse?: string; echec?: string; appli?: TextesAppli };

/**
 * LE MESSAGE D'ÉCHEC À AFFICHER, DANS L'APPLI OU SUR LE SITE (17/12/2026). Le site peut conseiller de
 * « désactiver ton bloqueur de publicité » ou de changer de navigateur ; dans l'appli des stores, ni
 * l'un ni l'autre n'a de sens. Les deux renvoient au bouton « Réessayer » du widget. Aussi pour le refus
 * du serveur (`captcha_failed`), lu par les pages.
 */
export function messageCaptcha(m: MessagesCaptcha, cle: "refuse" | "indisponible" | "delai" | "echec"): string {
  // `echec` conseille un autre navigateur : sans objet dans l'appli, qui dit déjà « Réessayer ».
  if (estAppliNative() && m.appli) return m.appli[cle === "echec" ? "delai" : cle];
  return m[cle] ?? m.delai;
}

/**
 * LE JETON D'UN ENVOI (29/11/2026, capture de Cyprien sur Safari). Auparavant, un clic sur
 * « Se connecter » avant l'arrivée du jeton (mot de passe rempli par le trousseau : clic
 * immédiat) était REFUSÉ par « réessaie dans une seconde », et il fallait recliquer. Désormais
 * l'envoi ATTEND le jeton, en le disant, puis repart seul. Sans jeton au bout de l'attente, on dit
 * pourquoi : script bloqué → bloqueur de publicité ; sinon → la vérification n'aboutit pas (case
 * à cocher, ou page à recharger). Rend `null` quand il faut abandonner l'envoi.
 */
export async function jetonPourEnvoi(
  widget: RefObject<TurnstileRef | null>,
  actuel: string | null,
  messages: MessagesCaptcha,
): Promise<string | null> {
  if (captchaDispense()) return JETON_APPLI;
  // Widget absent (ne devrait pas arriver avec la clé posée) : on le dit, jamais d'abandon muet.
  if (!widget.current && actuel) return actuel;
  if (!widget.current) { toast.error(messageCaptcha(messages, "delai"), { id: TOAST_CAPTCHA, duration: 10000 }); return null; }
  const w = widget.current;
  // Cas normal : le jeton, préparé dès l'affichage du formulaire, est là et valable → l'envoi part.
  const frais = w.jetonFrais();
  if (frais) return frais;
  // ⚠️ LE JETON MORT (15/12/2026) : la page en tenait un, mais il a expiré (onglet endormi par
  // Chrome, formulaire laissé ouvert plus de 5 min) et le rappel de Cloudflare n'est pas encore
  // passé. L'envoyer, c'était un refus de Supabase et « Recharge la page » : on en redemande un.
  if (actuel) { noterErreur("jeton expiré au moment de l'envoi, renouvelé"); w.reinitialiser(); }
  // L'échec est déjà à l'écran : renvoyer vaut « Réessayer ». On repart tout de suite d'un widget neuf.
  if (w.enEchec?.() && w.recommencer) {
    toast.loading(messages.attente, { id: TOAST_CAPTCHA });
    w.recommencer();
    return suite(w, await w.attendreJeton(ATTENTE_JETON_MS), messages);
  }
  // La case de Cloudflare est déjà à l'écran : on demande de la cocher, et on attend la coche.
  if (w.caseAffichee()) return attendreLaCase(w, messages);
  toast.loading(messages.attente, { id: TOAST_CAPTCHA });
  // Déjà relancé (clic suivant) : il est visible, la personne coche peut-être sa case — on l'attend.
  if (w.estVisible()) return suite(w, await w.attendreJeton(ATTENTE_JETON_MS), messages);
  let r = await w.attendreJeton(PREMIERE_ATTENTE_MS);
  // La case est apparue pendant l'attente : surtout ne pas relancer (ce serait l'effacer).
  if (r.interaction) return attendreLaCase(w, messages);
  // ⚠️ LE WIDGET MUET (02/12/2026, capture de Cyprien sur Safari, deux échecs de suite au journal) :
  // le widget invisible ne rendait ni jeton ni erreur, et rien ne le relançait. L'envoi attendait
  // 15 s, disait « n'aboutit pas », et le clic suivant attendait LE MÊME widget bloqué : seule une
  // page rechargée en sortait. Désormais, sans jeton au bout de quelques secondes, le widget est
  // recréé, VISIBLE : Cloudflare repart de zéro et montre son état (case à cocher, « Succès »,
  // ou son propre message d'échec) au lieu de travailler en silence. Le blocage va au journal.
  if (!r.jeton && !r.bloque && !r.abandonne && widget.current) {
    if (r.echec) noterErreur("case en échec, widget relancé (visible)");
    else noterErreur("pas de jeton après 6 s, widget relancé (visible)");
    widget.current.relancer();
    r = await widget.current.attendreJeton(ATTENTE_JETON_MS);
    if (!r.jeton && !r.bloque && !r.abandonne && !r.interaction && !r.echec) noterErreur("toujours pas de jeton après la relance");
  }
  return suite(w, r, messages);
}

/** Une attente finie : la case vient d'apparaître → on attend la coche ; sinon, c'est la fin. */
function suite(w: TurnstileRef, r: ResultatJeton, messages: MessagesCaptcha): Promise<string | null> | string | null {
  return r.interaction ? attendreLaCase(w, messages) : finir(r, messages, w);
}

/**
 * ⚠️ LA CASE À COCHER (15/12/2026, capture de Cyprien sur Chrome) : « Vérification anti-robot en
 * cours, un instant… » restait affiché pendant que Cloudflare attendait, LUI, une coche. Le
 * message dit maintenant quoi faire, et l'envoi part tout seul dès que la case est cochée.
 */
async function attendreLaCase(w: TurnstileRef, messages: MessagesCaptcha): Promise<string | null> {
  noterErreur("case à cocher demandée par Cloudflare");
  toast.loading(messages.cocher, { id: TOAST_CAPTCHA });
  w.montrer();
  // Cloudflare peut renouveler sa case, ou la remontrer après une erreur : elle est encore à cocher, on
  // continue de l'attendre — quelques fois au plus, et toujours dans les mêmes `ATTENTE_CASE_MS`.
  const fin = Date.now() + ATTENTE_CASE_MS;
  let r = await w.attendreJeton(ATTENTE_CASE_MS);
  for (let n = 0; n < 5 && r.interaction && Date.now() < fin; n++) r = await w.attendreJeton(fin - Date.now());
  return finir({ ...r, interaction: false }, messages, w);
}

/** La fin d'une attente : le jeton, ou le message qui dit pourquoi on abandonne. */
function finir({ jeton, bloque, abandonne, echec }: ResultatJeton, messages: MessagesCaptcha, w?: TurnstileRef): string | null {
  if (jeton) { toast.dismiss(TOAST_CAPTCHA); return jeton; }
  // Le formulaire a disparu pendant l'attente : rien à dire, surtout pas sur la page suivante.
  if (abandonne) { toast.dismiss(TOAST_CAPTCHA); return null; }
  // Jamais sous une case encore à cocher (délai dépassé sans coche) : toucher « Réessayer » la détruirait.
  if (echec || !w?.caseAffichee()) w?.signalerEchec?.();
  // Cloudflare a refusé sa propre case : il n'y a plus rien à cocher, on le dit.
  if (echec) {
    noterErreur("échec de la case confirmé, bouton rendu");
    toast.error(messageCaptcha(messages, "echec"), { id: TOAST_CAPTCHA, duration: 10000 });
    return null;
  }
  toast.error(messageCaptcha(messages, bloque ? "indisponible" : "delai"), { id: TOAST_CAPTCHA, duration: 10000 });
  return null;
}

/**
 * La famille du navigateur, sans rien de plus (ni version, ni système) : de quoi voir qu'un défaut
 * ne touche que Safari, sans rien qui distingue une personne.
 */
function familleNavigateur(): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/Edg\/|EdgiOS\/|EdgA\//.test(ua)) return "Edge";
  if (/Firefox\/|FxiOS\//.test(ua)) return "Firefox";
  if (/Chrome\/|CriOS\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "autre";
}

/** Un code d'erreur de Cloudflare au journal (une fois par code et par page) : sans lui, on ne voit rien. */
const codesNotes = new Set<string>();
function noterErreur(code: string) {
  if (typeof window === "undefined" || codesNotes.has(code)) return;
  codesNotes.add(code);
  void fetch("/api/log-error", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "captcha", message: `Turnstile (navigateur, ${familleNavigateur()}) : erreur ${code}`, url: window.location.pathname }),
  }).catch(() => {});
}

/**
 * ⚠️ UNE ERREUR DU WIDGET N'EST PAS UN BLOCAGE (29/11/2026). Turnstile se relance SEUL après une
 * erreur (`retry: "auto"`, doc Cloudflare « Client-side errors ») : un réseau lent ou un contrôle
 * de Safari font passer par `error-callback`, puis le jeton arrive. Auparavant, la première erreur
 * faisait afficher « désactive ton bloqueur de publicité » à quelqu'un qui n'en a pas. Seul un
 * SCRIPT qui ne se charge pas vaut « bloqué » ; une erreur est notée au journal, et l'attente
 * continue (sauf échec confirmé d'une case déjà montrée : `erreur()` dans `attenteJeton`).
 */
export const Turnstile = forwardRef<TurnstileRef, { onJeton: (jeton: string | null) => void; langue?: string }>(
  function Turnstile({ onJeton, langue }, ref) {
    const boite = useRef<HTMLDivElement>(null);
    const id = useRef<string | null>(null);
    const rappel = useRef(onJeton);
    rappel.current = onJeton;
    // 0 : le widget invisible du départ. Chaque relance (`relancer`) le recrée, visible.
    const [relances, setRelances] = useState(0);
    const relance = useRef(false);
    // Une attente a échoué → « Réessayer » sous le widget, dans l'appli et sur le site (22/12/2026) :
    // recharger la page effaçait l'e-mail et le mot de passe déjà tapés.
    const [echec, setEchec] = useState(false);
    // Le serveur vient de redemander la case dans l'appli : le widget se crée alors.
    const [exigee, setExigee] = useState(caseExigee);
    useEffect(() => {
      const f = () => setExigee(true);
      abonnesCase.add(f);
      return () => { abonnesCase.delete(f); };
    }, []);
    const attente = useRef<ReturnType<typeof creerAttenteJeton> | null>(null);
    attente.current ??= creerAttenteJeton();
    const a = attente.current;

    const publier = useCallback((jeton: string | null) => {
      a.publier(jeton);
      if (jeton) setEchec(false); // vérifié : toucher « Réessayer » jetterait ce jeton
      rappel.current(jeton);
    }, [a]);

    // Échec confirmé → « Réessayer », même si personne n'avait encore cliqué. Il s'efface à un jeton, à une
    // case qui revient (rappels du widget plus bas : un simple délai dépassé ne passe pas par ici), à un envoi.
    useEffect(() => { a.surEchec(setEchec); return () => a.surEchec(() => {}); }, [a]);

    // Démontage : aucune attente ne reste pendante (son message d'échec surgirait ailleurs).
    useEffect(() => () => a.abandonner(), [a]);

    useImperativeHandle(ref, () => ({
      reinitialiser: () => {
        publier(null);
        a.interaction(false);
        if (id.current && window.turnstile) window.turnstile.reset(id.current);
      },
      // Un nouvel envoi commence : le « Réessayer » du précédent s'efface (le toucher casserait celui-ci).
      attendreJeton: (delaiMs: number) => { setEchec(false); return a.attendre(delaiMs); },
      // Une seule relance par page : la suivante détruirait le widget visible et sa case en cours.
      // Jamais pendant que la case est affichée : la relance l'effacerait sous le doigt de la personne.
      relancer: () => { if (relance.current || a.caseAffichee()) return; relance.current = true; setRelances((n) => n + 1); },
      estVisible: () => relance.current || a.caseAffichee(),
      jetonFrais: () => {
        const j = a.jetonFrais();
        // Cloudflare tient sa propre horloge du jeton : on la consulte aussi.
        if (j && id.current && window.turnstile?.isExpired?.(id.current)) return null;
        return j;
      },
      caseAffichee: () => a.caseAffichee(),
      montrer: () => boite.current?.scrollIntoView?.({ block: "center", behavior: "smooth" }),
      signalerEchec: () => setEchec(true),
      enEchec: () => a.enEchec(),
      recommencer: () => { relance.current = true; setRelances((n) => n + 1); },
    }), [publier, a]);

    useEffect(() => {
      if (!CLE_TURNSTILE || !boite.current) return;
      if (captchaDispense()) return;
      let annule = false;
      a.repartir();
      rappel.current(null);
      // ⚠️ SEUL L'ÉCHEC DU CHARGEMENT vaut « bloqué » (second argument de `then`) : une exception
      // du rendu (clé refusée, paramètre) n'est pas un bloqueur de publicité — elle va au journal.
      chargerScript().then((t) => {
        if (annule || !boite.current) return;
        try {
          id.current = t.render(boite.current, {
            sitekey: CLE_TURNSTILE,
            // Invisible d'abord, sauf doute de Cloudflare. Relancé (widget muet), il se MONTRE.
            appearance: relances > 0 ? "always" : "interaction-only",
            language: langue ?? "auto",
            // Relance plus rapprochée que les 8 s par défaut : une attente de 15 s en laisse plusieurs.
            "retry-interval": 3000,
            // Le jeton est là : l'attente annoncée n'a plus lieu d'être, on retire son message.
            callback: (jeton: string) => { toast.dismiss(TOAST_CAPTCHA); publier(jeton); },
            "expired-callback": () => publier(null),
            // La case « Vérifiez que vous êtes humain » apparaît, puis disparaît (cochée, ou renouvelée).
            "before-interactive-callback": () => { setEchec(false); a.interaction(true); }, // « Réessayer » détruirait la case
            "after-interactive-callback": () => a.interaction(false),
            "error-callback": (code: string) => { publier(null); a.erreur(relance.current); noterErreur(String(code)); return true; },
            // Navigateur refusé par Cloudflare, case non cochée à temps : sans trace, on ne verrait rien.
            "unsupported-callback": () => noterErreur("navigateur non pris en charge"),
            "timeout-callback": () => noterErreur("case non cochée à temps"),
          });
        } catch (e) {
          noterErreur(`rendu impossible (${e instanceof Error ? e.message.slice(0, 120) : "?"})`);
        }
      }, () => {
        a.bloquer();
        rappel.current(null);
        // « Réessayer » touché, et le script ne vient toujours pas : le dire, et laisser recommencer.
        if (annule || relances === 0) return;
        setEchec(true);
        toast.error(messageCaptcha((AUTH[(langue ?? "fr") as Lang] ?? AUTH.fr).captcha, "indisponible"), { id: TOAST_CAPTCHA, duration: 10000 });
      });
      return () => {
        annule = true;
        if (id.current && window.turnstile) window.turnstile.remove(id.current);
        id.current = null;
      };
    }, [langue, publier, a, relances, exigee]);

    /**
     * « RÉESSAYER » (appli des stores le 17/12/2026, site le 22/12/2026) : recrée le widget, visible, et repart de zéro —
     * script redemandé s'il ne s'était pas chargé. C'est ce que « recharge la page » obtenait, sans
     * quitter un formulaire déjà rempli. Une personne qui le touche veut voir le widget : la règle
     * « une seule relance automatique par page » ne s'y applique pas.
     */
    const reessayer = () => {
      setEchec(false);
      toast.dismiss(TOAST_CAPTCHA);
      relance.current = true;
      setRelances((n) => n + 1);
    };

    if (!CLE_TURNSTILE) return null;
    const R = (AUTH[(langue ?? "fr") as Lang] ?? AUTH.fr).captcha.appli;
    return (
      <>
        <div ref={boite} className="flex justify-center empty:hidden" />
        {echec && (
          <div className="flex justify-center">
            <button type="button" onClick={reessayer} className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-800 active:bg-zinc-100">
              {R.reessayer}
            </button>
          </div>
        )}
      </>
    );
  },
);
