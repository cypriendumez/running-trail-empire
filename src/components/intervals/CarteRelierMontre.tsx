"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { OB } from "@/app/onboarding/onboardingI18n";
import { marqueDe, type MarqueId } from "@/app/onboarding/marquesMontre";
import { GestesMontre } from "./GestesMontre";
import { GrilleMarques } from "./GrilleMarques";
import { EVENEMENT_IMPORT_DEMANDE, demanderPremierImport } from "@/lib/intervals/premierImport";
import type { Lang } from "@/lib/i18n/translations";

/** L'import est dû, et AutoSync s'y met tout de suite. */
function relancerImport() {
  demanderPremierImport(window.localStorage);
  window.dispatchEvent(new Event(EVENEMENT_IMPORT_DEMANDE));
}

/**
 * LE DERNIER GESTE DE L'INSCRIPTION : RELIER SA MONTRE (22/12/2026).
 *
 * Pacevo est autorisé, mais intervals.icu ne reçoit encore rien tant que la montre n'y est pas
 * reliée. La carte s'affiche tant qu'aucune séance n'est arrivée : c'est le SERVEUR qui le dit,
 * jamais la marque. Autorisé depuis Sync Montre, cookie expiré, onglet fermé, autre appareil : la
 * marque se perd, le geste reste à faire. La carte la redemande alors.
 *
 * ⚠️ L'IMPORT EST REDEMANDÉ AU RETOUR. Celui qui part juste après l'autorisation ne trouve rien
 * (la montre n'est pas encore reliée) et, après cinq essais vides, AutoSync attend six heures :
 * la personne aurait relié sa montre et regardé une page vide tout l'après-midi.
 */
export function CarteRelierMontre({ lang, marque, onMarque }: { lang: Lang; marque: MarqueId | null; onMarque: (m: MarqueId) => void }) {
  const m = marqueDe(marque);
  const cid = useId();
  const [cherche, setCherche] = useState(false);
  // La grille reste affichée après le choix : un mauvais appui se corrige, et les flèches du clavier ne la font pas disparaître.
  const [grille, setGrille] = useState(marque === null);
  const parti = useRef(false);
  const tr = (k: string, v?: Record<string, string | number>) => {
    let s = (OB[lang] ?? OB.fr)[k] ?? OB.fr[k] ?? k;
    if (v) for (const key in v) s = s.split(`{${key}}`).join(String(v[key]));
    return s;
  };

  useEffect(() => {
    const chercher = () => { relancerImport(); setCherche(true); };
    // Il faut avoir réellement QUITTÉ la page : un onglet ouvert en arrière-plan n'est pas un départ.
    let absent = false;
    const surVisibilite = () => {
      if (document.visibilityState === "hidden") { absent = parti.current; return; }
      if (!absent) return;
      absent = false; parti.current = false;
      chercher();
    };
    document.addEventListener("visibilitychange", surVisibilite);
    return () => document.removeEventListener("visibilitychange", surVisibilite);
  }, []);

  return (
    <section aria-labelledby="relier-montre-t" className="rounded-2xl border border-emerald-200 bg-white p-5 sm:p-6">
      <p className="flex items-center gap-2 text-sm font-medium text-emerald-800">
        <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-600" />{tr("mAutorise")}
      </p>
      <h2 id="relier-montre-t" className="mt-3 text-lg font-semibold text-zinc-900">
        {m?.chemin === "companion" ? tr("mEtape2Apple") : m?.nom ? tr("mEtape2Lien", { m: m.nom }) : tr("wStep2")}
      </h2>
      <p className="mb-4 mt-1 max-w-prose text-sm leading-relaxed text-zinc-600">{tr("mDejaReliee")}</p>
      {grille
        ? <div className="mb-5"><GrilleMarques tr={tr} cid={cid} marque={marque} onMarque={onMarque} sansAucune /></div>
        : <button type="button" onClick={() => setGrille(true)} className="-mt-2 mb-4 text-sm text-zinc-500 underline underline-offset-2 hover:text-zinc-900">{tr("mChanger")}</button>}
      {m && <GestesMontre tr={tr} m={m} onPartir={() => { parti.current = true; }} onFait={() => { relancerImport(); setCherche(true); }} />}
      {cherche && <p role="status" className="mt-4 max-w-prose rounded-xl bg-zinc-100 px-4 py-3 text-sm leading-relaxed text-zinc-700">{tr("mCherche")}</p>}
      {m?.chemin === "companion" && (
        <p className="mt-4 max-w-prose text-sm font-medium leading-relaxed text-emerald-950">{tr("mAppleApres")}</p>
      )}
    </section>
  );
}
