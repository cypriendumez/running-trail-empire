"use client";
import { useEffect } from "react";
import { CLE_SUIVRE, intentionDe } from "@/lib/social/amisLiens";

/**
 * Dépose l'intention « suivre cet athlète » dans le stockage local du navigateur.
 * `ReprendreInvitation` (tableau de bord) la consomme à la première ouverture après connexion ou
 * inscription, et ouvre le PROFIL de l'athlète — y compris après l'e-mail de confirmation et le questionnaire, que le
 * paramètre `next` de /login ne traverserait pas.
 * Le jeton du lien (coureur masqué) voyage avec : sans lui, l'ami inscrit ne le retrouverait pas.
 */
export function RetenirIntention({ id, jeton }: { id: string; jeton?: string | null }) {
  useEffect(() => {
    try { localStorage.setItem(CLE_SUIVRE, intentionDe(id, jeton)); } catch { /* stockage indisponible : l'ami retrouvera l'athlète par la recherche */ }
  }, [id, jeton]);
  return null;
}
