"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { OB } from "@/app/onboarding/onboardingI18n";
import { marqueDe, type MarqueId } from "@/app/onboarding/marquesMontre";
import { GARMIN_I18N } from "@/components/garmin/garminI18n";
import { GestesMontre } from "./GestesMontre";
import { GrilleMarques } from "./GrilleMarques";
import { EVENEMENT_IMPORT_DEMANDE, demanderPremierImport } from "@/lib/intervals/premierImport";
import type { Lang } from "@/lib/i18n/translations";
import type { Liaison } from "@/lib/watch/liaison";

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
 *
 * 23/12/2026 : LA CARTE RÉPOND. À l'affichage, au retour sur l'onglet et sur « C'est fait », elle
 * demande à `/api/watch/status?marque=…` ce qu'intervals.icu dit de la carte de cette marque
 * (`lib/watch/liaison`). Reliée : elle le dit et replie ses étapes, au lieu de redemander un geste
 * déjà fait. Pas encore : elle dit quoi regarder, AVANT les étapes. Inconnu (Apple Watch, lecture en panne) : le
 * texte d'attente d'avant, aucun verdict. Un appel par geste de la personne, jamais en boucle.
 * La carte reste affichée tant qu'aucune séance n'est arrivée : c'est toujours le serveur qui la retire.
 *
 * 25/12/2026 : `autre`. Dans l'onglet « Ma montre », la même carte sert à relier une AUTRE montre ou à
 * revoir les gestes (elle remplace l'étape générique à fausse maquette). « Dernière étape » y serait faux.
 */
export function CarteRelierMontre({ lang, marque, onMarque, autre = false, envoiCompris = true }: { lang: Lang; marque: MarqueId | null; onMarque: (m: MarqueId) => void; autre?: boolean; envoiCompris?: boolean }) {
  const m = marqueDe(marque);
  const cid = useId();
  const [cherche, setCherche] = useState(false);
  // La grille reste affichée après le choix : un mauvais appui se corrige, et les flèches du clavier ne la font pas disparaître.
  const [grille, setGrille] = useState(marque === null);
  const parti = useRef(false);
  // `"verifie"` pendant la lecture ; `null` quand intervals.icu n'a rien dit d'exploitable.
  const [liaison, setLiaison] = useState<Liaison | "verifie" | null>(null);
  const [revoir, setRevoir] = useState(false);
  const tour = useRef(0);
  const verifier = useCallback(async (id: MarqueId | null) => {
    const moi = ++tour.current;
    // L'Apple Watch n'a aucune carte chez intervals.icu : rien à demander.
    if (!id || id === "apple") { setLiaison(null); return; }
    setLiaison("verifie");
    let lue: Liaison | null = null;
    try {
      const r = await fetch(`/api/watch/status?marque=${id}`, { cache: "no-store" });
      const j = r.ok ? await r.json() : null;
      const l = j?.liaison;
      if (l && (l.etat === "reliee" || l.etat === "pasEncore") && Array.isArray(l.manque)) lue = l as Liaison;
    } catch { /* réseau coupé : aucun verdict, le texte d'attente reste */ }
    // Une réponse arrivée après un changement de marque ne parle plus de la bonne montre.
    if (moi === tour.current) setLiaison(lue);
  }, []);
  const marqueCourante = useRef(marque);
  useEffect(() => { marqueCourante.current = marque; setRevoir(false); void verifier(marque); }, [marque, verifier]);
  const tr = (k: string, v?: Record<string, string | number>) => {
    let s = (OB[lang] ?? OB.fr)[k] ?? OB.fr[k] ?? k;
    if (v) for (const key in v) s = s.split(`{${key}}`).join(String(v[key]));
    return s;
  };

  useEffect(() => {
    const chercher = () => { relancerImport(); setCherche(true); void verifier(marqueCourante.current); };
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
  }, [verifier]);

  const lue = liaison && liaison !== "verifie" ? liaison : null;
  const reliee = lue?.etat === "reliee";
  const nom = lue?.nom ?? m?.nom ?? null;
  // Reliée et rien de décoché : les étapes n'ont plus rien à apprendre, on les replie.
  const etapes = !reliee || revoir || (lue?.manque.some((x) => envoiCompris || (x !== "envoi" && x !== "accordEnvoi")) ?? false);

  return (
    <section aria-labelledby="relier-montre-t" className={`max-w-3xl rounded-2xl border bg-white p-5 sm:p-6 ${autre ? "border-zinc-200" : "border-emerald-200"}`}>
      {!autre && (
        <p className="mb-3 flex items-center gap-2 text-sm font-medium text-emerald-800">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-600" />{reliee && nom ? tr("mAutoriseSeul") : tr("mAutorise")}
        </p>
      )}
      <h2 id="relier-montre-t" className={`text-lg font-semibold text-zinc-900 ${autre ? "mb-4" : ""}`}>
        {reliee && nom ? tr("mRelieeTitre", { m: nom }) : m?.chemin === "companion" ? tr("mEtape2Apple") : m?.nom ? tr("mEtape2Lien", { m: m.nom }) : tr("wStep2")}
      </h2>
      {reliee && nom ? (
        <div role="status" className="mb-4 mt-1 max-w-prose space-y-2 text-sm leading-relaxed text-zinc-700">
          <p>{tr("mReliee", { m: nom })}{lue.envoi === true && envoiCompris ? ` ${tr("mRelieeEnvoi")}` : ""}</p>
          {lue.manque.includes("sante") && <p className="rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-zinc-800">{tr("mManqueSante", { m: nom })}</p>}
          {envoiCompris && lue.manque.includes("envoi") && <p className="rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-zinc-800">{tr("mManqueEnvoi", { m: nom })}</p>}
          {envoiCompris && lue.manque.includes("accordEnvoi") && <p className="rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-zinc-800">{tr("mManqueAccordEnvoi", { m: nom })}</p>}
        </div>
      ) : lue?.etat === "pasEncore" && nom ? (
        // AVANT les étapes : le texte dit « les étapes ci-dessous ». Et jamais sous « Déjà fait ? Tu n'as rien à faire ».
        // (`autre` : « cet encadré disparaît dès ta première séance » y serait faux, la phrase est masquée.)
        <p role="status" className="mb-4 mt-1 max-w-prose rounded-xl bg-zinc-100 px-4 py-3 text-sm leading-relaxed text-zinc-800">
          {tr(lue.manque.includes("connexion") ? "mPasConnexion" : "mPasActivites", { m: nom })}
        </p>
      ) : (
        <p hidden={autre} className="mb-4 mt-1 max-w-prose text-sm leading-relaxed text-zinc-600">{tr("mDejaReliee")}</p>
      )}
      {grille
        ? <div className="mb-5"><GrilleMarques tr={tr} cid={cid} marque={marque} onMarque={onMarque} sansAucune /></div>
        : <button type="button" onClick={() => setGrille(true)} className="-mt-2 mb-4 mr-5 text-sm text-zinc-500 underline underline-offset-2 hover:text-zinc-900">{tr("mChanger")}</button>}
      {m && etapes && <GestesMontre tr={tr} m={m} sansEnvoi={envoiCompris ? undefined : (GARMIN_I18N[lang] ?? GARMIN_I18N.fr).envoiFormule} onPartir={() => { parti.current = true; }} onFait={() => { relancerImport(); setCherche(true); void verifier(marque); }} />}
      {m && !etapes && (
        <button type="button" onClick={() => setRevoir(true)} className="text-sm text-zinc-500 underline underline-offset-2 hover:text-zinc-900">{tr("mRevoir")}</button>
      )}
      {/* Sous les étapes : la vérification en cours, ou, sans réponse exploitable, le texte d'attente d'avant (seulement après un geste). */}
      {liaison === "verifie" ? (
        <p role="status" className="mt-4 max-w-prose rounded-xl bg-zinc-100 px-4 py-3 text-sm leading-relaxed text-zinc-700">{tr("mVerifie")}</p>
      ) : cherche && !lue && !autre ? (
        <p role="status" className="mt-4 max-w-prose rounded-xl bg-zinc-100 px-4 py-3 text-sm leading-relaxed text-zinc-700">{tr("mCherche")}</p>
      ) : null}
      {m?.chemin === "companion" && (
        <p className="mt-4 max-w-prose text-sm font-medium leading-relaxed text-emerald-950">{tr("mAppleApres")}</p>
      )}
    </section>
  );
}
