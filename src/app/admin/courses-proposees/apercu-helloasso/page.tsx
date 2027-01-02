export const dynamic = "force-dynamic";
import { gardeAdmin } from "@/lib/admin/acces";
import { getPublicLang } from "@/lib/i18n/serverLang";
import { texteCourses } from "@/app/courses/coursesI18n";
import { dateEnClair } from "@/lib/races/publique";
import { jourFrance } from "@/lib/races/jourFrance";
import { BASES_HELLOASSO, lireEvenements, lignesHelloAsso } from "@/lib/races/helloasso";
import { InscriptionHelloAsso } from "@/components/races/InscriptionHelloAsso";

export const metadata = { title: "Aperçu HelloAsso (bac à sable) — Admin", robots: { index: false } };

/**
 * APERÇU HELLOASSO — la DÉMO demandée par HelloAsso avant la mise en service (30/11/2026).
 *
 * Lit EN DIRECT le bac à sable HelloAsso avec les clés de test (`HELLOASSO_SANDBOX_CLIENT_ID`,
 * `HELLOASSO_SANDBOX_CLIENT_SECRET`, `HELLOASSO_SANDBOX_ORG`, présentes seulement dans `.env.local` du
 * Mac de Cyprien), convertit avec les MÊMES fonctions que la publication réelle, et rend chaque course
 * comme sa fiche publique (même bloc HelloAsso, mêmes textes). N'ÉCRIT RIEN en base.
 * Accès : `gardeAdmin` (admin + appareil de confiance). Voir : `npm run dev`, puis
 * http://localhost:3000/admin/courses-proposees/apercu-helloasso
 */
export default async function ApercuHelloAssoPage() {
  // Un layout ne protège pas ses pages : Next les rend en parallèle. Chaque page vérifie elle-même, avant toute lecture.
  if (!(await gardeAdmin())) return null;
  const lang = await getPublicLang();
  const t = (k: string, p?: Record<string, string | number>) => texteCourses(lang, k, p);
  const clientId = process.env.HELLOASSO_SANDBOX_CLIENT_ID;
  const clientSecret = process.env.HELLOASSO_SANDBOX_CLIENT_SECRET;
  const org = process.env.HELLOASSO_SANDBOX_ORG;
  if (!clientId || !clientSecret || !org) {
    return <p role="alert" className="mx-auto max-w-3xl px-5 py-8 text-sm text-amber-800">Clés du bac à sable absentes (HELLOASSO_SANDBOX_*) : l&apos;aperçu ne tourne que sur le Mac de développement.</p>;
  }
  const maintenant = new Date().toISOString();
  let lignes: Record<string, unknown>[] = [];
  let erreur: string | null = null;
  try {
    const evs = await lireEvenements({ base: BASES_HELLOASSO.sandbox, clientId, clientSecret }, org, jourFrance());
    lignes = evs.evenements.flatMap((e) => lignesHelloAsso(e, org, maintenant));
  } catch (e) { erreur = e instanceof Error ? e.message : String(e); }

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
        Aperçu du bac à sable HelloAsso ({org}) : courses telles qu&apos;elles seraient publiées. Rien n&apos;est écrit en base.
      </p>
      {erreur ? <p role="alert" className="mt-4 text-sm text-red-800">Lecture impossible : {erreur}</p> : null}
      {!erreur && lignes.length === 0 ? <p className="mt-4 text-sm text-zinc-600">Aucune course publiable dans le bac à sable.</p> : null}
      {lignes.map((c) => (
        <article key={String(c.source_id)} className="mt-10 border-t border-zinc-200 pt-8">
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{String(c.name)}</h1>
          <p className="mt-2 text-lg text-zinc-600">{dateEnClair(String(c.date))} · {[c.city, c.department].filter(Boolean).join(", ")}</p>
          <dl className="mt-6 rounded-2xl border border-zinc-200 bg-white p-5 text-sm">
            <div className="flex justify-between py-1"><dt className="text-zinc-500">{t("f.distance")}</dt><dd className="font-medium text-zinc-900">{Math.round(Number(c.distance_km))} km</dd></div>
            <div className="flex justify-between py-1"><dt className="text-zinc-500">{t("f.orga")}</dt><dd className="font-medium text-zinc-900">{String(c.organization)}</dd></div>
          </dl>
          <InscriptionHelloAsso url={String(c.registration_url)} bouton={t("helloasso.bouton")} mention={t("helloasso.mention")} note={t("helloasso.note")} />
          <p className="mt-3 text-xs text-zinc-400">source_id : {String(c.source_id)} · type : {String(c.type)} · position : {c.latitude != null ? `${c.latitude}, ${c.longitude}` : "inconnue"} · dénivelé : inconnu</p>
        </article>
      ))}
    </main>
  );
}
