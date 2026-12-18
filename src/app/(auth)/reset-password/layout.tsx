import { metadataTitre } from "@/lib/i18n/titresPages";

/**
 * ⚠️ LE TITRE VIT ICI PARCE QUE LA PAGE EST UN COMPOSANT CLIENT. Next interdit
 * d'exporter `metadata` depuis un fichier « use client » : il doit être résolu sur le
 * serveur AVANT le rendu. Un `layout.tsx` voisin le porte donc, sans rien refactorer.
 *
 * ⚠️ ET CETTE ERREUR NE SE VOIT QU'AU BUILD : `tsc` passe, la suite de tests passe.
 * C'est ce qui distingue `npm run verify` de `npm run build`.
 */
// Titre dans la langue du visiteur (16/12/2026), comme ceux du tableau de bord.
export const generateMetadata = metadataTitre("nouveauMotDePasse", { horsMoteurs: true });

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
