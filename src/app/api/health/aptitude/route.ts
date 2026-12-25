export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { autoCoachForUser } from "@/lib/ai/autoCoach";
import { TYPE_APTITUDE, validerAptitude, lireAptitude, avisAttenduAvecProfil, pathologieMaladieConnue, antecedentsQuiRelancent, aptitudeApresAvis, type Aptitude } from "@/lib/health/aptitude";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";

/**
 * LE QUESTIONNAIRE D'APTITUDE (Santé, lot 3, 10/11/2026).
 *
 * POST { oui: ["poitrine", …] } enregistre les situations cochées (liste vide = aucune) ;
 * POST { avisMedecin: true } enregistre que le coureur a vu un médecin qui l'autorise à reprendre
 * l'intensité. Une ligne `aptitude` par coureur (`notifications`), réécrite. Le plan est relancé.
 * POST { pathologie: true, avant: [...] } (Profil, 23/12/2026), à chaque enregistrement du profil : `avant` porte
 * les antécédents (`antecedentsQuiRelancent`) que le profil déclarait AVANT. S'ils ont changé, le plan
 * est relancé : la règle se lit sur le profil (`avisAttenduAvecProfil`), côté serveur, pas sur ce que l'écran envoie.
 *
 * ⚠️ Chaque `error` est lu et l'échec journalisé ; `autoCoachForUser` RETOURNE ses refus :
 * l'écran ne dit « plan mis à jour » que s'il l'a été.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "non_connecte" }, { status: 401 });

  const corps = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const jour = aujourdhui(FUSEAU_DEFAUT);
  const journal = (message: string) => journaliserEchec(null, { source: "aptitude", userId: user.id, url: "/api/health/aptitude", message });

  const { data: lignes, error: eLecture } = await supabase.from("notifications").select("id, data")
    .eq("user_id", user.id).eq("type", TYPE_APTITUDE).order("created_at", { ascending: false }).limit(1);
  if (eLecture) {
    await journal(`Questionnaire d'aptitude illisible : ${eLecture.code ?? "?"} ${eLecture.message}`);
    return NextResponse.json({ ok: false, error: "lecture" }, { status: 500 });
  }
  const existante = ((lignes ?? []) as { id: string; data?: unknown }[])[0] ?? null;

  // Les pathologies du profil : une lecture en panne ne vaut pas « aucune pathologie ».
  const { data: profil, error: eProfil } = await supabase.from("profiles").select("health_conditions").eq("id", user.id).maybeSingle();
  if (eProfil) {
    await journal(`Pathologies du profil illisibles, questionnaire d'aptitude non enregistré : ${eProfil.code ?? "?"} ${eProfil.message}`);
    return NextResponse.json({ ok: false, error: "lecture" }, { status: 500 });
  }
  const conditions = (profil as { health_conditions?: unknown } | null)?.health_conditions;
  const lie = pathologieMaladieConnue(conditions);

  let aptitude: Aptitude | null;
  let ecrire = true;
  if (corps.pathologie === true) {
    // LE PROFIL VIENT D'ÊTRE ENREGISTRÉ (appelé à chaque enregistrement, avec ou sans pathologie : un échec journalisé
    // ne dit rien de la santé de la personne). La règle se LIT (`avisAttenduAvecProfil`) : rien à écrire ici, le
    // plan est seulement relancé. Sans changement de ces antécédents, rien à recalculer.
    const avant = lireAptitude(existante?.data);
    if (antecedentsQuiRelancent(corps.avant).join() === antecedentsQuiRelancent(conditions).join()) {
      return NextResponse.json({ ok: true, replanifie: false, attente: avisAttenduAvecProfil(avant, conditions), lie, change: false });
    }
    aptitude = avant;
    ecrire = false;
  } else if (corps.avisMedecin === true) {
    // L'avis ne vaut que pour un questionnaire déjà rempli. Il note les pathologies du profil qu'il couvre.
    const avant = lireAptitude(existante?.data);
    if (!avant) return NextResponse.json({ ok: false, error: "sans_questionnaire" }, { status: 400 });
    aptitude = aptitudeApresAvis(avant, conditions, jour);
  } else {
    // Ce que la personne a coché, sans la situation imposée par le profil : elle se lit, et s'efface avec la pathologie.
    const v = validerAptitude(corps, jour);
    if (!v.ok) return NextResponse.json({ ok: false, error: "valeurs" }, { status: 400 });
    aptitude = v.aptitude;
  }

  if (ecrire && aptitude) {
    const ligne = { title: "Questionnaire d'aptitude", body: "", data: aptitude };
    const { error } = existante?.id
      ? await supabase.from("notifications").update(ligne).eq("id", existante.id).eq("user_id", user.id).eq("type", TYPE_APTITUDE)
      : await supabase.from("notifications").insert({ ...ligne, user_id: user.id, type: TYPE_APTITUDE });
    if (error) {
      await journal(`Questionnaire d'aptitude non enregistré : ${error.code ?? "?"} ${error.message}`);
      return NextResponse.json({ ok: false, error: "ecriture" }, { status: 500 });
    }
  }

  let replanifie = false;
  const admin = createAdminClient();
  const { data: creds, error: eCreds } = await admin.from("profiles")
    .select("intervals_athlete_id, intervals_api_key").eq("id", user.id).maybeSingle();
  if (eCreds) {
    await journal(`Replanification non lancée, identifiants illisibles : ${eCreds.code ?? "?"} ${eCreds.message}`);
  } else {
    const res = await autoCoachForUser(admin, {
      userId: user.id,
      athleteId: (creds?.intervals_athlete_id as string | null) ?? null,
      apiKey: (creds?.intervals_api_key as string | null) ?? null,
      notify: false,
    }).catch(async (e) => {
      await journal(`Replanification en échec après le questionnaire d'aptitude : ${causeStable(e)}`);
      return null;
    });
    replanifie = res?.processed === true;
    if (res && !res.processed && res.reason !== "essai_expire") {
      await journal(`Replanification refusée après le questionnaire d'aptitude : ${res.reason ?? "raison inconnue"}`);
    }
  }
  return NextResponse.json({ ok: true, replanifie, attente: avisAttenduAvecProfil(aptitude, conditions), lie, change: corps.pathologie === true });
}
