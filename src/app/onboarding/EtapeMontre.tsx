"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { GrilleMarques } from "@/components/intervals/GrilleMarques";
import { marqueDe, type MarqueId } from "./marquesMontre";
import { DonneesDemandees } from "@/components/intervals/DonneesDemandees";

type Tr = (k: string, v?: Record<string, string | number>) => string;

/**
 * L'ÉTAPE MONTRE DU QUESTIONNAIRE : ON CHOISIT SA MARQUE, PUIS UN SEUL BOUTON (22/12/2026).
 *
 * Avant, trois étapes : créer un compte intervals.icu, y relier sa montre, PUIS autoriser Pacevo.
 * Trois allers-retours, dont deux que Pacevo ne voyait pas. Or l'écran d'autorisation
 * d'intervals.icu sait déjà connecter la personne ou lui créer un compte. L'autorisation passe
 * donc en premier ; relier la montre est le dernier geste, montré au retour sur la page Sync
 * Montre (`components/intervals/CarteRelierMontre`), qui sait, elle, si une séance est arrivée.
 *
 * Le choix « Je n'ai pas de montre » n'ouvre rien : le plan fonctionne sans.
 *
 * 23/12/2026 (Cyprien : « il faut vraiment rendre ça très très simple ») : une seule phrase avant
 * l'encadré, qui dit ce qu'est intervals.icu et quoi faire sur sa page. L'encadré « ce que Pacevo
 * demande » reste ENTIER et visible avant le bouton : les conditions d'API d'intervals.icu
 * (clause 5.2) l'exigent, on ne le replie pas.
 *
 * ⚠️ OAuth est la SEULE voie depuis le 02/12/2026 (conditions d'API d'intervals.icu du
 * 31/12/2026 : aucune clé recueillie). `onOAuth` enregistre d'abord TOUT le questionnaire, comme
 * « Terminer », puis seulement quitte la page. Sans application configurée, l'écran le dit et
 * « Terminer » reste possible : on reliera sa montre plus tard, depuis Sync Montre.
 */
export function EtapeMontre({ tr, cid, marque, onMarque, onOAuth, oauthEnCours }: {
  tr: Tr;
  cid: string;
  marque: MarqueId | null;
  onMarque: (m: MarqueId) => void;
  /** Enregistre le questionnaire, puis part vers l'écran d'autorisation d'intervals.icu. */
  onOAuth: () => void;
  /** L'enregistrement qui précède le départ est en cours. */
  oauthEnCours: boolean;
}) {
  const suite = useRef<HTMLElement>(null);

  // Le bouton « Autoriser Pacevo » n'existe que si l'application OAuth est configurée sur le
  // serveur : sinon il mènerait à une erreur. `null` tant que la réponse n'est pas arrivée.
  const [oauth, setOauth] = useState<boolean | null>(null);
  useEffect(() => {
    let actif = true;
    fetch("/api/intervals/status")
      .then((r) => r.json())
      .then((s) => { if (actif) setOauth(s?.oauth === true); })
      .catch(() => { if (actif) setOauth(false); });
    return () => { actif = false; };
  }, []);

  const m = marqueDe(marque);

  // Premier choix de marque : le bouton apparaît SOUS la grille, souvent hors de l'écran d'un
  // téléphone — on l'amène sous les yeux.
  const premierChoix = useRef(true);
  useEffect(() => {
    if (!m || m.chemin === "aucun" || !premierChoix.current) return;
    premierChoix.current = false;
    // Seulement s'il est HORS de l'écran : sur un ordinateur, il est déjà visible,
    // et faire défiler la page sous la souris désoriente plus qu'il n'aide.
    const haut = suite.current?.getBoundingClientRect().top ?? 0;
    if (haut < window.innerHeight * 0.6) return;
    const doux = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    suite.current?.scrollIntoView({ behavior: doux ? "smooth" : "auto", block: "start" });
  }, [m]);

  return (
    <div className="mt-8 space-y-4">
      {/* ── Quelle montre ? ── */}
      <section className="rounded-2xl border border-zinc-200 bg-white px-5 py-6 sm:px-7">
        <GrilleMarques tr={tr} cid={cid} marque={marque} onMarque={onMarque} />
      </section>

      {m?.chemin === "aucun" && (
        <p className="rounded-2xl border border-zinc-200 bg-white px-5 py-5 text-sm leading-relaxed text-zinc-600 sm:px-7">
          {tr("mAucuneTxt")}
        </p>
      )}

      {m && m.chemin !== "aucun" && (
        <section ref={suite} aria-labelledby={`${cid}-autoriser-t`} className="scroll-mt-32 space-y-4 rounded-2xl border border-zinc-200 bg-white px-5 py-6 sm:px-7">
          <h2 id={`${cid}-autoriser-t`} className="text-[15px] font-semibold text-zinc-900">{tr("mEtape3OAuth")}</h2>
          {/* Dit AVANT d'autoriser : une Polar ne recevra jamais les séances. */}
          {!m.recoit && (
            <p className="max-w-prose rounded-xl border border-zinc-300 bg-zinc-50 px-4 py-3 text-sm leading-relaxed text-zinc-800">{tr("mPolar")}</p>
          )}
          {oauth && (
            <>
              <p className="max-w-prose text-sm leading-relaxed text-zinc-600">{tr("mOAuthIntro")}</p>
              <DonneesDemandees className="mt-0" />
              <button type="button" onClick={onOAuth} disabled={oauthEnCours} className="btn-brand disabled:opacity-60">
                {oauthEnCours && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                {oauthEnCours ? tr("mOAuthEnCours") : tr("mOAuthBouton")}
              </button>
              <p className="max-w-prose text-sm leading-relaxed text-zinc-500">
                {m.chemin === "companion" ? tr("mEnsuiteApple") : m.nom ? tr("mEnsuite", { m: m.nom }) : tr("mEnsuiteAutre")}
              </p>
              {/* Le secours de celui qu'intervals.icu ne ramène pas après un compte neuf : lu APRÈS le
                  bouton, il ne retarde plus celui qui a déjà un compte (23/12/2026). */}
              <p className="max-w-prose text-sm leading-relaxed text-zinc-500">{tr("mPasDeCompte")}</p>
            </>
          )}
          {oauth === null && (
            <p className="flex items-center gap-2 text-sm text-zinc-500" aria-live="polite">
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />{tr("mOAuthChargement")}
            </p>
          )}
          {oauth === false && <p className="max-w-prose text-sm leading-relaxed text-zinc-600">{tr("mOAuthIndispo")}</p>}
        </section>
      )}
    </div>
  );
}
