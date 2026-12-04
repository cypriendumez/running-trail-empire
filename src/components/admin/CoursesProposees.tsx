"use client";
import { useState } from "react";
import { Loader2, Check, X, ExternalLink, Inbox } from "lucide-react";
// ⚠️ IMPORT DE TYPE SEULEMENT : `lib/races/proposition` tire `majFinishers` et la table des
// départements ; un import de valeur les embarquerait dans le JavaScript de l'admin.
import type { Proposition } from "@/lib/races/proposition";

type Ligne = { id: string; p: Proposition };

/**
 * COURSES PROPOSÉES PAR LES ORGANISATEURS (30/11/2026) — l'écran où Cyprien valide.
 *
 * Rien n'est publié tant qu'il n'a pas cliqué « Publier » ; la route admin crée alors une course
 * par distance. Avant de publier : ouvrir le site officiel et vérifier la date, le lieu, les
 * distances. Une proposition tranchée ne peut plus changer d'état.
 */
export function CoursesProposees({ initial }: { initial: Ligne[] }) {
  const [lignes, setLignes] = useState(initial);
  const [filtre, setFiltre] = useState<"en_attente" | "publiee" | "refusee" | "toutes">("en_attente");
  const [enCours, setEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [motifs, setMotifs] = useState<Record<string, string>>({});

  const n = (s: Proposition["statut"]) => lignes.filter((l) => l.p.statut === s).length;
  const visibles = lignes.filter((l) => filtre === "toutes" || l.p.statut === filtre);

  async function trancher(id: string, decision: "publier" | "refuser") {
    if (decision === "refuser" && !window.confirm("Refuser cette course ? Elle ne sera pas publiée.")) return;
    setEnCours(id); setErreur(null); setInfo(null);
    try {
      const r = await fetch("/api/admin/courses-proposees", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, decision, motif: motifs[id] ?? "" }),
      });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string; statut?: Proposition["statut"]; courses?: number; positionTrouvee?: boolean };
      if (!r.ok || !j.ok || !j.statut) { setErreur(j.error ?? "L'enregistrement a échoué."); return; }
      const statut = j.statut;
      setLignes((l) => l.map((x) => (x.id === id ? { ...x, p: { ...x.p, statut } } : x)));
      if (statut === "publiee") {
        setInfo(`Publiée : ${j.courses} course(s) ajoutée(s) au calendrier.${j.positionTrouvee ? "" : " Position de la commune introuvable : la course n'apparaîtra pas sur la carte."}`);
      }
    } catch { setErreur("Connexion impossible. Réessaie."); }
    finally { setEnCours(null); }
  }

  const ONGLETS = [
    { cle: "en_attente" as const, label: "À valider", n: n("en_attente") },
    { cle: "publiee" as const, label: "Publiées", n: n("publiee") },
    { cle: "refusee" as const, label: "Refusées", n: n("refusee") },
    { cle: "toutes" as const, label: "Toutes", n: lignes.length },
  ];

  return (
    <div className="mx-auto max-w-4xl px-5 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-zinc-900">Courses proposées</h1>
        <a href="/admin" className="text-sm text-zinc-500 hover:text-zinc-800">← Admin</a>
      </div>
      <p className="mt-2 text-sm text-zinc-600">
        Déclarées par les organisateurs sur <a href="/courses/ajouter" className="underline">/courses/ajouter</a>.
        Vérifie chaque course sur son site officiel avant de la publier.
      </p>

      <div className="mt-5 flex flex-wrap gap-2">
        {ONGLETS.map((o) => (
          <button key={o.cle} type="button" onClick={() => setFiltre(o.cle)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${filtre === o.cle ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"}`}>
            {o.label} <span className="opacity-70">{o.n}</span>
          </button>
        ))}
      </div>

      {erreur ? <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{erreur}</p> : null}
      {info ? <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{info}</p> : null}

      {visibles.length === 0 ? (
        <div className="mt-10 flex flex-col items-center gap-2 text-zinc-500">
          <Inbox className="h-8 w-8" aria-hidden />
          <p className="text-sm">Aucune course ici.</p>
        </div>
      ) : (
        <ul className="mt-6 space-y-4">
          {visibles.map(({ id, p }) => (
            <li key={id} className="rounded-2xl border border-zinc-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-zinc-900">{p.nom}</h2>
                  <p className="mt-1 text-sm text-zinc-700">
                    {p.date} · {p.ville} ({p.codePostal}) · {p.distances.join(" / ")} km · {p.discipline}
                    {p.denivele !== null ? ` · D+ ${p.denivele} m` : ""}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  p.statut === "en_attente" ? "bg-amber-100 text-amber-800"
                  : p.statut === "publiee" ? "bg-emerald-100 text-emerald-800" : "bg-zinc-200 text-zinc-700"}`}>
                  {p.statut === "en_attente" ? "À valider" : p.statut === "publiee" ? "Publiée" : "Refusée"}
                </span>
              </div>

              <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                <div><dt className="inline text-zinc-500">Site officiel : </dt>
                  <dd className="inline"><a href={p.siteOfficiel} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-emerald-700 underline break-all">{p.siteOfficiel}<ExternalLink className="h-3 w-3" aria-hidden /></a></dd></div>
                {p.inscriptionUrl ? <div><dt className="inline text-zinc-500">Inscription : </dt>
                  <dd className="inline"><a href={p.inscriptionUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-emerald-700 underline break-all">{p.inscriptionUrl}</a></dd></div> : null}
                <div><dt className="inline text-zinc-500">Organisateur : </dt><dd className="inline">{p.organisateur}</dd></div>
                <div><dt className="inline text-zinc-500">Contact : </dt>
                  <dd className="inline">{p.contactNom} · <a href={`mailto:${p.contactEmail}`} className="underline">{p.contactEmail}</a>{p.contactTel ? ` · ${p.contactTel}` : ""}</dd></div>
                <div><dt className="inline text-zinc-500">Reçue le : </dt><dd className="inline">{p.recue_le.slice(0, 16).replace("T", " ")} UTC</dd></div>
                <div><dt className="inline text-zinc-500">Autorisation : </dt><dd className="inline">cochée (texte du {p.autorisation.version})</dd></div>
              </dl>
              {p.message ? <p className="mt-3 rounded-xl bg-zinc-50 px-3 py-2 text-sm text-zinc-700">« {p.message} »</p> : null}

              {p.statut === "en_attente" ? (
                <div className="mt-4 flex flex-wrap items-end gap-3">
                  <label htmlFor={`motif-${id}`} className="min-w-[14rem] flex-1 text-xs text-zinc-500">Note (facultative, gardée avec la décision)
                    <input id={`motif-${id}`} value={motifs[id] ?? ""} onChange={(e) => setMotifs((m) => ({ ...m, [id]: e.target.value }))} maxLength={300}
                      className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-900" />
                  </label>
                  <button type="button" disabled={enCours === id} onClick={() => trancher(id, "publier")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                    {enCours === id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />} Publier
                  </button>
                  <button type="button" disabled={enCours === id} onClick={() => trancher(id, "refuser")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-800 hover:bg-zinc-200 disabled:opacity-60">
                    <X className="h-4 w-4" aria-hidden /> Refuser
                  </button>
                </div>
              ) : p.decision?.motif ? <p className="mt-3 text-xs text-zinc-500">Note : {p.decision.motif}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
