"use client";
/**
 * LA CARTE « POLAR, EN DIRECT » de l'écran montre (24/12/2026).
 *
 * Deux clics : « Relier mon compte Polar » ici, puis « Autoriser » chez Polar. La carte ne s'affiche
 * que si le serveur dit la liaison disponible (client Polar configuré, table créée) : on ne propose
 * pas un chemin qui mène à une erreur.
 *
 * Elle dit ce qui est lu, que rien ne part vers la montre (Polar ne le permet pas), et cite Polar
 * comme source des données (contrat AccessLink, §3.1.5). Aucun jeton n'arrive ici.
 *
 * Une réponse ratée n'est pas « non relié » : l'écran dit que l'état est illisible.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, CheckCircle2, AlertCircle, Loader2, RefreshCw } from "lucide-react";
import type { Lang } from "@/lib/i18n/base";
import { POLAR_I18N } from "./polarI18n";
import { EVENEMENT_SYNCHRO } from "@/lib/intervals/premierImport";

type Statut = { disponible: boolean; reliee: boolean; intervals?: boolean; derniereSynchro?: string | null };
type Retour = "ok" | "refuse" | "erreur" | "invalide" | "indisponible" | "consentement" | "intervals" | "dejaRelie";
const RETOURS: readonly Retour[] = ["ok", "refuse", "erreur", "invalide", "indisponible", "consentement", "intervals", "dejaRelie"];

/** Ce que la page doit savoir : relié, non relié, ou impossible à dire (la lecture a échoué). */
export type EtatPolar = "reliee" | "non" | "illisible";

export function CartePolar({ lang, onEtat }: { lang: Lang; onEtat?: (etat: EtatPolar) => void }) {
  const d = POLAR_I18N[lang] ?? POLAR_I18N.fr;
  const router = useRouter();
  const [statut, setStatut] = useState<Statut | null | "illisible">(null);
  const [retour, setRetour] = useState<Retour | null>(null);
  const [occupe, setOccupe] = useState<"lecture" | "retrait" | null>(null);
  const [message, setMessage] = useState<{ ton: "ok" | "alerte"; texte: string } | null>(null);
  // Le jeton n'est plus valable (401) : la carte propose de relier à nouveau, au lieu d'une impasse.
  const [aRelier, setARelier] = useState(false);
  const generation = useRef(0);

  const lireStatut = () => {
    const g = ++generation.current;
    fetch("/api/polar/status")
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const s = (await r.json()) as Statut;
        if (g === generation.current) { setStatut(s); onEtat?.(s.disponible === true && s.reliee === true ? "reliee" : "non"); }
      })
      .catch(() => { if (g === generation.current) { setStatut("illisible"); onEtat?.("illisible"); } });
  };

  useEffect(() => {
    lireStatut();
    // Retour de l'écran de Polar : on lit le statut, puis l'adresse redevient propre.
    const p = new URLSearchParams(window.location.search);
    const r = p.get("polar");
    if (r) {
      if ((RETOURS as readonly string[]).includes(r)) setRetour(r as Retour);
      p.delete("polar");
      const q = p.toString();
      window.history.replaceState(null, "", window.location.pathname + (q ? `?${q}` : ""));
    }
    return () => { generation.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function lire() {
    setOccupe("lecture"); setMessage(null);
    try {
      const r = await fetch("/api/polar/sync", { method: "POST" });
      const j = r.ok ? await r.json() : null;
      if (!j) setMessage({ ton: "alerte", texte: d.resErreur });
      else if (j.etat === "ok") {
        setARelier(false);
        // Un refus d'écriture n'est pas « aucune nouvelle séance » : il se dit.
        if (j.refus > 0) setMessage({ ton: "alerte", texte: d.resRefus.replace("{n}", String(j.refus)) });
        else setMessage({ ton: "ok", texte: j.fresh > 0 ? d.resN.replace("{n}", String(j.fresh)) : d.res0 });
        // La liste des activités de l'écran se relit sur cet événement (comme après une synchro intervals.icu).
        if (j.fresh > 0) { router.refresh(); window.dispatchEvent(new Event(EVENEMENT_SYNCHRO)); }
      } else if (j.etat === "espace") setMessage({ ton: "ok", texte: d.resEspace });
      else if (j.etat === "aRelier") { setARelier(true); setMessage({ ton: "alerte", texte: d.aRelier }); }
      else if (j.etat === "consentement") setMessage({ ton: "alerte", texte: d.retConsentement });
      else if (j.etat === "pause") setMessage({ ton: "ok", texte: d.pause });
      else setMessage({ ton: "alerte", texte: d.resErreur });
    } catch { setMessage({ ton: "alerte", texte: d.resErreur }); }
    setOccupe(null);
    lireStatut();
  }

  async function retirer() {
    if (!window.confirm(d.retirerConfirme)) return;
    setOccupe("retrait"); setMessage(null); setRetour(null);
    try {
      const r = await fetch("/api/polar/deconnexion", { method: "POST" });
      if (!r.ok) setMessage({ ton: "alerte", texte: d.retirerErreur });
    } catch { setMessage({ ton: "alerte", texte: d.retirerErreur }); }
    setOccupe(null);
    lireStatut();
  }

  const texteRetour = retour === null ? null
    : retour === "ok" ? d.retOk : retour === "refuse" ? d.retRefuse : retour === "consentement" ? d.retConsentement
    : retour === "indisponible" ? d.retIndisponible : retour === "intervals" ? d.intervals
    : retour === "dejaRelie" ? d.retDejaRelie : d.retErreur;
  const bandeau = texteRetour && (
    <p role="status" className={`mb-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-sm ${retour === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
      {retour === "ok" ? <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{texteRetour}</span>
    </p>
  );

  if (statut === null) return null;
  if (statut === "illisible") {
    // Sans retour de Polar à annoncer, une carte qu'on n'a peut-être pas le droit de proposer ne s'affiche pas.
    return retour ? <section className="rounded-2xl border border-zinc-200 bg-white p-4">{bandeau}<p className="text-sm text-zinc-500">{d.illisible}</p></section> : null;
  }
  if (!statut.disponible) return retour ? <section className="rounded-2xl border border-zinc-200 bg-white p-4">{bandeau}</section> : null;

  const derniere = statut.derniereSynchro ? new Date(statut.derniereSynchro) : null;
  return (
    // ⚠️ Dans l'appli iPhone/Android, l'écran de Polar s'ouvrirait dans Safari et le retour y perdrait
    // le cookie et la session (`appli/capacitor.config.ts`, allowNavigation) : la liaison échouerait à
    // chaque essai. Tant qu'il n'est pas relié, la carte n'y est donc pas proposée (`data-hors-appli`,
    // masqué par `html[data-appli]`) ; une fois relié depuis le site, elle s'y affiche normalement.
    <section aria-labelledby="polar-titre" data-hors-appli={statut.reliee ? undefined : ""} className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5">
      {bandeau}
      <h2 id="polar-titre" className="text-sm font-semibold text-zinc-900">{d.titre}</h2>
      {statut.reliee ? (
        <>
          <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-emerald-700">
            <CheckCircle2 aria-hidden="true" className="h-4 w-4" /> {d.reliee}
          </p>
          <p className="mt-1 text-sm text-zinc-500">
            {statut.intervals ? d.pause
              : derniere && !Number.isNaN(derniere.getTime()) ? d.derniere.replace("{t}", derniere.toLocaleString(lang, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }))
              : d.jamais}
          </p>
          <p className="mt-1 text-sm text-zinc-500">{d.limites}</p>
          {message && <p role="status" className={`mt-2 text-sm ${message.ton === "ok" ? "text-zinc-700" : "text-amber-800"}`}>{message.texte}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {aRelier && !statut.intervals && (
              <a href="/api/polar/oauth/start" data-hors-appli
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700">
                <Link2 aria-hidden="true" className="h-4 w-4" /> {d.relierEncore}
              </a>
            )}
            {!statut.intervals && !aRelier && (
              <button type="button" onClick={lire} disabled={occupe !== null}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60">
                {occupe === "lecture" ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : <RefreshCw aria-hidden="true" className="h-4 w-4" />}
                {occupe === "lecture" ? d.lecture : d.lire}
              </button>
            )}
            <button type="button" onClick={retirer} disabled={occupe !== null}
              className="inline-flex items-center rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-60">
              {d.retirer}
            </button>
          </div>
          <p className="mt-3 text-xs text-zinc-400">{d.source}</p>
        </>
      ) : statut.intervals ? (
        <p className="mt-1 text-sm text-zinc-500">{d.intervals}</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-zinc-600">{d.desc}</p>
          <p className="mt-2 text-sm text-zinc-500">{d.donnees}</p>
          <p className="mt-1 text-sm text-zinc-500">{d.limites}</p>
          {message && <p role="status" className="mt-2 text-sm text-amber-800">{message.texte}</p>}
          <a href="/api/polar/oauth/start"
            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700">
            <Link2 aria-hidden="true" className="h-4 w-4" /> {d.bouton}
          </a>
        </>
      )}
    </section>
  );
}
