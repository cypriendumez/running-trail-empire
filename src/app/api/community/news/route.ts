export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { QUERIES, estCat, type Cat } from "@/lib/news/rubriques";
import { filActualites, filAppliDate, FRAIS_ACTUALISATION_MS, actualitesDeLaTranche, sansTexte } from "@/lib/news/actualites";
import { estLangueFil } from "@/lib/news/langues";

export const runtime = "nodejs";

// Actualité running/trail agrégée depuis des FLUX RSS publics — voir `lib/news/actualites`.
// On n'affiche que titre + source + lien (clic → site source). Aucun article copié → légal.

export async function GET(req: Request) {
  const demande = new URL(req.url).searchParams.get("cat") ?? "all";
  // ⚠️ Avant, une rubrique inconnue retombait sur la requête générale : l'appelant
  // recevait 200 et de l'actualité quelconque, qu'il affichait sous le titre demandé.
  // Une faute de frappe passait inaperçue. On refuse désormais.
  if (!estCat(demande)) {
    return NextResponse.json({ error: `Rubrique inconnue : ${demande}`, rubriques: Object.keys(QUERIES) }, { status: 400 });
  }
  const cat: Cat = demande;
  // Le texte intégral du flux n'intéresse que la lettre du lundi, qui doit le résumer.
  const avecTexte = new URL(req.url).searchParams.get("avecTexte") === "1";
  try {
    // ⚠️ La lettre (`avecTexte=1`) ne passe qu'une fois par semaine : le fil « instantané,
    // rafraîchi en arrière-plan » lui servait la collecte du passage PRÉCÉDENT, ici comme
    // sur le CDN (voir `trancheDe`). Elle lit donc une collecte de sa tranche de trente
    // minutes, et sa réponse n'est jamais resservie périmée.
    if (avecTexte) {
      return NextResponse.json({ items: await actualitesDeLaTranche(cat), cat }, {
        headers: { "Cache-Control": "public, max-age=300, s-maxage=900" },
      });
    }
    // La langue du fil (6/12/2026) : chacun lit la presse de sa langue. Absente ou inconnue →
    // le français, ce que recevaient tous les appelants avant.
    const demandeLangue = new URL(req.url).searchParams.get("lang");
    const lang = estLangueFil(demandeLangue) ? demandeLangue : "fr";
    // L'appli des stores (`appli=1`) reçoit un fil sans Google Actualités. Le paramètre est dans
    // l'URL, pas lu dans l'agent utilisateur : le CDN range les réponses par URL.
    const appli = new URL(req.url).searchParams.get("appli") === "1";
    const items = appli
      ? sansTexte((await filAppliDate(cat, lang, Date.now(), undefined, undefined, FRAIS_ACTUALISATION_MS)).items)
      : sansTexte(await filActualites(cat, lang));
    return NextResponse.json({ items, cat, lang }, {
      // Le même fil pour tous ceux d'une langue (l'URL porte `lang`) : le CDN le garde 10 min, et ne le ressert périmé que 10 min
      // de plus pendant qu'il se rafraîchit. ⚠️ Il le resservait jusqu'à 24 h
      // (`stale-while-revalidate=86400`) : le dimanche du marathon de Valence, le premier
      // visiteur recevait le fil de la veille.
      headers: { "Cache-Control": "public, max-age=120, s-maxage=600, stale-while-revalidate=600" },
    });
  } catch {
    return NextResponse.json({ items: [], cat, erreur: "sources injoignables" }, { headers: { "Cache-Control": "no-store" } });
  }
}
