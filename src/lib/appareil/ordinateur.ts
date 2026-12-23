"use client";

import { useEffect, useState } from "react";

/**
 * UN ORDINATEUR, C'EST UNE SOURIS (29/11/2026).
 *
 * Cyprien : « ça sert à rien de démarrer une course sur PC, on va pas courir avec notre PC ».
 * Sur ordinateur, l'onglet Enregistrer garde ce qui sert à la maison (séances du coach,
 * objectif, envoi à la montre) et perd la carte et « Démarrer ».
 *
 * ⚠️ LA SOURIS, PAS LA LARGEUR. Une tablette ou un téléphone tourné à l'horizontale ont un
 * écran large, mais on les emporte : ils gardent la carte. Un pointeur précis qui survole
 * (souris, pavé tactile) ne se trouve que sur un ordinateur.
 *
 * La même requête sert au CSS (`CACHE_SUR_ORDINATEUR`, appliqué dès le rendu serveur : la
 * carte n'apparaît pas une fraction de seconde) et au JavaScript (`useOrdinateur`, pour ne
 * pas charger la carte ni demander la position sur un ordinateur).
 */
export const REQUETE_ORDINATEUR = "(hover: hover) and (pointer: fine)";

/** Classe Tailwind qui masque un élément sur ordinateur (écrite en entier : Tailwind lit le source). */
export const CACHE_SUR_ORDINATEUR = "[@media(hover:hover)_and_(pointer:fine)]:hidden";

/** L'inverse : un texte qui n'existe QUE sur ordinateur, dès le rendu serveur (écrite en entier, elle aussi). */
export const SEUL_SUR_ORDINATEUR = "hidden [@media(hover:hover)_and_(pointer:fine)]:inline";

type FenetreMedia = { matchMedia?: (q: string) => { matches: boolean } } | undefined;

/** Vrai sur ordinateur, faux sinon, `null` tant qu'on ne peut pas le savoir (rendu serveur). */
export function estOrdinateur(fenetre: FenetreMedia): boolean | null {
  const mm = fenetre?.matchMedia?.(REQUETE_ORDINATEUR);
  return mm ? mm.matches : null;
}

/**
 * `null` au premier rendu (serveur, puis hydratation : jamais de différence entre les deux),
 * puis vrai ou faux. Suit le changement (souris branchée sur une tablette).
 */
export function useOrdinateur(): boolean | null {
  const [ordinateur, setOrdinateur] = useState<boolean | null>(null);
  useEffect(() => {
    const mm = window.matchMedia?.(REQUETE_ORDINATEUR);
    if (!mm) { setOrdinateur(false); return; }
    const lire = () => setOrdinateur(mm.matches);
    lire();
    mm.addEventListener?.("change", lire);
    return () => mm.removeEventListener?.("change", lire);
  }, []);
  return ordinateur;
}
