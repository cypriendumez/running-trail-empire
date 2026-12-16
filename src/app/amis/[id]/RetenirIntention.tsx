"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CLE_SUIVRE, intentionDe } from "@/lib/social/amisLiens";

/**
 * Dépose l'intention « suivre cet athlète » dans le stockage local du navigateur.
 * `ReprendreInvitation` (tableau de bord) la consomme à la première ouverture après connexion ou
 * inscription, et ouvre le PROFIL de l'athlète — y compris après l'e-mail de confirmation et le questionnaire, que le
 * paramètre `next` de /login ne traverserait pas.
 * Le jeton du lien (coureur masqué) voyage avec : sans lui, l'ami inscrit ne le retrouverait pas.
 * `suite` (connecté, compte pas encore prêt) : l'intention est écrite D'ABORD, puis on part vers
 * le profil, que le tableau de bord détournera vers l'accord santé ou le questionnaire.
 */
export function RetenirIntention({ id, jeton, suite }: { id: string; jeton?: string | null; suite?: string }) {
  const router = useRouter();
  useEffect(() => {
    try { localStorage.setItem(CLE_SUIVRE, intentionDe(id, jeton)); } catch { /* stockage indisponible : l'ami retrouvera l'athlète par la recherche */ }
    if (suite) router.replace(suite);
  }, [id, jeton, suite, router]);
  return null;
}
