"use client";
import { useId, useState } from "react";

/**
 * QUEL COMPTE INTERVALS.ICU EST RELIÉ, et quoi faire si ce n'est pas le bon (24/12/2026).
 *
 * L'écran d'autorisation d'intervals.icu ne demande qu'un clic quand le navigateur y est déjà
 * connecté : on se relie alors à un compte sans l'avoir choisi, et Pacevo ne le nommait jamais.
 * Le nom vient d'intervals.icu (`/api/intervals/credentials`) ; quand il manque, l'identifiant seul.
 * Un bouton et non `<details>` : le marqueur de Safari se dessine mal dans une ligne de texte.
 */
export function CompteRelie({ nom, id, textes, className = "" }: {
  nom: string | null; id: string;
  textes: { relie: string; pasMoi: string; pasMoiAide: string };
  className?: string;
}) {
  const [aide, setAide] = useState(false);
  const cid = useId();
  return (
    <div className={`break-words ${className}`}>
      <p>
        {textes.relie}{" "}
        {nom ? <><strong className="font-semibold">{nom}</strong> <span className="font-mono">({id})</span></> : <span className="font-mono font-semibold">{id}</span>}
        {/* Une espace, pas de « · » : en largeur téléphone le point restait seul en fin de ligne (vu le 24/12/2026). */}
        {" "}
        <button type="button" aria-expanded={aide} aria-controls={`${cid}-aide`} onClick={() => setAide((v) => !v)}
          className="rounded underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current">
          {textes.pasMoi}
        </button>
      </p>
      <p id={`${cid}-aide`} hidden={!aide} className="mt-1 max-w-prose">{textes.pasMoiAide}</p>
    </div>
  );
}
