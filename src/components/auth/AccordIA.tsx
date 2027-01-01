"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import type { Lang } from "@/lib/i18n/translations";
import type { EtatAccordIA } from "@/lib/auth/consentement";
import { ACCORD_IA } from "@/components/auth/accordIAI18n";
import { textesIAEnPause } from "@/lib/ai/pauseIA";
import { useT } from "@/lib/i18n/LanguageProvider";

/**
 * L'ACCORD « TEXTES RÉDIGÉS PAR IA » — DONNER, REFUSER, RETIRER (06/12/2026).
 *
 * Trois formes, un seul geste (`/api/auth/accord-ia`) :
 * - `question` : la carte posée UNE fois sur l'accueil à qui n'a jamais répondu ;
 * - `reglage` : Paramètres › Compte, où l'on change d'avis aussi simplement qu'on a dit oui ;
 * - `demande` : à la place d'un texte IA que la route a refusé (`accord_ia_requis`).
 * Ce que Google reçoit est TOUJOURS écrit en entier avant le bouton : un accord éclairé, pas
 * un bouton « Activer » seul (RGPD art. 4(11), Apple 5.1.2(i)).
 */
export function AccordIA({ lang, etat: etatInitial, variante, onReponse }: {
  /** Absente : la langue de l'interface. */
  lang?: Lang;
  etat: EtatAccordIA;
  variante: "question" | "reglage" | "demande";
  /** Appelé après une réponse ENREGISTRÉE (par exemple pour relancer la demande refusée). */
  onReponse?: (accord: boolean) => void;
}) {
  const { lang: langUi } = useT();
  const t = ACCORD_IA[(lang ?? langUi) as Lang] ?? ACCORD_IA.fr;
  const router = useRouter();
  const [etat, setEtat] = useState<EtatAccordIA>(etatInitial);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  // « demande » : la route a refusé sans dire pourquoi. Compte Garmin direct : l'expliquer d'emblée, pas après un clic inutile.
  useEffect(() => {
    if (variante !== "demande" || etatInitial !== "inconnu") return;
    let vivant = true;
    // Chargé ici seulement : en import normal, le client Supabase (≈ 220 kB) reviendrait dans l'accueil.
    import("@/lib/supabase/client").then(({ createClient }) => createClient().auth.getUser()).then(({ data }) => { const m = data.user?.app_metadata; if (vivant && m?.garmin_direct_le) setEtat("garmin"); else if (vivant && m?.wahoo_direct_le) setEtat("wahoo"); }).catch(() => { /* la réponse au clic le dira */ });
    return () => { vivant = false; };
  }, [variante, etatInitial]);

  async function repondre(accord: boolean) {
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetch("/api/auth/accord-ia", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accord }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) { if (j?.error === "ia_garmin") setEtat("garmin"); else if (j?.error === "ia_wahoo") setEtat("wahoo"); else setErreur(t.erreur); return; }
      setEtat(accord ? "oui" : "non");
      onReponse?.(accord);
      router.refresh();
    } catch { setErreur(t.erreur); } finally { setEnvoi(false); }
  }

  // La question de l'accueil disparaît une fois répondue : la réponse se change dans Paramètres.
  if (variante === "question" && etat !== "inconnu") return null;

  if (etat === "garmin") return <p role="status" className="text-sm leading-relaxed text-zinc-600">{t.garmin}</p>;
  if (etat === "wahoo") return <p role="status" className="text-sm leading-relaxed text-zinc-600">{t.wahoo}</p>;

  // Pause (lib/ai/pauseIA) : ni question ni bouton d'activation. Un accord donné se retire toujours, dans Paramètres.
  if (textesIAEnPause()) {
    if (variante === "question") return null;
    return (
      <div>
        <p role="status" className="text-sm leading-relaxed text-zinc-600">{t.pause}</p>
        {variante === "reglage" && etat === "oui" && <button data-reseau onClick={() => repondre(false)} disabled={envoi} className="mt-3 inline-flex items-center justify-center rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50">{t.retirer}</button>}
        {erreur && <p role="alert" className="mt-2 text-xs text-red-600">{erreur}</p>}
      </div>
    );
  }

  const bouton = "inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
  const plein = `${bouton} bg-emerald-600 text-white hover:bg-emerald-700`;
  const vide = `${bouton} border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50`;
  const details = (
    <>
      <p className="mt-2 text-xs leading-relaxed text-zinc-600">{t.envoye}</p>
      <p className="mt-2 text-xs leading-relaxed text-zinc-600">{t.sans}</p>
    </>
  );

  if (variante === "demande") {
    return (
      <div className="rounded-xl bg-zinc-50 p-4 ring-1 ring-zinc-200">
        <p className="text-sm font-medium text-zinc-800">{t.lien}</p>
        <p className="mt-1 text-xs leading-relaxed text-zinc-600">{t.question}</p>
        {details}
        <button data-reseau onClick={() => repondre(true)} disabled={envoi} className={`mt-3 ${plein}`}>{t.activer}</button>
        {erreur && <p role="alert" className="mt-2 text-xs text-red-600">{erreur}</p>}
      </div>
    );
  }

  return (
    <div className={variante === "question" ? "bento-card" : ""}>
      {variante === "question" && (
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#059669]" />
          <div className="metric-label">{t.titre}</div>
        </div>
      )}
      <p className={`${variante === "question" ? "mt-2" : ""} text-sm leading-relaxed text-zinc-800`}>{t.question}</p>
      {details}
      {variante === "reglage" && etat !== "inconnu" && (
        <p className={`mt-3 text-xs font-semibold ${etat === "oui" ? "text-emerald-700" : "text-zinc-600"}`}>{etat === "oui" ? t.etatOui : t.etatNon}</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {etat !== "oui" && <button data-reseau onClick={() => repondre(true)} disabled={envoi} className={plein}>{t.oui}</button>}
        {(variante === "question" || (variante === "reglage" && etat === "inconnu")) && <button data-reseau onClick={() => repondre(false)} disabled={envoi} className={vide}>{t.non}</button>}
        {variante === "reglage" && etat === "oui" && <button data-reseau onClick={() => repondre(false)} disabled={envoi} className={vide}>{t.retirer}</button>}
      </div>
      {variante === "reglage" && <p className="mt-2 text-[11px] text-zinc-400">{t.changer}</p>}
      {variante === "question" && <p className="mt-2 text-[11px] text-zinc-400">{t.changer}</p>}
      {erreur && <p role="alert" className="mt-2 text-xs text-red-600">{erreur}</p>}
    </div>
  );
}
