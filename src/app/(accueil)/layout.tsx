import { CoursesAVenirProvider } from "@/components/auth/CoursesAVenir";
import { nombreCoursesAVenir } from "@/lib/races/catalogue";

/**
 * Le bandeau de l'accueil annonce les courses à venir à la place des « 300+ fiches chaussures »
 * (Cyprien, 25/12/2026). Le nombre est COMPTÉ en base (cache d'un jour), comme à la connexion.
 * La page est un composant client : ce cadre serveur lit le compte pour elle. Le groupe
 * `(accueil)` ne change pas l'adresse, et évite de compter sur toutes les autres pages.
 */
export default async function AccueilLayout({ children }: { children: React.ReactNode }) {
  return <CoursesAVenirProvider nombre={await nombreCoursesAVenir()}>{children}</CoursesAVenirProvider>;
}
