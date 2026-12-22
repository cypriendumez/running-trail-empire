export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getEffectiveVma } from "@/lib/ai/coachContext";
import { setRaceObjective, predictTargetSeconds } from "@/lib/coach/objective";
import { cookies } from "next/headers";
import { aujourdhui, FUSEAU_DEFAUT, fuseauOuDefaut } from "@/lib/time/fuseau";
import { jourBlocable, TYPE_JOUR_BLOQUE } from "@/lib/coach/joursBloques";
import { absencesDe, lireAbsence } from "@/lib/coach/absences";
import { exigeAcces } from "@/lib/billing/guard";
import { prioriteDe } from "@/lib/coach/saison";
import { objectifEnCours } from "@/lib/coach/prochaineCourse";
import { replanifierApresAction } from "@/lib/coach/replanifierApresAction";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";

/** Le jour du COUREUR (cookie du navigateur). Un cookie mal encodé (« % ») faisait répondre 500 : fuseau par défaut. */
async function jourDuCoureur(): Promise<string> {
  const brut = (await cookies()).get("pacevo_tz")?.value ?? "";
  let tz = brut;
  try { tz = decodeURIComponent(brut); } catch { /* illisible : `fuseauOuDefaut` tranche */ }
  return aujourdhui(fuseauOuDefaut(tz));
}

// POST /api/calendar-entry — le client ajoute une note ou une course planifiée à un jour.
//   {date, kind:"note", text}  OU  {date, kind:"race", name, location?, distanceKm?}
//   {date, kind:"bloque"} : aucune séance ce jour-là (lib/coach/joursBloques), et le plan est rebâti.
//   {date, kind:"absence", au, motif} : une période sans course (lib/coach/absences), formules payantes et essai.
//   « M'entraîner pour cette course » (kind:"race" + distance + date réelle) définit AUSSI
//   l'objectif de course (temps cible prédit depuis la VMA) → séances cohérentes.
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const b = (await req.json().catch(() => null) ?? {}) as { date?: string; kind?: string; text?: string; name?: string; location?: string; distanceKm?: number | string; priorite?: string; au?: string; motif?: string };
  if (!b.date || !b.kind) return NextResponse.json({ error: "date et kind requis" }, { status: 400 });
  const date = String(b.date).slice(0, 10);
  const admin = createAdminClient();

  if (b.kind === "bloque") {
    // Le jour du COUREUR (cookie du navigateur) : « aujourd'hui » reste bloquable loin de Paris.
    const auj = await jourDuCoureur();
    const jour = jourBlocable(b.date, auj);
    if ("code" in jour) return NextResponse.json({ error: "Ce jour ne peut pas être bloqué.", code: jour.code }, { status: 400 });
    const echec = async (quoi: string, e: Parameters<typeof causeStable>[0]) => {
      await journaliserEchec(admin, { source: "calendrier", userId: user.id, url: "/api/calendar-entry", message: `${quoi} : ${causeStable(e)}` });
      return NextResponse.json({ error: "Ajout impossible. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
    };
    // Déjà bloqué (double clic, second appareil) : la même ligne, pas un doublon qui survivrait au déblocage.
    const { data: deja, error: eDeja } = await admin.from("notifications").select("id")
      .eq("user_id", user.id).eq("type", TYPE_JOUR_BLOQUE).eq("data->>date", jour.date).is("data->>absence", null).limit(1);
    if (eDeja) return echec("Jours bloqués illisibles", eDeja);
    let id = (deja as { id: string }[] | null)?.[0]?.id;
    if (!id) {
      const { data: ligne, error: eBloque } = await admin.from("notifications").insert({
        user_id: user.id, type: TYPE_JOUR_BLOQUE, title: "jour bloqué", body: "", read: true, data: { date: jour.date },
      }).select("id").single();
      if (eBloque) return echec("Jour non bloqué", eBloque);
      id = (ligne as { id: string }).id;
    }
    const plan = await replanifierApresAction(admin, { userId: user.id, source: "calendrier", url: "/api/calendar-entry", apres: "un jour bloqué", notify: false });
    return NextResponse.json({ ok: true, id, replanifie: plan.processed });
  }

  if (b.kind === "absence") {
    // Le plan qui s'adapte est celui des formules payantes et de l'essai (capacité « plan »). Le gratuit bloque un jour.
    const refus = await exigeAcces(admin, user.id, "plan");
    if (refus) return refus.reponse;
    const auj = await jourDuCoureur();
    const a = lireAbsence({ du: b.date, au: b.au, motif: b.motif }, auj);
    if ("code" in a) return NextResponse.json({ error: "Ces dates ne conviennent pas.", code: a.code }, { status: 400 });
    const echec = async (quoi: string, e: Parameters<typeof causeStable>[0]) => {
      await journaliserEchec(admin, { source: "calendrier", userId: user.id, url: "/api/calendar-entry", message: `${quoi} : ${causeStable(e)}` });
      return NextResponse.json({ error: "Ajout impossible. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
    };
    const { data: deja, error: eDeja } = await admin.from("notifications").select("data")
      .eq("user_id", user.id).eq("type", TYPE_JOUR_BLOQUE).gte("data->>date", a.du).lte("data->>date", a.au).limit(800);
    if (eDeja) return echec("Absences illisibles", eDeja);
    if (absencesDe(deja as { data?: unknown }[] | null).length) return NextResponse.json({ error: "Tu as déjà une absence sur ces dates.", code: "absence_chevauche" }, { status: 409 });
    // Une ligne par jour, en UN SEUL insert : l'absence entière, ou rien.
    const absence = crypto.randomUUID();
    const { error: eAbsence } = await admin.from("notifications").insert(a.dates.map((date) => ({
      user_id: user.id, type: TYPE_JOUR_BLOQUE, title: "absence", body: "", read: true, data: { date, absence, du: a.du, au: a.au, motif: a.motif },
    })));
    if (eAbsence) return echec("Absence non enregistrée", eAbsence);
    const plan = await replanifierApresAction(admin, { userId: user.id, source: "calendrier", url: "/api/calendar-entry", apres: "une absence déclarée", notify: false });
    return NextResponse.json({ ok: true, absence: { id: absence, du: a.du, au: a.au, motif: a.motif }, replanifie: plan.processed });
  }

  let row;
  if (b.kind === "race") {
    if (typeof b.name !== "string" || !b.name.trim()) return NextResponse.json({ error: "Nom de course requis", code: "nom_requis" }, { status: 400 });
    const distanceKm = b.distanceKm != null && b.distanceKm !== "" ? Number(b.distanceKm) : null;
    row = {
      user_id: user.id, type: "planned_race", title: b.name.slice(0, 80),
      body: [b.location, distanceKm ? `${distanceKm} km` : ""].filter(Boolean).join(" · ").slice(0, 200),
      // Priorité dans la saison (lib/coach/saison) : A se prépare et s'affûte, B se court en
      // préparation, C remplace une séance. Sans réponse : C — noter une course ne doit rien bouleverser.
      data: { date, name: String(b.name).slice(0, 80), location: String(b.location ?? "").slice(0, 80), priorite: prioriteDe(b.priorite), distanceKm: distanceKm != null && isFinite(distanceKm) ? distanceKm : null, ts: new Date().toISOString() },
    };
  } else {
    if (typeof b.text !== "string" || !b.text.trim()) return NextResponse.json({ error: "Note vide", code: "note_vide" }, { status: 400 });
    row = {
      user_id: user.id, type: "client_note", title: "Note",
      body: b.text.slice(0, 200),
      data: { date, text: String(b.text).slice(0, 1000), ts: new Date().toISOString() },
    };
  }

  const { data, error } = await admin.from("notifications").insert(row).select("id").single();
  // ⚠️ JAMAIS `error.message` À L'ÉCRAN (16/12/2026) : le texte de Postgres (« duplicate key… »,
  // « permission denied… ») partait tel quel dans le toast. Le détail va dans error_logs.
  if (error) {
    await journaliserEchec(admin, { source: "calendrier", userId: user.id, url: "/api/calendar-entry", message: `Entrée du calendrier non ajoutée : ${causeStable(error)}` });
    return NextResponse.json({ error: "Ajout impossible. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
  }

  // « M'entraîner pour cette course » (priorité A) → l'objectif DÉCLARÉ, mais seulement s'il
  // n'y en a pas déjà un à venir. ⚠️ Avant la saison (05/11/2026), TOUTE course ajoutée avec
  // une distance remplaçait l'objectif : noter une course de préparation effaçait le
  // marathon. Les courses A suivantes restent dans la saison ; le coach vise la plus proche.
  // ⚠️ ET PLUS DE VMA INVENTÉE : sans VMA connue, le chrono visé était prédit avec 14 km/h et
  // servait d'allure spécifique au plan. Sans VMA, pas d'objectif déclaré : la course A
  // reste dans la saison, sans chrono, et le coach la vise quand même (lib/coach/saison).
  //
  // ⚠️ AU MIEUX, MAIS PLUS MUET (08/11/2026). La course est déjà ajoutée : un objectif raté
  // ne l'annule pas. Mais le `catch` vide avalait tout — `setRaceObjective` LÈVE quand la
  // lecture ou l'écriture de l'objectif échoue — et la route répondait `ok` : l'athlète
  // voyait « ton coach en tiendra compte » et le plan ne visait pas sa course, sans trace.
  // `objectifPose` : true = posé, null = rien à poser (objectif déjà à venir, pas de VMA,
  // course sans distance), false = ÉCHEC, journalisé et dit à l'écran.
  let objectifPose: boolean | null = null;
  if (b.kind === "race" && prioriteDe(b.priorite) === "A") {
    const distanceKm = b.distanceKm != null && b.distanceKm !== "" ? Number(b.distanceKm) : null;
    const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date) && !date.startsWith("2099") && date >= aujourdhui(FUSEAU_DEFAUT);
    if (distanceKm != null && isFinite(distanceKm) && distanceKm > 0 && dateOk) {
      const echec = async (cause: string) => {
        objectifPose = false;
        await journaliserEchec(admin, { source: "objectif", userId: user.id, url: "/api/calendar-entry", message: `Objectif de course non posé : ${cause}` });
      };
      try {
        // Une lecture en échec ne dit PAS « aucun objectif » : sans réponse, on ne touche à rien.
        const { data: objRow, error: eObjectif } = await admin.from("notifications").select("data")
          .eq("user_id", user.id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (eObjectif) await echec(`lecture ${eObjectif.code ?? "?"} ${eObjectif.message}`);
        const objectifAVenir = objectifEnCours((objRow as { data?: { raceDate?: unknown } } | null)?.data ?? null, aujourdhui(FUSEAU_DEFAUT));
        const vma = await getEffectiveVma(sb, user.id);
        if (!eObjectif && !objectifAVenir && vma != null) {
          await setRaceObjective(admin, user.id, { race: String(b.name).slice(0, 80), distanceKm, raceDate: date, targetSeconds: predictTargetSeconds(distanceKm, vma) });
          objectifPose = true;
        }
      } catch (e) {
        await echec(e instanceof Error ? e.message : String(e));
      }
    }
  }

  return NextResponse.json({ ok: true, id: data?.id, objectifPose });
}

// PATCH /api/calendar-entry  {id, priorite} — change la priorité d'une course du calendrier
// (lib/coach/saison) et régénère le plan : une course passée en B ou en C change la semaine.
export async function PATCH(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = (await req.json().catch(() => null) ?? {}) as { id?: string; priorite?: string };
  if (!b.id || !["A", "B", "C"].includes(String(b.priorite))) return NextResponse.json({ error: "id et priorité requis" }, { status: 400 });
  const admin = createAdminClient();
  // L'identifiant de l'athlète vient de la SESSION : on ne touche qu'à SES courses.
  const { data: ligne, error: eLecture } = await admin.from("notifications").select("id, data")
    .eq("id", b.id).eq("user_id", user.id).eq("type", "planned_race").maybeSingle();
  if (eLecture) {
    await journaliserEchec(admin, { source: "calendrier", userId: user.id, url: "/api/calendar-entry", message: `Course du calendrier illisible : ${causeStable(eLecture)}` });
    return NextResponse.json({ error: "Course illisible pour le moment. Réessaie dans un instant.", code: "lecture" }, { status: 500 });
  }
  if (!ligne) return NextResponse.json({ error: "Course introuvable" }, { status: 404 });
  const data = { ...((ligne as { data?: Record<string, unknown> }).data ?? {}), priorite: prioriteDe(b.priorite) };
  const { error } = await admin.from("notifications").update({ data }).eq("id", b.id).eq("user_id", user.id);
  if (error) {
    await journaliserEchec(admin, { source: "calendrier", userId: user.id, url: "/api/calendar-entry", message: `Priorité de course non enregistrée : ${causeStable(error)}` });
    return NextResponse.json({ error: "Priorité non enregistrée. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
  }
  await replanifierApresAction(admin, { userId: user.id, source: "calendrier", url: "/api/calendar-entry", apres: "un changement de priorité", notify: false });
  return NextResponse.json({ ok: true, priorite: data.priorite });
}

// DELETE /api/calendar-entry?id=... — supprime une note / course planifiée du client.
export async function DELETE(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id && !new URL(req.url).searchParams.get("absence")) return NextResponse.json({ error: "id requis" }, { status: 400 });
  const admin = createAdminClient();
  // Annuler une absence, ou rentrer plus tôt : les jours à venir (aujourd'hui compris) disparaissent d'un coup. Les jours
  // PASSÉS restent : ils expliquent l'arrêt, sans eux le coach accuserait la montre et couperait le volume. Ouvert à toutes les formules : on n'enferme pas un ancien abonné
  // dans des jours sans séance. Un jour bloqué à part, aux mêmes dates, le reste.
  const absence = new URL(req.url).searchParams.get("absence");
  if (absence) {
    const auj = await jourDuCoureur();
    const { data: lignes, error: eAnnule } = await admin.from("notifications").delete()
      .eq("user_id", user.id).eq("type", TYPE_JOUR_BLOQUE).eq("data->>absence", absence).gte("data->>date", auj).select("id");
    if (eAnnule) {
      await journaliserEchec(admin, { source: "calendrier", userId: user.id, url: "/api/calendar-entry", message: `Absence non annulée : ${causeStable(eAnnule)}` });
      return NextResponse.json({ error: "Suppression impossible. Réessaie dans un instant.", code: "suppression" }, { status: 500 });
    }
    // Déjà annulée (double clic, second appareil) : le résultat voulu est là, rien à rebâtir.
    if (!(lignes as unknown[] | null)?.length) return NextResponse.json({ ok: true });
    const plan = await replanifierApresAction(admin, { userId: user.id, source: "calendrier", url: "/api/calendar-entry", apres: "une absence annulée", notify: false });
    return NextResponse.json({ ok: true, replanifie: plan.processed });
  }
  // Débloquer un jour (par sa DATE : un double clic a pu créer deux lignes) et rebâtir le plan.
  const { data: bloque, error: eLigne } = await admin.from("notifications").select("data").eq("id", id).eq("user_id", user.id).eq("type", TYPE_JOUR_BLOQUE).maybeSingle();
  const jourLibere = String((bloque as { data?: { date?: unknown } } | null)?.data?.date ?? "");
  // Un jour d'une absence ne se retire pas seul : l'absence s'annule entière (`?absence=`). Répondre « ok » mentirait.
  if (jourLibere && (bloque as { data?: { absence?: unknown } }).data?.absence) return NextResponse.json({ error: "Ce jour fait partie d'une absence." }, { status: 400 });
  const { error: eDebloque } = eLigne || !jourLibere ? { error: eLigne }
    : await admin.from("notifications").delete().eq("user_id", user.id).eq("type", TYPE_JOUR_BLOQUE).eq("data->>date", jourLibere).is("data->>absence", null);
  if (eDebloque) {
    await journaliserEchec(admin, { source: "calendrier", userId: user.id, url: "/api/calendar-entry", message: `Jour non débloqué : ${causeStable(eDebloque)}` });
    return NextResponse.json({ error: "Suppression impossible. Réessaie dans un instant.", code: "suppression" }, { status: 500 });
  }
  if (jourLibere) {
    const plan = await replanifierApresAction(admin, { userId: user.id, source: "calendrier", url: "/api/calendar-entry", apres: "un jour débloqué", notify: false });
    return NextResponse.json({ ok: true, replanifie: plan.processed });
  }
  const { error } = await admin.from("notifications").delete().eq("id", id).eq("user_id", user.id).in("type", ["client_note", "planned_race"]);
  if (error) {
    await journaliserEchec(admin, { source: "calendrier", userId: user.id, url: "/api/calendar-entry", message: `Entrée du calendrier non supprimée : ${causeStable(error)}` });
    return NextResponse.json({ error: "Suppression impossible. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
