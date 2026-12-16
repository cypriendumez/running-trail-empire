"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CLE_SUIVRE, cheminProfil, lireIntention } from "@/lib/social/amisLiens";

/**
 * L'INVITATION REPRISE APRÈS L'INSCRIPTION (29/11/2026).
 *
 * Un ami scanne le QR code sans compte : la page publique /amis/<id> dépose l'intention
 * dans le stockage local (`RetenirIntention`). L'inscription passe ensuite par l'e-mail
 * de confirmation, l'accord santé et le questionnaire, qu'aucun paramètre d'adresse ne
 * traverse. Monté dans le tableau de bord, ce composant reprend l'intention à la
 * première page ouverte et mène au PROFIL de celui qui a invité. Une seule fois.
 */
export function ReprendreInvitation({ moi }: { moi: string }) {
  const router = useRouter();
  useEffect(() => {
    let brut: string | null = null;
    try { brut = localStorage.getItem(CLE_SUIVRE); localStorage.removeItem(CLE_SUIVRE); } catch { return; }
    // « <id> » ou « <id>.<jeton> » (lien d'un coureur masqué) : le jeton suit jusqu'au profil.
    const intention = lireIntention(brut);
    if (intention && intention.id !== moi) router.push(cheminProfil(intention.id, intention.jeton));
  }, [moi, router]);
  return null;
}
