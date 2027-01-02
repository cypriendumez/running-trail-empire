"use client";
import { useT } from "@/lib/i18n/LanguageProvider";
import { PHOTOS_CONTROLE_I18N } from "@/lib/moderation/photosControleI18n";
import { EDITEUR } from "@/lib/brand/editeur";

type Statut = "attente" | "refusee";

/** L'étiquette posée sur une photo que son auteur est seul à voir. */
export function EtiquettePhoto({ statut }: { statut: Statut }) {
  const { lang } = useT();
  const L = PHOTOS_CONTROLE_I18N[lang] ?? PHOTOS_CONTROLE_I18N.fr;
  return (
    <span className={`pointer-events-none absolute bottom-1.5 left-1.5 rounded-md px-1.5 py-0.5 text-xs font-semibold text-white ${statut === "refusee" ? "bg-red-700" : "bg-zinc-900/80"}`}>
      {L[statut]}
    </span>
  );
}

/** La phrase qui l'explique, une fois sous les photos. Rien si toutes sont validées. */
export function AidePhotos({ statuts, className = "" }: { statuts: readonly (Statut | undefined)[]; className?: string }) {
  const { lang } = useT();
  const L = PHOTOS_CONTROLE_I18N[lang] ?? PHOTOS_CONTROLE_I18N.fr;
  const attente = statuts.includes("attente"), refusee = statuts.includes("refusee");
  if (!attente && !refusee) return null;
  return (
    <div className={`space-y-1 text-xs text-zinc-500 ${className}`}>
      {attente && <p>{L.aide}</p>}
      {refusee && <p>{L.refusAide} <a href={`mailto:${EDITEUR.email}`} className="font-medium underline">{EDITEUR.email}</a></p>}
    </div>
  );
}
