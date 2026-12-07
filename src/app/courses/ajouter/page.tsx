import type { Metadata } from "next";
import { getPublicLang } from "@/lib/i18n/serverLang";
import { AJOUT, type LangAjout } from "@/components/races/ajoutCourseI18n";
import { FormulaireAjoutCourse } from "@/components/races/FormulaireAjoutCourse";
import { FormulaireHelloAsso } from "@/components/races/FormulaireHelloAsso";

/**
 * « AJOUTER MA COURSE » (30/11/2026) : la page publique où un organisateur déclare sa course.
 * Rien n'est publié à l'envoi : la proposition attend la validation de l'éditeur (/admin/courses-proposees).
 */
const textes = (lang: string) => AJOUT[lang as LangAjout] ?? AJOUT.fr;

export async function generateMetadata(): Promise<Metadata> {
  const t = textes(await getPublicLang());
  return {
    title: t.metaTitre,
    description: t.metaDescription,
    alternates: { canonical: "/courses/ajouter" },
  };
}

export default async function AjouterMaCoursePage() {
  const t = textes(await getPublicLang());
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 sm:py-14">
      <h1 className="text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl">{t.titre}</h1>
      <p className="mt-4 text-base leading-relaxed text-zinc-700">{t.intro}</p>
      <p className="mt-3 text-sm leading-relaxed text-zinc-500">{t.etapes}</p>
      <div className="mt-8">
        <FormulaireHelloAsso />
      </div>
      <div className="mt-6">
        <FormulaireAjoutCourse />
      </div>
    </main>
  );
}
