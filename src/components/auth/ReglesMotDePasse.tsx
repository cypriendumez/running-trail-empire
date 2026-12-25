"use client";

import { Check, X } from "lucide-react";
import { verifierRegles } from "@/lib/auth/reglesMotDePasse";
import type { AuthDict } from "@/components/auth/authI18n";

/**
 * Les règles sous un champ « nouveau mot de passe ».
 * Elles lisent les MÊMES règles que le serveur (`verifierRegles`) : ce que l'écran coche est
 * exactement ce que l'inscription, la réinitialisation et les réglages acceptent.
 *
 * ⚠️ UNE LIGNE AVANT LA FRAPPE, LA LISTE PENDANT (23/12/2026). Le bloc affichait d'emblée un
 * titre, trois règles à parenthèses et une note sur Have I Been Pwned : c'était le plus gros
 * pavé du formulaire d'inscription, avant la première lettre tapée. Champ vide : une consigne
 * qui suffit à passer (12 caractères, majuscule, minuscule, chiffre ou symbole). Dès qu'on
 * tape : la longueur et les sortes de caractères, cochées ; les autres règles n'apparaissent
 * que si elles sont enfreintes. La fuite n'est connue qu'à l'envoi : c'est le refus du serveur
 * qui la dit (`mdp.fuite`), et la politique de confidentialité nomme le service.
 */
export function ReglesMotDePasse({ mdp, email, L, id }: { mdp: string; email?: string | null; L: AuthDict["mdp"]; id?: string }) {
  const raisons = new Set(verifierRegles(mdp, email));
  if (mdp.length === 0) return <p id={id} className="mt-2 text-xs leading-relaxed text-zinc-600">{L.resume}</p>;
  const lignes: { ok: boolean; texte: string }[] = [
    { ok: !raisons.has("longueur"), texte: L.longueur },
    { ok: !raisons.has("familles"), texte: L.familles },
  ];
  if (raisons.has("contient_email") || raisons.has("contient_marque")) lignes.push({ ok: false, texte: L.perso });
  if (raisons.has("variete")) lignes.push({ ok: false, texte: L.variete });
  if (raisons.has("trop_long")) lignes.push({ ok: false, texte: L.tropLong });
  return (
    <ul id={id} className="mt-2 space-y-1 text-xs leading-relaxed text-zinc-600">
      {lignes.map((l) => (
        <li key={l.texte} className={`flex items-start gap-1.5 ${l.ok ? "text-emerald-700" : ""}`}>
          {l.ok ? <Check aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            : <X aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />}
          <span>{l.texte}</span>
        </li>
      ))}
    </ul>
  );
}

/** Le message à afficher pour un refus du serveur (inscription ou changement de mot de passe). */
export function messageRefusMotDePasse(erreur: unknown, L: AuthDict["mdp"]): string | null {
  switch (erreur) {
    case "mot_de_passe_faible": return L.faible;
    case "mot_de_passe_fuite": return L.fuite;
    case "actuel_requis": return L.actuelRequis;
    case "actuel_faux": return L.actuelFaux;
    case "identique": return L.identique;
    case "reauthentification": return L.reauth;
    case "trop_de_requetes": return L.trop;
    case "non_connecte": return L.sessionExpiree;
    default: return null;
  }
}
