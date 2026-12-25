"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Activity, ArrowLeftRight, Check, ChevronRight, HeartPulse, Minus, Watch, X } from "lucide-react";
import { LISTE_I18N } from "@/lib/watch/listeI18n";
import { LIGNE_INTERVALS, pasEncore, lignesMontres, type Apport, type EtatLigne, type Ligne, type LigneId } from "@/lib/watch/listeLiaisons";
import type { Lang } from "@/lib/i18n/base";

/**
 * MONTRES ET SERVICES, UNE LIGNE CHACUN (25/12/2026).
 *
 * Demande de Cyprien : que l'écran ressemble à une application de téléphone, simple et lisible. On cherche
 * sa marque, on appuie ; une feuille monte du bas, dit ce qui arrivera, et porte UN bouton.
 *
 * ⚠️ Le contenu de la feuille (`geste`) vient de la page : pour tout ce qui passe par intervals.icu, il DOIT
 * contenir l'encadré `DonneesDemandees` avant le bouton (conditions d'API, clause 5.2).
 * ⚠️ `etats` vient du serveur. Une ligne absente est « à relier » ; une lecture en panne se passe `illisible`.
 */
export function ListeMontres({ lang, etats, polarDirect, garminDirect = false, hammerheadDirect = false, geste }: {
  lang: Lang;
  etats: Partial<Record<LigneId, EtatLigne>>;
  polarDirect: boolean;
  garminDirect?: boolean;
  hammerheadDirect?: boolean;
  geste: (ligne: Ligne, etat: EtatLigne) => ReactNode;
}) {
  const t = LISTE_I18N[lang] ?? LISTE_I18N.fr;
  const [ouverte, setOuverte] = useState<Ligne | null>(null);
  const etatDe = (l: Ligne): EtatLigne => etats[l.id] ?? "aRelier";
  // Ce qui marche déjà passe en premier : c'est ce qu'on vient vérifier.
  const montres = lignesMontres({ polarDirect, garminDirect, hammerheadDirect }).sort((a, b) => Number(etatDe(b) === "reliee") - Number(etatDe(a) === "reliee"));

  return (
    <div className="space-y-7">
      <Bloc titre={t.montres}>{montres.map((l) => <Rangee key={l.id} l={l} etat={etatDe(l)} t={t} onOuvrir={() => setOuverte(l)} />)}</Bloc>
      <Bloc titre={t.services}><Rangee l={LIGNE_INTERVALS} etat={etatDe(LIGNE_INTERVALS)} t={t} onOuvrir={() => setOuverte(LIGNE_INTERVALS)} /></Bloc>
      <section>
        <h2 className="px-1 text-[13px] font-medium text-zinc-500">{t.pasEncore}</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {pasEncore(hammerheadDirect).map((nom) => <li key={nom} className="rounded-full bg-zinc-100 px-3 py-1.5 text-sm text-zinc-600">{nom}</li>)}
        </ul>
        <p className="mt-2 px-1 text-[13px] text-zinc-500">{t.pasEncoreAide}</p>
      </section>
      {ouverte && <Feuille ligne={ouverte} etat={etatDe(ouverte)} t={t} onFermer={() => setOuverte(null)}>{geste(ouverte, etatDe(ouverte))}</Feuille>}
    </div>
  );
}

type Textes = (typeof LISTE_I18N)["fr"];

function Bloc({ titre, children }: { titre: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="px-1 text-[13px] font-medium text-zinc-500">{titre}</h2>
      <ul className="mt-2 divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">{children}</ul>
    </section>
  );
}

/** Le mot-symbole de la marque dans une plaque large ; sans logo autorisé, un pictogramme neutre. */
function Plaque({ l }: { l: Ligne }) {
  return (
    <span aria-hidden="true" className="flex h-11 w-14 min-[380px]:w-[72px] shrink-0 items-center justify-center rounded-xl bg-zinc-50">
      {l.logo
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={l.logo} alt="" className="max-h-4 w-auto max-w-[44px] min-[380px]:max-w-[54px] object-contain" />
        : l.id === "intervals" ? <ArrowLeftRight className="h-5 w-5 text-zinc-500" /> : <Watch className="h-5 w-5 text-zinc-500" />}
    </span>
  );
}

const nomApport = (a: Apport, t: Textes) => (a === "seances" ? t.seances : a === "sante" ? t.sante : t.plan);

function Rangee({ l, etat, t, onOuvrir }: { l: Ligne; etat: EtatLigne; t: Textes; onOuvrir: () => void }) {
  const titre = (etat === "aRelier" ? t.aRelierTitre : t.gerer).replace("{nom}", l.nom);
  const precision = etat === "reliee" ? t.reliee : etat === "illisible" ? t.illisible : null;
  return (
    <li>
      <button type="button" onClick={onOuvrir}
        aria-label={precision ? titre + " (" + precision + ")" : titre}
        className="flex min-h-[72px] w-full items-center gap-3.5 px-3.5 py-3 text-left transition-colors hover:bg-zinc-50 active:bg-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600">
        <Plaque l={l} />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-zinc-900">{l.nom}</span>
          <span className="mt-0.5 block text-[13px] leading-snug text-zinc-500">{l.apports.map((a) => nomApport(a, t)).join(", ")}</span>
        </span>
        {etat === "aRelier" ? (
          <span className="shrink-0 rounded-full bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800">{t.relier}</span>
        ) : (
          <span className={`flex shrink-0 items-center gap-1 text-sm font-medium ${etat === "reliee" ? "text-emerald-700" : "text-zinc-500"}`}>
            {etat === "reliee" && <Check className="h-4 w-4" strokeWidth={2.5} />}
            {etat === "reliee" ? t.reliee : t.illisible}
            <ChevronRight className="h-4 w-4 text-zinc-400" />
          </span>
        )}
      </button>
    </li>
  );
}

/** `<dialog>` natif : le clavier reste dedans, Échap ferme, le reste de la page est inerte, sans code à nous. */
function Feuille({ ligne, etat, t, onFermer, children }: { ligne: Ligne; etat: EtatLigne; t: Textes; onFermer: () => void; children: ReactNode }) {
  const boite = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = boite.current;
    if (d && !d.open) d.showModal();
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = avant; };
  }, []);
  const a = (x: Apport) => ligne.apports.includes(x);
  return (
    <dialog ref={boite} aria-labelledby={id} onClose={onFermer}
      onClick={(e) => { if (e.target === e.currentTarget) boite.current?.close(); }}
      className="m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-0 text-left text-zinc-900 backdrop:bg-black/40 sm:m-auto sm:max-w-md sm:rounded-3xl">
      <div className="px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5">
        <div className="flex items-center gap-3.5">
          <Plaque l={ligne} />
          <h2 id={id} className="min-w-0 flex-1 text-lg font-semibold">{etat === "aRelier" ? t.aRelierTitre.replace("{nom}", ligne.nom) : ligne.nom}</h2>
          <button type="button" onClick={() => boite.current?.close()} aria-label={t.fermer}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-zinc-100"><X className="h-5 w-5" /></button>
        </div>
        <p className="mt-3 text-[15px] text-zinc-600">{ligne.id === "intervals" ? t.intervalsLui : ligne.voie === "direct" ? t.direct : ligne.voie === "companion" ? t.parCompanion : t.parIntervals}</p>
        <h3 className="mt-5 text-[13px] font-medium text-zinc-500">{t.arrive}</h3>
        <ul className="mt-2.5 space-y-3">
          <Point icone={<Activity className="h-5 w-5" />} oui>{t.seancesD}</Point>
          <Point icone={a("sante") ? <HeartPulse className="h-5 w-5" /> : <Minus className="h-5 w-5" />} oui={a("sante")}>{a("sante") ? t.santeD : t.sansSante}</Point>
          <Point icone={a("plan") ? <Watch className="h-5 w-5" /> : <Minus className="h-5 w-5" />} oui={a("plan")}>{a("plan") ? t.planD : t.sansPlan}</Point>
        </ul>
        <div className="mt-6">{children}</div>
      </div>
    </dialog>
  );
}

function Point({ icone, oui, children }: { icone: ReactNode; oui: boolean; children: ReactNode }) {
  return <li className={`flex items-center gap-3 text-[15px] ${oui ? "text-zinc-800" : "text-zinc-500"}`}><span aria-hidden="true" className={oui ? "text-emerald-700" : "text-zinc-400"}>{icone}</span>{children}</li>;
}
