export const dynamic = "force-dynamic";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { ChevronLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { aujourdhui, fuseauOuDefaut } from "@/lib/time/fuseau";
import { getAccountLang } from "@/lib/i18n/serverLang";
import { fill } from "@/lib/i18n/base";
import { fmtNombre } from "@/lib/i18n/nombres";
import { metadataTitre } from "@/lib/i18n/titresPages";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { hms } from "@/lib/trophies/compute";
import { anneeDemandee, bilanAnnee, bornesAnnee, type SeanceAnnee } from "@/lib/annee/bilanAnnee";
import { ANNEE_T } from "@/lib/annee/anneeI18n";

export const generateMetadata = metadataTitre("annee");

/**
 * « Ton année » (24/12/2026) : le récapitulatif annuel, calculé à la lecture sur les séances réelles.
 * Aucun total n'est stocké. Une lecture en panne se dit ; elle ne s'affiche jamais « 0 km ».
 */
export default async function AnneePage({ searchParams }: { searchParams: Promise<{ annee?: string | string[] }> }) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const lang = await getAccountLang(sb, user.id);
  const tx = ANNEE_T[lang] ?? ANNEE_T.fr;

  const jour = aujourdhui(fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "")));
  const annee = anneeDemandee((await searchParams).annee, jour);
  const { du, au } = bornesAnnee(annee);

  // Page par page : PostgREST tronque à 1000 lignes sans erreur.
  const seances: SeanceAnnee[] = [];
  let erreur: { code?: string; message: string } | null = null;
  for (let page = 0; ; page++) {
    const r = await sb.from("workouts").select("id, date, type, sport, distance_km, duration_seconds, elevation_gain_m")
      .eq("user_id", user.id).gte("date", du).lte("date", au)
      .order("date", { ascending: true }).order("id", { ascending: true })
      .range(page * 1000, page * 1000 + 999);
    if (r.error) { erreur = r.error; break; }
    seances.push(...((r.data ?? []) as SeanceAnnee[]));
    if ((r.data ?? []).length < 1000) break;
  }
  if (erreur) await journaliserEchecUneFois(null, { source: "annee", message: `workouts: ${causeStable(erreur)}`, userId: user.id, url: "/dashboard/annee" });

  // La commune de départ, lue À PART : la colonne `lieu` (migration 054) peut manquer, et PostgREST
  // rejetterait toute la lecture. Sans elle, la ligne « départ préféré » ne s'affiche pas.
  if (!erreur && seances.length) {
    const parId = new Map<string, string | null>();
    let panneLieu: { code?: string; message: string } | null = null;
    for (let page = 0; ; page++) {
      const r = await sb.from("workouts").select("id, lieu").eq("user_id", user.id).gte("date", du).lte("date", au).not("lieu", "is", null)
        .order("id", { ascending: true }).range(page * 1000, page * 1000 + 999);
      if (r.error) { panneLieu = r.error; break; }
      for (const l of (r.data ?? []) as { id: string; lieu: string | null }[]) parId.set(String(l.id), l.lieu);
      if ((r.data ?? []).length < 1000) break;
    }
    if (panneLieu) await journaliserEchecUneFois(null, { source: "annee", message: `lieu: ${causeStable(panneLieu)}`, userId: user.id, url: "/dashboard/annee" });
    else for (const s of seances) s.lieu = parId.get(String((s as { id?: string }).id)) ?? null;
  }

  const b = bilanAnnee(seances, annee, lang);
  const courante = Number(jour.slice(0, 4));
  const mois = new Date(Date.UTC(annee, b.moisFort?.mois ?? 0, 15)).toLocaleDateString(lang, { month: "long", timeZone: "UTC" });

  const chiffres: { valeur: string; legende: string }[] = [
    { valeur: fmtNombre(Math.round(b.km), lang, 0), legende: tx.km },
    { valeur: fmtNombre(b.sorties, lang, 0), legende: b.sorties > 1 ? tx.sorties : tx.sortie },
    ...(b.secondes != null ? [{ valeur: hms(b.secondes), legende: tx.heures }] : []),
    ...(b.denivele != null ? [{ valeur: fmtNombre(Math.round(b.denivele), lang, 0), legende: tx.denivele }] : []),
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-10">
      <div className="flex items-center justify-between gap-3">
        <Link href="/dashboard/profile" className="inline-flex h-11 items-center gap-1 text-sm font-medium text-zinc-600 hover:text-zinc-900">
          <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />{tx.retour}
        </Link>
        <div className="flex items-center gap-4 text-sm font-medium">
          {annee > 2000 && (
            <Link href={`/dashboard/annee?annee=${annee - 1}`} className="inline-flex h-11 items-center text-zinc-500 hover:text-zinc-900">{fill(tx.anneeAvant, { annee: annee - 1 })}</Link>
          )}
          {annee < courante && (
            <Link href={`/dashboard/annee?annee=${annee + 1}`} className="inline-flex h-11 items-center text-zinc-500 hover:text-zinc-900">{fill(tx.anneeApres, { annee: annee + 1 })}</Link>
          )}
        </div>
      </div>

      <section className="rounded-2xl bg-zinc-900 px-5 py-7 text-white sm:px-8 sm:py-9">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{fill(tx.titre, { annee })}</h1>
        {erreur ? (
          <p className="mt-3 text-sm text-zinc-300">{tx.panne}</p>
        ) : b.vide ? (
          <p className="mt-3 text-sm text-zinc-300">{fill(tx.vide, { annee })}</p>
        ) : (
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-6">
            {chiffres.map((c) => (
              <div key={c.legende} className="flex flex-col-reverse">
                <dt className="mt-1.5 text-sm text-zinc-400">{c.legende}</dt>
                <dd className="text-3xl font-semibold tabular-nums leading-none sm:text-4xl">{c.valeur}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {!erreur && !b.vide && (
        <>
          {b.chronos.length > 0 && (
            <section className="bento-card">
              <h2 className="text-sm font-semibold text-zinc-900">{tx.chronos}</h2>
              <ul className="mt-3 divide-y divide-zinc-100">
                {b.chronos.map((c) => (
                  <li key={c.id} className="flex items-baseline justify-between gap-4 py-2.5">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-zinc-900">{c.label}</div>
                      {c.detail && <div className="text-xs text-zinc-500">{c.detail}</div>}
                    </div>
                    <div className="flex-shrink-0 text-xl font-semibold tabular-nums text-zinc-900">{c.value}</div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="bento-card">
            <h2 className="text-sm font-semibold text-zinc-900">{tx.records}</h2>
            <ul className="mt-3 divide-y divide-zinc-100">
              {[...b.records, ...(b.meilleureSemaine ? [b.meilleureSemaine] : []), ...(b.serie ? [b.serie] : [])].map((r) => (
                <li key={r.id} className="flex items-baseline justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-zinc-900">{r.label}</div>
                    {r.detail && <div className="text-xs text-zinc-500">{r.detail}</div>}
                  </div>
                  <div className="flex-shrink-0 text-xl font-semibold tabular-nums text-zinc-900">{r.value}</div>
                </li>
              ))}
              {b.moisFort && (
                <li className="flex items-baseline justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-zinc-900">{tx.moisFort}</div>
                    <div className="truncate text-xs text-zinc-500 first-letter:uppercase">{mois}</div>
                  </div>
                  <div className="flex-shrink-0 text-xl font-semibold tabular-nums text-zinc-900">{fmtNombre(Math.round(b.moisFort.km), lang, 0)} km</div>
                </li>
              )}
              {b.depart && (
                <li className="flex items-baseline justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-zinc-900">{tx.depart}</div>
                    <div className="truncate text-xs text-zinc-500">{fill(tx.departDetail, { n: b.depart.sorties })}</div>
                  </div>
                  <div className="min-w-0 text-right text-base font-semibold text-zinc-900">{b.depart.nom}</div>
                </li>
              )}
            </ul>
          </section>

          <p className="px-1 text-xs leading-relaxed text-zinc-500">
            {tx.regle}{b.autresSeances > 1 ? ` ${fill(tx.autres, { n: b.autresSeances })}` : b.autresSeances === 1 ? ` ${tx.autre}` : ""}
          </p>
        </>
      )}
    </div>
  );
}
