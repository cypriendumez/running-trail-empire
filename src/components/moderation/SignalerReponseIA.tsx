"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  « SIGNALER CETTE RÉPONSE » — sous chaque texte rédigé par l'IA (03/12/2026).
//
//  Google Play (contenu généré par l'IA) exige qu'on puisse signaler un tel texte sans quitter
//  l'application. Un lien discret ouvre une petite fenêtre : un motif, des précisions facultatives,
//  et la mention que le texte part avec le signalement. « Merci » seulement si le serveur l'a
//  ENREGISTRÉ, sinon la vraie raison (pas encore activé, trop de signalements, panne).
//  Même forme que `BoutonSignaler` (contenus des inscrits).
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { Flag, Loader2, X } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { EDITEUR } from "@/lib/brand/editeur";
import { EXTRAIT_IA_MAX, MOTIFS_IA, type FonctionIa, type MotifIa } from "@/lib/moderation/signalementIaTypes";
import { PRECISIONS_MAX } from "@/lib/moderation/signalementTypes";
import { SIGNALER_IA_I18N, type SignalerIaDict } from "./signalerIaI18n";

type Etat = { t: "saisie" } | { t: "envoi" } | { t: "fait"; deja: boolean } | { t: "erreur"; message: string };

export function SignalerReponseIA({ fonction, texte, sombre = false, className = "" }: {
  fonction: FonctionIa;
  /** Le texte de l'IA tel qu'il est affiché (envoyé avec le signalement). */
  texte: string;
  /** Sur un fond foncé (bandeau vert du coach) : lien clair. Deux couleurs dans `className`
   *  se contrediraient (l'ordre du CSS décide, pas celui des classes). */
  sombre?: boolean;
  /** Placement seulement (marges, z-index), jamais de couleur. */
  className?: string;
}) {
  const { lang } = useT();
  const d = SIGNALER_IA_I18N[lang] ?? SIGNALER_IA_I18N.fr;
  const [ouvert, setOuvert] = useState(false);
  if (!texte.trim()) return null;
  const couleur = sombre ? "text-white/60 hover:text-white" : "text-zinc-400 hover:text-red-600";
  return (
    <>
      <button type="button" onClick={() => setOuvert(true)} data-signaler-ia={fonction}
        className={`inline-flex items-center gap-1 text-[11px] font-medium underline-offset-2 transition hover:underline ${couleur} ${className}`}>
        <Flag className="h-3 w-3" />{d.bouton}
      </button>
      {ouvert && createPortal(<Fenetre fonction={fonction} texte={texte} d={d} fermer={() => setOuvert(false)} />, document.body)}
    </>
  );
}

function Fenetre({ fonction, texte, d, fermer }: { fonction: FonctionIa; texte: string; d: SignalerIaDict; fermer: () => void }) {
  const uid = useId();
  const [motif, setMotif] = useState<MotifIa | null>(null);
  const [precisions, setPrecisions] = useState("");
  const [etat, setEtat] = useState<Etat>({ t: "saisie" });

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") fermer(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [fermer]);

  async function envoyer() {
    if (!motif) { setEtat({ t: "erreur", message: d.erreurs.invalide }); return; }
    setEtat({ t: "envoi" });
    try {
      const r = await fetch("/api/signalements/ia", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fonction, motif, extrait: texte.slice(0, EXTRAIT_IA_MAX), precisions: precisions.trim() || undefined }),
      });
      const j = await r.json().catch(() => ({})) as { ok?: boolean; deja?: boolean; code?: string };
      if (r.ok && j.ok) { setEtat({ t: "fait", deja: !!j.deja }); return; }
      const code = (j.code ?? "panne") as keyof SignalerIaDict["erreurs"];
      setEtat({ t: "erreur", message: (d.erreurs[code] ?? d.erreurs.panne).replace("{email}", EDITEUR.email) });
    } catch {
      setEtat({ t: "erreur", message: d.erreurs.reseau });
    }
  }

  const titreId = `${uid}-titre`;
  const precisionsId = `${uid}-precisions`;
  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={fermer}>
      <div role="dialog" aria-modal="true" aria-labelledby={titreId} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titreId} className="flex items-center gap-2 text-base font-semibold text-zinc-900">
            <Flag className="h-4 w-4 text-red-500" />{d.bouton}
          </h2>
          <button type="button" onClick={fermer} aria-label={d.fermer} className="rounded-full p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        {etat.t === "fait" ? (
          <div className="mt-4">
            <p role="status" className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{etat.deja ? d.deja : d.merci}</p>
            <button type="button" onClick={fermer} className="mt-4 w-full rounded-full bg-zinc-900 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800">{d.fermer}</button>
          </div>
        ) : (
          <form className="mt-3" onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
            <p className="mb-3 text-sm text-zinc-600">{d.explication}</p>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-zinc-700">{d.pourquoi}</legend>
              <div className="space-y-1.5">
                {MOTIFS_IA.map((m) => {
                  const champ = `${uid}-motif-${m}`;
                  return (
                    <div key={m} className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${motif === m ? "border-red-300 bg-red-50" : "border-zinc-200"}`}>
                      <input id={champ} type="radio" name={`${uid}-motif`} value={m} checked={motif === m}
                        onChange={() => { setMotif(m); if (etat.t === "erreur") setEtat({ t: "saisie" }); }}
                        className="h-4 w-4 accent-red-600" />
                      <label htmlFor={champ} className="flex-1 cursor-pointer text-sm text-zinc-800">{d.motifs[m]}</label>
                    </div>
                  );
                })}
              </div>
            </fieldset>

            <label htmlFor={precisionsId} className="mt-4 block text-sm font-medium text-zinc-700">{d.precisions}</label>
            <textarea id={precisionsId} value={precisions} maxLength={PRECISIONS_MAX} rows={3}
              onChange={(e) => setPrecisions(e.target.value.slice(0, PRECISIONS_MAX))}
              className="mt-1 w-full resize-none rounded-xl border border-zinc-200 p-3 text-sm outline-none focus:border-red-300" />
            <p className="mt-1 text-xs text-zinc-400">{d.precisionsAide.replace("{n}", String(PRECISIONS_MAX))} {d.copie}</p>

            {etat.t === "erreur" && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{etat.message}</p>}

            <div className="mt-4 flex gap-2">
              <button type="button" onClick={fermer} className="flex-1 rounded-full border border-zinc-200 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-50">{d.annuler}</button>
              <button type="submit" disabled={etat.t === "envoi" || !motif}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40">
                {etat.t === "envoi" ? <><Loader2 className="h-4 w-4 animate-spin" />{d.envoi}</> : d.envoyer}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
