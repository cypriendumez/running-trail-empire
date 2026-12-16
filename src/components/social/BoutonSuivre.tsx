"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Clock, Loader2, UserCheck, UserMinus, UserPlus } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { actionPour, type EtatSuivi } from "@/lib/social/confidentialite";
import { PROFIL_I18N } from "./profilI18n";


/** Combien de temps « Ne plus suivre ? » attend la confirmation avant de revenir. */
export const CONFIRMATION_MS = 4000;

/**
 * LE BOUTON « SUIVRE », PARTOUT LE MÊME (annuaire, profil, contacts, réseau, demandes).
 *
 * Trois états, comme Strava : Suivre → Abonné, ou Suivre → Demande envoyée quand le
 * compte est privé. Le serveur décide (POST /api/social/follow renvoie `etat`) : le
 * bouton ne devine jamais qu'un compte est public. Un échec remet l'état d'avant et
 * le dit — un bouton qui basculerait sans rien enregistrer mentirait.
 *
 * ⚠️ 16/12/2026 :
 *  · Le bouton envoie l'ACTION voulue (`suivre` / `retirer`), plus une bascule : un double
 *    clic ou un écran périmé ne retire plus un suivi qu'on voulait poser.
 *  · Retirer demande une CONFIRMATION en deux temps : un débutant qui touchait « Abonné »
 *    pour voir ce que c'était se désabonnait aussitôt — et coupait la messagerie avec un ami.
 *  · L'erreur se dit dans la langue de l'athlète (le serveur répond en français).
 */
export function BoutonSuivre({ id, etat, onChange, grand = false, libelleSuivre, jeton }: {
  id: string; etat: EtatSuivi; onChange?: (e: EtatSuivi) => void; grand?: boolean;
  /** Le jeton du lien d'un athlète masqué (16/12/2026) : sans lui, le serveur répond « introuvable ». */
  jeton?: string | null;
  /** « Suivre en retour » dans les demandes acceptées. */
  libelleSuivre?: string;
}) {
  const { lang } = useT();
  const d = PROFIL_I18N[lang] ?? PROFIL_I18N.fr;
  const [courant, setCourant] = useState<EtatSuivi>(etat);
  const [occupe, setOccupe] = useState(false);
  const [confirme, setConfirme] = useState(false);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (minuterie.current) clearTimeout(minuterie.current); }, []);

  async function envoyer() {
    const avant = courant;
    setOccupe(true);
    setConfirme(false);
    try {
      const r = await fetch("/api/social/follow", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ athleteId: id, action: actionPour(avant), ...(jeton ? { jeton } : {}) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(r.status === 404 ? d.introuvable : d.erreur);
      const apres: EtatSuivi = j.etat === "suivi" || j.etat === "attente" || j.etat === "aucun" ? j.etat : (j.following ? "suivi" : "aucun");
      setCourant(apres);
      onChange?.(apres);
    } catch (e) {
      setCourant(avant);
      toast.error((e as Error).message || d.erreur);
    }
    setOccupe(false);
  }

  function cliquer() {
    if (occupe) return;
    // Suivre : tout de suite. Retirer ou annuler : un second geste, dans les 4 secondes.
    if (courant === "aucun" || confirme) { void envoyer(); return; }
    setConfirme(true);
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => setConfirme(false), CONFIRMATION_MS);
  }

  // Petit format : peut passer sur deux lignes plutôt que déborder d'une carte de 375 px.
  const taille = grand ? "h-11 px-5 text-sm" : "min-h-9 px-3 py-1.5 text-[13px] leading-tight";
  const style = confirme
    ? "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
    : courant === "aucun"
      ? "bg-emerald-600 text-white hover:bg-emerald-700"
      : "border border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50";
  const libelle = confirme
    ? (courant === "attente" ? d.annulerQ : d.retirerQ)
    : courant === "suivi" ? d.suivi : courant === "attente" ? d.demandeEnvoyee : (libelleSuivre ?? d.suivre);
  return (
    <button type="button" onClick={cliquer} onBlur={() => setConfirme(false)} disabled={occupe}
      title={courant === "attente" ? d.annulerDemande : courant === "suivi" ? d.retirerQ : undefined}
      aria-pressed={courant !== "aucun"}
      className={`inline-flex w-full items-center justify-center gap-1.5 rounded-full text-center font-semibold transition-colors disabled:opacity-70 ${taille} ${style}`}>
      {occupe ? <Loader2 className="h-4 w-4 animate-spin" />
        : confirme ? <UserMinus className="h-4 w-4" />
        : courant === "suivi" ? <UserCheck className="h-4 w-4" />
        : courant === "attente" ? <Clock className="h-4 w-4" />
        : <UserPlus className="h-4 w-4 shrink-0" />}
      <span aria-live="polite">{libelle}</span>
    </button>
  );
}
