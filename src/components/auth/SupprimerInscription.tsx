"use client";

import { GARMIN_I18N } from "@/components/garmin/garminI18n";
import { HAMMERHEAD_I18N } from "@/components/hammerhead/hammerheadI18n";
import { WAHOO_I18N } from "@/components/wahoo/wahooI18n";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import type { Lang } from "@/lib/i18n/translations";
import { useT } from "@/lib/i18n/LanguageProvider";
import { ACHAT_NATIF, GESTION_ABONNEMENTS } from "@/lib/natif/achatI18n";
import { usePlateformeNative } from "@/lib/natif/useAppli";
import { messageApi } from "@/lib/i18n/erreurServeur";
import { deconnexion } from "@/lib/auth/deconnexion";

/**
 * SORTIR DE L'INSCRIPTION : se déconnecter, ou SUPPRIMER le compte (22/12/2026, audit App Store).
 *
 * Apple (5.1.1(v)) veut la suppression facile à trouver. Elle n'existait que dans les Réglages, fermés
 * tant que l'accord et le questionnaire ne sont pas finis : un compte tout neuf ne pouvait donc être
 * supprimé qu'après avoir donné ses données de santé. Même route que les Réglages, en deux gestes.
 */
const T: Record<Lang, { quitter: string; supprimer: string; question: string; oui: string; non: string; echec: string; reste: string }> = {
  fr: { quitter: "Me déconnecter", supprimer: "Supprimer mon compte", question: "Supprimer définitivement ton compte et ses données ? C'est immédiat et sans retour.", oui: "Supprimer définitivement", non: "Annuler", echec: "La suppression a échoué. Réessaie, ou écris-nous.", reste: "Tes données sont effacées. Seule la fermeture de ton accès a échoué : elle sera terminée à la main." },
  en: { quitter: "Log out", supprimer: "Delete my account", question: "Permanently delete your account and its data? This is immediate and cannot be undone.", oui: "Delete permanently", non: "Cancel", echec: "Deletion failed. Try again, or write to us.", reste: "Your data has been erased. Only closing your login failed: it will be completed by hand." },
  de: { quitter: "Abmelden", supprimer: "Mein Konto löschen", question: "Dein Konto und seine Daten endgültig löschen? Das geschieht sofort und lässt sich nicht rückgängig machen.", oui: "Endgültig löschen", non: "Abbrechen", echec: "Das Löschen ist fehlgeschlagen. Versuche es erneut oder schreib uns.", reste: "Deine Daten sind gelöscht. Nur das Schließen deines Zugangs ist fehlgeschlagen: Wir erledigen es von Hand." },
  es: { quitter: "Cerrar sesión", supprimer: "Eliminar mi cuenta", question: "¿Eliminar definitivamente tu cuenta y sus datos? Es inmediato y no se puede deshacer.", oui: "Eliminar definitivamente", non: "Cancelar", echec: "La eliminación ha fallado. Inténtalo de nuevo o escríbenos.", reste: "Tus datos se han borrado. Solo ha fallado el cierre de tu acceso: se completará a mano." },
  pt: { quitter: "Terminar sessão", supprimer: "Eliminar a minha conta", question: "Eliminar definitivamente a tua conta e os seus dados? É imediato e não pode ser anulado.", oui: "Eliminar definitivamente", non: "Cancelar", echec: "A eliminação falhou. Tenta de novo ou escreve-nos.", reste: "Os teus dados foram apagados. Só falhou o fecho do teu acesso: será concluído à mão." },
};

export function SupprimerInscription({ lang, avecDeconnexion = false }: { lang: Lang; avecDeconnexion?: boolean }) {
  const t = T[lang] ?? T.fr;
  const { t: commun } = useT();
  const plateforme = usePlateformeNative();
  const router = useRouter();
  const [demande, setDemande] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  async function supprimer() {
    setEnvoi(true);
    try {
      const r = await fetch("/api/account/delete", { method: "POST" });
      const j = await r.json();
      if (j.ok || j.donneesEffacees) {
        if (!j.ok) toast.error(t.reste, { duration: 12000 });
        await deconnexion({ compteSupprime: true });
        if (j.garminAVerifier) toast.warning((GARMIN_I18N[lang as keyof typeof GARMIN_I18N] ?? GARMIN_I18N.fr).retirerAVerifier, { duration: 20000 });
        if (j.hammerheadAVerifier) toast.warning((HAMMERHEAD_I18N[lang as keyof typeof HAMMERHEAD_I18N] ?? HAMMERHEAD_I18N.fr).retirerAVerifier, { duration: 20000 });
        if (j.wahooAVerifier) toast.warning((WAHOO_I18N[lang as keyof typeof WAHOO_I18N] ?? WAHOO_I18N.fr).retirerAVerifier, { duration: 20000 });
        router.push(j.ok ? "/login?compte=supprime" : "/login");
        return;
      }
      toast.error(messageApi(j, lang, t.echec), { duration: 12000 });
    } catch { toast.error(t.echec); }
    setEnvoi(false);
  }
  async function quitter() { await deconnexion(); router.push("/login"); }

  const lien = "min-h-11 px-2 text-sm text-zinc-600 underline underline-offset-2 hover:text-zinc-900";
  if (!demande) return (
    <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4">
      {avecDeconnexion && <button type="button" onClick={quitter} className={lien}>{t.quitter}</button>}
      <button type="button" onClick={() => setDemande(true)} className={lien}>{t.supprimer}</button>
    </div>
  );
  return (
    <div role="alertdialog" aria-label={t.supprimer} aria-describedby="suppr-question" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-center">
      <p id="suppr-question" className="text-sm leading-relaxed text-red-800">{t.question}</p>
      {/* Un abonnement du store survit au compte : le dire ici aussi, avec le lien (règle 5.1.1(v)). */}
      <p className="mt-2 text-xs leading-relaxed text-red-700">{commun("set.danger.store")}</p>
      {plateforme && <a href={GESTION_ABONNEMENTS[plateforme]} className="mt-1 inline-flex min-h-11 items-center text-xs font-semibold text-red-800 underline underline-offset-2">{(ACHAT_NATIF[lang] ?? ACHAT_NATIF.fr).gerer}</a>}
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {/* Le bouton touché a disparu : le lecteur d'écran reprend ici, sur le choix sans danger. */}
        <button type="button" autoFocus onClick={() => setDemande(false)} disabled={envoi} className="min-h-11 rounded-lg border border-zinc-200 bg-white px-4 text-sm font-semibold text-zinc-700 disabled:opacity-50">{t.non}</button>
        <button type="button" onClick={supprimer} disabled={envoi} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
          {envoi && <Loader2 className="h-4 w-4 animate-spin" />}{t.oui}
        </button>
      </div>
    </div>
  );
}
