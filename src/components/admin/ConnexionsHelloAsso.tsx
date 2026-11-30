"use client";
import { useState } from "react";
import { Loader2, Check, Ban, RefreshCw, ExternalLink } from "lucide-react";
// ⚠️ IMPORTS DE TYPE SEULEMENT : les modules HelloAsso sont serveur (chiffrement, client admin).
import type { ConnexionPublique } from "@/lib/races/helloassoConnexions";
import type { EvenementHelloAsso } from "@/lib/races/helloasso";
import { LogoHelloAsso } from "@/components/races/InscriptionHelloAsso";

type Ev = EvenementHelloAsso & { courses: number };

const RAISONS: Record<string, string> = {
  distance: "distance à confirmer (aucune distance lisible dans les tarifs)",
  lieu: "lieu à confirmer (ville ou code postal français manquant)",
  date: "date absente", passe: "déjà passé", non_public: "pas public (ou sans page HelloAsso)",
};

/**
 * CONNEXIONS HELLOASSO (30/11/2026) — Cyprien lit les événements EN DIRECT, puis active ou révoque.
 * Aucun secret ici : la liste vient du serveur sans la colonne chiffrée, l'ID est masqué (« …a1b2 »).
 */
export function ConnexionsHelloAsso({ initial, erreurInitiale }: { initial: ConnexionPublique[]; erreurInitiale: string | null }) {
  const [connexions, setConnexions] = useState(initial);
  const [evenements, setEvenements] = useState<Record<string, Ev[]>>({});
  const [enCours, setEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(erreurInitiale);
  const [info, setInfo] = useState<string | null>(null);

  async function lire(id: string) {
    setEnCours(id); setErreur(null); setInfo(null);
    try {
      const r = await fetch(`/api/admin/helloasso?id=${encodeURIComponent(id)}`);
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; evenements?: Ev[]; complete?: boolean; tronquee?: boolean; detailsManquants?: string[] };
      if (!r.ok || !j.ok) { setErreur(j.error ?? "Lecture impossible."); return; }
      setEvenements((e) => ({ ...e, [id]: j.evenements ?? [] }));
      if (j.complete === false) setInfo(`Lecture incomplète${j.tronquee ? " (tronquée : plus d’événements que les plafonds)" : ""}${j.detailsManquants?.length ? ` (détail introuvable : ${j.detailsManquants.join(", ")})` : ""} : à l’activation, rien ne sera retiré du calendrier.`);
    } catch { setErreur("Connexion impossible. Réessaie."); }
    finally { setEnCours(null); }
  }

  async function agir(id: string, action: "activer" | "revoquer") {
    if (action === "revoquer" && !window.confirm("Révoquer ? Le secret est effacé et toutes les courses de cette association sont retirées du calendrier.")) return;
    setEnCours(id); setErreur(null); setInfo(null);
    try {
      const r = await fetch("/api/admin/helloasso", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action }) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; statut?: ConnexionPublique["statut"];
        bilan?: { ajoutees: number; misesAJour: number; retirees: number }; aConfirmer?: number; retirees?: number };
      if (!r.ok || !j.ok || !j.statut) { setErreur(j.error ?? "L'enregistrement a échoué."); return; }
      const statut = j.statut;
      setConnexions((l) => l.map((c) => (c.id === id ? { ...c, statut, derniere_erreur: null, client_id_masque: statut === "revoquee" ? "—" : c.client_id_masque } : c)));
      setInfo(statut === "active"
        ? `Activée : ${j.bilan?.ajoutees ?? 0} course(s) ajoutée(s), ${j.bilan?.misesAJour ?? 0} mise(s) à jour, ${j.bilan?.retirees ?? 0} retirée(s). ${j.aConfirmer ?? 0} événement(s) à confirmer, non publié(s).`
        : `Révoquée : secret effacé, ${j.retirees ?? 0} course(s) retirée(s).`);
    } catch { setErreur("Connexion impossible. Réessaie."); }
    finally { setEnCours(null); }
  }

  return (
    <section className="mx-auto max-w-4xl px-5 pb-12">
      <h2 className="flex flex-wrap items-center gap-3 text-xl font-bold text-zinc-900">
        Connexions <LogoHelloAsso hauteur={20} />
      </h2>
      <p className="mt-1 text-sm text-zinc-600">
        Associations qui ont confié leurs clés d&apos;API. Lis leurs événements avant d&apos;activer : seuls ceux qui ont une distance
        lisible, une date à venir et un lieu français deviennent des courses. <a href="/admin/courses-proposees/apercu-helloasso" className="underline">Aperçu du bac à sable</a>
      </p>
      {erreur ? <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{erreur}</p> : null}
      {info ? <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{info}</p> : null}
      {connexions.length === 0 && !erreurInitiale ? <p className="mt-4 text-sm text-zinc-500">Aucune association reliée pour l&apos;instant.</p> : null}
      <ul className="mt-4 space-y-4">
        {connexions.map((c) => (
          <li key={c.id} className="rounded-2xl border border-zinc-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-zinc-900">{c.organisation_slug}</h3>
                <p className="mt-1 text-sm text-zinc-600">
                  {c.statut === "revoquee" ? "Clé effacée" : `Clé enregistrée, se termine par ${c.client_id_masque}`}
                  {c.contact_email ? <> · <a href={`mailto:${c.contact_email}`} className="underline">{c.contact_email}</a></> : null}
                  {c.derniere_synchro ? ` · synchro ${c.derniere_synchro.slice(0, 16).replace("T", " ")} UTC` : ""}
                </p>
                {c.derniere_erreur ? <p className="mt-1 text-sm text-red-700">Mise de côté : {c.derniere_erreur}</p> : null}
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${c.statut === "en_attente" ? "bg-amber-100 text-amber-800" : c.statut === "active" ? "bg-emerald-100 text-emerald-800" : "bg-zinc-200 text-zinc-700"}`}>
                {c.statut === "en_attente" ? "À valider" : c.statut === "active" ? "Active" : "Révoquée"}
              </span>
            </div>

            {evenements[c.id] ? (
              evenements[c.id].length === 0 ? <p className="mt-3 text-sm text-zinc-500">Aucun événement public à venir.</p> : (
                <ul className="mt-3 divide-y divide-zinc-100 rounded-xl border border-zinc-100">
                  {evenements[c.id].map((e) => (
                    <li key={e.formSlug} className="px-4 py-3 text-sm">
                      <p className="font-semibold text-zinc-900">{e.titre}
                        {e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-emerald-700 underline">page d&apos;inscription<ExternalLink className="h-3 w-3" aria-hidden /></a> : null}
                      </p>
                      <p className="text-zinc-600">{e.date ?? "date ?"} · {[e.lieu.nom, e.lieu.ville, e.lieu.codePostal].filter(Boolean).join(", ") || "lieu ?"}
                        {" · "}{e.distances.length ? `${e.distances.join(" / ")} km` : "distances ?"}
                        {e.lieu.latitude == null ? " · sans position" : ""}</p>
                      {e.tarifsSansDistance.length ? <p className="text-xs text-zinc-500">Tarifs sans distance lisible : {e.tarifsSansDistance.join(" ; ")}</p> : null}
                      <p className={`mt-0.5 text-xs font-medium ${e.courses ? "text-emerald-700" : "text-amber-700"}`}>
                        {e.courses ? `→ ${e.courses} course(s) seront publiées` : `Non publié : ${e.aConfirmer.map((r) => RAISONS[r] ?? r).join(", ")}`}
                      </p>
                    </li>
                  ))}
                </ul>
              )
            ) : null}

            {c.statut !== "revoquee" ? (
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="button" disabled={enCours === c.id} onClick={() => lire(c.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-800 hover:bg-zinc-200 disabled:opacity-60">
                  {enCours === c.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />} Lire les événements
                </button>
                <button type="button" disabled={enCours === c.id} onClick={() => agir(c.id, "activer")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                  <Check className="h-4 w-4" aria-hidden /> {c.statut === "active" ? "Relancer la synchro" : "Activer"}
                </button>
                <button type="button" disabled={enCours === c.id} onClick={() => agir(c.id, "revoquer")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60">
                  <Ban className="h-4 w-4" aria-hidden /> Révoquer
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
