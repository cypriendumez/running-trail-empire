export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { exigeAcces } from "@/lib/billing/guard";
import { generateContent } from "@/lib/ai/gemini";
import { refusSansAccordIA } from "@/lib/ai/accordIA";
import { textesIAEnPause } from "@/lib/ai/pauseIA";
import {
  planBorne, contraintesDe, validerAjustement, empreintePlan, CONSIGNE_AJUSTEMENT, TYPE_PROPOSITION, type Ajustement,
} from "@/lib/ai/ajustement";

/**
 * UN AJUSTEMENT PROPOSÉ, JAMAIS APPLIQUÉ.
 *
 * Le plan de sept jours reste déterministe — c'est lui qui fait foi. Cette route
 * demande à un modèle s'il voit UN déplacement qui vaudrait la peine, et le confronte
 * aux mêmes bornes que le plan avant de le montrer.
 *
 * ── CE QUI LA REND RENTABLE ─────────────────────────────────────────────────
 * ⚠️ À LA DEMANDE, JAMAIS AU FIL DE L'EAU. Le plan se replanifie toutes les dix minutes
 * (workflow GitHub Actions) : brancher un appel de modèle sur cette cadence coûterait,
 * par athlète, cent quarante appels par jour. La route n'est appelée que si l'athlète
 * ouvre son plan.
 *
 * ⚠️ MÉMORISÉE PAR EMPREINTE DU PLAN. Tant que ni les séances ni le budget qualité ne
 * bougent, la réponse est resservie sans rien dépenser. Ouvrir son calendrier cinq fois
 * dans la journée coûte un appel, pas cinq.
 *
 * ⚠️ SORTIE COURTE. La sortie coûte huit fois l'entrée : c'est `maxOutputTokens` qui
 * décide de la facture. Deux phrases suffisent, on en autorise 700 jetons — de quoi
 * absorber le raisonnement interne de Gemini 2.5 sans laisser la porte ouverte.
 *
 * Et le plafond par palier (`PLAFOND_JOUR`) s'applique via `exigeAcces` : le
 * plafond de dépense par athlète existe déjà, il n'est pas réinventé ici.
 *
 * ⚠️ RÉSERVÉE À PREMIUM (ET À L'ESSAI) DEPUIS LE 23/10/2026. L'avis sur la semaine
 * rejoint le coach avancé (`plan_ia`) : ce qui fait relire le PLAN par un modèle est
 * Premium ; l'analyse de chaque séance et le kiné restent dans les deux formules. C'est
 * l'exclusivité réelle qui manquait à la carte Premium — une fonction qui existe, verrouillée
 * ici, et non une ligne inventée pour remplir la carte.
 */

const TYPE_CACHE = TYPE_PROPOSITION;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // ── 0. LA FORMULE ─────────────────────────────────────────────────────────
  // Masquer le bouton ne suffirait pas, la route resterait appelable. Ce premier verrou
  // ne CONSOMME rien : il dit seulement si la formule couvre la fonction (402 sinon).
  // Textes IA en pause (lib/ai/pauseIA) : dit AVANT l'abonnement et le compteur du jour. Rien à débloquer, rien à décompter.
  const pause = textesIAEnPause() ? refusSansAccordIA(user.app_metadata) : null;
  if (pause) return pause;

  const refus = await exigeAcces(supabase, user.id, "plan_ia");
  if (refus) return refus.reponse;

  // Aucune donnée vers Gemini sans l'accord santé ET l'accord IA (lib/ai/accordIA, 06/12/2026).
  const sansAccord = refusSansAccordIA(user.app_metadata);
  if (sansAccord) return sansAccord;

  const recu = (await req.json().catch(() => ({}))) as { week?: unknown; qBudget?: unknown; raisons?: unknown; lang?: unknown };
  const { week, raisons, lang } = planBorne(recu);
  const qBudget = recu?.qBudget;
  if (!week.length || typeof qBudget !== "number") {
    return NextResponse.json({ ok: false, error: "Plan attendu" }, { status: 400 });
  }

  const admin = createAdminClient();
  const empreinte = empreintePlan(week, qBudget);

  // ── 1. Déjà répondu pour CE plan ? ─────────────────────────────────────────
  // La ligne la plus RÉCENTE, pas `maybeSingle` : deux lignes (un doublon d'avant) feraient
  // une erreur à chaque lecture, et le coureur n'aurait plus jamais d'avis (relecture du 08/11).
  const { data: memos, error: eCache } = await admin
    .from("notifications").select("id, data")
    .eq("user_id", user.id).eq("type", TYPE_CACHE)
    .order("created_at", { ascending: false }).limit(1);
  const memo = memos?.[0] ?? null;
  // ⚠️ CACHE ILLISIBLE ≠ PAS DE CACHE (audit du 08/11/2026). Le prendre pour une absence
  // payait un appel Gemini sur le plafond du jour, puis INSÉRAIT une seconde ligne : dès lors
  // `maybeSingle` échouait à chaque lecture, et chaque ouverture repayait le modèle.
  if (eCache) {
    await journaliserEchecUneFois(admin, { source: "ia-ajustement", userId: user.id, url: "/api/ai/ajustement", message: `Cache illisible, modèle non appelé : ${eCache.code ?? "?"} ${eCache.message}` });
    return NextResponse.json({ ok: false, error: "indisponible" }, { status: 503 });
  }
  const cache = memo?.data as { empreinte?: string; ajustement?: Ajustement } | null;
  if (cache?.empreinte === empreinte && cache.ajustement) {
    return NextResponse.json({ ok: true, ajustement: cache.ajustement, memorise: true });
  }

  // ── 2. Le plafond du jour, décompté SEULEMENT si le modèle est vraiment appelé ──
  // ⚠️ IL L'ÉTAIT AVANT LA MÉMOIRE : rouvrir son calendrier, qui ressert pourtant la
  // réponse mémorisée sans rien dépenser, retirait un échange au plafond quotidien. Une
  // réponse resservie ne coûte rien — elle ne se décompte plus.
  const plafond = await exigeAcces(supabase, user.id, "ia");
  if (plafond) return plafond.reponse;

  // ── 3. Demander ────────────────────────────────────────────────────────────
  const c = contraintesDe(week, qBudget, raisons);
  const contexte = [
    `Langue de la réponse : ${lang}`,
    `Budget qualité de la semaine : ${c.qBudget}`,
    c.raisons.length ? `Motifs d'allègement : ${c.raisons.join(" ; ")}` : "Aucun allègement en cours.",
    "Plan :",
    ...week.map((d) => `  ${d.date} — ${d.type} : ${d.title}`),
  ].join("\n");

  const res = await generateContent(
    [{ role: "user", parts: [{ text: `${CONSIGNE_AJUSTEMENT}\n\n${contexte}` }] }],
    {
      temperature: 0.3,
      maxOutputTokens: 700,
      // Sortie structurée (15/10/2026) : la réponse est un objet JSON de trois champs. Le mode
      // JSON de Gemini garantit sa syntaxe — plus de phrase autour, plus d'objet mal fermé que
      // l'extraction plus bas devait deviner. Les huit autres routes qui attendent du JSON le
      // demandaient déjà ; celle-ci était la seule à s'en remettre au hasard. `validerAjustement`
      // reste la vraie garde : un JSON valide n'est pas une proposition acceptable.
      responseMimeType: "application/json",
      // ⚠️ RAISONNEMENT DÉSACTIVÉ, et c'est ce qui rend cette route rentable. Gemini 2.5
      // « pense » avant d'écrire, et ces jetons de réflexion sont FACTURÉS comme de la
      // sortie — laquelle coûte huit fois l'entrée. Mesuré le 22/08/2026 sur le vrai
      // prompt : sans ce réglage, 700 jetons partaient en réflexion et la réponse était
      // COUPÉE en plein JSON (59 caractères) ; avec, la réponse est complète et tient en
      // 85 jetons. Même qualité, coût divisé par une dizaine.
      //
      // Ça marche ici parce que la tâche est fermée : un plan, des bornes, un objet JSON
      // de trois champs. Ne pas recopier ce réglage sur une route qui demande une
      // analyse ouverte — le raisonnement y sert à quelque chose.
      thinkingConfig: { thinkingBudget: 0 },
    },
  );
  if (!res.ok) return NextResponse.json({ ok: false, error: "Modèle indisponible" }, { status: 503 });

  let brut: unknown = null;
  try {
    const j = res.text.match(/\{[\s\S]*\}/);
    brut = j ? JSON.parse(j[0]) : null;
  } catch { brut = null; }

  // ── 4. VALIDER contre les mêmes bornes que le plan ─────────────────────────
  // ⚠️ C'est ici que l'ajout reste sûr. Une proposition qui rouvrirait l'intensité sur
  // un budget nul est REFUSÉE avant tout affichage : on ne rend pas par la fenêtre ce
  // que le plan déterministe ferme par la porte.
  const v = validerAjustement(brut, c);
  if (!v.ok) return NextResponse.json({ ok: false, error: "Proposition écartée", motif: v.motif }, { status: 422 });

  // ── 5. Mémoriser pour ce plan ──────────────────────────────────────────────
  const donnees = { empreinte, ajustement: v.ajustement, at: new Date().toISOString() };
  // Un cache qui ne s'écrit pas se paie en appels Gemini : la même question repartira
  // au modèle au prochain affichage.
  const { error: eMemo } = memo?.id
    ? await admin.from("notifications").update({ data: donnees }).eq("id", memo.id)
    : await admin.from("notifications").insert({ user_id: user.id, type: TYPE_CACHE, title: "ajustement", body: "", data: donnees });
  if (eMemo) await journaliserEchecUneFois(admin, { source: "ia-ajustement", userId: user.id, url: "/api/ai/ajustement", message: `Ajustement non mémorisé, il sera repayé : ${eMemo.code ?? "?"} ${eMemo.message}` });

  return NextResponse.json({ ok: true, ajustement: v.ajustement, memorise: false });
}
