export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PerfTabs } from "@/components/segments/PerfTabs";
import { computeTrophies } from "@/lib/trophies/compute";
import { coursesDeLObjectif, jourLocal } from "@/lib/streak/compute";
import { cookies } from "next/headers";
import { fuseauOuDefaut } from "@/lib/time/fuseau";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { TrophyWall, type TexteVitrine } from "@/components/trophies/TrophyWall";
import { getAccountLang } from "@/lib/i18n/serverLang";
import { T, fill } from "@/lib/i18n/translations";
import { fmtNombre } from "@/lib/i18n/nombres";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const generateMetadata = metadataTitre("vitrine");

/**
 * Les trophées sont calculés À LA LECTURE, sur les séances réelles — aucune table,
 * donc aucune migration, et surtout aucun trophée qui survivrait à la correction ou
 * à la suppression de la séance qui l'avait mérité.
 *
 * Le bandeau de bilan suit la même règle : il ADDITIONNE les séances lues juste
 * au-dessus. Aucun total n'est stocké, donc aucun ne peut se désynchroniser de
 * l'historique — et une valeur manquante n'est jamais comptée comme un zéro.
 */
/** Le nom des paliers de trophée, par langue (17/12/2026 : « Or » s'affichait en anglais). */
const PALIERS = {
  fr: { bronze: "Bronze", argent: "Argent", or: "Or", platine: "Platine" },
  en: { bronze: "Bronze", argent: "Silver", or: "Gold", platine: "Platinum" },
  de: { bronze: "Bronze", argent: "Silber", or: "Gold", platine: "Platin" },
  es: { bronze: "Bronce", argent: "Plata", or: "Oro", platine: "Platino" },
  pt: { bronze: "Bronze", argent: "Prata", or: "Ouro", platine: "Platina" },
} as const;

export default async function TropheesPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const lang = await getAccountLang(sb, user.id);
  const d = T[lang];

  const { data: workouts, error: eSeances } = await sb.from("workouts")
    .select("date, title, type, sport, distance_km, duration_seconds, elevation_gain_m")
    .eq("user_id", user.id)
    .order("date", { ascending: false })
    .limit(2000);

  // Les courses connues (objectif et course précédente) : le type de séance ne dit jamais « course ».
  // En cas d'échec de lecture, le trophée se tait plutôt que d'inventer : il est journalisé.
  const { data: objectif, error: eObjectif } = await sb.from("notifications").select("data")
    .eq("user_id", user.id).eq("type", "race_objective")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (eSeances) await journaliserEchecUneFois(null, { source: "trophees", message: `workouts: ${causeStable(eSeances)}`, userId: user.id, url: "/dashboard/trophees" });
  if (eObjectif) await journaliserEchecUneFois(null, { source: "trophees", message: `race_objective: ${causeStable(eObjectif)}`, userId: user.id, url: "/dashboard/trophees" });
  type Objectif = Parameters<typeof coursesDeLObjectif>[0] & { race?: unknown; targetSeconds?: unknown; officielle?: unknown;
    precedente?: { race?: unknown; raceDate?: unknown; distanceKm?: unknown; targetSeconds?: unknown; officielle?: unknown } | null };
  const o = (objectif?.data ?? null) as Objectif;
  const courses = coursesDeLObjectif(o).map((c, i) => ({ ...c, officielle: i === 0 ? o?.officielle : o?.precedente?.officielle }));

  const seances = (workouts ?? []) as { distance_km: number | null; duration_seconds: number | null; elevation_gain_m: number | null }[];
  // Objectifs atteints : l'objectif en cours (une fois sa date passée) et celui qu'il a remplacé.
  const objectifs = [o, o?.precedente].filter((x) => x != null)
    .map((x) => ({ race: x!.race, date: x!.raceDate, distanceKm: x!.distanceKm, targetSeconds: x!.targetSeconds }));
  const trophies = computeTrophies(seances as never, courses, objectifs, jourLocal(new Date(), fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? ""))), lang);

  const somme = (lire: (s: (typeof seances)[number]) => number | null | undefined) =>
    seances.reduce((t, s) => { const v = lire(s); return t + (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0); }, 0);
  const bilan = [
    { label: d["vit.total"], valeur: `${fmtNombre(somme((s) => s.distance_km), lang, 0)} km` },
    { label: d["vit.sorties"], valeur: fmtNombre(seances.length, lang, 0) },
    { label: d["vit.deniv"], valeur: `${fmtNombre(somme((s) => s.elevation_gain_m), lang, 0)} m` },
    { label: d["vit.heures"], valeur: `${fmtNombre(Math.round(somme((s) => s.duration_seconds) / 3600), lang, 0)} h` },
  ];

  const textes: TexteVitrine = {
    vide: d["tro.empty"],
    videSub: d["feed.emptySub"],
    paliers: PALIERS[lang as keyof typeof PALIERS] ?? PALIERS.fr,
    sections: [
      { kinds: ["course"], titre: d["vit.secCourses"], sous: d["vit.secCoursesSub"] },
      { kinds: ["chrono"], titre: d["vit.secChronos"], sous: d["vit.secChronosSub"] },
      { kinds: ["record"], titre: d["vit.secRecords"], sous: d["vit.secRecordsSub"] },
      { kinds: ["palier", "serie", "volume"], titre: d["vit.secRegul"], sous: d["vit.secRegulSub"] },
    ],
  };

  return (
    <div className="mx-auto w-full max-w-5xl sm:px-4 sm:py-8">
      <PerfTabs />
      <header className="mb-4 sm:mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">{d["nav.trophies"]}</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {trophies.length > 0 ? fill(d["tro.sub"], { n: trophies.length }) : d["tro.empty"]}
        </p>
        {/* Une lecture en échec ne se déguise pas en « aucun trophée » (relecture du 07/12/2026). */}
        {(eSeances || eObjectif) && (
          <p role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {fill(d["dash.incomplet.seul"], { quoi: [eSeances ? d["dash.inc.seances"] : null, eObjectif ? d["dash.inc.objectif"] : null].filter(Boolean).join(", ") })}
          </p>
        )}
      </header>

      {/* BILAN — quatre chiffres, une seule ligne. La page n'était qu'une suite de
          grandes cartes blanches : il manquait un point d'entrée qui résume. */}
      {seances.length > 0 && (
        <dl className="mb-5 grid grid-cols-2 sm:mb-8 divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white sm:grid-cols-4 sm:divide-x">
          {bilan.map((b) => (
            <div key={b.label} className="px-3.5 py-2.5 sm:px-4 sm:py-3.5">
              <dt className="text-[11px] font-semibold text-zinc-500 first-letter:uppercase">{b.label}</dt>
              <dd className="mt-0.5 text-xl font-semibold tracking-tight text-zinc-900">{b.valeur}</dd>
            </div>
          ))}
        </dl>
      )}

      <TrophyWall trophies={trophies} textes={textes} />
    </div>
  );
}
