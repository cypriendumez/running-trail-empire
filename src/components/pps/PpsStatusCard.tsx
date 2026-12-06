"use client";

// ─────────────────────────────────────────────────────────────────────────────
//  L'ÉTAT DU PPS, AFFICHÉ LÀ OÙ IL SERT.
//
//  Le même composant sert au bandeau de la page Courses et à la page dédiée : un
//  athlète ne doit pas lire deux verdicts différents selon l'écran par lequel il est
//  passé — c'est exactement le défaut qu'on vient de corriger sur la VMA.
//
//  `raceDate` est le paramètre qui rend l'information utile : « valable » tout court ne
//  dit rien à quelqu'un qui court dans sept mois. Avec la date, on répond à la vraie
//  question — « est-ce que ça tiendra jusqu'au jour J ? ».
// ─────────────────────────────────────────────────────────────────────────────
import { useMemo } from "react";
import { ShieldCheck, ShieldAlert, ShieldQuestion, ExternalLink, ArrowDown } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { jourCivil } from "@/lib/time/fuseau";
import { useFuseau } from "@/lib/time/FuseauProvider";
import { PPS_T } from "@/lib/pps/ppsI18n";
import { PPS_URL, ppsVerdict, type PpsStatus, type PpsVerdict } from "@/lib/pps/status";

/** Palette par verdict : le vert ne doit jamais servir à annoncer une échéance ratée. */
const TON: Record<PpsVerdict["kind"], { bg: string; ring: string; fg: string; icon: typeof ShieldCheck }> = {
  valide:             { bg: "bg-emerald-50",  ring: "ring-emerald-200/70", fg: "text-emerald-700", icon: ShieldCheck },
  licencie:           { bg: "bg-emerald-50",  ring: "ring-emerald-200/70", fg: "text-emerald-700", icon: ShieldCheck },
  inconnu:            { bg: "bg-amber-50",    ring: "ring-amber-200/70",   fg: "text-amber-700",   icon: ShieldQuestion },
  expire:             { bg: "bg-rose-50",     ring: "ring-rose-200/70",    fg: "text-rose-700",    icon: ShieldAlert },
  expireAvantCourse:  { bg: "bg-rose-50",     ring: "ring-rose-200/70",    fg: "text-rose-700",    icon: ShieldAlert },
};

export function usePpsTextes() {
  const { lang } = useT();
  return { t: PPS_T[lang] ?? PPS_T.fr, lang };
}

/** Date lisible dans la langue de l'athlète (« 4 mars 2027 »). */
const jourLisible = (iso: string, lang: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" });

export function PpsStatusCard({
  status, raceDate = null, compact = false, showCta = true, onMasquer, ancreSaisie,
}: { status: PpsStatus | null; raceDate?: string | null; compact?: boolean; showCta?: boolean; /** Présent → bouton « Compris, masquer » à côté de l'appel à agir (bandeau de la page Courses). */ onMasquer?: () => void; /** Présent → bouton « J'ai déjà mon pass » qui descend à la saisie (page PPS). */ ancreSaisie?: string }) {
  const { t, lang } = usePpsTextes();
  // Le jour du coureur, pas celui de l'appareil ni du serveur : la page décide sur ce même
  // jour d'afficher ou non les étapes, et les deux ne doivent pas diverger à minuit.
  const fuseau = useFuseau();
  const aujourdhui = jourCivil(new Date(), fuseau);
  const v = useMemo(() => ppsVerdict(status, raceDate, new Date(`${aujourdhui}T12:00:00`)), [status, raceDate, aujourdhui]);
  const ton = TON[v.kind];
  const Icon = ton.icon;

  const titre =
    v.kind === "licencie" ? t.vLicencie
    : v.kind === "inconnu" ? t.vInconnu
    : v.kind === "valide" ? t.vValide(jourLisible(v.expiresAt, lang), v.joursRestants)
    : v.kind === "expire" ? t.vExpire(jourLisible(v.expiresAt, lang))
    : t.vExpireAvantCourse(jourLisible(v.expiresAt, lang), jourLisible(v.raceDate, lang));

  const doitAgir = v.kind === "inconnu" || v.kind === "expire" || v.kind === "expireAvantCourse";

  return (
    <div className={`rounded-2xl ${ton.bg} ring-1 ${ton.ring} ${compact ? "p-3.5" : "p-5"}`}>
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 flex ${compact ? "h-8 w-8" : "h-10 w-10"} flex-shrink-0 items-center justify-center rounded-xl bg-white/70 ${ton.fg}`}>
          <Icon className={compact ? "h-4 w-4" : "h-5 w-5"} />
        </span>
        <div className="min-w-0 flex-1">
          <p className={`font-semibold ${ton.fg} ${compact ? "text-[13px]" : "text-[15px]"} leading-snug`}>{titre}</p>
          {v.kind === "inconnu" && <p className="mt-0.5 text-[13px] text-zinc-600">{t.vInconnuAide}</p>}
          {/* Le rappel accompagne TOUT verdict chiffré : nous ne vérifions rien auprès
              de la fédération, et l'athlète doit le savoir avant de s'y fier. */}
          {v.kind !== "licencie" && v.kind !== "inconnu" && (
            <p className="mt-1 text-[11.5px] leading-relaxed text-zinc-500">{t.avertissement}</p>
          )}
        </div>
        {/* Le tarif et la durée sont annoncés par le bandeau de la page PPS : les répéter
            sur la carte d'état ferait lire deux fois la même chose au même écran. */}
      </div>
      {/* Les gestes sous la carte, sur toute sa largeur : dans la colonne du texte, le
          bouton passait sur deux lignes au téléphone. */}
      {showCta && doitAgir && (
        <div className={`mt-3 flex gap-2 ${compact ? "flex-wrap items-center pl-11" : "flex-col sm:flex-row sm:flex-wrap sm:items-center sm:pl-[52px]"}`}>
          <a href={PPS_URL} target="_blank" rel="noopener noreferrer"
             className="inline-flex items-center justify-center gap-1.5 min-h-10 rounded-xl bg-zinc-900 px-3.5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-zinc-800">
            {t.cta} <ExternalLink className="h-3.5 w-3.5" />
          </a>
          {ancreSaisie && (
            <a href={ancreSaisie}
               className={`inline-flex items-center justify-center gap-1.5 min-h-10 rounded-xl bg-white/70 px-3.5 py-2.5 text-[13px] font-semibold ring-1 ring-inset ${ton.ring} ${ton.fg} transition-colors hover:bg-white`}>
              {v.kind === "inconnu" ? t.dejaUnPass : t.verifTitre} <ArrowDown className="h-3.5 w-3.5" />
            </a>
          )}
          {onMasquer && (
            <button type="button" onClick={onMasquer}
                    className={`inline-flex items-center justify-center min-h-10 rounded-xl bg-white/70 px-3 py-2 text-[12px] font-semibold ring-1 ring-inset ${ton.ring} ${ton.fg} transition-colors hover:bg-white`}>
              {t.masquer}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
