"use client";

import Link from "next/link";
import { Loader2 } from "lucide-react";
import { AUTH } from "@/components/auth/authI18n";
import { BoutonsOAuth } from "@/components/auth/BoutonsOAuth";
import { fournisseurDe, sansMotDePasse, type Methode } from "@/lib/auth/statut";
import { memoriserEmail } from "@/lib/auth/emailMemorise";
import { useAppliNative } from "@/lib/natif/useAppli";
import type { Lang } from "@/lib/i18n/translations";

/**
 * L'ENCADRÉ QUI DIT POURQUOI, ET QUOI FAIRE — sur la connexion, l'inscription et « mot de
 * passe oublié ».
 *
 * ⚠️ AVANT (constaté le 11/10/2026) : un toast fugace « E-mail ou mot de passe incorrect »
 * pour tout, et un « vérifiez votre email » qui n'arrivait jamais quand l'adresse avait déjà
 * un compte. Cyprien, dont le compte s'ouvre avec Google, n'a pas compris pourquoi rien ne
 * marchait. Chaque cas a maintenant sa phrase ET son geste : le bouton Google du compte,
 * « Se connecter », « Créer un compte », « Renvoyer l'e-mail ». L'encadré reste affiché
 * (role="alert") jusqu'à la prochaine saisie : on a le temps de le lire.
 *
 * ⚠️ DANS L'APPLI DES STORES (02/12/2026), le bouton Google n'existe pas (`BoutonsOAuth`) :
 * dire à un compte Google « il s'ouvre avec le bouton Continuer avec Google » l'enverrait
 * chercher un bouton absent. L'encadré y dit donc l'autre chemin, le seul : choisir un mot de
 * passe (`oauthAppli`, `choisirMdpAppli`).
 */
export type Situation =
  /** Inscription : l'adresse a déjà un compte. */
  | { cas: "compte_existant"; methodes: Methode[] }
  /** Connexion ou mot de passe oublié : aucun compte avec cette adresse. */
  | { cas: "aucun_compte" }
  /** Connexion : mot de passe tenté sur un compte qui s'ouvre avec Google/Apple. */
  | { cas: "via_oauth"; methodes: Methode[] }
  | { cas: "mauvais_mot_de_passe" }
  /** Compte créé par e-mail, lien de confirmation jamais cliqué. `motDePasseConnu: false` :
   *  la connexion a refusé le mot de passe — le renvoi neutralise alors celui de l'inscription. */
  | { cas: "a_confirmer"; motDePasseConnu?: boolean }
  | { cas: "message"; texte: string };

const NOMS = { google: "Google", apple: "Apple" } as const;

export function AideCompte({ situation, email, lang, id, onRenvoyer, renvoiEnCours = false, renvoiFait = false }: {
  situation: Situation;
  /** L'adresse saisie : elle suit la personne vers la page proposée. */
  email: string;
  lang: Lang;
  id?: string;
  onRenvoyer?: () => void;
  renvoiEnCours?: boolean;
  renvoiFait?: boolean;
}) {
  const D = AUTH[lang] ?? AUTH.fr;
  const A = D.aide;
  const f = "methodes" in situation ? fournisseurDe(situation.methodes) : null;
  const natif = useAppliNative();
  const remplir = (s: string) => s.replaceAll("{fournisseur}", f ? NOMS[f] : "").replaceAll("{bouton}", f ? D.login[f] : "");
  const suivre = () => memoriserEmail(email);
  const lien = "inline-block font-medium text-zinc-900 underline underline-offset-2 hover:text-emerald-800";
  const bouton = "inline-flex min-h-11 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 text-sm font-medium text-zinc-900 hover:bg-zinc-100 disabled:opacity-60";

  let corps: React.ReactNode;
  switch (situation.cas) {
    case "compte_existant": {
      const seulOauth = sansMotDePasse(situation.methodes);
      corps = (
        <>
          <p className="font-semibold">{A.existe}</p>
          <p>{natif
            ? (seulOauth ? remplir(A.oauthAppli) : A.existeMdp)
            : seulOauth ? remplir(A.existeOauth) : f ? remplir(A.existeMdpOauth) : A.existeMdp}</p>
          {f && <BoutonsOAuth lang={lang} seulement={[f]} />}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {!seulOauth && <Link href="/login" onClick={suivre} className={bouton}>{A.seConnecter}</Link>}
            <Link href="/forgot-password" onClick={suivre} className={lien}>{seulOauth ? (natif ? A.choisirMdpAppli : A.choisirMdp) : A.mdpOublie}</Link>
          </div>
        </>
      );
      break;
    }
    case "via_oauth":
      corps = (
        <>
          <p>{remplir(natif ? A.oauthAppli : A.viaOauth)}</p>
          {f && <BoutonsOAuth lang={lang} seulement={[f]} />}
          <Link href="/forgot-password" onClick={suivre} className={lien}>{natif ? A.choisirMdpAppli : A.choisirMdp}</Link>
        </>
      );
      break;
    case "aucun_compte":
      corps = (
        <>
          <p>{A.aucun}</p>
          <Link href="/signup" onClick={suivre} className={bouton}>{A.creer}</Link>
        </>
      );
      break;
    case "mauvais_mot_de_passe":
      corps = (
        <>
          <p>{A.mauvaisMdp}</p>
          <Link href="/forgot-password" onClick={suivre} className={lien}>{A.mdpOublie}</Link>
        </>
      );
      break;
    case "a_confirmer":
      // Une seule consigne à la fois : après le renvoi, elle REMPLACE la première (22/12/2026).
      corps = renvoiFait ? <p>{A.renvoye}</p> : (
        <>
          <p>{A.aConfirmer}</p>
          {onRenvoyer ? (
            <button type="button" onClick={onRenvoyer} disabled={renvoiEnCours} className={bouton}>
              {renvoiEnCours && <Loader2 className="w-4 h-4 animate-spin" />}
              {A.renvoyer}
            </button>
          ) : null}
        </>
      );
      break;
    default:
      corps = <p>{situation.texte}</p>;
  }

  return (
    <div id={id} role="alert" className="mt-3 space-y-3 rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm leading-relaxed text-zinc-800">
      {corps}
    </div>
  );
}
