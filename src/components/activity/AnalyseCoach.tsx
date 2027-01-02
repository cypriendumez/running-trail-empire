"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Loader2, Lock, RotateCw, ScanSearch, TriangleAlert } from "lucide-react";
import { AccordIA } from "@/components/auth/AccordIA";
import { SignalerReponseIA } from "@/components/moderation/SignalerReponseIA";
import { erreurServeur } from "@/lib/i18n/erreurServeur";
import { useT } from "@/lib/i18n/LanguageProvider";
import { textesIAEnPause } from "@/lib/ai/pauseIA";

/**
 * L'ANALYSE DE LA SÉANCE, rédigée par l'IA (Gemini).
 *
 * ⚠️ ELLE ÉTAIT SIGNÉE « L'analyse de ton coach » (audit juridique du 30/11/2026, I1) alors
 * que la Messagerie met le coureur en relation avec un coach HUMAIN : il pouvait croire
 * qu'une personne avait relu sa séance. Règlement (UE) 2024/1689, art. 50 : le titre dit
 * « Analyse IA », et `mention` (« Rédigé par IA… ») s'affiche sous chaque analyse rendue,
 * qui porte aussi `data-ai-generated` (marquage lisible par machine, art. 50(2)).
 *
 * ⚠️ CE COMPOSANT NE DÉCIDE DE RIEN. Le droit d'appeler le modèle est vérifié par la
 * route (`exigeAcces`), pas ici : masquer un bouton ne protège pas une route, qui reste
 * appelable à la main. On se contente donc de DEMANDER, et d'afficher honnêtement ce que
 * le serveur répond — y compris son refus (402), qui est la seule source de vérité sur
 * l'abonnement.
 *
 * Starter la demande d'un bouton : un appel au modèle se paie. Premium la reçoit d'office
 * (`auto`, 21/12/2026) : c'est ce que sa formule promet. Dans les deux cas la réponse est
 * mémorisée définitivement côté serveur — la deuxième ouverture ne coûte rien.
 */
export function AnalyseCoach({ workoutId, textes, auto = false }: {
  workoutId: string;
  /** Premium et essai, avec l'accord IA (`analyseAutoPermise`, décidé côté serveur) : l'analyse part
   *  à l'ouverture, sans bouton. Déjà écrite, elle est resservie de la mémoire sans rien coûter. */
  auto?: boolean;
  textes: { titre: string; demander: string; encours: string; verrou: string; offre: string; echec: string; memorise: string; tronquee: string; mention: string; essentielle: string; essentielleCta: string };
}) {
  const { lang } = useT();
  const [etat, setEtat] = useState<"repos" | "encours" | "faite" | "verrou" | "echec" | "accord">("repos");
  const [texte, setTexte] = useState("");
  const [memorise, setMemorise] = useState(false);
  const [tronquee, setTronquee] = useState(false);
  // Faux quand le serveur a servi l'analyse ESSENTIELLE (Starter) : on dit ce que Premium y ajoute.
  const [complete, setComplete] = useState(true);
  const [erreur, setErreur] = useState("");

  // Une seule demande d'office par séance affichée (le double rendu de React en dev ne la double pas).
  const dejaDemande = useRef(false);
  useEffect(() => {
    if (!auto || dejaDemande.current) return;
    dejaDemande.current = true;
    void demander();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, workoutId]);

  async function demander() {
    setEtat("encours"); setErreur("");
    try {
      const r = await fetch("/api/ai/analyse-seance", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workoutId }),
      });
      // 402 = « Payment Required » : ce n'est pas une panne, c'est une formule trop
      // courte. Le dire tel quel évite de faire passer un verrou commercial pour un bug.
      if (r.status === 402) { setEtat("verrou"); return; }
      // 403 « accord_ia_requis » : le coureur n'a pas activé les textes rédigés par IA (06/12/2026).
      if (r.status === 403) { const k = await r.clone().json().catch(() => null); if (k?.error === "accord_ia_requis") { setEtat("accord"); return; } }
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.texte) { setErreur(erreurServeur(j?.error, lang, "")); setEtat("echec"); return; }
      setTexte(String(j.texte)); setMemorise(j.memorise === true); setTronquee(j.tronquee === true); setComplete(j.complete !== false);
      setEtat("faite");
    } catch { setEtat("echec"); }
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center gap-3 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800 sm:px-5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100 dark:bg-emerald-950 dark:text-emerald-400 dark:ring-emerald-900" aria-hidden="true">
          <ScanSearch className="h-4 w-4" />
        </span>
        <h2 className="text-sm font-semibold text-zinc-900 first-letter:uppercase dark:text-zinc-100">{textes.titre}</h2>
      </div>

      <div className="px-4 py-4 sm:px-5">
        {etat === "repos" && (
          <button onClick={demander}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">
            {textes.demander}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        {/* Attente : des lignes fantômes à la place du texte qui arrive, et la phrase dite
            aux lecteurs d'écran. Le bloc garde ainsi à peu près la hauteur de la réponse. */}
        {etat === "encours" && (
          <div role="status" aria-live="polite" className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" aria-hidden="true" />
              {textes.encours}
            </p>
            <div className="space-y-2.5 motion-safe:animate-pulse" aria-hidden="true">
              <div className="h-3 w-full rounded-full bg-zinc-100 dark:bg-zinc-800" />
              <div className="h-3 w-11/12 rounded-full bg-zinc-100 dark:bg-zinc-800" />
              <div className="h-3 w-4/5 rounded-full bg-zinc-100 dark:bg-zinc-800" />
              <div className="h-3 w-2/3 rounded-full bg-zinc-100 dark:bg-zinc-800" />
            </div>
          </div>
        )}

        {etat === "accord" && <AccordIA etat="inconnu" variante="demande" onReponse={(oui) => { if (oui) demander(); }} />}

        {etat === "faite" && (
          <div className="space-y-2" data-ai-generated>
            {/* Une réponse coupée ressemble à une réponse : si le serveur l'a détectée, on
                le dit AVANT le texte — détecter sans rien en dire ne change rien pour
                l'athlète. Elle n'est pas mémorisée côté serveur : redemander a un sens. */}
            {tronquee && (
              <div role="status" className="mb-3 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{textes.tronquee}</p>
                  <button onClick={demander} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold underline-offset-2 hover:underline">
                    <RotateCw className="h-3 w-3" aria-hidden="true" />{textes.demander}
                  </button>
                </div>
              </div>
            )}
            <div className="space-y-3 text-[15px] leading-7 text-zinc-800 dark:text-zinc-200">
              {texte.split("\n").filter((l) => l.trim()).map((l, i) => (
                <p key={i}>{l}</p>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-zinc-100 pt-3 dark:border-zinc-800">
              <p className="text-xs text-zinc-500">{textes.mention}</p>
              <SignalerReponseIA fonction="analyse_seance" texte={texte} />
            </div>
            {memorise && <p className="text-xs text-zinc-400">{textes.memorise}</p>}
            {/* L'écart Starter / Premium, au moment où il se voit : sous l'analyse elle-même. */}
            {!complete && !textesIAEnPause() && (
              <p className="mt-2 rounded-xl bg-zinc-50 px-3 py-2.5 text-xs leading-relaxed text-zinc-600 ring-1 ring-zinc-100 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-zinc-700">
                {textes.essentielle}{" "}
                <a href="/pricing" className="font-semibold text-emerald-700 underline-offset-2 hover:underline">{textes.essentielleCta}</a>
              </p>
            )}
          </div>
        )}

        {etat === "verrou" && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
              {textes.verrou}
            </p>
            <a href="/pricing" className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700">
              {textes.offre}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        )}

        {etat === "echec" && (
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 dark:border-red-900 dark:bg-red-950">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-red-700 dark:text-red-300">{erreur || textes.echec}</p>
              <button onClick={demander} className="mt-1.5 inline-flex items-center gap-1 text-sm font-semibold text-red-700 underline-offset-2 hover:underline dark:text-red-300">
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />{textes.demander}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
