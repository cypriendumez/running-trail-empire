"use client";
import { useState } from "react";
import { AccordIA } from "@/components/auth/AccordIA";
import { SignalerReponseIA } from "@/components/moderation/SignalerReponseIA";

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
 * L'analyse n'est pas lancée toute seule : une séance passée ne bouge plus, mais un appel
 * au modèle se paie. C'est l'athlète qui décide, et la réponse est ensuite mémorisée
 * définitivement côté serveur — la deuxième ouverture ne coûte rien.
 */
export function AnalyseCoach({ workoutId, textes }: {
  workoutId: string;
  textes: { titre: string; demander: string; encours: string; verrou: string; offre: string; echec: string; memorise: string; tronquee: string; mention: string; essentielle: string; essentielleCta: string };
}) {
  const [etat, setEtat] = useState<"repos" | "encours" | "faite" | "verrou" | "echec" | "accord">("repos");
  const [texte, setTexte] = useState("");
  const [memorise, setMemorise] = useState(false);
  const [tronquee, setTronquee] = useState(false);
  // Faux quand le serveur a servi l'analyse ESSENTIELLE (Starter) : on dit ce que Premium y ajoute.
  const [complete, setComplete] = useState(true);
  const [erreur, setErreur] = useState("");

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
      if (!r.ok || !j?.texte) { setErreur(String(j?.error ?? "")); setEtat("echec"); return; }
      setTexte(String(j.texte)); setMemorise(j.memorise === true); setTronquee(j.tronquee === true); setComplete(j.complete !== false);
      setEtat("faite");
    } catch { setEtat("echec"); }
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="mb-3 text-sm font-semibold text-zinc-500 first-letter:uppercase">{textes.titre}</h2>

      {etat === "repos" && (
        <button onClick={demander}
          className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700">
          {textes.demander}
        </button>
      )}

      {etat === "encours" && <p className="text-sm text-zinc-500">{textes.encours}</p>}

      {etat === "accord" && <AccordIA etat="inconnu" variante="demande" onReponse={(oui) => { if (oui) demander(); }} />}

      {etat === "faite" && (
        <div className="space-y-2" data-ai-generated>
          {texte.split("\n").filter((l) => l.trim()).map((l, i) => (
            <p key={i} className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{l}</p>
          ))}
          <p className="text-xs text-zinc-500">{textes.mention}</p>
          <SignalerReponseIA fonction="analyse_seance" texte={texte} />
          {/* Une réponse coupée ressemble à une réponse : si le serveur l'a détectée, on
              le dit — détecter sans rien en dire ne change rien pour l'athlète. */}
          {tronquee && <p className="text-xs text-amber-600">{textes.tronquee}</p>}
          {memorise && <p className="text-xs text-zinc-400">{textes.memorise}</p>}
          {/* L'écart Starter / Premium, au moment où il se voit : sous l'analyse elle-même. */}
          {!complete && (
            <p className="text-xs leading-relaxed text-zinc-500">
              {textes.essentielle}{" "}
              <a href="/pricing" className="font-semibold text-emerald-700 underline-offset-2 hover:underline">{textes.essentielleCta}</a>
            </p>
          )}
        </div>
      )}

      {etat === "verrou" && (
        <div className="space-y-2">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{textes.verrou}</p>
          <a href="/pricing" className="inline-block rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            {textes.offre}
          </a>
        </div>
      )}

      {etat === "echec" && (
        <div className="space-y-2">
          <p className="text-sm text-red-600">{erreur || textes.echec}</p>
          <button onClick={demander} className="text-sm font-semibold text-emerald-700 underline">{textes.demander}</button>
        </div>
      )}
    </section>
  );
}
