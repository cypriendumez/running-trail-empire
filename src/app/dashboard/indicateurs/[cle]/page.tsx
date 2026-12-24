export const dynamic = "force-dynamic";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { langueDesTitres, TITRES_PAGES } from "@/lib/i18n/titresPages";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { normLang } from "@/lib/i18n/translations";
import { aujourdhui, fuseauOuDefaut } from "@/lib/time/fuseau";
import { estIndicateur } from "@/lib/indicateurs/types";
import { ficheIndicateur, titresIndicateurs } from "@/lib/indicateurs/fiches";
import { chargerDonnees } from "@/lib/indicateurs/donnees";
import { TEXTES } from "@/lib/indicateurs/textes";
import { FicheIndicateur } from "@/components/indicateurs/FicheIndicateur";
import { NoteReperesSensation } from "@/components/sante/NoteReperesSensation";

/**
 * /dashboard/indicateurs/[cle] — la page détaillée d'une carte du tableau de bord
 * (04/10/2026). Cyprien : « quand on clique sur ces modules, une page qui donne les valeurs
 * précises et qui explique pourquoi ». Neuf fiches : forme, vfc, vitesse, discipline,
 * objectif, charge, acwr, volume, zones.
 */
export async function generateMetadata({ params }: { params: Promise<{ cle: string }> }): Promise<Metadata> {
  const { cle } = await params;
  const lang = await langueDesTitres();
  return { title: estIndicateur(cle) ? titresIndicateurs(lang)[cle] : TITRES_PAGES.indicateur[lang] };
}

export default async function PageIndicateur({ params }: { params: Promise<{ cle: string }> }) {
  const { cle } = await params;
  if (!estIndicateur(cle)) notFound();
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: profil } = await sb.from("profiles").select("preferred_language, health_conditions").eq("id", user.id).maybeSingle();
  const lang = normLang(String(profil?.preferred_language ?? "fr"));
  // Le jour de l'ATHLÈTE, comme l'accueil : sinon la fiche et la carte comptent des semaines décalées d'un jour hors de France.
  const jour = aujourdhui(fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "")));
  const donnees = await chargerDonnees(sb, user.id, lang, jour);
  const fiche = ficheIndicateur(cle, donnees);
  return (
    <FicheIndicateur fiche={fiche} titres={titresIndicateurs(lang)} textes={TEXTES[lang].commun} lang={lang} pannes={donnees.pannes}
      // La fiche « Vitesse » liste des temps prédits et des allures : pour un coureur guidé à la sensation, des repères.
      // Sans VMA (fiche vide), aucun chiffre à qualifier : pas de note.
      note={cle === "vitesse" && !fiche.vide ? <NoteReperesSensation conditions={(profil as { health_conditions?: unknown } | null)?.health_conditions} lang={lang} /> : null} />
  );
}
