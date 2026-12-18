import type { Metadata } from "next";
import { titrePage } from "@/lib/i18n/titresPages";

// Le titre vit ici parce que la page est un composant client (voir consentement/layout.tsx).
// Titre dans la langue du visiteur (16/12/2026), comme ceux du tableau de bord.
export async function generateMetadata(): Promise<Metadata> {
  return { title: await titrePage("retraitDeuxFacteurs"), robots: { index: false } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
