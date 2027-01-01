export const dynamic = "force-dynamic";
// La première visite lit jusqu'à cent traces complètes ; les suivantes, celle de la nouvelle course.
export const maxDuration = 30;
import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PerfTabs } from "@/components/segments/PerfTabs";
import { mesSegments } from "@/lib/segments/mesSegments";
import { SegmentList, type SegmentVue } from "@/components/segments/SegmentList";
import { getAccountLang } from "@/lib/i18n/serverLang";
import { T } from "@/lib/i18n/translations";
import type { Lang } from "@/lib/i18n/base";
import { metadataTitre } from "@/lib/i18n/titresPages";
import { aujourdhui, formatDateCivile, fuseauOuDefaut } from "@/lib/time/fuseau";

export const generateMetadata = metadataTitre("segments");

/**
 * Les segments ne sont pas dessinés à la main : ils sont DÉTECTÉS dans les courses du
 * coureur, à l'ouverture de cette page, et n'existent que s'il les a courus au moins trois
 * fois. Lui seul les voit (cf. lib/segments/mesSegments).
 */
export default async function SegmentsPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const lang = await getAccountLang(sb, user.id);
  const d = T[lang];

  const jour = aujourdhui(fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "")));

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8">
      <PerfTabs />
      <header className="mb-6">
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900">{d["seg.title"]}</h1>
        <p className="mt-1 text-sm text-zinc-500">{d["seg.sub"]}</p>
      </header>
      {/* Le titre s'affiche tout de suite ; la première visite, elle, lit jusqu'à cent traces. */}
      <Suspense fallback={<Attente />}>
        <Liste userId={user.id} jour={jour} lang={lang} />
      </Suspense>
    </div>
  );
}

function Attente() {
  return (
    <div className="animate-pulse space-y-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-wrap items-center gap-4 rounded-2xl border border-zinc-200 bg-white p-4">
          <div className="h-[120px] w-full rounded-xl bg-zinc-100 sm:w-[200px]" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-40 rounded bg-zinc-200" />
            <div className="h-3 w-56 rounded bg-zinc-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

async function Liste({ userId, jour, lang }: { userId: string; jour: string; lang: Lang }) {
  const d = T[lang];
  const r = await mesSegments(await createClient(), { userId, jour });

  const vues: SegmentVue[] = r.etat === "ok" ? r.segments.map((s) => ({
    id: s.id, numero: s.numero, commune: s.commune, distance_m: s.distance_m, montee_m: s.montee_m, polyline: s.polyline,
    sorties: s.passages.length,
    record: Math.min(...s.passages.map((p) => p.secondes)),
    dernier: s.passages[0].secondes,
    dernierJour: formatDateCivile(s.passages[0].date, lang, { day: "numeric", month: "short", ...(s.passages[0].date.slice(0, 4) !== jour.slice(0, 4) ? { year: "numeric" as const } : {}) }),
  })) : [];

  // Une panne n'est pas « aucun segment » : on dit laquelle des deux.
  return r.etat === "panne" ? (
    <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-12 text-center">
      <p className="font-semibold text-zinc-900">{d["seg.off.title"]}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500">{d["seg.off.sub"]}</p>
    </div>
  ) : <SegmentList segments={vues} />;
}
