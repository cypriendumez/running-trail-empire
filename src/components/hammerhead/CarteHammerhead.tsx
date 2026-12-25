"use client";
/**
 * LA CARTE « HAMMERHEAD, EN DIRECT » (compteur de vélo Karoo, 25/12/2026). Ne s'affiche que si le serveur dit la
 * liaison disponible. Une réponse ratée n'est pas « non relié ». Aucun jeton n'arrive ici.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Link2, Loader2, RefreshCw } from "lucide-react";
import type { Lang } from "@/lib/i18n/base";
import { EVENEMENT_SYNCHRO } from "@/lib/intervals/premierImport";
import { HAMMERHEAD_I18N } from "./hammerheadI18n";

export type StatutHammerhead = { disponible: boolean; reliee: boolean; intervals?: boolean; accesPerdu?: boolean; derniereSynchro?: string | null };
type Retour = "ok" | "refuse" | "erreur" | "invalide" | "indisponible" | "intervals" | "dejaRelie" | "sansSorties";
const RETOURS: readonly Retour[] = ["ok", "refuse", "erreur", "invalide", "indisponible", "intervals", "dejaRelie", "sansSorties"];
/** `coupee` : reliée, mais Hammerhead refuse l'accès. */
export type EtatHammerhead = "reliee" | "coupee" | "non" | "illisible";
type Textes = (typeof HAMMERHEAD_I18N)["fr"];

const BOUTON = "inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60";
const DISCRET = "inline-flex min-h-11 items-center rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-60";

/** Ce que dit une lecture : un refus ou un reste ne se cache pas derrière « aucune nouvelle sortie ». */
export function messageLecture(j: { etat?: string; fresh?: number; refus?: number; illisibles?: number; restantes?: number } | null, d: Textes): { ok: boolean; texte: string } {
  if (!j) return { ok: false, texte: d.resErreur };
  if (j.etat === "espace") return { ok: true, texte: d.resEspace };
  if (j.etat === "aRelier") return { ok: false, texte: d.perdu };
  if (j.etat === "pause") return { ok: true, texte: d.pause };
  if (j.etat !== "ok") return { ok: false, texte: d.resErreur };
  const rates = (j.refus ?? 0) + (j.illisibles ?? 0), n = j.fresh ?? 0, reste = j.restantes ?? 0;
  const phrases = [n > 0 ? d.resN.replace("{n}", String(n)) + "." : rates || reste ? "" : d.res0, rates ? d.resRefus.replace("{n}", String(rates)) : "", reste ? d.resRestantes.replace("{n}", String(reste)) : ""];
  return { ok: !rates, texte: phrases.filter(Boolean).join(" ") };
}

export function CarteHammerhead({ lang, onEtat }: { lang: Lang; onEtat?: (etat: EtatHammerhead) => void }) {
  const d = HAMMERHEAD_I18N[lang] ?? HAMMERHEAD_I18N.fr;
  const router = useRouter();
  const [statut, setStatut] = useState<StatutHammerhead | null | "illisible">(null);
  const [retour, setRetour] = useState<Retour | null>(null);
  const [occupe, setOccupe] = useState<"lecture" | "retrait" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const generation = useRef(0);

  const lireStatut = () => {
    const g = ++generation.current;
    fetch("/api/hammerhead/status")
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const s = (await r.json()) as StatutHammerhead;
        if (g === generation.current) { setStatut(s); onEtat?.(!s.disponible || !s.reliee ? "non" : s.accesPerdu ? "coupee" : "reliee"); }
      })
      // Un état déjà lu reste à l'écran : tout effacer cacherait aussi la réponse au dernier geste.
      .catch(() => { if (g === generation.current) { setStatut((s) => (s && s !== "illisible" ? s : "illisible")); onEtat?.("illisible"); } });
  };

  async function lire() {
    setOccupe("lecture"); setMessage(null);
    try {
      const r = await fetch("/api/hammerhead/sync", { method: "POST" });
      const j = r.ok ? await r.json() : null;
      setMessage(messageLecture(j, d));
      if (j?.fresh > 0) { router.refresh(); window.dispatchEvent(new Event(EVENEMENT_SYNCHRO)); }
    } catch { setMessage({ ok: false, texte: d.resErreur }); }
    setOccupe(null);
    lireStatut();
  }

  async function retirer() {
    if (!window.confirm(d.retirerConfirme)) return;
    setOccupe("retrait"); setMessage(null); setRetour(null);
    try {
      const r = await fetch("/api/hammerhead/deconnexion", { method: "POST" });
      const j = r.ok ? ((await r.json()) as { aVerifier?: boolean }) : null;
      if (!j) setMessage({ ok: false, texte: d.retirerErreur });
      else if (j.aVerifier) setMessage({ ok: false, texte: d.retirerAVerifier });
    } catch { setMessage({ ok: false, texte: d.retirerErreur }); }
    setOccupe(null);
    lireStatut();
  }

  useEffect(() => {
    const p = new URLSearchParams(window.location.search), r = p.get("hammerhead");
    if (r) {
      if ((RETOURS as readonly string[]).includes(r)) setRetour(r as Retour);
      p.delete("hammerhead");
      const q = p.toString();
      window.history.replaceState(null, "", window.location.pathname + (q ? `?${q}` : ""));
    }
    lireStatut();
    // Tout juste relié : les sorties récentes se lisent sans un geste de plus.
    if (r === "ok") void lire();
    return () => { generation.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const textes: Record<Retour, string> = { ok: d.retOk, refuse: d.retRefuse, erreur: d.retErreur, invalide: d.retErreur, indisponible: d.retIndisponible, intervals: d.intervals, dejaRelie: d.retDejaRelie, sansSorties: d.retSansSorties };
  // Ce que la carte dit déjà juste dessous ne se répète pas dans le bandeau.
  const double = retour === "intervals" && statut !== null && statut !== "illisible" && statut.disponible && !!statut.intervals && !statut.reliee;
  const bandeau = retour && !double && (
    <p role="status" className={`mb-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-sm ${retour === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
      {retour === "ok" ? <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{textes[retour]}</span>
    </p>
  );
  if (statut === null) return null;
  if (statut === "illisible") return retour ? <section className="rounded-2xl border border-zinc-200 bg-white p-4">{bandeau}<p className="text-sm text-zinc-500">{d.illisible}</p></section> : null;
  if (!statut.disponible) return retour ? <section className="rounded-2xl border border-zinc-200 bg-white p-4">{bandeau}</section> : null;
  return (
    // Dans l'appli iPhone/Android, l'écran de Hammerhead s'ouvrirait hors de l'appli et le retour y perdrait la session.
    <section aria-labelledby="hammerhead-titre" data-hors-appli={statut.reliee ? undefined : ""} className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5">
      {bandeau}
      <h2 id="hammerhead-titre" className="text-base font-semibold text-zinc-900">{d.titre}</h2>
      <CorpsHammerhead d={d} lang={lang} statut={statut} occupe={occupe} onLire={lire} onRetirer={retirer} />
      <p role="status" className={`text-sm ${message ? "mt-3" : ""} ${message?.ok ? "text-zinc-700" : "text-amber-800"}`}>{message?.texte}</p>
    </section>
  );
}

/** Le contenu, sans réseau : ce que chaque état a le droit de dire. */
export function CorpsHammerhead({ d, lang, statut, occupe, onLire, onRetirer }: {
  d: Textes; lang: Lang; statut: StatutHammerhead; occupe: "lecture" | "retrait" | null; onLire: () => void; onRetirer: () => void;
}) {
  if (!statut.reliee) {
    if (statut.intervals) return <p className="mt-1 text-sm text-zinc-500">{d.intervals}</p>;
    return (
      <>
        <p className="mt-1 text-sm text-zinc-600">{d.desc}</p>
        <p className="mt-2 text-sm text-zinc-600">{d.donnees}</p>
        <p className="mt-2 text-sm text-zinc-600">{d.limites}</p>
        <p className="mt-2 text-sm"><a href="/confidentialite" className="text-emerald-700 underline underline-offset-2">{d.confidentialite}</a></p>
        <a href="/api/hammerhead/oauth/start" className={`mt-4 ${BOUTON}`}><Link2 aria-hidden="true" className="h-4 w-4" /> {d.bouton}</a>
      </>
    );
  }
  const derniere = statut.derniereSynchro ? new Date(statut.derniereSynchro) : null;
  return (
    <>
      {!statut.accesPerdu && <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-emerald-700"><CheckCircle2 aria-hidden="true" className="h-4 w-4" /> {d.reliee}</p>}
      <p className="mt-1 text-sm text-zinc-500">
        {statut.intervals ? d.pause : statut.accesPerdu ? d.perdu
          : derniere && !Number.isNaN(derniere.getTime()) ? d.derniere.replace("{t}", derniere.toLocaleString(lang, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }))
          : d.jamais}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!statut.intervals && (statut.accesPerdu
          ? <a data-hors-appli="" href="/api/hammerhead/oauth/start" className={BOUTON}><Link2 aria-hidden="true" className="h-4 w-4" /> {d.relier}</a>
          : (
            <button type="button" onClick={onLire} disabled={occupe !== null} className={BOUTON}>
              {occupe === "lecture" ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : <RefreshCw aria-hidden="true" className="h-4 w-4" />}
              {occupe === "lecture" ? d.lecture : d.lire}
            </button>
          ))}
        <button type="button" onClick={onRetirer} disabled={occupe !== null} className={DISCRET}>{d.retirer}</button>
      </div>
      <p className="mt-3 text-xs text-zinc-500">{d.source}</p>
    </>
  );
}
