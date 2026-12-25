export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { replanifierApresAction } from "@/lib/coach/replanifierApresAction";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";
import { lecturesSante, testVmaAEviterDe } from "@/lib/health/testVmaAEviter";
import { TYPE_TEST_VMA_DEMANDE, jourVouluValide } from "@/lib/coach/testVmaDemande";
import { aujourdhui, fuseauOuDefaut } from "@/lib/time/fuseau";
import { cookies } from "next/headers";

// ─────────────────────────────────────────────────────────────────────────────
//  PROGRAMMER (ou annuler) UN NOUVEAU TEST VMA — 20/12/2026, `lib/coach/testVmaDemande`.
//
//  POST : la demande est enregistrée (une ligne par compte), puis le plan est rebâti : le coach met le test à la
//  place de la séance VMA de la semaine. Refusée (409) quand le test est à éviter, avec la MÊME règle que le bandeau du
//  test et le Profil (`testVmaAEviterDe(…, { course: false })` : avis médical, antécédent, marche-course, reprise,
//  douleur, consignes du kiné, lecture en panne). Une course proche ne refuse pas la demande : elle n'interdit que le jour du test. DELETE : la demande est retirée, et le plan rebâti sans le test.
//  L'identifiant vient de la SESSION ; chaque écriture lit son `error`.
// ─────────────────────────────────────────────────────────────────────────────

async function utilisateur() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  return user;
}

export async function POST(req: Request) {
  const user = await utilisateur();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const admin = createAdminClient();
  // Le jour du COUREUR (cookie du navigateur), pas celui de Paris : la demande s'éteint sinon dès le premier passage
  // du coach chez un coureur loin de Paris, entre les deux minuits (relecture du 20/12/2026).
  const demandeLe = aujourdhui(fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "")));
  // Le jour choisi (facultatif, 21/12/2026) : de la date de la demande à la fin de sa durée de vie, sinon refusé.
  const corps = (await req.json().catch(() => ({}))) as { jour?: unknown };
  const jourDemande = corps?.jour == null || corps.jour === "" ? null : jourVouluValide(corps.jour, demandeLe);
  if (corps?.jour != null && corps.jour !== "" && !jourDemande) return NextResponse.json({ error: "jour_invalide" }, { status: 400 });

  // Dans le doute (lecture en panne), `testVmaAEviter` répond « à éviter » : pas d'effort maximal posé.
  // La course proche ne bloque pas la DEMANDE : le coach pose le test après sa fenêtre (`placerTestVma`).
  const aEviter = await lecturesSante(admin, user.id).then((l) => testVmaAEviterDe(...l, { course: false, jour: demandeLe })).catch(() => true);
  if (aEviter) return NextResponse.json({ error: "test_a_eviter" }, { status: 409 });

  // Une seule demande par compte : l'ancienne est retirée avant d'écrire la nouvelle.
  const { error: eRetrait } = await admin.from("notifications").delete().eq("user_id", user.id).eq("type", TYPE_TEST_VMA_DEMANDE);
  if (eRetrait) {
    await journaliserEchec(admin, { source: "vma", userId: user.id, url: "/api/vma/programmer", message: `Ancienne demande de test VMA non retirée : ${eRetrait.code ?? "?"} ${causeStable(eRetrait)}` });
    return NextResponse.json({ error: "Enregistrement impossible. Réessaie." }, { status: 500 });
  }
  const { error } = await admin.from("notifications").insert({
    user_id: user.id, type: TYPE_TEST_VMA_DEMANDE, title: "test vma demande", body: "", read: true,
    data: jourDemande ? { demandeLe, jourVoulu: jourDemande } : { demandeLe },
  });
  if (error) {
    await journaliserEchec(admin, { source: "vma", userId: user.id, url: "/api/vma/programmer", message: `Demande de test VMA non enregistrée : ${error.code ?? "?"} ${causeStable(error)}` });
    return NextResponse.json({ error: "Enregistrement impossible. Réessaie." }, { status: 500 });
  }
  await replanifierApresAction(admin, { userId: user.id, source: "vma", url: "/api/vma/programmer", apres: "une demande de test VMA", notify: false });
  return NextResponse.json({ ok: true, demandeLe });
}

export async function DELETE() {
  const user = await utilisateur();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const admin = createAdminClient();
  const { error } = await admin.from("notifications").delete().eq("user_id", user.id).eq("type", TYPE_TEST_VMA_DEMANDE);
  if (error) {
    await journaliserEchec(admin, { source: "vma", userId: user.id, url: "/api/vma/programmer", message: `Demande de test VMA non annulée : ${error.code ?? "?"} ${causeStable(error)}` });
    return NextResponse.json({ error: "Annulation impossible. Réessaie." }, { status: 500 });
  }
  await replanifierApresAction(admin, { userId: user.id, source: "vma", url: "/api/vma/programmer", apres: "une demande de test VMA annulée", notify: false });
  return NextResponse.json({ ok: true });
}
