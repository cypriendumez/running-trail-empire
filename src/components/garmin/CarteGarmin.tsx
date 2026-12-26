"use client";
/**
 * LA CARTE « GARMIN, EN DIRECT » (25/12/2026). Elle ne s'affiche que si le serveur dit la liaison disponible.
 *
 * ⚠️ DEUX ACCORDS SÉPARÉS : relier (Pacevo REÇOIT), puis envoyer (Pacevo TRANSMET le plan à Garmin). Le second
 * vient avec ce qui part, le lien vers la politique de Garmin et l'avertissement, toujours visibles AVANT le
 * bouton qui accepte (`AccordEnvoi`) : jamais repliés, jamais acceptés d'avance. L'écran s'ouvre par un premier
 * bouton, qui n'accepte rien (26/12/2026 : Cyprien voulait un écran sans pavé de texte).
 * Une réponse ratée n'est pas « non relié » : l'écran dit que l'état est illisible.
 */
import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Link2 } from "lucide-react";
import type { Lang } from "@/lib/i18n/base";
import { BOUTON_VERT as BOUTON, LogoMarque, TuileMarque } from "@/components/watch/TuileMarque";
import { GARMIN_I18N, LIEN_GARMIN } from "./garminI18n";

export type StatutGarmin = { disponible: boolean; reliee: boolean; intervals?: boolean; derniereReception?: string | null; envoiAccepte?: boolean; envoiRefuse?: boolean; accesPerdu?: boolean; seances?: boolean | null; /** Sa formule comprend l'envoi sur la montre (essai, Premium). */ envoiCompris?: boolean; /** Il a accepté les textes de l'IA : relier Garmin les arrête. */ iaActive?: boolean };
type Retour = "ok" | "refuse" | "erreur" | "invalide" | "indisponible" | "intervals" | "dejaRelie" | "sansSeances";
const RETOURS: readonly Retour[] = ["ok", "refuse", "erreur", "invalide", "indisponible", "intervals", "dejaRelie", "sansSeances"];
/** `coupee` : reliée, mais Garmin refuse l'accès ou ne partage pas les séances. `libre` : proposée, pas reliée. */
export type EtatGarmin = "reliee" | "coupee" | "libre" | "non" | "illisible";

const DISCRET = "inline-flex min-h-11 items-center rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-60";
const LIEN = "font-medium text-zinc-800 underline underline-offset-2";

export function CarteGarmin({ lang, onEtat }: { lang: Lang; onEtat?: (etat: EtatGarmin) => void }) {
  const d = GARMIN_I18N[lang] ?? GARMIN_I18N.fr;
  const [statut, setStatut] = useState<StatutGarmin | null | "illisible">(null);
  const [retour, setRetour] = useState<Retour | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const generation = useRef(0);
  const zone = useRef<HTMLParagraphElement>(null);
  // Le bouton pressé disparaît : le focus va à la réponse, sinon le clavier et le lecteur d'écran se perdent.
  useEffect(() => { if (message) zone.current?.focus(); }, [message]);

  const lireStatut = () => {
    const g = ++generation.current;
    fetch("/api/garmin/status")
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const s = (await r.json()) as StatutGarmin;
        if (g === generation.current) { setStatut(s); onEtat?.(!s.disponible ? "non" : !s.reliee ? (s.intervals ? "non" : "libre") : s.accesPerdu || s.seances === false ? "coupee" : "reliee"); }
      })
      // Un état déjà lu reste à l'écran : après un geste, tout effacer cacherait aussi sa réponse.
      .catch(() => { if (g === generation.current) { setStatut((s) => (s && s !== "illisible" ? s : "illisible")); setMessage((m) => m ?? { ok: false, texte: d.illisible }); onEtat?.("illisible"); } });
  };

  useEffect(() => {
    lireStatut();
    const p = new URLSearchParams(window.location.search);
    const r = p.get("garmin");
    if (r) {
      if ((RETOURS as readonly string[]).includes(r)) setRetour(r as Retour);
      p.delete("garmin");
      const q = p.toString();
      window.history.replaceState(null, "", window.location.pathname + (q ? `?${q}` : ""));
    }
    return () => { generation.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function choisirEnvoi(accepte: boolean) {
    setOccupe(true); setMessage(null);
    try {
      const r = await fetch("/api/garmin/envoi", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accepte }) });
      const j = r.ok ? ((await r.json()) as { resteAuPoignet?: boolean }) : null;
      setMessage(!j ? { ok: false, texte: d.envoiErreur } : accepte ? { ok: true, texte: d.envoiOk } : j.resteAuPoignet ? { ok: false, texte: d.envoiReste } : { ok: true, texte: d.envoiRetire });
    } catch { setMessage({ ok: false, texte: d.envoiErreur }); }
    setOccupe(false);
    lireStatut();
  }

  async function retirer() {
    if (!window.confirm(d.retirerConfirme)) return;
    setOccupe(true); setMessage(null); setRetour(null);
    try {
      const r = await fetch("/api/garmin/deconnexion", { method: "POST" });
      const j = r.ok ? ((await r.json()) as { aVerifier?: boolean }) : null;
      if (!j) setMessage({ ok: false, texte: d.retirerErreur });
      else if (j.aVerifier) setMessage({ ok: false, texte: d.retirerAVerifier });
    } catch { setMessage({ ok: false, texte: d.retirerErreur }); }
    setOccupe(false);
    lireStatut();
  }

  const textes: Record<Retour, string> = { ok: d.retOk, refuse: d.retRefuse, erreur: d.retErreur, invalide: d.retErreur, indisponible: d.retIndisponible, intervals: d.intervals, dejaRelie: d.retDejaRelie, sansSeances: d.retSansSeances };
  // Ce que la carte dit déjà juste dessous ne se répète pas dans le bandeau.
  const lu = statut !== null && statut !== "illisible" && statut.disponible ? statut : null;
  const double = !!lu && ((retour === "ok" && lu.reliee && !lu.accesPerdu && lu.seances !== false) || (retour === "intervals" && !!lu.intervals && !lu.reliee) || (retour === "sansSeances" && lu.reliee && !lu.intervals && lu.seances === false));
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
    // Dans l'appli iPhone/Android, l'écran de Garmin s'ouvrirait hors de l'appli et le retour y perdrait la session,
    // comme pour Polar : non relié, la carte n'y est pas proposée.
    <section aria-labelledby="garmin-titre" data-hors-appli={statut.reliee ? undefined : ""} className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5">
      {bandeau}
      <h2 id="garmin-titre" className="sr-only">{d.titre}</h2>
      <CorpsGarmin d={d} lang={lang} statut={statut} occupe={occupe} onEnvoi={choisirEnvoi} onRetirer={retirer} />
      <p ref={zone} role="status" tabIndex={-1} className={`text-sm outline-none ${message ? "mt-3" : ""} ${message?.ok ? "text-zinc-700" : "text-amber-800"}`}>{message?.texte}</p>
    </section>
  );
}

/** Le contenu, sans réseau : ce que chaque état a le droit de dire. */
export function CorpsGarmin({ d, lang, statut, occupe, onEnvoi, onRetirer }: {
  d: (typeof GARMIN_I18N)["fr"]; lang: Lang; statut: StatutGarmin; occupe: boolean;
  onEnvoi: (accepte: boolean) => void; onRetirer: () => void;
}) {
  if (!statut.reliee) {
    if (statut.intervals) return <p className="mt-1 text-sm text-zinc-500">{d.intervals}</p>;
    return (
      // Seul celui qui a accepté l'IA perd quelque chose : à lui, on le dit sans qu'il ait à déplier.
      <TuileMarque nom="Garmin" href="/api/garmin/oauth/start" bouton={d.bouton} alerte={statut.iaActive ? d.iaCourt : undefined} lang={lang}>
        <p>{d.desc}</p><p>{d.donnees}</p><p>{d.ia}</p>
        <p><a href="/confidentialite" className={LIEN}>{d.confidentialite}</a></p>
      </TuileMarque>
    );
  }
  const derniere = statut.derniereReception ? new Date(statut.derniereReception) : null;
  return (
    <>
      <LogoMarque nom="Garmin" petit />
      {!statut.accesPerdu && (statut.seances !== false || statut.intervals) && <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-emerald-700"><CheckCircle2 aria-hidden="true" className="h-4 w-4" /> {d.reliee}</p>}
      {/* Accès perdu : l'encadré le dit ; « tes données arrivent » juste au-dessus le contredirait. */}
      {(!statut.accesPerdu || statut.intervals) && <p className="mt-1 text-sm text-zinc-500">
        {statut.intervals ? d.pause : statut.seances === false ? d.retSansSeances
          : derniere && !Number.isNaN(derniere.getTime()) ? d.derniere.replace("{t}", derniere.toLocaleString(lang, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }))
          : d.jamais}
      </p>}
      {/* Le bouton sort vers Garmin : dans l'appli iPhone/Android, le retour perdrait la session, comme pour la première liaison. */}
      {statut.accesPerdu && !statut.intervals && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3">
          <p className="text-sm text-amber-900">{statut.envoiCompris === false ? d.perduGratuit : d.perdu}</p>
          <a data-hors-appli="" href="/api/garmin/oauth/start" className={`mt-3 ${BOUTON}`}><Link2 aria-hidden="true" className="h-4 w-4" /> {d.relier}</a>
        </div>
      )}
      {/* En pause, on ne propose plus l'envoi, mais un accord donné doit rester retirable. */}
      {(!statut.intervals || statut.envoiAccepte) && (
        <div className="mt-4 border-t border-zinc-100 pt-4">
          {statut.envoiAccepte ? (
            <>
              <p className="text-sm text-zinc-600">{statut.envoiCompris === false ? d.envoiFormule : d.envoiActif}</p>
              {statut.envoiRefuse && statut.envoiCompris !== false && <p className="mt-2 text-sm text-amber-800">{d.envoiBloque}</p>}
              <button type="button" onClick={() => onEnvoi(false)} disabled={occupe} className={`mt-3 ${DISCRET}`}>{d.envoiNon}</button>
            </>
          ) : (
            // Compte gratuit : rien ne part sur la montre, on ne lui demande donc pas d'accord pour rien.
            statut.envoiCompris === false ? <p className="text-sm text-zinc-600">{d.envoiFormule}</p>
              : <AccordEnvoi d={d} occupe={occupe} onEnvoi={onEnvoi} />
          )}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-4">
        <button type="button" onClick={onRetirer} disabled={occupe} className={DISCRET}>{d.retirer}</button>
        <p className="text-xs text-zinc-500">{d.source}</p>
      </div>
    </>
  );
}

/** Le second accord. Le premier bouton ne fait qu'OUVRIR l'écran ; tout est lu avant celui qui accepte. */
export function AccordEnvoi({ d, occupe, onEnvoi, ouvert: ouvertAuDepart = false }: { d: (typeof GARMIN_I18N)["fr"]; occupe: boolean; onEnvoi: (accepte: boolean) => void; ouvert?: boolean }) {
  const [ouvert, setOuvert] = useState(ouvertAuDepart);
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (ouvert && !ouvertAuDepart) titre.current?.focus(); }, [ouvert, ouvertAuDepart]);
  if (!ouvert) return <button type="button" onClick={() => setOuvert(true)} disabled={occupe} className={BOUTON}>{d.envoiTitre}</button>;
  return (
    <>
      <h3 ref={titre} tabIndex={-1} className="text-sm font-semibold text-zinc-900 outline-none">{d.envoiTitre}</h3>
      <p className="mt-1 text-sm text-zinc-600">{d.envoiQuoi}</p>
      <p className="mt-2 text-sm text-zinc-600">{d.envoiFormule}</p>
      <p className="mt-2 text-sm text-zinc-600">{d.envoiInterdit}</p>
      <p className="mt-2 text-sm"><a href={LIEN_GARMIN} target="_blank" rel="noopener noreferrer" className={LIEN}>{d.envoiLien}</a></p>
      <button type="button" onClick={() => onEnvoi(true)} disabled={occupe} className={`mt-3 ${BOUTON}`}>{d.envoiOui}</button>
    </>
  );
}
