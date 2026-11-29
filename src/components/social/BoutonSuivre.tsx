"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Clock, Loader2, UserCheck, UserPlus } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { EtatSuivi } from "@/lib/social/confidentialite";
import { PROFIL_I18N } from "./profilI18n";

/**
 * LE BOUTON « SUIVRE », PARTOUT LE MÊME (annuaire, profil, contacts).
 *
 * Trois états, comme Strava : Suivre → Abonné, ou Suivre → Demande envoyée quand le
 * compte est privé. Le serveur décide (POST /api/social/follow renvoie `etat`) : le
 * bouton ne devine jamais qu'un compte est public. Un échec remet l'état d'avant et
 * le dit — un bouton qui basculerait sans rien enregistrer mentirait.
 */
export function BoutonSuivre({ id, etat, onChange, grand = false }: {
  id: string; etat: EtatSuivi; onChange?: (e: EtatSuivi) => void; grand?: boolean;
}) {
  const { lang } = useT();
  const d = PROFIL_I18N[lang] ?? PROFIL_I18N.fr;
  const [courant, setCourant] = useState<EtatSuivi>(etat);
  const [occupe, setOccupe] = useState(false);

  async function basculer() {
    if (occupe) return;
    const avant = courant;
    setOccupe(true);
    try {
      const r = await fetch("/api/social/follow", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ athleteId: id }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || d.erreur);
      const apres: EtatSuivi = j.etat === "suivi" || j.etat === "attente" || j.etat === "aucun" ? j.etat : (j.following ? "suivi" : "aucun");
      setCourant(apres);
      onChange?.(apres);
    } catch (e) {
      setCourant(avant);
      toast.error((e as Error).message || d.erreur);
    }
    setOccupe(false);
  }

  const taille = grand ? "h-11 px-5 text-sm" : "h-9 px-4 text-[13px]";
  const style = courant === "aucun"
    ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-700"
    : "border border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50";
  const titre = courant === "attente" ? d.annulerDemande : undefined;
  return (
    <button type="button" onClick={basculer} disabled={occupe} title={titre} aria-pressed={courant !== "aucun"}
      className={`inline-flex w-full items-center justify-center gap-1.5 rounded-full font-semibold transition disabled:opacity-70 ${taille} ${style}`}>
      {occupe ? <Loader2 className="h-4 w-4 animate-spin" />
        : courant === "suivi" ? <UserCheck className="h-4 w-4" />
        : courant === "attente" ? <Clock className="h-4 w-4" />
        : <UserPlus className="h-4 w-4" />}
      {courant === "suivi" ? d.suivi : courant === "attente" ? d.demandeEnvoyee : d.suivre}
    </button>
  );
}
