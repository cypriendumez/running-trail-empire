// Le traitement de la réponse à « C'était ta sortie longue ? », hors de la route pour se rejouer dans un test.
import type { SupabaseClient } from "@supabase/supabase-js";
import { replanifierApresAction } from "@/lib/coach/replanifierApresAction";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";
import { TYPE_LONGUE_AVANCEE, couruParJour, etatLongueAvancee, kmParJour, lireLongueAvancee, seancesDuPlan } from "@/lib/coach/longueAvancee";
import { isRun } from "@/lib/intervals/sport";
import { decaleJour } from "@/lib/streak/compute";

type Reponse = { status: number; corps: Record<string, unknown> };

export async function repondreLongue(admin: SupabaseClient, o: { userId: string; today: string; date: string; /** null : « Annuler ». */ longue: boolean | null }, deps = { replanifier: replanifierApresAction }): Promise<Reponse> {
  const { today } = o;
  const echec = async (quoi: string, e: { code?: string; message?: string }): Promise<Reponse> => {
    await journaliserEchec(admin, { source: "longue-avancee", userId: o.userId, url: "/api/coach/longue", message: `${quoi} : ${e.code ?? "?"} ${causeStable(e)}` });
    return { status: 500, corps: { error: "Enregistrement impossible. Réessaie dans un instant.", code: "enregistrement" } };
  };
  const depuis = decaleJour(today, -6);
  const [seances, prescrites, reponses] = await Promise.all([
    admin.from("workouts").select("date, sport, distance_km").eq("user_id", o.userId).gte("date", depuis),
    admin.from("notifications").select("data").eq("user_id", o.userId).eq("type", "coach_session").gte("data->>date", depuis).order("created_at", { ascending: false }).limit(200),
    admin.from("notifications").select("data").eq("user_id", o.userId).eq("type", TYPE_LONGUE_AVANCEE).order("created_at", { ascending: false }).limit(1),
  ]);
  const panne = seances.error ?? prescrites.error ?? reponses.error;
  if (panne) return echec("Question de la sortie longue illisible", panne);

  const etat = etatLongueAvancee({
    today, kmLe: kmParJour((seances.data ?? []) as Parameters<typeof kmParJour>[0], isRun), couruLe: couruParJour((seances.data ?? []) as Parameters<typeof couruParJour>[0], isRun),
    prescriptions: seancesDuPlan(prescrites.data),
    reponse: lireLongueAvancee(((reponses.data ?? []) as { data?: unknown }[])[0]?.data),
  });
  // « Annuler » ne vaut que pour une réponse enregistrée ; la même réponse répétée (double clic) passe, la réponse contraire non.
  const refusee = etat?.etat === "question" ? null : etat?.etat === "gardee";
  if (!etat || etat.date !== o.date || o.longue === refusee) return { status: 409, corps: { error: "question_passee" } };

  if (etat.etat === "gardee") {
    // « Non » annulé : la réponse s'efface et la question revient. Le « non » n'avait rien changé au plan, il n'est pas rebâti.
    if (o.longue === null) {
      const { error } = await admin.from("notifications").delete().eq("user_id", o.userId).eq("type", TYPE_LONGUE_AVANCEE);
      if (error) return echec("Annulation du « non » sur la sortie longue non enregistrée", error);
    }
    return { status: 200, corps: { ok: true } };
  }

  if (o.longue === null) {
    // « Annuler » garde une trace, en UNE écriture : le jour prévu déjà entamé (une marche), le coach doit savoir qu'il rend la sortie
    // longue, même si la replanification d'ici échoue (28/12/2026). En panne, le « oui » reste, et l'écran le montre toujours.
    const { error } = await admin.from("notifications").update({ data: { date: etat.date, longue: false, prevueLe: etat.prevueLe, annulee: true } })
      .eq("user_id", o.userId).eq("type", TYPE_LONGUE_AVANCEE);
    if (error) return echec("Annulation de la sortie longue non enregistrée", error);
  }
  if (etat.etat === "question") {
    // Une seule ligne par compte.
    const { error: eRetrait } = await admin.from("notifications").delete().eq("user_id", o.userId).eq("type", TYPE_LONGUE_AVANCEE);
    if (eRetrait) return echec("Ancienne réponse sur la sortie longue non retirée", eRetrait);
    const { error } = await admin.from("notifications").insert({
      user_id: o.userId, type: TYPE_LONGUE_AVANCEE, title: "sortie longue avancée", body: "", read: true,
      data: { date: etat.date, longue: o.longue, prevueLe: etat.prevueLe },
    });
    if (error) return echec("Réponse sur la sortie longue non enregistrée", error);
  }
  if (o.longue === false) return { status: 200, corps: { ok: true } };
  const plan = await deps.replanifier(admin, { userId: o.userId, source: "longue-avancee", url: "/api/coach/longue", apres: o.longue ? "une sortie longue avancée" : "une sortie longue avancée annulée", notify: false });
  return { status: 200, corps: { ok: true, replanifie: plan.processed } };
}
