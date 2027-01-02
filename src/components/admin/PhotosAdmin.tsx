"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  /admin/photos — valider les photos des coureurs avant que les autres les voient
//  (02/01/2027, règle Apple 1.2). Écran de l'éditeur seul, en français.
// ─────────────────────────────────────────────────────────────────────────────
import { useState } from "react";
import { ArrowLeft, Check, Undo2, X } from "lucide-react";
import type { PhotoAControler } from "@/lib/moderation/filePhotos";
import { DIT, jugementApres, retourPossible, type DecisionEcran, type Jugement } from "@/lib/moderation/jugementPhoto";
import { formatInstant, FUSEAU_DEFAUT } from "@/lib/time/fuseau";

const GENRE: Record<PhotoAControler["genre"], string> = { seance: "Photo de séance", club: "Photo du Club", profil: "Photo de profil" };

export function PhotosAdmin({ initial, total, indisponible }: { initial: PhotoAControler[]; total: number; indisponible: "absente" | "panne" | null }) {
  // ⚠️ UNE PHOTO JUGÉE RESTE À SA PLACE (essai réel du 02/01/2027) : retirée de la liste, elle
  // laissait la suivante glisser sous la souris, et un second clic la validait sans qu'on l'ait vue.
  const [jugees, setJugees] = useState<Record<string, Jugement | undefined>>({});
  const [enCours, setEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState<{ cle: string; texte: string } | null>(null);
  const reste = Math.max(0, total - initial.filter((p) => jugees[p.cle]).length);

  async function envoyer(p: PhotoAControler, cle: string, decision: DecisionEcran) {
    if (enCours) return;
    setEnCours(p.cle); setErreur(null);
    const r = await fetch("/api/admin/photos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cle, decision }) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) as { ok?: boolean; error?: string; enLigne?: string | null; retiree?: boolean } | null : null;
    setEnCours(null);
    if (!j?.ok) setErreur({ cle: p.cle, texte: j?.error ?? "Pas de réponse, réessaie." });
    setJugees((avant) => ({ ...avant, [p.cle]: jugementApres(avant[p.cle], decision, { ok: !!j?.ok, status: r?.status ?? 0, enLigne: j?.enLigne ?? null, retiree: j?.retiree === true }) }));
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6">
      <a href="/admin" className="inline-flex items-center gap-1.5 py-2 text-sm font-medium text-zinc-500 hover:text-zinc-900"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Espace coach</a>
      <h1 className="mt-2 text-xl font-semibold text-zinc-900">Photos à valider{reste ? ` (${reste})` : ""}</h1>
      <p className="mt-1 text-sm text-zinc-500">Les autres coureurs ne voient une photo qu&apos;après ta validation. Refusée, ils ne la voient jamais.</p>
      {indisponible ? (
        <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {indisponible === "absente" ? "La table des décisions n'existe pas encore : exécute la migration 068 dans Supabase. D'ici là, aucune photo n'est montrée aux autres."
            : "Liste illisible pour le moment. Recharge la page."}
        </p>
      ) : !initial.length ? (
        <p className="mt-6 rounded-xl border border-dashed border-zinc-200 py-10 text-center text-sm text-zinc-500">Aucune photo n&apos;attend.</p>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {initial.map((p) => {
            const j = jugees[p.cle], r = retourPossible(p, j), qui = `${GENRE[p.genre]} de ${p.auteur.nom ?? "un coureur"}`;
            return (
            <li key={p.cle} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={qui} loading="lazy" className="h-72 w-full bg-zinc-100 object-contain" />
              <div className="p-4">
                {/* « Annuler » est ICI, loin de Valider et Refuser : un double clic ne peut pas l'atteindre. */}
                <div className="flex min-h-11 items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold text-zinc-900">{p.auteur.nom ?? p.auteur.id}</p>
                  {r && <button type="button" disabled={enCours !== null} aria-label={`${r.libelle} : ${qui}`}
                    onClick={() => { if (r.libelle === "Annuler" || window.confirm("Retirer cette photo du profil ? Elle sera supprimée.")) void envoyer(p, r.cle, r.decision); }}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-zinc-700 underline hover:bg-zinc-100 disabled:opacity-50">{r.libelle === "Annuler" ? <Undo2 className="h-4 w-4" aria-hidden="true" /> : <X className="h-4 w-4" aria-hidden="true" />} {r.libelle}</button>}
                </div>
                <p className="text-xs text-zinc-500">
                  {GENRE[p.genre]}{p.enLigne ? " · déjà en ligne, la refuser la retire" : ""}
                  {p.date ? ` · ${formatInstant(p.date, "fr", FUSEAU_DEFAUT, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
                </p>
                {j ? (
                  <p role="status" className={`mt-3 flex min-h-11 items-center justify-center rounded-xl bg-zinc-100 px-3 text-sm font-semibold ${j.statut === "validee" ? "text-emerald-800" : j.statut !== "partie" ? "text-red-700" : "text-zinc-600"}`}>{DIT[j.statut]}</p>
                ) : (
                <div className="mt-3 flex gap-2">
                  <button type="button" disabled={enCours !== null} aria-label={`Valider : ${qui}`} onClick={() => void envoyer(p, p.cle, "validee")}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"><Check className="h-4 w-4" aria-hidden="true" /> Valider</button>
                  <button type="button" disabled={enCours !== null} aria-label={`Refuser : ${qui}`} onClick={() => void envoyer(p, p.cle, "refusee")}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 px-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><X className="h-4 w-4" aria-hidden="true" /> Refuser</button>
                </div>
                )}
                {/* SOUS les boutons de SA carte : en haut de page, le message décalait toutes les photos. */}
                {erreur?.cle === p.cle && <p role="alert" className="mt-3 text-sm text-red-700">{erreur.texte}</p>}
              </div>
            </li>
            );
          })}
        </ul>
      )}
      {reste > 0 && initial.every((p) => jugees[p.cle]) && <p className="mt-6 text-center text-sm text-zinc-500">Recharge la page pour voir les suivantes.</p>}
    </div>
  );
}
