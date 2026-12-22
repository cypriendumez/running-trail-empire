import { SiteFooter } from "@/components/layout/SiteFooter";

/** Mentions légales, confidentialité et CGU sur TOUTES ces pages publiques (22/12/2026) : elles n'en portaient aucune. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}<SiteFooter newsletter={false} /></>;
}
