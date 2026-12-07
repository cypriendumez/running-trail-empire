"use client";

// ─────────────────────────────────────────────────────────────────────────────
//  « MON PASS » — coller son numéro, savoir jusqu'à quand on peut courir.
//
//  ⚠️ CE QUE CETTE CASE NE FAIT PAS, ET NE PEUT PAS FAIRE.
//  Elle ne VALIDE pas le numéro auprès de la fédération : l'API de contrôle de la FFA
//  est réservée aux entreprises labellisées répondant à son cahier des charges. Les
//  organisateurs, eux, scannent le QR code du pass. Laisser croire à une vérification
//  serait un mensonge dangereux — l'athlète se présenterait au retrait des dossards en
//  confiance sur la foi d'une pastille verte qui ne vaut rien. Le texte le dit à chaque
//  affichage, pas en petits caractères.
//
//  Ce que nous savons et que la fédération ignore, ce sont SES COURSES. On répond donc à
//  la question qu'il se pose vraiment : jusqu'à quand, et lesquelles.
// ─────────────────────────────────────────────────────────────────────────────
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CalendarCheck, Check, X, Loader2, Info } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { PPS_T } from "@/lib/pps/ppsI18n";
import { couvertureCourses, expirationDouteuse, ppsExpiration, formaterSaisieDate, saisieVersJour, jourVersSaisie, jourValide, type PpsStatus } from "@/lib/pps/status";
import { jourCivil } from "@/lib/time/fuseau";
import { useFuseau } from "@/lib/time/FuseauProvider";

const jourLisible = (iso: string, lang: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" });

/** Contrôle de FORME seulement : un numéro plausible, pas un numéro vérifié. */
const formeValide = (n: string) => /^[A-Z0-9-]{6,24}$/.test(n.trim().toUpperCase());

export function PpsVerifier({
  initial, courses,
}: { initial: PpsStatus | null; courses: { date: string; nom: string }[] }) {
  const fuseau = useFuseau();
  const { lang } = useT();
  const t = PPS_T[lang] ?? PPS_T.fr;

  const [numero, setNumero] = useState(initial?.number ?? "");
  // Ce que l'athlète tape (« 24/03/2027 ») et la date qu'on en tire, seulement si elle existe.
  // Une expiration enregistrée mais impossible (avant le 06/12/2026, la route en acceptait)
  // retombe sur la date d'obtention, comme le verdict de la carte d'état : sinon le champ
  // serait vide et un enregistrement effacerait le pass.
  const [saisieDate, setSaisieDate] = useState(jourVersSaisie(jourValide(initial?.expiresAt) ? initial.expiresAt : ppsExpiration(initial?.obtainedAt)));
  const champDate = useRef<HTMLInputElement>(null);
  const expiresAt = saisieVersJour(saisieDate) ?? "";
  const [licensed, setLicensed] = useState(initial?.licensed === true);
  const [etat, setEtat] = useState<"repos" | "envoi" | "ok" | "echec">("repos");

  // ⚠️ CE JOUR DÉCIDE D'UN VERDICT. Entre minuit et 2 h à Paris, le jour UTC est
  // celui de la veille : un pass expirant aujourd'hui aurait été déclaré encore
  // valable, ou l'inverse. On date sur le fuseau de l'athlète.
  const aujourdhui = jourCivil(new Date(), fuseau);
  // Le verdict se recalcule À LA SAISIE : l'athlète voit l'effet de sa date avant même
  // d'enregistrer. C'est ce qui transforme un formulaire en réponse.
  const res = useMemo(
    () => couvertureCourses({ expiresAt: expiresAt || null, obtainedAt: null, licensed }, courses, new Date(`${aujourdhui}T12:00:00`)),
    [expiresAt, licensed, courses, aujourdhui],
  );

  const numeroDouteux = numero.trim().length > 0 && !formeValide(numero);
  // Une date commencée mais incomplète ou impossible n'est JAMAIS enregistrée comme vide :
  // l'athlète croirait avoir noté son pass. On le dit, et on bloque l'envoi.
  const dateIncomplete = !licensed && saisieDate.length > 0 && !expiresAt;
  const anneeDouteuse = !licensed && expirationDouteuse(expiresAt, new Date(`${aujourdhui}T12:00:00`));
  const dateBancale = dateIncomplete && saisieDate.length >= 10;

  const [montrerErreurDate, setMontrerErreurDate] = useState(false);
  const enregistrer = async () => {
    if (dateIncomplete) { setMontrerErreurDate(true); champDate.current?.focus(); return; }
    setEtat("envoi");
    // ⚠️ LA RÉPONSE EST LUE (08/11/2026) : « Enregistré » s'affichait puis la page se
    // rechargeait même sur un refus ou une coupure — un coureur pouvait croire son pass
    // enregistré le jour de sa course.
    const res = await fetch("/api/pps", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expiresAt: expiresAt || null, number: numero || null, licensed }),
    }).catch(() => null);
    if (!res?.ok) { setEtat("echec"); return; }
    setEtat("ok");
    setTimeout(() => window.location.reload(), 600);
  };

  return (
    <div className="rounded-2xl border border-zinc-200/70 bg-white p-4 sm:p-6">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-white"><CalendarCheck className="h-4.5 w-4.5" /></span>
        <h2 className="text-[17px] font-semibold tracking-tight text-zinc-900">{t.verifTitre}</h2>
      </div>

      <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-zinc-200 p-3.5 transition-colors hover:bg-zinc-50">
        <input type="checkbox" checked={licensed} onChange={(e) => setLicensed(e.target.checked)}
               className="mt-0.5 h-4 w-4 rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500" />
        <span>
          <span className="block text-sm font-semibold text-zinc-900">{t.licencieCase}</span>
          <span className="block text-[12.5px] text-zinc-500">{t.licencieAide}</span>
        </span>
      </label>

      {!licensed && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pps-n" className="mb-1.5 block text-[12px] font-semibold text-zinc-500 first-letter:uppercase">{t.champNumero}</label>
            <input id="pps-n" value={numero} onChange={(e) => setNumero(e.target.value)}
                   placeholder="PA00A000AA0" spellCheck={false} autoComplete="off"
                   className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider outline-none focus:ring-2 ${numeroDouteux ? "border-amber-400 focus:border-amber-500 focus:ring-amber-500/20" : "border-zinc-200 focus:border-emerald-500 focus:ring-emerald-500/20"}`} />
            <p className={`mt-1 text-[11.5px] ${numeroDouteux ? "text-amber-600" : "text-zinc-400"}`}>
              {numeroDouteux ? t.numeroFormat : t.champNumeroAide}
            </p>
          </div>
          <div>
            <label htmlFor="pps-e" className="mb-1.5 block text-[12px] font-semibold text-zinc-500 first-letter:uppercase">{t.champDate}</label>
            <input id="pps-e" type="text" inputMode="numeric" value={saisieDate}
                   ref={champDate} placeholder={t.champDateExemple} autoComplete="off" aria-describedby="pps-e-aide"
                   aria-invalid={dateBancale || (montrerErreurDate && dateIncomplete)}
                   onChange={(e) => { setSaisieDate(formaterSaisieDate(e.target.value)); setMontrerErreurDate(false); }}
                   className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm tracking-wider outline-none focus:ring-2 ${dateBancale || (montrerErreurDate && dateIncomplete) ? "border-rose-400 focus:border-rose-500 focus:ring-rose-500/20" : "border-zinc-200 focus:border-emerald-500 focus:ring-emerald-500/20"}`} />
            {/* Relié au champ, et lu dès qu'il signale une erreur : « invalide » seul ne dit pas pourquoi. */}
            <p id="pps-e-aide" role={dateBancale || (montrerErreurDate && dateIncomplete) ? "alert" : anneeDouteuse ? "status" : undefined}
               className={`mt-1 text-[11.5px] ${dateBancale || (montrerErreurDate && dateIncomplete) ? "text-rose-600" : "text-zinc-400"}`}>
              {dateBancale || (montrerErreurDate && dateIncomplete) ? t.dateInvalide : anneeDouteuse ? <span className="font-medium text-amber-600">{t.anneeDouteuse}</span> : t.champDateAide}
            </p>
          </div>
        </div>
      )}

      {/* ── LA RÉPONSE ─────────────────────────────────────────────────────── */}
      <div className="mt-5 rounded-2xl bg-zinc-50 p-4 ring-1 ring-zinc-200/70">
        <p className={`text-[15px] font-semibold leading-snug ${!licensed && res.expire ? "text-rose-700" : "text-zinc-900"}`}>
          {licensed ? t.jusquALicencie
            : res.derniereDate && res.expire ? t.jusquAExpire(jourLisible(res.derniereDate, lang))
            : res.derniereDate ? t.jusquA(jourLisible(res.derniereDate, lang))
            : t.jusquAInconnu}
        </p>

        {(licensed || res.derniereDate) && (
          <div className="mt-4">
            <p className="text-[11px] font-semibold text-zinc-400 first-letter:uppercase">{t.mesCourses}</p>
            {res.courses.length === 0 ? (
              <Link href="/dashboard/races" className="mt-2 block text-[13px] text-zinc-500 underline decoration-zinc-300 underline-offset-2 hover:text-zinc-800">{t.aucuneCourse}</Link>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {res.courses.slice(0, 6).map((c, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-[13.5px]">
                    <span className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full ${c.couverte ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
                      {c.couverte ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                    </span>
                    {/* Sur téléphone, le nom prenait la place de la date et du verdict : « Cor… ».
                        Le nom a sa ligne, la date et le verdict la suivante. */}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-zinc-800">{c.nom}</span>
                      <span className="block text-[12px] text-zinc-500">
                        {jourLisible(c.date, lang)} · <span className={`font-semibold ${c.couverte ? "text-emerald-600" : "text-rose-600"}`}>{c.couverte ? t.couverte : t.nonCouverte}</span>
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Le rappel est DANS la réponse, pas en note de bas de page : c'est lui qui
            empêche l'athlète de prendre une pastille verte pour une validation. */}
        <p className="mt-4 flex gap-2 text-[11.5px] leading-relaxed text-zinc-500">
          <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />{t.pasDeVerification}
        </p>
      </div>

      <button onClick={enregistrer} disabled={etat === "envoi"} className="btn-brand mt-5 disabled:opacity-60">
        {etat === "envoi" ? <Loader2 className="h-4 w-4 animate-spin" /> : etat === "ok" ? <Check className="h-4 w-4" /> : null}
        {etat === "ok" ? t.enregistre : t.enregistrer}
      </button>
      {etat === "echec" && <p role="alert" className="mt-2 text-sm text-red-600">{t.echecEnregistrement}</p>}
    </div>
  );
}
