// ─────────────────────────────────────────────────────────────────────────────
//  PAGE PPS — tout ce qu'il faut savoir, et l'endroit où l'on suit son échéance.
//
//  Elle sert de point d'ancrage : le bandeau de la page Courses et le panneau
//  d'inscription y renvoient. On ne répète pas l'explication à trois endroits, on la
//  met UNE fois, bien, et on la référence.
//
//  La prochaine course de l'athlète est chargée ici : c'est elle qui transforme
//  « valable jusqu'au 4 mars » en « valable le jour de ta course », seule formulation
//  qui aide réellement quelqu'un à décider.
// ─────────────────────────────────────────────────────────────────────────────
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PpsStatusCard } from "@/components/pps/PpsStatusCard";
import { PpsVerifier } from "@/components/pps/PpsVerifier";
import { PPS_T } from "@/lib/pps/ppsI18n";
import { PPS_URL, PPS_PRIX_EUR, PPS_VALIDITE_MOIS, ppsVerdict, ppsDemandeAction, type PpsStatus } from "@/lib/pps/status";
import { normLang } from "@/lib/i18n/translations";
import { ShieldCheck, ExternalLink, Award, ChevronDown } from "lucide-react";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { estOfficielle } from "@/lib/coach/prochaineCourse";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const dynamic = "force-dynamic";
export const generateMetadata = metadataTitre("pps");

export default async function PpsPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const today = aujourdhui(FUSEAU_DEFAUT);
  const [{ data: ppsRow }, { data: profileRow }, { data: objRow }, { data: plannedRows }] = await Promise.all([
    sb.from("notifications").select("data").eq("user_id", user.id).eq("type", "pps_status").maybeSingle(),
    sb.from("profiles").select("preferred_language").eq("id", user.id).single(),
    sb.from("notifications").select("data").eq("user_id", user.id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("notifications").select("data").eq("user_id", user.id).eq("type", "planned_race").order("created_at", { ascending: false }).limit(50),
  ]);

  const status = (ppsRow?.data ?? null) as PpsStatus | null;
  const lang = normLang(profileRow?.preferred_language ?? "fr");
  const t = PPS_T[lang] ?? PPS_T.fr;

  // LA PROCHAINE ÉCHÉANCE, objectif ou course simplement notée : c'est contre ELLE que
  // le pass doit tenir. Sans cette date, le verdict n'est qu'un compte à rebours.
  // ⚠️ UN DÉFI PERSONNEL N'EXIGE AUCUN PASS (« sub 16 min sur 5 km, pas une course
  // officielle », Cyprien, 30/10/2026) : sans ce filtre, la page lui réclamait un PPS
  // valable à la date de son test chrono. Il est écarté ici comme des dates ci-dessous.
  const objBrut = (objRow?.data ?? {}) as { race?: string; raceDate?: string; officielle?: boolean };
  const obj = estOfficielle(objBrut) ? objBrut : {};
  // Les courses de l'athlète, objectif compris : c'est contre ELLES que le pass doit tenir.
  const coursesAVenir = [
    ...(obj.raceDate ? [{ date: String(obj.raceDate).slice(0, 10), nom: obj.race || "Objectif" }] : []),
    ...(plannedRows ?? []).map((r) => {
      const d = (r.data ?? {}) as { date?: string; name?: string };
      return { date: String(d.date ?? "").slice(0, 10), nom: d.name || "Course" };
    }),
  ].filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.date) && c.date >= today)
   .filter((c, i, a) => a.findIndex((x) => x.date === c.date && x.nom === c.nom) === i)
   .sort((a, b) => a.date.localeCompare(b.date));

  const dates = [
    String(obj.raceDate ?? "").slice(0, 10),
    ...(plannedRows ?? []).map((r) => String(((r.data ?? {}) as { date?: string }).date ?? "").slice(0, 10)),
  ].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today).sort();
  const prochaineCourse = dates[0] ?? null;

  // ⚠️ REFAIT LE 29/09/2026 puis le 06/12/2026 (Cyprien : « un peu beaucoup de texte, il
  // faudrait que ce soit plus clair, qu'ils trouvent facilement le PPS, comment faire »).
  // Sur téléphone, la page faisait deux écrans et demi. Désormais : l'état et SES deux
  // gestes (obtenir le pass, ou dire qu'on l'a déjà) ; les étapes, courtes, seulement
  // quand il y a quelque chose à faire ; la saisie ; l'explication repliée en bas.
  const agir = ppsDemandeAction(ppsVerdict(status, prochaineCourse, new Date(`${today}T12:00:00`)));
  return (
    <div className="mx-auto max-w-3xl sm:px-4 sm:py-6">
      {/* ── En-tête compact ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-zinc-900 text-emerald-400"><ShieldCheck className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 sm:text-2xl">{t.titre}</h1>
          <p className="text-[13px] leading-snug text-zinc-500">
            {t.sousTitre} <span className="whitespace-nowrap font-semibold text-emerald-700">{t.prixEtDuree(PPS_PRIX_EUR, PPS_VALIDITE_MOIS)}</span>
          </p>
        </div>
      </div>

      {/* ── L'état personnel et ses deux gestes ──────────────────────────────── */}
      <section className="mt-4">
        <PpsStatusCard status={status} raceDate={prochaineCourse} ancreSaisie="#mon-pps" />
      </section>

      {/* ── Les 4 étapes, une phrase chacune : seulement s'il y a quelque chose à faire ── */}
      {agir && (
        <section className="mt-4 rounded-2xl border border-zinc-200/70 bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[12px] font-semibold text-zinc-400 first-letter:uppercase">{t.etapesTitre}</h2>
            <a href={PPS_URL} target="_blank" rel="noopener noreferrer" className="-my-3 inline-flex min-h-10 items-center gap-1 px-1 text-[12px] font-semibold text-emerald-700 hover:text-emerald-800">
              pps.athle.fr <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <ol className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
            {t.etapes.map((e, i) => (
              <li key={i} className="flex items-center gap-3">
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-zinc-900 text-[11px] font-semibold text-white">{i + 1}</span>
                <span className="text-[13.5px] leading-snug text-zinc-700">{e}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* ── Mon pass : coller son numéro, savoir jusqu'à quand ───────────────── */}
      <section id="mon-pps" className="mt-4 scroll-mt-20">
        <PpsVerifier initial={status} courses={coursesAVenir} />
      </section>

      {/* ── Ce que c'est / qui est concerné : replié, à ouvrir une fois ──────── */}
      <details className="group mt-4 rounded-2xl border border-zinc-200/70 bg-white">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 text-[14px] font-semibold text-zinc-900 [&::-webkit-details-marker]:hidden">
          {t.enSavoirPlus}
          <ChevronDown className="h-4 w-4 text-zinc-400 transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 px-4 pb-4 text-[13.5px] leading-relaxed text-zinc-700">
          <div>
            <h2 className="text-[12px] font-semibold text-zinc-400 first-letter:uppercase">{t.quiTitre}</h2>
            <p className="mt-1">{t.qui}</p>
            <p className="mt-2 flex gap-2.5 text-[13px] text-zinc-600">
              <Award className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" />{t.licencie}
            </p>
          </div>
          <div>
            <h2 className="text-[12px] font-semibold text-zinc-400 first-letter:uppercase">{t.quoiTitre}</h2>
            <p className="mt-1">{t.quoi}</p>
          </div>
        </div>
      </details>
    </div>
  );
}
