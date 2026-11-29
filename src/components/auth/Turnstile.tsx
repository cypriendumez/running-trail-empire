"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, type RefObject } from "react";
import { toast } from "sonner";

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
    s.onload = () => (window.turnstile ? ok(window.turnstile) : ko(new Error("turnstile absent")));
    s.onerror = () => { chargement = null; ko(new Error("script Turnstile non chargé")); };
    document.head.appendChild(s);
  });
  return chargement;
}

/**
 * `attendreJeton` : le jeton, dès qu'il est là (`delaiMs` au plus). `bloque` : le script de
 * Cloudflare ne s'est pas chargé (bloqueur de publicité, réseau d'entreprise) — rien ne viendra.
 */
export type ResultatJeton = { jeton: string | null; bloque: boolean };
export type TurnstileRef = { reinitialiser: () => void; attendreJeton: (delaiMs: number) => Promise<ResultatJeton> };

/**
 * L'identifiant de LA notification « vérification anti-robot en cours » (09/11/2026, capture de
 * Cyprien sur iPhone). Touchée du doigt, une notification Sonner met son compte à rebours en pause
 * et ne le reprend jamais sur téléphone : celle-ci restait collée sur le tableau de bord après la
 * connexion. Un seul identifiant pour les quatre pages (connexion, inscription, oubli, Réglages) :
 * elles ne s'empilent plus, et le widget la retire lui-même dès que son jeton arrive.
 */
export const TOAST_CAPTCHA = "captcha-attente";

/** Combien de temps un envoi attend le jeton avant de dire que la vérification n'aboutit pas. */
export const ATTENTE_JETON_MS = 15_000;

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
  messages: { attente: string; indisponible: string; delai: string },
): Promise<string | null> {
  if (actuel) return actuel;
  if (!widget.current) return null;
  toast.loading(messages.attente, { id: TOAST_CAPTCHA });
  const { jeton, bloque } = await widget.current.attendreJeton(ATTENTE_JETON_MS);
  if (jeton) { toast.dismiss(TOAST_CAPTCHA); return jeton; }
  toast.error(bloque ? messages.indisponible : messages.delai, { id: TOAST_CAPTCHA, duration: 10000 });
  return null;
}

/** Un code d'erreur de Cloudflare au journal (une fois par code et par page) : sans lui, on ne voit rien. */
const codesNotes = new Set<string>();
function noterErreur(code: string) {
  if (codesNotes.has(code)) return;
  codesNotes.add(code);
  void fetch("/api/log-error", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source: "captcha", message: `Turnstile (navigateur) : erreur ${code}`, url: window.location.pathname }),
  }).catch(() => {});
}

/**
 * ⚠️ UNE ERREUR DU WIDGET N'EST PAS UN BLOCAGE (29/11/2026). Turnstile se relance SEUL après une
 * erreur (`retry: "auto"`, doc Cloudflare « Client-side errors ») : un réseau lent ou un contrôle
 * de Safari font passer par `error-callback`, puis le jeton arrive. Auparavant, la première erreur
 * faisait afficher « désactive ton bloqueur de publicité » à quelqu'un qui n'en a pas. Seul un
 * SCRIPT qui ne se charge pas vaut « bloqué » ; une erreur est notée au journal, et l'attente
 * continue.
 */
export const Turnstile = forwardRef<TurnstileRef, { onJeton: (jeton: string | null) => void; langue?: string }>(
  function Turnstile({ onJeton, langue }, ref) {
    const boite = useRef<HTMLDivElement>(null);
    const id = useRef<string | null>(null);
    const rappel = useRef(onJeton);
    rappel.current = onJeton;
    const jetonCourant = useRef<string | null>(null);
    const bloque = useRef(false);
    const enAttente = useRef(new Set<(r: ResultatJeton) => void>());

    const publier = useCallback((jeton: string | null) => {
      jetonCourant.current = jeton;
      rappel.current(jeton);
      if (jeton || bloque.current) {
        for (const ok of enAttente.current) ok({ jeton, bloque: bloque.current });
        enAttente.current.clear();
      }
    }, []);

    useImperativeHandle(ref, () => ({
      reinitialiser: () => {
        publier(null);
        if (id.current && window.turnstile) window.turnstile.reset(id.current);
      },
      attendreJeton: (delaiMs: number) => {
        if (jetonCourant.current || bloque.current) return Promise.resolve({ jeton: jetonCourant.current, bloque: bloque.current });
        return new Promise<ResultatJeton>((ok) => {
          const fin = (r: ResultatJeton) => { clearTimeout(minuterie); enAttente.current.delete(fin); ok(r); };
          const minuterie = setTimeout(() => fin({ jeton: null, bloque: bloque.current }), delaiMs);
          enAttente.current.add(fin);
        });
      },
    }), [publier]);

    useEffect(() => {
      if (!CLE_TURNSTILE || !boite.current) return;
      let annule = false;
      chargerScript().then((t) => {
        if (annule || !boite.current) return;
        id.current = t.render(boite.current, {
          sitekey: CLE_TURNSTILE,
          appearance: "interaction-only",
          language: langue ?? "auto",
          // Relance plus rapprochée que les 8 s par défaut : une attente de 15 s en laisse plusieurs.
          "retry-interval": 3000,
          // Le jeton est là : l'attente annoncée n'a plus lieu d'être, on retire son message.
          callback: (jeton: string) => { toast.dismiss(TOAST_CAPTCHA); publier(jeton); },
          "expired-callback": () => publier(null),
          "error-callback": (code: string) => { publier(null); noterErreur(String(code)); return true; },
        });
      }).catch(() => { bloque.current = true; publier(null); });
      return () => {
        annule = true;
        if (id.current && window.turnstile) window.turnstile.remove(id.current);
        id.current = null;
      };
    }, [langue, publier]);

    if (!CLE_TURNSTILE) return null;
    return <div ref={boite} className="flex justify-center empty:hidden" />;
  },
);
