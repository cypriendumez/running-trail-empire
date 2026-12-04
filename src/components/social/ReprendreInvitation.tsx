"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CLE_SUIVRE, cheminProfil, estUuid } from "@/lib/social/amisLiens";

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
    let id: string | null = null;
    try { id = localStorage.getItem(CLE_SUIVRE); localStorage.removeItem(CLE_SUIVRE); } catch { return; }
    if (estUuid(id) && id.toLowerCase() !== moi) router.push(cheminProfil(id.toLowerCase()));
  }, [moi, router]);
  return null;
}
