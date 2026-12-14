export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { GearHub } from "@/components/shop/GearHub";
import { CATALOGUE } from "@/lib/shop/catalogue";
import { construireProfil } from "@/lib/shop/profilAthlete";
import { effectiveVma } from "@/lib/running/fitness";
import { texteShop } from "@/components/shop/shopI18n";
import { offresParEan } from "@/lib/shop/offres";
import { langueDuCompte } from "@/lib/shop/langue";
import { vmaDesSeances } from "@/lib/dashboard/vmaAffichee";
import { fcMaxDeLAthlete } from "@/lib/coach/fcMaxServeur";
import { signalerLectures } from "@/lib/dashboard/lecturesServeur";
import { BandeauPanne } from "@/components/dashboard/BandeauPanne";
import { langueEcran } from "@/lib/i18n/serverLang";
import { lireSeancesVma } from "@/lib/dashboard/seancesVma";
import { metadataTitre } from "@/lib/i18n/titresPages";
import { COMPARATEUR_ACTIF } from "@/lib/shop/comparateurActif";

export const generateMetadata = metadataTitre("comparateur");

/**
 * LE COMPARATEUR D'ÉQUIPEMENT.
 *
 * ⚠️ CETTE PAGE A REMPLACÉ UN ÉCRAN D'ATTENTE, ET IL FAUT SAVOIR POURQUOI. La boutique
 * précédente affichait 1 167 références aux PRIX INVENTÉS attribuées à de vraies enseignes
 * (i-run, Alltricks, Décathlon…). Elle a été gelée sur un écran « bientôt disponible » —
 * la seule chose honnête à faire à ce moment-là.
 *
 * Ce qui change ici : la page n'affiche AUCUN prix marchand. Elle compare des
 * CARACTÉRISTIQUES relevées et sourcées, et les confronte à l'entraînement réel de
 * l'athlète. Le jour où un flux d'affiliation alimentera `product_offers`, les offres
 * apparaîtront sur les fiches — et elles seront vraies.
 */
export default async function ShopPage() {
  // ⚠️ COMPARATEUR DE PRIX ÉTEINT (14/12/2026, `lib/shop/comparateurActif`). Une redirection
  // plutôt qu'un 404 : un lien ancien (favori, cours, e-mail) mène au catalogue public, qui
  // présente les MÊMES modèles et leurs caractéristiques, sans aucun prix ni lien marchand.
  if (!COMPARATEUR_ACTIF) redirect("/chaussures");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [seancesRes, pairesRes, objRes, profilRes, baseRes, fcMaxVma, seancesVmaRes] = await Promise.all([
    supabase.from("workouts").select("date,type,distance_km,sport,elevation_gain_m,duration_seconds,avg_hr,max_hr,weather_temp_c")
      .eq("user_id", user.id).order("date", { ascending: false }).limit(200),
    supabase.from("shoes").select("brand,model,current_km,max_km,drop_mm,terrain")
      .eq("user_id", user.id).eq("is_active", true),
    supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("profiles").select("pace_curve,garmin_vo2max,preferred_language").eq("id", user.id).single(),
    supabase.from("performance_baselines").select("vma_kmh").eq("user_id", user.id)
      .order("tested_at", { ascending: false }).limit(1).maybeSingle(),
    // La FC max COMMUNE trie les efforts de la VMA (12/11/2026), comme partout.
    fcMaxDeLAthlete(supabase, user.id),
    // Les séances de LA VMA : la lecture unique (120 jours, 13/11/2026).
    lireSeancesVma(supabase, user.id),
  ]);

  // Une panne n'est pas « aucune donnée » : la VMA de la recommandation retomberait en silence (12/11/2026).
  const pannes = await signalerLectures("boutique", user.id, [["seances", seancesRes], ["seances", seancesVmaRes], ["repere", baseRes], ["profil", profilRes]]);
  const seances = seancesRes.data ?? [];
  const lang = langueDuCompte(profilRes.data?.preferred_language);
  const tx = (k: string, p?: Record<string, string | number>) => texteShop(lang, k, p);
  // La VMA passe par `effectiveVma` : c'est la SEULE définition de l'app, et elle nomme
  // sa source. Recalculer autrement ici ferait diverger la fiche du tableau de bord.
  const { vma } = effectiveVma({
    vmaStored: baseRes.data?.vma_kmh ?? null,
    paceCurveBest: (profilRes.data?.pace_curve as { best?: { m: number; sec: number }[] } | null)?.best ?? null,
    garminVo2: profilRes.data?.garmin_vo2max ?? null,
    // LA VMA « séances » (`vmaDesSeances`, 17/11/2026 : l'effort réel, sinon l'estimation), celle du coach : avant, 200 séances TOUS
    // sports sans aucun tri — la VMA de la recommandation pouvait venir d'une sortie vélo.
    fromRuns: vmaDesSeances((seancesVmaRes.data ?? []) as never, fcMaxVma)?.vma ?? null,
  });

  // ⚠️ UNE PANNE DE LECTURE N'EST PAS « AUCUNE OFFRE ». Si `product_offers` devient
  //    illisible, la page continue de rendre le comparateur — sans prix — au lieu de
  //    tomber en erreur : les caractéristiques restent utiles sans les tarifs.
  let offres: Awaited<ReturnType<typeof offresParEan>> = {};
  try { offres = await offresParEan(supabase); } catch { offres = {}; }

  const obj = (objRes.data?.data ?? null) as { distanceKm?: number; raceDate?: string } | null;
  const profil = construireProfil({ seances, paires: pairesRes.data ?? [], objectif: obj, vma });

  return (
    <div className="mx-auto w-full max-w-[1180px] sm:px-6 sm:py-6">
      {/* Une panne est DITE au coureur (12/11/2026) : la recommandation repose sur sa VMA. */}
      <BandeauPanne lectures={pannes} lang={await langueEcran(profilRes.data?.preferred_language)} />
      <header className="mb-6">
        <h1 className="text-[26px] font-semibold tracking-tight text-zinc-900 sm:text-[32px]">{tx("shop.titre")}</h1>
        <p className="mt-1.5 max-w-2xl text-[14px] leading-relaxed text-zinc-500">
          {tx("shop.sous_titre", { n: CATALOGUE.length })}
        </p>
      </header>
      <GearHub catalogue={CATALOGUE} profil={profil} offres={offres} />
    </div>
  );
}
