export const dynamic = "force-dynamic";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireBilanSources } from "@/lib/races/bilanSources";

export const metadata = { title: "Sources de courses — Admin" };

/**
 * Bilan par source partenaire et par mois : vues des fiches, clics vers leur site.
 * L'accès est restreint à l'admin (et à l'appareil de confiance) par le layout /admin.
 */
export default async function AdminSourcesCoursesPage() {
  const bilan = await lireBilanSources(createAdminClient());
  return (
    <main className="mx-auto max-w-4xl px-5 py-8">
      <h1 className="text-2xl font-semibold text-zinc-900">Sources de courses : vues et clics</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Fiches des courses venues d’une source partenaire, robots déclarés et compte éditeur exclus.
        Aucune donnée personnelle : un compteur par jour, par source et par course.
      </p>
      {!bilan.ok ? (
        <p role="alert" className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          Bilan illisible ({bilan.erreur}). Si la table manque, la migration 055 n’a pas encore été exécutée.
        </p>
      ) : bilan.lignes.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-600">Aucune vue ni aucun clic enregistré pour l’instant.</p>
      ) : (
        <>
          {bilan.tronque && (
            <p role="alert" className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Lecture tronquée à {bilan.lues} lignes : les totaux ci-dessous sont incomplets.
            </p>
          )}
          <table className="mt-6 w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-zinc-500">
                <th className="py-2">Source</th><th>Mois</th>
                <th className="text-right">Vues</th><th className="text-right">Clics</th><th className="text-right">Courses</th>
              </tr>
            </thead>
            <tbody>
              {bilan.lignes.map((l) => (
                <tr key={`${l.source}-${l.mois}`} className="border-b border-zinc-100">
                  <td className="py-2 font-medium text-zinc-900">{l.nom}</td>
                  <td className="tabular-nums">{l.mois}</td>
                  <td className="text-right tabular-nums">{l.vues}</td>
                  <td className="text-right tabular-nums">{l.clics}</td>
                  <td className="text-right tabular-nums">{l.courses}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
