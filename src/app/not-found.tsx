import Link from "next/link";
import { getPublicLang } from "@/lib/i18n/serverLang";
import { INTROUVABLE_T } from "./notFoundI18n";

// « 404 » se lit dans toutes les langues : l'onglet n'a plus besoin d'être traduit.
export const metadata = { title: "404" };

// Langue : le cookie `pacevo_lang`, que le tableau de bord aligne sur le profil, sinon le navigateur.
export default async function NotFound() {
  const d = INTROUVABLE_T[await getPublicLang()] ?? INTROUVABLE_T.fr;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-6 text-center">
      <div className="text-6xl font-semibold tracking-tight text-emerald-600">404</div>
      <h1 className="mt-3 text-xl font-semibold text-zinc-900">{d.titre}</h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-zinc-500">
        {d.texte}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link href="/dashboard" className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700">
          {d.tableau}
        </Link>
        <Link href="/" className="rounded-xl border border-zinc-200 bg-white px-5 py-2.5 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50">
          {d.accueil}
        </Link>
      </div>
    </div>
  );
}
