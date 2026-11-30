export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estAdmin, appareilRefuse } from "@/lib/admin/acces";
import { TYPE_PROPOSITION, litProposition, lignesCourse, type Proposition } from "@/lib/races/proposition";

/**
 * COURSES PROPOSÉES PAR LES ORGANISATEURS — la validation de Cyprien (30/11/2026).
 *
 * GET  → toutes les propositions, les plus récentes d'abord.
 * POST → `{ id, decision: "publier" | "refuser", motif? }`.
 *        « publier » crée une ligne de `races` par distance (`lignesCourse`), puis marque la proposition
 *        « publiee » ; « refuser » la marque « refusee ». Une proposition déjà tranchée ne bouge plus.
 *
 * ⚠️ C'EST LE SEUL CHEMIN QUI ÉCRIT UNE COURSE PROPOSÉE DANS LE CATALOGUE, et il exige l'admin ET un
 * appareil de confiance (le layout /admin protège les pages, pas les routes d'API).
 */
/** Le centre de la commune (API Géo, Licence Ouverte) ; `null` si elle ne répond pas : on ne devine pas. */
async function centreCommune(p: Proposition): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const u = `https://geo.api.gouv.fr/communes?codePostal=${encodeURIComponent(p.codePostal)}&fields=nom,centre&format=json`;
    const r = await fetch(u, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const communes = (await r.json()) as { nom: string; centre?: { coordinates?: [number, number] } }[];
    const norme = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const c = communes.find((x) => norme(x.nom) === norme(p.ville)) ?? (communes.length === 1 ? communes[0] : null);
    const co = c?.centre?.coordinates;
    return co ? { latitude: co[1], longitude: co[0] } : null;
  } catch { return null; }
}

export async function GET() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { data, error } = await createAdminClient()
    .from("notifications").select("id, data, created_at")
    .eq("type", TYPE_PROPOSITION).order("created_at", { ascending: false });
  // Une panne n'est pas « aucune proposition » : une course attendrait sans que personne le sache.
  if (error) return NextResponse.json({ ok: false, error: "Propositions momentanément illisibles, réessaie." }, { status: 503 });
  const propositions = (data ?? []).map((r) => ({ id: String(r.id), p: litProposition(r.data) })).filter((x) => x.p);
  return NextResponse.json({ ok: true, propositions });
}

export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user || !estAdmin(user?.email) || await appareilRefuse(user.id)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const corps = (await req.json().catch(() => ({}))) as { id?: unknown; decision?: unknown; motif?: unknown };
  const id = typeof corps.id === "string" ? corps.id : "";
  const decision = corps.decision === "publier" || corps.decision === "refuser" ? corps.decision : null;
  if (!id || !decision) return NextResponse.json({ ok: false, error: "id et decision (publier ou refuser) attendus" }, { status: 400 });

  const admin = createAdminClient();
  const { data: ligne, error: eLigne } = await admin
    .from("notifications").select("data").eq("id", id).eq("type", TYPE_PROPOSITION).maybeSingle();
  if (eLigne) return NextResponse.json({ ok: false, error: "Proposition momentanément illisible, réessaie." }, { status: 503 });
  const p = litProposition(ligne?.data ?? null);
  if (!p) return NextResponse.json({ ok: false, error: "Proposition introuvable" }, { status: 404 });
  if (p.statut !== "en_attente") return NextResponse.json({ ok: false, error: `Déjà ${p.statut === "publiee" ? "publiée" : "refusée"}` }, { status: 409 });

  const maintenant = new Date().toISOString();
  const motif = typeof corps.motif === "string" ? corps.motif.trim().slice(0, 300) || null : null;

  if (decision === "refuser") {
    const { error } = await admin.from("notifications")
      .update({ data: { ...p, statut: "refusee", decision: { le: maintenant, motif } } }).eq("id", id);
    if (error) {
      await journaliserEchec(admin, { source: "course_proposee", userId: user.id, url: "/api/admin/courses-proposees", message: `Refus non enregistré : ${error.message}` });
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, statut: "refusee" });
  }

  const centre = await centreCommune(p);
  const lignes = lignesCourse(p, id, maintenant, centre);
  if (!lignes.length) return NextResponse.json({ ok: false, error: "Code postal inconnu : course non publiable" }, { status: 400 });

  // Publier deux fois ne double rien : les `source_id` déjà présents sont écartés.
  const ids = lignes.map((l) => String(l.source_id));
  const { data: deja, error: eDeja } = await admin.from("races").select("source_id").in("source_id", ids);
  if (eDeja) return NextResponse.json({ ok: false, error: "Catalogue momentanément illisible, rien publié." }, { status: 503 });
  const presents = new Set((deja ?? []).map((r) => String(r.source_id)));
  const nouvelles = lignes.filter((l) => !presents.has(String(l.source_id)));
  if (nouvelles.length) {
    const { error: eIns } = await admin.from("races").insert(nouvelles);
    if (eIns) {
      await journaliserEchec(admin, { source: "course_proposee", userId: user.id, url: "/api/admin/courses-proposees", message: `Course non publiée : ${eIns.message}`, meta: { course: p.nom } });
      return NextResponse.json({ ok: false, error: `Course non publiée : ${eIns.message}` }, { status: 500 });
    }
    // Le catalogue public est en cache une heure (`unstable_cache`, étiquette « catalogue ») : sans
    // cette invalidation, la course publiée n'apparaissait dans /courses qu'au bout d'une heure.
    revalidateTag("catalogue", "max");
  }

  const { error } = await admin.from("notifications")
    .update({ data: { ...p, statut: "publiee", decision: { le: maintenant, motif, courses: lignes.length } } }).eq("id", id);
  if (error) {
    await journaliserEchec(admin, { source: "course_proposee", userId: user.id, url: "/api/admin/courses-proposees", message: `Courses publiées, proposition non marquée : ${error.message}` });
    return NextResponse.json({ ok: false, error: `Courses publiées, mais la proposition n'a pas pu être marquée : ${error.message}` }, { status: 500 });
  }
  return NextResponse.json({ ok: true, statut: "publiee", courses: lignes.length, positionTrouvee: Boolean(centre) });
}
