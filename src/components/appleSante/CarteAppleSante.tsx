"use client";
/** LA CARTE « APPLE SANTÉ » de l'écran montre : dans l'appli iPhone seulement. Le nom en toutes lettres (charte d'Apple). */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import type { Lang } from "@/lib/i18n/base";
import { BOUTON_VERT } from "@/components/watch/TuileMarque";
import { EVENEMENT_SYNCHRO } from "@/lib/intervals/premierImport";
import { appleSantePresente, compteRelie, lireAppleSante, oublierAppleSante, relieParUnAutre } from "@/lib/natif/appleSante";
import { APPLE_SANTE_I18N } from "./appleSanteI18n";

export function CarteAppleSante({ lang, onReliee }: { lang: Lang; onReliee?: (reliee: boolean) => void }) {
  const d = APPLE_SANTE_I18N[lang] ?? APPLE_SANTE_I18N.fr;
  const router = useRouter();
  // Le compte connecté, `null` tant qu'il n'est pas lu : « relié » ne se dit que pour lui.
  const [moi, setMoi] = useState<string | null>(null);
  const [reliee, setReliee] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const noter = (r: boolean) => { setReliee(r); onReliee?.(r); };

  useEffect(() => {
    let monte = true;
    void (async () => {
      if (!(await appleSantePresente())) return;
      const { createClient } = await import("@/lib/supabase/client");
      const id = (await createClient().auth.getSession()).data.session?.user.id ?? null;
      if (monte && id) { setMoi(id); noter(compteRelie() === id); }
    })().catch(() => undefined);
    return () => { monte = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function lire(premiere: boolean) {
    if (!moi) return;
    // L'accord d'iOS vaut pour l'appli entière : un second compte Pacevo ne reverrait aucune question.
    if (premiere && relieParUnAutre(moi) && !window.confirm(d.confirmer)) return;
    setOccupe(true); setMessage(null);
    const r = await lireAppleSante(moi, premiere);
    if (r.etat === "ok") {
      noter(true);
      // iOS ne dit jamais si la lecture est refusée : une liste vide peut vouloir dire les deux.
      setMessage(r.refus > 0 ? { ok: false, texte: d.refus.replace("{n}", String(r.refus)) }
        : r.illisibles > 0 ? { ok: false, texte: d.illisibles.replace("{n}", String(r.illisibles)) }
        : { ok: true, texte: r.fresh > 0 ? d.nouvelles.replace("{n}", String(r.fresh)) : r.lues > 0 ? d.aucuneNouvelle : d.vide });
      if (r.fresh > 0) { router.refresh(); window.dispatchEvent(new Event(EVENEMENT_SYNCHRO)); }
    } else {
      noter(compteRelie() === moi);
      setMessage({ ok: false, texte: d[r.etat] });
    }
    setOccupe(false);
  }

  if (!moi) return null;
  return (
    <section aria-labelledby="apple-sante-titre" className="max-w-3xl rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5">
      <h2 id="apple-sante-titre" className="text-lg font-semibold text-zinc-900">{d.titre}</h2>
      {reliee
        ? <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-emerald-700"><CheckCircle2 aria-hidden="true" className="h-4 w-4" /> {d.reliee}</p>
        : <p className="mt-1 max-w-prose text-sm text-zinc-600">{d.desc}</p>}
      <p className="mt-1 max-w-prose text-sm text-zinc-500">{d.limites}</p>
      <p className="mt-1 max-w-prose text-sm text-zinc-500">{d.partage}</p>
      {message && <p role="status" className={`mt-2 max-w-prose text-sm ${message.ok ? "text-zinc-700" : "text-amber-800"}`}>{message.texte}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => lire(!reliee)} disabled={occupe} className={BOUTON_VERT}>
          {occupe ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : reliee ? <RefreshCw aria-hidden="true" className="h-4 w-4" /> : null}
          {occupe ? d.lecture : reliee ? d.lire : d.bouton}
        </button>
        {reliee && (
          <button type="button" disabled={occupe} onClick={() => { oublierAppleSante(moi); noter(false); setMessage({ ok: true, texte: d.arretee }); }}
            className="inline-flex min-h-11 items-center rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-60">{d.arreter}</button>
        )}
      </div>
      <p className="mt-3 text-xs"><a href="/confidentialite" className="text-zinc-500 underline underline-offset-2">{d.confidentialite}</a></p>
    </section>
  );
}
