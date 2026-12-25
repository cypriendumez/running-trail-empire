"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { fournisseursActifs, type Fournisseur } from "@/lib/auth/fournisseurs";
import { messageErreurConnexion } from "@/lib/auth/messageErreur";
import { AUTH } from "@/components/auth/authI18n";
import type { Lang } from "@/lib/i18n/translations";

/**
 * « CONTINUER AVEC GOOGLE / APPLE » — LES MÊMES BOUTONS SUR LA CONNEXION ET L'INSCRIPTION.
 *
 * ⚠️ Jusqu'au 11/10/2026, seule la page de connexion les avait : l'inscription n'offrait que
 * le formulaire, à rebours de toutes les applications (« S'inscrire avec Google »). Avec
 * OAuth, s'inscrire et se connecter sont le même geste : Supabase crée le compte s'il
 * n'existe pas, `/auth/callback` envoie un nouveau compte vers l'onboarding.
 *
 * Un bouton n'apparaît que si son fournisseur est DÉCLARÉ actif (`lib/auth/fournisseurs`) :
 * le 22/08/2026, deux boutons morts trônaient en haut de la connexion.
 *
 * `avant` : appelé au clic, avant de partir chez le fournisseur — l'inscription s'en sert
 * pour exiger la case d'accord (données de santé), comme pour le formulaire.
 *
 * ⚠️ PAS DANS L'APPLI DES STORES (02/12/2026). Google refuse de connecter depuis une fenêtre
 * web intégrée à une application (« disallowed_useragent ») : le bouton y menait à une page
 * d'erreur de Google, sans retour possible. Et une appli qui propose Google doit proposer un
 * service équivalent (règle 4.8 d'Apple). Les boutons et leur ligne « ou » portent donc
 * `data-hors-appli` (masqués par le layout racine) : dans l'appli, on entre par mot de passe,
 * et `AideCompte` dit à un compte Google comment en choisir un. À rouvrir le jour où la
 * connexion passera par un module natif.
 */
export function BoutonsOAuth({ lang, seulement, avant, separateur = false }: {
  lang: Lang;
  /** Restreint aux fournisseurs d'un compte précis (encadré « ce compte s'ouvre avec Google »). */
  seulement?: readonly Fournisseur[];
  /** Reçoit le fournisseur cliqué : l'inscription ouvre sa fenêtre d'accord pour CE bouton. */
  avant?: (fournisseur: Fournisseur) => boolean;
  /** Ajoute la ligne « ou » sous les boutons, avant le formulaire. */
  separateur?: boolean;
}) {
  const L = (AUTH[lang] ?? AUTH.fr).login;
  const [enCours, setEnCours] = useState<null | Fournisseur>(null);
  const actifs = fournisseursActifs(process.env.NEXT_PUBLIC_OAUTH).filter((f) => !seulement || seulement.includes(f));
  if (actifs.length === 0) return null;

  async function lancer(provider: Fournisseur) {
    if (avant && !avant(provider)) return;
    try {
      setEnCours(provider);
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      // Sans erreur, le navigateur part chez le fournisseur.
      if (error) {
        toast.error(
          error.message?.toLowerCase().includes("not enabled") || error.message?.toLowerCase().includes("provider")
            ? L.errProvider.replace("{provider}", provider === "google" ? "Google" : "Apple")
            : messageErreurConnexion(error.message, L)
        );
        setEnCours(null);
      }
    } catch {
      toast.error(L.errOAuth);
      setEnCours(null);
    }
  }

  return (
    <>
      <div data-hors-appli className="space-y-3">
        {actifs.includes("google") && (
          <button type="button" onClick={() => lancer("google")} disabled={enCours !== null}
            className="w-full btn-secondary justify-center gap-3 py-3 disabled:opacity-60">
            {enCours === "google" ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
            )}
            {L.google}
          </button>
        )}
        {actifs.includes("apple") && (
          <button type="button" onClick={() => lancer("apple")} disabled={enCours !== null}
            className="w-full btn-secondary justify-center gap-3 py-3 disabled:opacity-60">
            {enCours === "apple" ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/>
              </svg>
            )}
            {L.apple}
          </button>
        )}
      </div>
      {separateur && (
        <div data-hors-appli className="flex items-center gap-3 my-6">
          <div className="flex-1 h-px bg-zinc-200" />
          <span className="text-xs text-zinc-400">{L.or}</span>
          <div className="flex-1 h-px bg-zinc-200" />
        </div>
      )}
    </>
  );
}
