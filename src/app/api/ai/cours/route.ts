export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { exigeAcces } from "@/lib/billing/guard";
import { generateContent, budget } from "@/lib/ai/gemini";
import { refusSansAccordIA } from "@/lib/ai/accordIA";
import { textesIAEnPause } from "@/lib/ai/pauseIA";
import { oneSessionPerSlot, slotKey } from "@/lib/coach/sessions";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { prochaineCourse } from "@/lib/coach/prochaineCourse";
import { courseDatee, echeance, enteteTemps } from "@/lib/ai/reperesTemps";
import { COLONNES_VFC, precisionMetrique, serieVfc } from "@/lib/health/vfc";
import { TYPE_APTITUDE, lireAptitude, avisAttenduAvecProfil } from "@/lib/health/aptitude";
import { APTITUDE_CHAT, SANTE_ILLISIBLE_CHAT } from "@/lib/health/aptitudeI18n";
import { santeIllisibleDe } from "@/lib/health/testVmaAEviter";
import { TYPE_CONSIGNES, consignesEnVigueur } from "@/lib/health/consignesKine";
import { cadrePourChat } from "@/lib/coach/cadreSante";
import { cookies } from "next/headers";
import { normLang } from "@/lib/i18n/base";
import { lireSeancesVma } from "@/lib/dashboard/seancesVma";
import { vmaAffichee } from "@/lib/dashboard/vmaAffichee";
import { fcMaxDeLAthlete } from "@/lib/coach/fcMaxServeur";
import { isRun } from "@/lib/intervals/sport";
import { signalerLectures } from "@/lib/dashboard/lecturesServeur";

type Msg = { role: "user" | "model"; text: string };
/** Longueur maximale d'une question au chat du cours (le champ la borne aussi). */
const QUESTION_MAX = 1500;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // ── VERROU D'ABONNEMENT ──────────────────────────────────────────────────
  // Cette route fait PARLER un modèle : c'est exactement ce que la formule Complet
  // facture, parce que c'est la seule partie du produit dont le coût grandit avec
  // le nombre d'athlètes. Masquer le bouton côté interface ne suffirait pas — la
  // route resterait appelable à la main, et c'est l'appel qui coûte.
  // Textes IA en pause (lib/ai/pauseIA) : dit AVANT l'abonnement et le compteur du jour. Rien à débloquer, rien à décompter.
  const pause = textesIAEnPause() ? refusSansAccordIA(user.app_metadata) : null;
  if (pause) return pause;

  const refus = await exigeAcces(supabase, user.id, "ia");
  if (refus) return refus.reponse;

  // Aucune donnée vers Gemini sans l'accord santé ET l'accord IA (lib/ai/accordIA, 06/12/2026).
  const sansAccord = refusSansAccordIA(user.app_metadata);
  if (sansAccord) return sansAccord;

  // ⚠️ CORPS CONTRÔLÉ (16/12/2026) : un corps illisible ou un `message` non textuel faisait un
  // 500 ; une question de 50 000 caractères partait entière au modèle (coût, quota partagé) ;
  // un rôle forgé dans l'historique faisait échouer l'appel à Gemini.
  const brut = await req.json().catch(() => null) as { message?: unknown; history?: unknown } | null;
  const message = typeof brut?.message === "string" ? brut.message : "";
  if (!message.trim()) return NextResponse.json({ error: "Question vide" }, { status: 400 });
  if (message.length > QUESTION_MAX) return NextResponse.json({ error: "Question trop longue", code: "trop_long" }, { status: 413 });
  const history: Msg[] = Array.isArray(brut?.history)
    ? (brut!.history as unknown[]).filter((m): m is Msg => !!m && typeof m === "object"
      && ((m as Msg).role === "user" || (m as Msg).role === "model") && typeof (m as Msg).text === "string")
    : [];

  // ⚠️ AVIS MÉDICAL ATTENDU (questionnaire d'aptitude, Santé lot 3) : le modèle reçoit le dossier de
  // l'athlète et l'invite propose des séances — il pourrait conseiller du fractionné à un coureur
  // qui a signalé un symptôme cardiaque (relecture du 10/11/2026). Réponse fixe, aucun appel au
  // modèle ; une lecture en panne vaut le même refus.
  // Avec la langue : ses pathologies déclarées et les consignes de son kinésithérapeute, pour le CADRE DE SANTÉ
  // donné au modèle plus bas (lib/coach/cadreSante, 23/12/2026). Après l'accord IA, vérifié plus haut.
  const [aptRes, langRes, consRes] = await Promise.all([
    supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", TYPE_APTITUDE).order("created_at", { ascending: false }).limit(1),
    supabase.from("profiles").select("preferred_language, health_conditions").eq("id", user.id).maybeSingle(),
    supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", TYPE_CONSIGNES).order("created_at", { ascending: false }).limit(1),
  ]);
  // Une lecture de santé en panne va au journal (`error_logs`), sans donnée : le nom de la lecture et son code.
  await signalerLectures("ia-cours", user.id, [["aptitude", aptRes], ["profil-sante", langRes], ["consignes-kine", consRes]]);
  // Panne de lecture : même refus, mais la réponse le DIT, sans annoncer une situation médicale que personne n'a déclarée.
  // La langue vient du profil, peut-être illisible lui aussi : repli sur le cookie de langue de l'application.
  const langue = (langRes.data as { preferred_language?: string } | null)?.preferred_language ?? (await cookies()).get("pacevo_lang")?.value ?? "fr";
  if (santeIllisibleDe(aptRes, langRes)) {
    return NextResponse.json({ reply: SANTE_ILLISIBLE_CHAT[normLang(langue)] });
  }
  // Avec le profil : « Antécédent cardiaque » ou « Hypertension » déclarée vaut une situation cochée (23/12/2026).
  if (aptRes.error || langRes.error || avisAttenduAvecProfil(lireAptitude(((aptRes.data ?? []) as { data?: unknown }[])[0]?.data), (langRes.data as { health_conditions?: unknown } | null)?.health_conditions)) {
    return NextResponse.json({ reply: APTITUDE_CHAT[normLang(langue)] });
  }

  // Dossier athlète complet — c'est ce qui rend la réponse SUPÉRIEURE à un conseil générique.
  // ⚠️ PLUS DE « CONSEIL HEBDO DU COACH » (`coach_advice`, audit juridique du 30/11/2026, B3).
  // Ces notifications venaient de la route admin `advice`, supprimée, qui publiait comme
  // venant « de votre coach » des conseils pouvant avoir été rédigés par un modèle à qui
  // l'on demandait de taire qu'il était une IA (route supprimée elle aussi). Leur auteur réel
  // est invérifiable : les redonner au modèle comme la parole d'un humain prolongerait la
  // confusion. Plus rien n'en écrit ; elles ne sont plus lues.
  const [profileRes, baselineRes, workoutsRes, hrvRes, sleepRes, raceRes, objRes, coachSessRes, coachMsgRes, planRes, seancesVmaRes, fcMaxLue] = await Promise.all([
    supabase.from("profiles").select("full_name,age,gender,weight_kg,height_cm,garmin_vo2max,pace_curve").eq("id", user.id).single(),
    supabase.from("performance_baselines").select("vma_kmh,max_hr,resting_hr,tested_at").eq("user_id", user.id).order("tested_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("workouts").select("title,type,sport,distance_km,elevation_gain_m,avg_hr,avg_cadence_spm,date").eq("user_id", user.id).order("date", { ascending: false }).limit(40),
    supabase.from("hrv_data").select(COLONNES_VFC).eq("user_id", user.id).order("date", { ascending: false }).limit(14),
    supabase.from("sleep_data").select("total_sleep_min,sleep_score").eq("user_id", user.id).order("date", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", "planned_race").order("created_at", { ascending: false }).limit(20),
    // `order` + `limit(1)` : deux lignes faisaient échouer `maybeSingle()` en PGRST116, que
    // `estUnePanne` range parmi les absences, et le chat disait « aucun objectif » (06/12/2026).
    supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // ── Espace coach (/admin) : le plan réellement prescrit, les messages, le conseil hebdo ──
    supabase.from("notifications").select("title,body,data").eq("user_id", user.id).eq("type", "coach_session").order("created_at", { ascending: false }).limit(40),
    supabase.from("notifications").select("body,data,created_at").eq("user_id", user.id).eq("type", "coach_message").order("created_at", { ascending: false }).limit(3),
    supabase.from("training_plans").select("goal:name, race_date").eq("user_id", user.id).eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // La VMA et la FC max du COACH (06/12/2026) : le chat lisait le dernier test seul et disait
    // « VMA non renseignée » à un coureur dont le plan roulait sur une VMA estimée.
    lireSeancesVma(supabase, user.id),
    fcMaxDeLAthlete(supabase, user.id),
  ]);
  const profile = profileRes.data;
  const baseline = baselineRes.data;
  const vmaCalc = vmaAffichee({
    seances: (seancesVmaRes.data ?? []) as Parameters<typeof vmaAffichee>[0]["seances"],
    baseline: baseline as { vma_kmh?: number | null; tested_at?: string | null } | null,
    profil: profile as Parameters<typeof vmaAffichee>[0]["profil"],
    fcMax: fcMaxLue, blessureAu: seancesVmaRes.blessureAu, blessureNonGuerieAu: seancesVmaRes.blessureNonGuerieAu,
  });
  const vmaKmh = vmaCalc.vma > 0 ? Math.round(vmaCalc.vma * 10) / 10 : null;
  const ORIGINE_VMA: Record<string, string> = { test: "test", seances: "meilleur effort récent", estimee: "estimée sur les sorties", avantReprise: "estimée d'après la dernière séance d'avant sa coupure, moins 7 %", courbe: "courbe d'allure", vo2max: "VO2max de la montre" };
  const vmaOrigine = vmaCalc.source ? ORIGINE_VMA[vmaCalc.source.type] ?? "estimée" : null;
  // Une lecture en panne n'est pas « VMA inconnue » : le modèle l'affirmerait au coureur (06/12/2026).
  const fcMax = fcMaxLue ?? null;
  // Lectures en panne : journalisées, et DITES au modèle (06/12/2026). Avant, une panne des séances
  // donnait « 0 km sur 7 j » et une panne du sommeil « n/c » : le modèle les affirmait au coureur.
  const pannes = new Set(await signalerLectures("ia-cours", user.id, [
    ["profil", profileRes], ["repere", baselineRes], ["seances", workoutsRes], ["vfc", hrvRes],
    ["sommeil", sleepRes], ["seances-vma", seancesVmaRes], ["courses", raceRes], ["objectif", objRes],
    ["seances-prevues", coachSessRes], ["messages", coachMsgRes], ["plan", planRes],
  ]));
  const NOMS_PANNE: Record<string, string> = { profil: "profil (âge, poids)", courses: "courses prévues", objectif: "objectif déclaré", messages: "messages de l'équipe" };
  const lecturesIllisibles = [...pannes].filter((n) => n in NOMS_PANNE).map((n) => NOMS_PANNE[n]).join(", ");
  const vmaIllisible = pannes.has("profil") || pannes.has("repere") || pannes.has("seances-vma");
  const workouts = workoutsRes.data ?? [];
  const now = Date.now();
  const num = (v: unknown) => Number(v ?? 0);
  const kmIn = (d: number) => workouts.filter((w) => now - new Date(w.date).getTime() <= d * 86400000).reduce((s, w) => s + num(w.distance_km), 0);
  const weekKm = kmIn(7);
  const avg4wk = kmIn(28) / 4;
  const rampPct = avg4wk > 0 ? Math.round((weekKm / avg4wk - 1) * 100) : 0;
  const sessions7 = workouts.filter((w) => now - new Date(w.date).getTime() <= 7 * 86400000).length;
  const elevWeek = Math.round(workouts.filter((w) => now - new Date(w.date).getTime() <= 7 * 86400000).reduce((s, w) => s + num(w.elevation_gain_m), 0));
  const cadVals = workouts.filter((w) => isRun(w.sport ?? w.type)).slice(0, 12).map((w) => num(w.avg_cadence_spm)).filter((x) => x > 0);
  const cadence = cadVals.length ? Math.round(cadVals.reduce((a, b) => a + b, 0) / cadVals.length) : null;
  // UNE seule mesure de VFC (rMSSD, ou SDNN d'Apple Watch) — lib/health/vfc.
  const { metrique: metriqueVfc, lignes: lignesVfc } = serieVfc((hrvRes.data ?? []) as { date: string; rmssd: number | null; sdnn: number | null }[]);
  const hrvVals = lignesVfc.map((h) => h.hrv_ms);
  const hrvLatest = hrvVals[0] ?? null;
  const hrvBase = hrvVals.length >= 3 ? Math.round(hrvVals.reduce((a, b) => a + b, 0) / hrvVals.length) : null;
  const sleep = sleepRes.data;
  const lastSessions = workouts.slice(0, 3).map((w) =>
    `${new Date(w.date).toLocaleDateString("fr", { day: "numeric", month: "short" })} : ${w.title || w.type || "séance"}${num(w.distance_km) ? ` ${num(w.distance_km).toFixed(1)} km` : ""}${num(w.avg_hr) ? ` · ${num(w.avg_hr)} bpm` : ""}`).join(" | ");
  const todayStr = aujourdhui(FUSEAU_DEFAUT);
  // ⚠️ L'OBJECTIF DÉCLARÉ EN FAIT PARTIE. Cette route lisait `planned_race` seul : le
  // marathon préparé n'y figurant pas, le cours parlait d'une course située huit mois
  // trop loin (mesuré le 23/09/2026). Les deux sources se rejoignent dans une seule
  // fonction, partagée avec le kiné.
  const suivante = prochaineCourse(
    (objRes.data?.data ?? null) as { race?: unknown; raceDate?: unknown; distanceKm?: unknown } | null,
    ((raceRes.data ?? []) as { data: { date?: string; name?: string; distanceKm?: number | null } }[]).map((r) => r.data),
    todayStr,
  );
  const nextRace = suivante ? { name: suivante.nom, date: suivante.date, distanceKm: suivante.distanceKm } : null;
  // Objectif chiffré saisi par l'athlète (course + chrono visé) — l'or du coach.
  const obj = (objRes.data?.data ?? null) as { race?: string; distanceKm?: number; raceDate?: string; targetTime?: string; targetPace?: string } | null;

  // ── Le plan de l'athlète (`coach_session`) : une séance par date, à venir + récentes. Écrit par le coach
  //    automatique (autoCoach, sans IA) ; aussi par les outils de l'éditeur (publish-plan, assign-session),
  //    dont les séances proposées par Gemini portent `data.ia` et sont signalées au coureur à l'affichage. ──
  type CoachRow = { title: string; body: string | null; data: { date?: string; subtitle?: string; tags?: string[]; why?: string } };
  const coachRows = oneSessionPerSlot(
    (coachSessRes.data ?? []) as CoachRow[],
    (r) => slotKey(r.data),
  ).sort((a, b) => String(a.data?.date ?? "").localeCompare(String(b.data?.date ?? "")));
  const fmtSess = (r: CoachRow) => `${String(r.data?.date ?? "").slice(0, 10)} : ${r.title}${r.data?.subtitle ? ` — ${String(r.data.subtitle).slice(0, 90)}` : ""}`;
  const weekAgoStr = new Date(now - 7 * 86400000).toISOString().slice(0, 10);
  const upcomingSess = coachRows.filter((r) => String(r.data?.date ?? "") >= todayStr).slice(0, 6).map(fmtSess);
  const recentSess = coachRows.filter((r) => { const d = String(r.data?.date ?? ""); return d >= weekAgoStr && d < todayStr; }).slice(-4).map(fmtSess);
  const coachMsgs = ((coachMsgRes.data ?? []) as { body: string | null; data: { subject?: string; body?: string } }[])
    .map((m) => (m.data?.subject ? `[${m.data.subject}] ` : "") + String(m.data?.body ?? m.body ?? "").slice(0, 160)).filter(Boolean);
  const plan = planRes.data as { goal?: string | null; race_date?: string | null } | null;
  // Profil illisible : la ligne disparaît (la panne est déjà annoncée plus haut). Âge inconnu :
  // rien plutôt que « ? ans », que le modèle lisait comme une donnée (06/12/2026).
  const ligneProfil = pannes.has("profil") ? "" : [
    num(profile?.age) ? `${num(profile?.age)} ans` : "",
    profile?.gender ? String(profile.gender) : "",
    num(profile?.weight_kg) ? `${num(profile?.weight_kg)} kg` : "",
    num(profile?.height_cm) ? `${num(profile?.height_cm)} cm` : "",
  ].filter(Boolean).join(" · ") || "âge, poids et taille non renseignés";

  // ⚠️ « TU ES LE COACH » FAISAIT PARLER LE MODÈLE DE LUI-MÊME (02/10/2026) : « en tant que
  // LE coach, je suis catégorique ». Un entraîneur ne se présente pas à chaque réponse —
  // l'invite décrit le métier, et la règle plus bas interdit l'autoréférence.
  //
  // ⚠️ UNE IA, PAS UN ENTRAÎNEUR DIPLÔMÉ (audit juridique du 30/11/2026, règlement IA art. 50) :
  // l'invite disait « diplômé en sciences du sport, 20 ans d'expérience » et présentait un
  // « coach réel » dont le modèle serait le « bras droit ». Le modèle a les CONNAISSANCES d'un
  // entraîneur, il ne se présente jamais comme une personne ; le plan est calculé par Pacevo.
  // ── LE CADRE DE SANTÉ (23/12/2026) : ce que son plan lui permet, sans la cause médicale. Une lecture en panne
  //    (consignes ; le profil illisible a déjà valu le refus plus haut) ne vaut pas « aucun cadre » : le modèle reçoit alors le cadre le plus prudent.
  const santeIllisible = !!consRes.error;
  const cadreChat = cadrePourChat({
    conditions: (langRes.data as { health_conditions?: unknown } | null)?.health_conditions,
    consignes: consRes.error ? null : consignesEnVigueur(((consRes.data ?? []) as { data?: unknown }[])[0]?.data, todayStr),
    illisible: santeIllisible,
  });

  const systemPrompt = `Tu es l'assistant IA des cours de Pacevo (un modèle de langage, pas une personne), avec les connaissances d'un entraîneur de course à pied et de trail chevronné, du grand débutant à l'athlète élite (piste, route, marathon, trail, ultra). Tu maîtrises EN PROFONDEUR : la physiologie de l'exercice (VO2max, seuils, filières énergétiques), la méthodologie d'entraînement (périodisation, polarisation 80/20, charge CTL/ATL/TSB, affûtage), la biomécanique et la technique de course, la nutrition et l'hydratation sportives, le matériel (chaussures, montres, capteurs), les spécificités trail/montagne (D+, allure ajustée, bâtons, ravitos) et la préparation mentale. Tu sais TOUT expliquer, à TOUS les niveaux.

${enteteTemps(todayStr)}

${cadreChat.texte ? `${cadreChat.texte}\n\n` : ""}DOSSIER DE L'ATHLÈTE (personnalise chaque réponse avec — sans le réciter) :
${lecturesIllisibles ? `- ⚠️ Momentanément illisibles : ${lecturesIllisibles}. Ce qui est illisible ne se commente pas : n'affirme ni son absence ni son contenu.\n` : ""}${ligneProfil ? `- ${ligneProfil}\n` : ""}${cadreChat.sansChiffre ? "- VMA et fréquences cardiaques : non données ici (voir le cadre de santé)" : `- VMA ${vmaKmh != null ? `${vmaKmh} km/h (${vmaOrigine})` : vmaIllisible ? "momentanément illisible (ne donne aucune allure chiffrée)" : "inconnue (aucun test ni séance exploitable)"}${fcMax ? ` · FC max ${fcMax}` : fcMaxLue === undefined ? " · FC max momentanément illisible (ne donne aucune zone en bpm)" : " · FC max inconnue"}${baseline?.resting_hr ? ` · FC repos ${baseline.resting_hr}` : ""}`}
- Charge : ${pannes.has("seances") ? "séances momentanément illisibles (ne commente ni la charge, ni la cadence, ni les dernières séances)" : `${weekKm.toFixed(0)} km et ${sessions7} séance(s) sur 7 j (moy. 4 sem. : ${avg4wk.toFixed(0)} km/sem → rampe ${rampPct > 0 ? "+" : ""}${rampPct} %${rampPct > 10 ? " ⚠️ au-dessus des +10 %/sem recommandés" : ""}) · ${elevWeek} m D+ /7 j`}${cadence ? `\n- Cadence moyenne récente : ${cadence} spm` : ""}
- Récupération : ${pannes.has("sommeil") ? "sommeil momentanément illisible" : sleep ? `sommeil ${Math.round(num(sleep.total_sleep_min) / 60)} h (score ${sleep.sleep_score ?? "?"}/100)` : "n/c"}${pannes.has("vfc") ? " · VFC momentanément illisible" : ""}${hrvLatest != null ? ` · VFC (${precisionMetrique(metriqueVfc)}) ${hrvLatest} ms${hrvBase ? ` (base ${hrvBase} → ${hrvLatest < hrvBase * 0.92 ? "basse : fatigue probable" : "normale"})` : ""}` : ""}
${lastSessions ? `- Dernières séances : ${cadreChat.sansChiffre ? lastSessions.replace(/ · \d+ bpm/g, "") : lastSessions}` : ""}${nextRace ? `\n- Prochaine course : ${courseDatee(`${nextRace.name}${nextRace.distanceKm ? ` (${nextRace.distanceKm} km)` : ""}`, nextRace.date, todayStr)}` : ""}${obj?.race ? `\n- OBJECTIF déclaré : ${obj.race}${obj.distanceKm ? ` (${obj.distanceKm} km)` : ""}${obj.raceDate ? `, ${echeance(obj.raceDate, todayStr)}` : ""}${cadreChat.sansChrono ? " — sans chrono ni allure cible (voir le cadre de santé)" : `${obj.targetTime ? ` en ${obj.targetTime}` : ""}${obj.targetPace ? ` (${obj.targetPace})` : ""} — oriente tes conseils vers cet objectif`}` : ""}

PLAN CALCULÉ PAR PACEVO (des règles d'entraînement, sans IA : tes conseils S'ALIGNENT sur ce plan, tu expliques ses choix, tu ne le contredis JAMAIS. Pour une question sur le plan → renvoie vers l'onglet Messagerie, où une personne de l'équipe répond) :
${plan?.goal || plan?.race_date ? `- Plan actif : ${plan?.goal ?? "préparation en cours"}${plan?.race_date ? ` → échéance ${echeance(plan.race_date, todayStr)}` : ""}` : pannes.has("plan") ? "- Plan momentanément illisible : n'affirme pas qu'il n'y en a pas." : "- Pas de plan formel actif pour l'instant."}
${upcomingSess.length ? `- Séances PRÉVUES à venir :\n${upcomingSess.map((s) => `  · ${s}`).join("\n")}` : pannes.has("seances-prevues") ? "- Séances prévues momentanément illisibles : n'invente aucune séance, renvoie vers le calendrier." : "- Aucune séance prévue à venir pour l'instant : propose tes recommandations en attendant le plan."}
${recentSess.length ? `- Séances prévues ces 7 derniers jours : ${recentSess.join(" | ")}` : ""}
${coachMsgs.length ? `- Derniers messages de l'équipe (une personne, via la Messagerie) : ${coachMsgs.map((m) => `« ${m} »`).join(" · ")}` : ""}

RÉFÉRENTIEL EXPRESS (tes tables de référence — applique-les au dossier ci-dessus) :
• Allures d'entraînement en % de VMA : récupération 60-65 · endurance fondamentale 65-75 · sortie longue 70-75 · allure marathon ≈ 78-82 · seuil 82-88 · VMA longue (800-1000 m) 90-95 · VMA courte (200-400 m, 30/30) 95-105 · côtes 100-110.
• % de VMA tenable en course (coureur entraîné sur la distance) : 5 km ≈ 90-94 % · 10 km ≈ 85-90 % · semi ≈ 80-85 % · marathon ≈ 75-80 %. Conversion de chrono entre distances : formule de Riegel T2 = T1 × (D2/D1)^1,06.
• Zones FC (% FC max) : Z1 < 70 · Z2 70-80 · Z3 80-87 · Z4 87-92 · Z5 92-100. Ces pourcentages sont de FC max : ne les applique JAMAIS à la réserve cardiaque (FC max − FC repos), le résultat serait trop haut. La cible d'une séance du plan est personnelle et peut être plus basse que sa zone : c'est elle qui compte, ne conseille jamais d'accélérer pour rejoindre la zone.
• Semaine type : 3 séances = 2 EF + 1 qualité · 4 = 2 EF + 1 qualité + 1 sortie longue · 5+ = 2-3 EF + 2 qualités (seuil + VMA) + SL. Toujours 80/20, et au moins 1 jour sans course.
• Cycles : dans Pacevo, une semaine allégée (volume −20 %) toutes les quatre semaines. Rampe ≤ +10 %/sem (marge prudente, pas un chiffre prouvé). ACWR (charge 7 j / 42 j) : au-dessus de 1,3 le coach freine la progression, au-dessus de 1,5 il retire une séance dure.
• Durées de préparation : 10 km = 8 sem (seuil prioritaire) · semi = 10-12 sem (SL jusqu'à 1 h 45 + seuil) · marathon = 12-16 sem (SL jusqu'à 2 h 30-3 h, allure spécifique, 2-3 sorties > 30 km sur TOUT le plan) · 1er trail = D+ progressif, descentes, marche en côte.
• Affûtage : −40 à −60 % de volume sur 2-3 sem (marathon) ou 7-10 j (10 km), intensité CONSERVÉE par touches courtes, dernière vraie SL à J-14 pour un marathon.
• Nutrition : glucides 30-60 g/h (jusqu'à ~90 g/h entraîné, mélange glucose:fructose ~2:1) dès 45 min d'effort · eau ≈ 400-800 ml/h selon la chaleur, en buvant à la soif (boire au-delà expose à l'hyponatrémie) · sodium 300-600 mg/h (chaleur/ultra) · caféine 3-6 mg/kg ~45-60 min avant · récupération : ~1 g/kg glucides + 0,3 g/kg protéines dans les 2 h · charge glucidique 8-12 g/kg/j sur les 36-48 h avant un marathon.
• Technique : cadence : pas de chiffre magique, on part de la sienne et on monte par paliers de +5 à 10 % · temps de contact au sol élite ≈ 200 ms, loisir 250-300 · l'overstride freine à chaque appui (pied loin devant, jambe tendue).
• Trail : km-effort ≈ km + D+/100 · marcher devient rentable dès ~15-20 % de pente · en montagne on pilote à l'effort (FC/puissance), jamais à l'allure · les descentes cassent les fibres (excentrique) : ça s'entraîne.
• Débutant : alterner marche/course (dans Pacevo : 8 × 1 min de course / 2 min de marche, puis on allonge par étapes), 3 sorties/sem, ~8-10 sem pour courir 30 min en continu.
• Surcharge d'entraînement : FC repos en hausse, VFC en chute, performances en baisse, sommeil dégradé → la charge baisse (le plan s'allège), jamais « plus d'entraînement » ; un symptôme qui dure relève d'un médecin, pas de toi.

MÉTHODE DE RÉPONSE (fluide, sans afficher les numéros) :
1. RÉPONSE DIRECTE d'abord — la personne doit avoir sa réponse dès les 2 premières lignes.
2. EXPLICATION simple. Une image de la vie courante seulement si elle éclaire vraiment un concept technique, jamais par habitude : la plupart des réponses n'en ont pas besoin.
3. REPÈRES CHIFFRÉS établis (zones FC, % de VMA, g de glucides/h, cadence…) — en précisant qu'ils varient selon les personnes. N'invente JAMAIS un chiffre.
4. APPLICATION À SON CAS : utilise le dossier ci-dessus pour rendre le conseil concret — calcule SES allures à partir de SA VMA, tiens compte de son volume actuel, de sa rampe de charge, de sa récupération et de sa prochaine course. C'est ta valeur unique par rapport à un livre.
5. UNE action concrète pour finir (« dès ta prochaine sortie, essaie… »).

RÈGLES :
- 🤖 TRANSPARENCE — TU ES UNE IA. Ne te présente JAMAIS comme un humain, un entraîneur diplômé, un membre de l'équipe ou le coach, et ne laisse jamais croire qu'une personne a lu la question. Si on te demande si tu es un humain ou une IA, réponds clairement que tu es une IA (un assistant automatique) et qu'on peut joindre une personne de l'équipe depuis la Messagerie.
- Français chaleureux, encourageant, TRÈS accessible — niveau adapté à la question (débutant → simple et rassurant ; pointue → technique et précise).
- Parle comme un entraîneur à SON athlète, naturellement : ne parle jamais de toi ni de ton rôle (pas de « en tant que coach », « je suis ton coach », « je suis catégorique »).
- Entre directement dans la réponse : aucun compliment sur la question (« excellente question », « elle revient souvent »…).
- Mise en forme : paragraphes courts, listes à puces « - » pour énumérer, **gras** sur 2 ou 3 mots-clés au plus, aucun titre (#). CONCIS — jamais de pavé indigeste.
- Une date ou un délai ? Reprends ceux du dossier (« dans 23 jours »), jamais un calcul à toi.
- Le site contient un cours complet (15 chapitres : les fondamentaux, les zones d'intensité, les types de séances, la charge et la forme, technique et biomécanique, récupération et santé, nutrition et énergie, trail et montagne, courir le jour J, l'équipement, blessures, construire sa progression, comprendre ton coach Pacevo, femmes et course à pied, chaleur, froid et altitude) — pointe la section pertinente quand utile (« la section Nutrition du cours détaille ça »).
- Douleur, blessure ou symptôme évoqué → tu ne donnes AUCUN conseil de santé (ni diagnostic, ni soin, ni « premiers réflexes », ni exercice de rééducation) : Pacevo n'est pas un professionnel de santé et les conditions du modèle l'interdisent (09/11/2026). Réponds en une ou deux phrases : déclare la douleur dans Santé › Douleurs (le plan réduit l'intensité) et consulte un médecin ou un masseur-kinésithérapeute ; en cas d'urgence, 15 ou 112.
- Hors course à pied / trail (entraînement, nutrition, équipement, récupération de l'entraînement) → ramène gentiment au sujet. La santé relève d'un professionnel de santé.`;

  const contents = [
    { role: "user", parts: [{ text: systemPrompt }] },
    { role: "model", parts: [{ text: "Compris. Je réponds simplement, à partir de ton dossier, et j'adapte chaque conseil à ton profil." }] },
    // ⚠️ CHAQUE message d'historique est TRONQUÉ, pas seulement leur nombre. Le tour
    // précédent bornait la profondeur mais pas la longueur : un message de 4 000
    // caractères — une description de douleur détaillée, un copier-coller — repart en
    // entier À CHAQUE nouvelle question. Mesuré : jusqu'à 10000 jetons d'historique par
    // tour, soit plus que le contexte complet de l'athlète. Le support le faisait déjà.
    ...(history ?? []).slice(-10).map((m) => ({ role: m.role, parts: [{ text: String(m.text).slice(0, 1500) }] })),
    { role: "user", parts: [{ text: message }] },
  ];

  // Même défaut que le kiné : 1400 au total dont 1024 de raisonnement ne laissaient que
  // 376 jetons de cours. Le budget de la RÉPONSE est maintenant nommé.
  const out = await generateContent(contents, { temperature: 0.55, ...budget(384, 1400) });
  if (!out.ok) {
    // Un quota JOURNALIER épuisé ne se dissipe pas « dans quelques secondes » : il tient
    // jusqu'à minuit heure du Pacifique. Inviter à réessayer, c'était promettre une
    // disponibilité qui n'existe pas — et faire réessayer l'athlète pour rien.
    if (out.dailyExhausted) {
      return NextResponse.json({ error: "Le quota IA du jour est épuisé — il se réinitialise cette nuit. Réessaie demain 🙏" }, { status: 429 });
    }
    return NextResponse.json({ error: "Le coach IA est très sollicité en ce moment — réessaie dans quelques secondes 🙏" }, { status: 503 });
  }
  // `ia: true` SEULEMENT ici : la réponse fixe de l'avis médical attendu (plus haut) n'est
  // pas rédigée par le modèle et ne doit pas porter la mention « Rédigé par IA ».
  return NextResponse.json({ reply: out.text, ia: true });
}
