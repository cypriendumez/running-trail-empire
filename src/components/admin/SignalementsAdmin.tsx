"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  /admin/signalements — la file des contenus signalés (30/11/2026, audit des stores B1).
//  Apple 1.2 demande des « timely responses » : chaque signalement arrive aussi par e-mail,
//  et se lit ici avec le contenu RELU maintenant. « Traité » le sort de la file.
//  Écran de l'éditeur seul, en français (hors périmètre i18n, comme tout /admin).
//  03/12/2026 : + les réponses de l'IA signalées (Google Play), dont la ligne garde le texte.
// ─────────────────────────────────────────────────────────────────────────────
import { useState } from "react";
import { ArrowLeft, Ban, Check, Flag, Loader2, RotateCcw, Trash2 } from "lucide-react";
import type { SignalementIaVu, SignalementVu } from "@/lib/moderation/lireSignalements";
import { formatInstant, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { contenuVise } from "@/lib/moderation/signalementTypes";

const TYPE: Record<SignalementVu["type"], string> = {
  post: "Publication", commentaire: "Commentaire", message: "Message privé", club: "Club", defi: "Défi", profil: "Profil",
  seance: "Séance", photo: "Photo de séance", avis: "Avis publié",
};
/** Ce que « Retirer le contenu » fera, dit AVANT de cliquer. */
const RETRAIT: Record<SignalementVu["type"], string> = {
  post: "supprimer la publication", commentaire: "supprimer le commentaire", message: "supprimer le message chez son destinataire",
  club: "supprimer le club", defi: "supprimer le défi", profil: "retirer la photo de profil",
  seance: "effacer le titre et la description de la séance et la masquer aux autres", photo: "supprimer la photo", avis: "dépublier l'avis (son texte reste intact)",
};
const MOTIF: Record<SignalementVu["motif"], string> = {
  harcelement: "Harcèlement", haine: "Propos haineux", sexuel: "Contenu sexuel", violence: "Violence ou menace", spam: "Spam ou arnaque", autre: "Autre",
};
const FONCTION_IA: Record<SignalementIaVu["fonction"], string> = {
  analyse_seance: "Analyse d'une séance", bilan: "Bilan de la semaine", avis_coach: "Avis du coach",
  cours: "Cours", assistant: "Assistant d'aide", seance_du_jour: "Séance du jour",
};
const MOTIF_IA: Record<SignalementIaVu["motif"], string> = {
  dangereux: "Dangereux pour la santé", faux: "Information fausse", offensant: "Choquant ou déplacé", autre: "Autre",
};
const quand = (iso: string) => formatInstant(iso, "fr", FUSEAU_DEFAUT, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function SignalementsAdmin({ initial, indisponible, initialIa = [], indisponibleIa = null }: {
  initial: SignalementVu[]; indisponible: "absente" | "panne" | null;
  initialIa?: SignalementIaVu[]; indisponibleIa?: "absente" | "panne" | null;
}) {
  const [lignes, setLignes] = useState(initial);
  const [lignesIa, setLignesIa] = useState(initialIa);
  const [vue, setVue] = useState<"nouveau" | "traite">("nouveau");
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function changer(id: string, statut: "traite" | "nouveau", ia = false) {
    setOccupe(id); setErreur(null);
    try {
      const r = await fetch("/api/admin/signalements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ia ? { id, statut, table: "ia" } : { id, statut }) });
      const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; traiteAt?: string | null };
      if (!r.ok || !j.ok) throw new Error(j.error || "Non enregistré, réessaie.");
      if (ia) setLignesIa((ls) => ls.map((l) => (l.id === id ? { ...l, statut, traiteAt: j.traiteAt ?? null } : l)));
      else setLignes((ls) => ls.map((l) => (l.id === id ? { ...l, statut, traiteAt: j.traiteAt ?? null } : l)));
    } catch (e) { setErreur((e as Error).message); }
    setOccupe(null);
  }

  /**
   * Retirer le contenu ou suspendre l'auteur (17/12/2026, audit Apple 1.2). Confirmé avant,
   * et l'écran ne change qu'après le « oui » du serveur (le signalement passe alors en traité).
   */
  const [fait, setFait] = useState<Record<string, string>>({});
  async function agir(s: SignalementVu, action: "retirer" | "suspendre") {
    const question = action === "retirer"
      ? `Retirer ce contenu ? Cela va ${RETRAIT[contenuVise(s.type, s.contenuId, s.precisions).type]}. C'est définitif.`
      : `Suspendre ${s.auteur?.nom ?? "l'auteur"} ? Il ne pourra plus se connecter (réversible seulement dans Supabase › Authentication).`;
    if (!window.confirm(question)) return;
    setOccupe(`${s.id}:${action}`); setErreur(null);
    try {
      const r = await fetch("/api/admin/signalements/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, action }) });
      const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; detail?: string };
      if (!r.ok || !j.ok) throw new Error(j.error || "Non fait, réessaie.");
      setFait((f) => ({ ...f, [s.id]: j.detail ?? "Fait." }));
      setLignes((ls) => ls.map((l) => (l.id === s.id ? { ...l, statut: "traite", traiteAt: new Date().toISOString() } : l)));
    } catch (e) { setErreur((e as Error).message); }
    setOccupe(null);
  }

  const visibles = lignes.filter((l) => l.statut === vue);
  const aTraiter = lignes.filter((l) => l.statut === "nouveau").length;
  const visiblesIa = lignesIa.filter((l) => l.statut === vue);
  const aTraiterIa = lignesIa.filter((l) => l.statut === "nouveau").length;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <a href="/admin" className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-800"><ArrowLeft className="h-4 w-4" />Espace coach</a>
      <h1 className="mt-3 flex items-center gap-2 text-2xl font-semibold text-zinc-900"><Flag className="h-5 w-5 text-red-600" />Signalements</h1>
      <p className="mt-1 text-sm text-zinc-500">Contenus signalés par les inscrits. Le contenu est relu à l&apos;ouverture de la page ; aucune copie n&apos;est gardée. « Retirer le contenu » et « Suspendre l&apos;auteur » marquent aussi le signalement traité, et s&apos;écrivent au journal (Bugs, source « moderation »).</p>

      {indisponible === "absente" && (
        <p className="mt-6 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">La table <code>signalements</code> n&apos;existe pas encore : exécuter la migration 048 dans l&apos;éditeur SQL de Supabase. D&apos;ici là, le bouton « Signaler » répond que la fonction n&apos;est pas activée.</p>
      )}
      {indisponible === "panne" && (
        <p className="mt-6 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">File illisible pour l&apos;instant (panne de la base). Recharger dans un instant : ce n&apos;est pas « aucun signalement ».</p>
      )}

      {!indisponible && (
        <>
          <div className="mt-6 flex gap-1 rounded-xl bg-zinc-100 p-1">
            {([["nouveau", `À traiter · ${aTraiter}`], ["traite", `Traités · ${lignes.length - aTraiter}`]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setVue(k)}
                className={`flex-1 rounded-lg px-4 py-2 text-sm font-semibold ${vue === k ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500"}`}>{l}</button>
            ))}
          </div>
          {erreur && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>}
          {visibles.length === 0 ? (
            <p className="mt-6 rounded-2xl border border-dashed border-zinc-200 py-10 text-center text-sm text-zinc-500">{vue === "nouveau" ? "Aucun signalement à traiter." : "Aucun signalement traité."}</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {visibles.map((s) => (
                <li key={s.id} className="rounded-2xl border border-zinc-200 bg-white p-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className="rounded-full bg-zinc-900 px-2.5 py-1 text-white">{TYPE[s.type]}</span>
                    <span className="rounded-full bg-red-50 px-2.5 py-1 text-red-700">{MOTIF[s.motif]}</span>
                    <span className="text-zinc-400">{quand(s.createdAt)}</span>
                  </div>
                  <div className="mt-3 rounded-xl bg-zinc-50 px-3 py-2 text-sm text-zinc-800">
                    {s.etatContenu === "present" && s.type === "photo" && s.apercu?.startsWith("photo : /api/seance/photo?id=") ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <a href={s.apercu.slice(8)} target="_blank" rel="noopener noreferrer"><img src={s.apercu.slice(8)} alt="Photo signalée" className="max-h-56 rounded-lg" /></a>
                    ) : s.etatContenu === "present" ? (s.apercu ?? "(sans texte : photo ou séance seule)")
                      : s.etatContenu === "supprime" ? <em className="text-zinc-500">Contenu supprimé depuis le signalement.</em>
                      : <em className="text-amber-700">Contenu illisible pour l&apos;instant (panne) : recharger.</em>}
                  </div>
                  {s.precisions && <p className="mt-2 text-sm text-zinc-600"><span className="font-semibold">Précisions :</span> {s.precisions}</p>}
                  <p className="mt-2 text-xs text-zinc-500">
                    Signalé par {s.signaleur.nom ?? s.signaleur.id} · Auteur : {s.auteur ? (s.auteur.nom ?? s.auteur.id) : "inconnu"}
                    {s.lien && <> · <a href={s.lien} className="font-semibold text-emerald-700 hover:underline">{s.type === "seance" ? "voir la séance" : s.type === "avis" ? "voir les avis" : "voir le profil"}</a></>}
                    {" · "}<span className="font-mono">{s.contenuId}</span>
                  </p>
                  {fait[s.id] && <p role="status" className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{fait[s.id]}</p>}
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    {s.etatContenu !== "supprime" && (
                      <button type="button" onClick={() => void agir(s, "retirer")} disabled={occupe !== null}
                        className="inline-flex items-center gap-1.5 rounded-full border border-red-200 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                        {occupe === `${s.id}:retirer` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}Retirer le contenu
                      </button>
                    )}
                    {s.auteur && (
                      <button type="button" onClick={() => void agir(s, "suspendre")} disabled={occupe !== null}
                        className="inline-flex items-center gap-1.5 rounded-full border border-red-200 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                        {occupe === `${s.id}:suspendre` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}Suspendre l&apos;auteur
                      </button>
                    )}
                    {s.statut === "nouveau" ? (
                      <button type="button" onClick={() => changer(s.id, "traite")} disabled={occupe === s.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                        {occupe === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}Marquer traité
                      </button>
                    ) : (
                      <button type="button" onClick={() => changer(s.id, "nouveau")} disabled={occupe === s.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50">
                        {occupe === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}Rouvrir{s.traiteAt ? ` (traité le ${quand(s.traiteAt)})` : ""}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <h2 className="mt-10 text-lg font-semibold text-zinc-900">Réponses de l&apos;IA signalées{indisponibleIa ? "" : ` · ${aTraiterIa} à traiter`}</h2>
      <p className="mt-1 text-sm text-zinc-500">Le texte est celui que l&apos;inscrit a reçu et a choisi d&apos;envoyer (il peut parler de sa santé : à lire ici, jamais à recopier ailleurs). Il est effacé avec son compte.</p>
      {indisponibleIa === "absente" && (
        <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">La table <code>signalements_ia</code> n&apos;existe pas encore : exécuter la migration 052 dans l&apos;éditeur SQL de Supabase. D&apos;ici là, « Signaler cette réponse » répond que la fonction n&apos;est pas activée.</p>
      )}
      {indisponibleIa === "panne" && (
        <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">File de l&apos;IA illisible pour l&apos;instant (panne de la base). Recharger dans un instant : ce n&apos;est pas « aucun signalement ».</p>
      )}
      {!indisponibleIa && (visiblesIa.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-zinc-200 py-8 text-center text-sm text-zinc-500">{vue === "nouveau" ? "Aucune réponse de l'IA à examiner." : "Aucune réponse de l'IA traitée."}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {visiblesIa.map((s) => (
            <li key={s.id} data-signalement-ia className="rounded-2xl border border-zinc-200 bg-white p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="rounded-full bg-violet-700 px-2.5 py-1 text-white">{FONCTION_IA[s.fonction] ?? s.fonction}</span>
                <span className="rounded-full bg-red-50 px-2.5 py-1 text-red-700">{MOTIF_IA[s.motif] ?? s.motif}</span>
                <span className="text-zinc-400">{quand(s.createdAt)}</span>
              </div>
              <div className="mt-3 max-h-64 overflow-y-auto whitespace-pre-line rounded-xl bg-zinc-50 px-3 py-2 text-sm text-zinc-800">{s.extrait}</div>
              {s.precisions && <p className="mt-2 text-sm text-zinc-600"><span className="font-semibold">Précisions :</span> {s.precisions}</p>}
              <p className="mt-2 text-xs text-zinc-500">Signalé par {s.signaleur.nom ?? s.signaleur.id}</p>
              <div className="mt-3 flex justify-end">
                {s.statut === "nouveau" ? (
                  <button type="button" onClick={() => changer(s.id, "traite", true)} disabled={occupe === s.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                    {occupe === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}Marquer traité
                  </button>
                ) : (
                  <button type="button" onClick={() => changer(s.id, "nouveau", true)} disabled={occupe === s.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50">
                    {occupe === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}Rouvrir{s.traiteAt ? ` (traité le ${quand(s.traiteAt)})` : ""}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
