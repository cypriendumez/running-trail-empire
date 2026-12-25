import { CoursesAVenirProvider } from "@/components/auth/CoursesAVenir";
import { nombreCoursesAVenir } from "@/lib/races/catalogue";

/**
 * Le panneau de marque de la connexion annonçait « 5 langues » (Cyprien, 22/12/2026 : « c'est nul
 * un peu »). Il annonce désormais les courses à venir, COMPTÉES en base et non écrites en dur :
 * « 10 000+ courses » puis « 14 000 » avaient dérivé sans que personne ne le voie.
 */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  return <CoursesAVenirProvider nombre={await nombreCoursesAVenir()}>{children}</CoursesAVenirProvider>;
}
