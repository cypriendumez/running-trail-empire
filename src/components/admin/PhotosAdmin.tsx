"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  /admin/photos — valider les photos des coureurs avant que les autres les voient
//  (02/01/2027, règle Apple 1.2). Écran de l'éditeur seul, en français.
// ─────────────────────────────────────────────────────────────────────────────
import { useState } from "react";
import { ArrowLeft, Check, X } from "lucide-react";
import type { PhotoAControler } from "@/lib/moderation/filePhotos";
import { formatInstant, FUSEAU_DEFAUT } from "@/lib/time/fuseau";

const GENRE: Record<PhotoAControler["genre"], string> = { seance: "Photo de séance", club: "Photo du Club", profil: "Photo de profil" };

export function PhotosAdmin({ initial, total, indisponible }: { initial: PhotoAControler[]; total: number; indisponible: "absente" | "panne" | null }) {
  const [photos, setPhotos] = useState(initial);
  const [reste, setReste] = useState(total);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function decider(p: PhotoAControler, decision: "validee" | "refusee") {
    if (enCours) return;
    setEnCours(p.cle); setErreur(null);
    const r = await fetch("/api/admin/photos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cle: p.cle, decision }) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) as { ok?: boolean; error?: string } | null : null;
    setEnCours(null);
    // Jugée ou retirée entre-temps (404, 409) : elle sort de l'écran, avec l'explication.
    if (!j?.ok) setErreur(j?.error ?? "Pas de réponse, réessaie.");
    if (j?.ok || r?.status === 404 || r?.status === 409) {
      setPhotos((l) => l.filter((x) => x.cle !== p.cle));
      setReste((n) => Math.max(0, n - 1));
    }
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6">
      <a href="/admin" className="inline-flex items-center gap-1.5 py-2 text-sm font-medium text-zinc-500 hover:text-zinc-900"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Espace coach</a>
      <h1 className="mt-2 text-xl font-semibold text-zinc-900">Photos à valider{reste ? ` (${reste})` : ""}</h1>
      <p className="mt-1 text-sm text-zinc-500">Les autres coureurs ne voient une photo qu&apos;après ta validation. Refusée, elle reste visible de son auteur seul.</p>
      {erreur && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{erreur}</p>}
      {indisponible ? (
        <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {indisponible === "absente" ? "La table des décisions n'existe pas encore : exécute la migration 068 dans Supabase. D'ici là, aucune photo n'est montrée aux autres."
            : "Liste illisible pour le moment. Recharge la page."}
        </p>
      ) : !photos.length ? (
        <p className="mt-6 rounded-xl border border-dashed border-zinc-200 py-10 text-center text-sm text-zinc-500">{reste ? "Recharge la page pour voir les suivantes." : "Aucune photo n'attend."}</p>
      ) : (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {photos.map((p) => (
            <li key={p.cle} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`${GENRE[p.genre]} de ${p.auteur.nom ?? "un coureur"}`} loading="lazy" className="h-72 w-full bg-zinc-100 object-contain" />
              <div className="p-4">
                <p className="truncate text-sm font-semibold text-zinc-900">{p.auteur.nom ?? p.auteur.id}</p>
                <p className="text-xs text-zinc-500">
                  {GENRE[p.genre]}{p.enLigne ? " · déjà en ligne, la refuser la retire" : ""}
                  {p.date ? ` · ${formatInstant(p.date, "fr", FUSEAU_DEFAUT, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
                </p>
                <div className="mt-3 flex gap-2">
                  <button type="button" disabled={enCours !== null} onClick={() => void decider(p, "validee")}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"><Check className="h-4 w-4" aria-hidden="true" /> Valider</button>
                  <button type="button" disabled={enCours !== null} onClick={() => void decider(p, "refusee")}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 px-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><X className="h-4 w-4" aria-hidden="true" /> Refuser</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
