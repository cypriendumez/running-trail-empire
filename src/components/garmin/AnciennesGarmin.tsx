"use client";
/**
 * « RETROUVE TES ANCIENNES COURSES » (26/12/2026, demande de Cyprien) : trois gestes, le logo de la marque, le vrai bouton de
 * Garmin montré tel qu'il est. Le fichier est lu sur l'appareil pour montrer ce qui sera ajouté ; rien ne part avant l'accord
 * du coureur, donné par le dernier bouton.
 * ⚠️ SUR ORDINATEUR SEULEMENT : Garmin masque ce bouton dès que sa page fait 991 px de large ou moins (feuille de style lue le
 * 26/12/2026). En dessous, l'écran le dit au lieu d'y envoyer le coureur.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChevronRight, ExternalLink, FileUp, Monitor } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { BOUTON_VERT, LogoMarque } from "@/components/watch/TuileMarque";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { Lang } from "@/lib/i18n/base";
import { lireCsvGarmin, resumeCsv, TAILLE_MAX_CSV, type LectureCsv } from "@/lib/garmin/csv";
import { ANCIENNES_I18N, type TextesAnciennes } from "./anciennesI18n";

/**
 * La liste des activités du site, où se trouve le bouton d'export. ⚠️ JAMAIS `/app/activities` en direct : Garmin réserve cette
 * adresse à son appli iPhone (son fichier apple-app-site-association, lu le 26/12/2026), et l'appli n'a pas d'export. On passe
 * par la page de connexion, celle vers laquelle Garmin renvoie lui-même ; elle mène à la liste.
 */
export const ACTIVITES_GARMIN = "https://connect.garmin.com/signin/?service=https%3A%2F%2Fconnect.garmin.com%2Fapp%2Factivities";
const JOURS_UTILES = 28;
const GRAND = "hidden min-[992px]:block", PETIT = "min-[992px]:hidden";
const SECOND = "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 disabled:opacity-60";
const LOGOS = [["coros.png", "COROS"], ["suunto.svg", "Suunto"], ["polar.svg", "Polar"], ["wahoo.svg", "Wahoo"], ["huawei.svg", "Huawei"], ["amazfit.svg", "Amazfit"]] as const;

type Erreur = keyof TextesAnciennes["err"];
const TROP_LOURD: Erreur = "taille", ILLISIBLE: Erreur = "format", PANNE: Erreur = "serveur";
/** Une cause qui a un remède mène au bon endroit. */
const REMEDE: Partial<Record<Erreur, string>> = { session: "/login", accord: "/consentement" };
type Fichier = { texte: string; lu: Extract<LectureCsv, { ok: true }> };
type Bilan = { ajoutees: number; corrigees: number; dejaLa: number; refus: number; plan: boolean };

export function LienAnciennesGarmin({ lang }: { lang: Lang }) {
  const d = ANCIENNES_I18N[lang] ?? ANCIENNES_I18N.fr;
  return (
    <Link href="/dashboard/sync/garmin" className="flex max-w-3xl items-center gap-4 rounded-2xl border border-zinc-200 bg-white p-4 transition-colors hover:border-zinc-300 hover:bg-zinc-50">
      <span className="flex w-20 shrink-0 justify-center [&_img]:h-auto [&_img]:w-20"><LogoMarque nom="Garmin" petit /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-zinc-900">{d.lien}</span>
        <span className="mt-0.5 block text-xs text-zinc-500"><span className={GRAND}>{d.lienSous}</span><span className={PETIT}>{d.telSous}</span></span>
      </span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-zinc-400" />
    </Link>
  );
}

/** L'en-tête de la page de Garmin, redessiné : le coureur sait quoi chercher avant d'y aller. */
function ApercuGarmin({ d }: { d: TextesAnciennes }) {
  return (
    <div aria-hidden="true" className="mt-3 overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="flex items-center justify-between gap-3 px-3 py-3">
        <span className="min-w-0 truncate text-sm text-zinc-900">{d.activites}</span>
        <span className="shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-zinc-900 ring-2 ring-emerald-600">{d.exporter}</span>
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="flex items-center gap-3 border-t border-zinc-100 px-3 py-2.5">
          <span className="h-6 w-6 shrink-0 rounded-full bg-orange-500" />
          <span className="h-2 w-24 rounded-full bg-zinc-200" />
          <span className="ml-auto h-2 w-10 rounded-full bg-zinc-200" />
        </div>
      ))}
    </div>
  );
}

function Etape({ n, titre, sous, faite, derniere, children }: { n: number; titre: string; sous: string; faite?: boolean; derniere?: boolean; children?: ReactNode }) {
  return (
    <li className="relative flex gap-4 pb-8 last:pb-0">
      {!derniere && <span aria-hidden="true" className="absolute bottom-1 left-4 top-10 w-px bg-zinc-200" />}
      <span aria-hidden="true" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${faite ? "bg-emerald-600 text-white" : "bg-zinc-900 text-white"}`}>
        {faite ? <Check className="h-4 w-4" /> : n}
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <h2 className="text-base font-semibold text-zinc-900">{titre}</h2>
        <p className="mt-1 text-sm text-zinc-500">{sous}</p>
        {children}
      </div>
    </li>
  );
}

export function AnciennesGarmin({ enMiles = false }: { enMiles?: boolean }) {
  const { lang } = useT();
  const d = ANCIENNES_I18N[lang] ?? ANCIENNES_I18N.fr;
  const [ouvert, setOuvert] = useState(false);
  const [miles, setMiles] = useState(enMiles);
  const [fichier, setFichier] = useState<Fichier | null>(null);
  const [cause, setCause] = useState<Erreur | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [bilan, setBilan] = useState<Bilan | null>(null);
  const champ = useRef<HTMLInputElement>(null), titre = useRef<HTMLHeadingElement>(null);
  // L'écran change sous le doigt : le focus va au nouveau titre, sinon le lecteur d'écran se perd.
  const vue = bilan ? "bilan" : fichier ? "resume" : "etapes", precedente = useRef(vue);
  useEffect(() => { if (precedente.current !== vue) { precedente.current = vue; titre.current?.focus(); } }, [vue]);

  const lire = (texte: string, parMiles: boolean, bascule = false) => {
    const lu = lireCsvGarmin(texte, { aujourdhui: new Date().toLocaleDateString("sv-SE"), miles: parMiles });
    if (!lu.ok) { setFichier(null); setCause(lu.cause); return; }
    // Aucune course plausible dans cette unité, mais dans l'autre oui : c'est l'autre.
    if (!lu.courses.length && lu.illisibles > 0 && !bascule) {
      const autre = lireCsvGarmin(texte, { aujourdhui: new Date().toLocaleDateString("sv-SE"), miles: !parMiles });
      if (autre.ok && autre.courses.length) { setMiles(!parMiles); lire(texte, !parMiles, true); return; }
    }
    const vide: Erreur | null = lu.courses.length ? null : lu.illisibles > 0 ? "format" : "aucune";
    setCause(vide);
    if (vide) { setFichier(null); return; }
    setFichier({ texte, lu });
  };

  async function choisir(f: File | undefined) {
    if (!f) return;
    if (f.size > TAILLE_MAX_CSV) { setFichier(null); setCause(TROP_LOURD); return; }
    try { lire(await f.text(), miles); } catch { setFichier(null); setCause(ILLISIBLE); }
  }

  async function ajouter() {
    if (!fichier || envoi) return;
    setEnvoi(true); setCause(null);
    try {
      const r = await fetch("/api/garmin/anciennes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv: fichier.texte, miles }) });
      const j = (await r.json().catch(() => null)) as (Partial<Bilan> & { error?: string }) | null;
      if (r.ok && typeof j?.ajoutees === "number") setBilan({ ajoutees: j.ajoutees, corrigees: j.corrigees ?? 0, dejaLa: j.dejaLa ?? 0, refus: j.refus ?? 0, plan: j.plan === true });
      else setCause(j?.error && j.error in d.err ? (j.error as Erreur) : PANNE);
    } catch { setCause(PANNE); }
    setEnvoi(false);
  }

  const jour = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const nombre = (n: number) => n.toLocaleString(lang);
  const resume = fichier ? resumeCsv(fichier.lu.courses) : null;
  const jours = resume?.du ? Math.round((Date.parse(new Date().toLocaleDateString("sv-SE")) - Date.parse(resume.du)) / 86_400_000) + 1 : 0;
  const alerte = cause && (
    <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      {REMEDE[cause] ? <Link href={REMEDE[cause]} className="underline underline-offset-2">{d.err[cause]}</Link> : d.err[cause]}
    </p>
  );
  const change = bilan && bilan.ajoutees + bilan.corrigees > 0;

  return (
    <div className="mx-auto max-w-lg">
      <Link href="/dashboard/sync" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900"><ArrowLeft aria-hidden="true" className="h-4 w-4" /> {d.retour}</Link>

      <div className="mt-2 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-8">
        <div aria-hidden="true" className="flex items-center justify-center gap-3">
          <span className="flex h-16 w-32 items-center justify-center rounded-2xl border border-zinc-200 px-4"><LogoMarque nom="Garmin" petit /></span>
          <span className="flex w-10 items-center justify-between">{[0, 1, 2].map((i) => <span key={i} className={`h-1.5 w-1.5 rounded-full ${bilan ? "bg-emerald-600" : "bg-zinc-300"}`} />)}</span>
          <Logo size={64} />
        </div>
        <input ref={champ} type="file" accept=".csv,text/csv" className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => { void choisir(e.target.files?.[0]); e.target.value = ""; }} />

        {bilan ? (
          <div className="mt-6 text-center">
            <h1 ref={titre} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-zinc-900 outline-none">{bilan.ajoutees === 0 && bilan.corrigees > 0 ? d.corrigees(bilan.corrigees).replace(/\.$/, "") : d.ajoutees(bilan.ajoutees)}</h1>
            <div className="mt-2 space-y-1 text-sm text-zinc-600">
              {change && <p>{bilan.plan ? d.planOk : d.planAttend}</p>}
              {bilan.ajoutees > 0 && bilan.corrigees > 0 && <p>{d.corrigees(bilan.corrigees)}</p>}
              {change && bilan.dejaLa > 0 && <p>{d.deja(bilan.dejaLa)}</p>}
              {bilan.refus > 0 && <p className="text-amber-800">{d.refusees(bilan.refus)}</p>}
            </div>
            <Link href="/dashboard/calendrier" className={`mt-6 w-full ${BOUTON_VERT}`}>{d.voirPlan}</Link>
          </div>
        ) : fichier && resume ? (
          <div className="mt-6 text-center">
            <h1 ref={titre} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-zinc-900 outline-none">{d.trouvees(resume.nombre)}</h1>
            <p className="mt-1 text-sm text-zinc-500">{d.periode.replace("{a}", jour(resume.du!)).replace("{b}", jour(resume.au!))}</p>
            <dl className="mt-5 grid grid-cols-2 divide-x divide-zinc-200 rounded-2xl border border-zinc-200 py-4">
              {([[resume.km, d.total], [resume.plusLongue, d.longue]] as const).map(([v, nom]) => (
                <div key={nom} className="flex flex-col-reverse px-2"><dt className="mt-0.5 text-xs text-zinc-500">{nom}</dt><dd className="text-xl font-semibold tabular-nums text-zinc-900">{nombre(v)} km</dd></div>
              ))}
            </dl>
            {/* L'unité n'est PAS écrite dans le fichier : se tromper fausse toutes les distances, donc on la montre toujours. */}
            <fieldset className="mt-4" disabled={envoi}>
              <legend className="mx-auto text-xs text-zinc-500">{d.unite}</legend>
              <div className="mx-auto mt-2 grid max-w-56 grid-cols-2 gap-1 rounded-xl bg-zinc-100 p-1">
                {([[false, "km"], [true, d.miles]] as const).map(([v, nom]) => (
                  <label key={nom} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg text-sm font-medium focus-within:ring-2 focus-within:ring-emerald-600 ${miles === v ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600"}`}>
                    <input type="radio" name="unite-garmin" checked={miles === v} onChange={() => { setMiles(v); lire(fichier.texte, v); }} className="sr-only" />{nom}
                  </label>
                ))}
              </div>
            </fieldset>
            {jours > 0 && jours < JOURS_UTILES && <p className="mt-4 rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-700">{d.court(jours)}</p>}
            <p className="mt-3 text-xs text-zinc-500">{[fichier.lu.autresSports > 0 && d.sports, fichier.lu.anciennes > 0 && d.anciennes, fichier.lu.illisibles > 0 && d.illisibles(fichier.lu.illisibles)].filter(Boolean).join(" ")}</p>
            {alerte}
            <button type="button" onClick={ajouter} disabled={envoi} aria-busy={envoi} className={`mt-5 w-full ${BOUTON_VERT}`}>{envoi ? d.ajout : d.ajouter(resume.nombre)}</button>
            <button type="button" onClick={() => champ.current?.click()} disabled={envoi} className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-zinc-600 underline underline-offset-2 disabled:opacity-60">{d.autre}</button>
          </div>
        ) : (
          <>
            <div className="mt-6 text-center">
              <h1 ref={titre} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-zinc-900 outline-none">{d.titre}</h1>
              <p className={`mx-auto mt-2 max-w-sm text-sm leading-relaxed text-zinc-600 ${GRAND}`}>{d.intro}</p>
            </div>
            <div className={`mt-6 ${PETIT}`}>
              <div className="rounded-2xl bg-zinc-50 p-4">
                <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900"><Monitor aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-700" /> {d.telT}</h2>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">{d.telTexte}</p>
                <p className="mt-3 text-sm font-semibold text-zinc-900">pacevo.fr</p>
                <p className="mt-0.5 text-sm text-zinc-700">{d.retour} › {d.lien}</p>
              </div>
              {/* Une largeur n'est pas un appareil : fenêtre en demi-écran ou zoom, avec une souris, c'est déjà un ordinateur. */}
              <p className="mt-4 hidden text-sm font-medium leading-relaxed text-zinc-900 [@media(pointer:fine)]:block">{d.telFenetre}</p>
              <p className="mt-4 text-sm leading-relaxed text-zinc-600">{d.telSans}</p>
              {alerte}
              <button type="button" onClick={() => champ.current?.click()} className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-zinc-600 underline underline-offset-2">{d.telFichier}</button>
            </div>
            <ol className={`mt-8 ${GRAND}`}>
              <Etape n={1} titre={d.e1} sous={d.e1Sous} faite={ouvert}>
                <a href={ACTIVITES_GARMIN} target="_blank" rel="noopener noreferrer" onClick={() => setOuvert(true)} className={`mt-3 ${ouvert ? SECOND : `w-full ${BOUTON_VERT}`}`}>{d.e1Bouton} <ExternalLink aria-hidden="true" className="h-4 w-4" /></a>
              </Etape>
              <Etape n={2} titre={d.e2} sous={d.e2Sous}><ApercuGarmin d={d} /></Etape>
              <Etape n={3} titre={d.e3} sous={d.e3Sous} derniere>
                <button type="button" onClick={() => champ.current?.click()} className={`mt-3 ${ouvert ? `w-full ${BOUTON_VERT}` : SECOND}`}><FileUp aria-hidden="true" className="h-4 w-4" /> {d.e3Bouton}</button>
                {alerte}
              </Etape>
            </ol>
          </>
        )}
      </div>

      {vue === "etapes" && (
        <section className="mt-4 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-8">
          <h2 className="text-base font-semibold text-zinc-900">{d.autresT}</h2>
          <ul className="mt-4 grid grid-cols-3 items-center gap-x-6 gap-y-5">
            {LOGOS.map(([f, nom]) => (
              // eslint-disable-next-line @next/next/no-img-element
              <li key={f} className="flex justify-center"><img src={`/brands/${f}`} alt={nom} className="h-6 w-full object-contain" /></li>
            ))}
          </ul>
          <p className="mt-5 text-sm text-zinc-600">{d.autresTexte}</p>
          <Link href="/dashboard/sync" className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-emerald-700">{d.autresLien} <ChevronRight aria-hidden="true" className="h-4 w-4" /></Link>
        </section>
      )}
    </div>
  );
}
