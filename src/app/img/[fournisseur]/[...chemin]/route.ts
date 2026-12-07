/**
 * GET /img/<unsplash|pexels>/<chemin>?<recadrage> — l'image d'illustration servie par Pacevo.
 * Le navigateur du coureur ne contacte plus Unsplash ni Pexels : voir `src/lib/images/relais.ts`.
 * Public (pages publiques et application), sans cookie lu : rien du coureur n'en sort.
 */
import { relaierImage } from "@/lib/images/relais";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";

export async function GET(req: Request, ctx: { params: Promise<{ fournisseur: string; chemin: string[] }> }) {
  const { fournisseur, chemin } = await ctx.params;
  const r = await relaierImage(fournisseur, chemin.join("/"), new URL(req.url).searchParams);
  if (r.echec) {
    // Une panne ou un refus du service se voit dans /admin (une ligne par jour et par message) ;
    // l'adresse demandée n'y entre pas (elle ne dit rien du coureur, mais le message reste stable).
    await journaliserEchecUneFois(null, { source: "images", url: `/img/${fournisseur}`, message: `Image non servie — ${r.echec}` });
  }
  if (r.statut !== 200 || !r.corps || !r.type) {
    return new Response(null, { status: r.statut, headers: { "Cache-Control": r.cache } });
  }
  return new Response(r.corps, {
    status: 200,
    headers: { "Content-Type": r.type, "Cache-Control": r.cache, "X-Content-Type-Options": "nosniff" },
  });
}
