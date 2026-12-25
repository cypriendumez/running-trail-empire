import type { SupabaseClient } from "@supabase/supabase-js";
import type { AthleteContext } from "@/lib/ai/coachContext";
import { systemeCoach } from "@/lib/ai/coachContext";
import { generateContent, budget } from "@/lib/ai/gemini";
import type { Lang } from "@/lib/i18n/base";
import { compterAppelDuJour } from "@/lib/billing/aiQuota";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import {
  joursARelire, empreinte, inviteRelecture, validerConseils, decisionRelecture, conseilsEncoreValables, APPELS_MAX_JOUR,
  type EtatRelecture, type JourPlan,
} from "@/lib/ai/relectureSemaine";

/** Au-delà, le plan part sans conseil : il ne doit JAMAIS attendre le modèle. */
export const DELAI_MAX_MS = 8000;

/**
 * Relecture Premium des séances clés (voir `relectureSemaine`). Renvoie l'état à mémoriser
 * dans `auto_coach_state.data.relecture`, conseils compris — ou `null` s'il n'y a rien à
 * relire. Ne lève JAMAIS : une panne du modèle donne un plan sans conseil, pas pas de plan.
 */
export async function relireSemaine(
  admin: SupabaseClient,
  o: { userId: string; ctx: AthleteContext; week: readonly JourPlan[]; from: string; lang: Lang },
): Promise<EtatRelecture | null> {
  try {
    // Un jour de malaise (covid long), la course du jour n'est pas relue : « COMMENT réussir CETTE séance » contredirait
    // le conseil de ne pas prendre le départ (@HeadCoach, 23/11/2026).
    const jour0 = o.week.reduce((min, d) => (d.date < min ? d.date : min), o.week[0]?.date ?? o.from);
    const jours = joursARelire(o.week, o.from).filter((d) => !(o.ctx.malaiseApresEffort && d.date === jour0));
    if (!jours.length) return null;
    const emp = empreinte(jours, o.lang);
    const { data: st, error } = await admin.from("notifications").select("data")
      .eq("user_id", o.userId).eq("type", "auto_coach_state").maybeSingle();
    if (error) console.error("[coach avancé] état illisible :", error.message);
    const prec = ((st?.data ?? null) as { relecture?: EtatRelecture } | null)?.relecture ?? null;
    const appelsDuJour = prec && prec.jour === o.from ? prec.appels : 0;

    const decision = decisionRelecture(prec, o.from, emp);
    const source = `${o.ctx.text}\n${jours.map((d) => `${d.title} ${d.detail} ${d.why}`).join("\n")}`;
    if (decision === "reutiliser") return prec ? { ...prec, conseils: conseilsEncoreValables(prec.conseils, source) } : prec;
    if (decision === "plafond") return { jour: o.from, empreinte: emp, appels: appelsDuJour, conseils: [] };

    // ⚠️ LE VRAI PLAFOND EST CELUI-CI (25/12/2026). `appels` vit dans `auto_coach_state`, que le changement
    // d'objectif efface, qu'un passage sans séance à relire perd et que le coureur peut supprimer : les trois
    // appels du jour repartaient de zéro. Il ne sert plus qu'à éviter un aller-retour inutile.
    const compte = await compterAppelDuJour(admin, `ia:relecture:${o.userId}`, APPELS_MAX_JOUR);
    if (compte.indisponible) {
      await journaliserEchecUneFois(admin, { source: "quota-ia", userId: o.userId, message: `Compteur de relecture indisponible, plan publié sans conseil : ${causeStable(compte.indisponible)}` });
      // Empreinte VIDE : la prochaine republication retentera.
      return { jour: o.from, empreinte: "", appels: appelsDuJour, conseils: [] };
    }
    // ⚠️ UN REFUS NE SE MÉMORISE PAS COMME UN JOUR ÉPUISÉ. Le compteur suit le jour UTC, `o.from` le jour du
    // coureur : refusé à 0 h 30 à Paris pour les appels de la veille, un abonné restait sans conseil jusqu'au
    // lendemain. Empreinte VIDE : la prochaine republication redemande au compteur.
    if (!compte.accorde) return { jour: o.from, empreinte: "", appels: appelsDuJour, conseils: [] };

    const appel = generateContent(
      [{ role: "user", parts: [{ text: inviteRelecture({ systeme: systemeCoach(o.ctx), contexte: o.ctx.text, jours, lang: o.lang, aujourdhui: o.from }) }] }],
      { temperature: 0.4, responseMimeType: "application/json", ...budget(256, 700) },
    );
    const delai = new Promise<null>((ok) => setTimeout(() => ok(null), DELAI_MAX_MS));
    const r = await Promise.race([appel, delai]);
    // Un échec compte comme un appel (il a coûté), mais l'empreinte reste VIDE : la
    // prochaine republication retentera, dans la limite du plafond du jour.
    if (!r || !r.ok) {
      console.error("[coach avancé] relecture sans réponse :", r ? r.status : "délai dépassé");
      return { jour: o.from, empreinte: "", appels: appelsDuJour + 1, conseils: [] };
    }
    if (r.usage) console.info("[coach avancé] jetons", JSON.stringify(r.usage));
    const motifs: string[] = [];
    const conseils = validerConseils(r.text, jours, o.lang, source, motifs);
    // Un conseil écarté l'est EN SILENCE pour l'athlète — pas pour nous : sans ce journal,
    // « aucun conseil » ne se distingue pas d'un modèle qui invente des chiffres.
    if (motifs.length) console.warn("[coach avancé] conseils écartés :", motifs.join(" · "));
    return { jour: o.from, empreinte: emp, appels: appelsDuJour + 1, conseils };
  } catch (e) {
    console.error("[coach avancé] relecture abandonnée :", e instanceof Error ? e.message : String(e));
    return null;
  }
}
