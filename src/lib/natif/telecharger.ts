/**
 * REMETTRE UN FICHIER À L'UTILISATEUR (export GPX, « mes données », CSV) — 02/12/2026.
 *
 * Dans un navigateur : le téléchargement habituel (un lien `download` vers un blob).
 *
 * Dans l'appli des stores, ce lien ne fait RIEN : la fenêtre web de Capacitor ne gère aucun
 * téléchargement (lu dans `WebViewDelegationHandler.swift`, 8.5.3 : la navigation vers
 * `blob:…` est annulée et confiée au système, qui ne sait pas l'ouvrir). Le site affichait
 * pourtant « GPX exporté ». L'appli passe donc par la feuille de partage d'iOS (« Enregistrer
 * dans Fichiers », AirDrop, l'appli de la montre…), et le dit quand elle n'a pas pu l'ouvrir.
 *
 * L'appelant affiche le message qui correspond à ce qui s'est VRAIMENT passé :
 *   · "telecharge" / "partage" : c'est fait ;
 *   · "annule" : la personne a refermé la feuille de partage, rien à annoncer ;
 *   · "impossible" : rien n'a été remis, à dire comme un échec.
 *
 * ⚠️ `navigator.share` exige un geste récent : l'appeler dans la foulée du clic (WebKit garde
 * le geste une dizaine de secondes à travers un `fetch`).
 */
import { estAppliNative } from "@/lib/natif/appli";

export type Remise = "telecharge" | "partage" | "annule" | "impossible";

export async function remettreFichier(blob: Blob, nom: string): Promise<Remise> {
  if (!estAppliNative()) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nom;
    a.click();
    URL.revokeObjectURL(url);
    return "telecharge";
  }
  // Partage de fichier absent de cette version d'iOS : l'appel lève, et c'est « impossible ».
  try {
    const fichier = new File([blob], nom, { type: blob.type });
    if (!navigator.canShare({ files: [fichier] })) return "impossible";
    await navigator.share({ files: [fichier] });
    return "partage";
  } catch (e) {
    return (e as { name?: string } | null)?.name === "AbortError" ? "annule" : "impossible";
  }
}
