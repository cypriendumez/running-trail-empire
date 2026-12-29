"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Route } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/LanguageProvider";
import { messageApi } from "@/lib/i18n/erreurServeur";
import type { EtatLongue } from "@/lib/coach/longueAvancee";

/**
 * « C'ÉTAIT TA SORTIE LONGUE ? » (27/12/2026) — posée quand une grande sortie précède d'un jour la sortie longue du plan.
 * Le coach ne devine pas : sans réponse, rien ne change (lib/coach/longueAvancee). L'état vient du serveur.
 */
const T: Record<string, { titre: string; corps: string; oui: string; non: string; notee: string; retiree: string; attente: string; annuler: string; gardee: string; annulee: string; plusTard: string; perimee: string; erreur: string }> = {
  fr: { titre: "C'était ta sortie longue\u00a0?", corps: "Tu as couru {km} km {jour}, et ta sortie longue est prévue {prevue}. Si c'était elle, ton {prevue} sera plus facile.",
    oui: "Oui, c'est fait", non: "Non, je la garde", notee: "Sortie longue faite {jour}.", retiree: "Ton coach n'en met pas une deuxième {prevue}.", attente: "Ton plan sera mis à jour au prochain passage du coach.", annuler: "Annuler", gardee: "C'est noté\u00a0: tu gardes ta sortie longue {prevue}.", annulee: "C'est annulé, ton plan est à jour.", plusTard: "C'est annulé. Ton plan sera mis à jour au prochain passage du coach.", perimee: "Ton plan a changé entre-temps, la question ne se pose plus.", erreur: "Réponse non enregistrée. Réessaie dans un instant." },
  en: { titre: "Was that your long run?", corps: "You ran {km} km on {jour}, and your plan has your long run on {prevue}. If that was it, your coach will ease {prevue}.",
    oui: "Yes, that was it", non: "No, I'll keep it", notee: "Long run done on {jour}.", retiree: "Your coach won't add a second one on {prevue}.", attente: "Your plan will update the next time your coach runs.", annuler: "Undo", gardee: "Got it: you're keeping your long run on {prevue}.", annulee: "Undone, your plan is up to date.", plusTard: "Undone. Your plan will update the next time your coach runs.", perimee: "Your plan has changed since, so this question no longer applies.", erreur: "Answer not saved. Try again in a moment." },
  de: { titre: "War das dein langer Lauf?", corps: "Du bist am {jour} {km} km gelaufen, und dein Plan sieht den langen Lauf am {prevue} vor. War er das schon, macht dein Coach den {prevue} leichter.",
    oui: "Ja, das war er", non: "Nein, ich behalte ihn", notee: "Langer Lauf am {jour} erledigt.", retiree: "Dein Coach plant am {prevue} keinen zweiten.", attente: "Dein Plan wird beim nächsten Durchlauf des Coachs aktualisiert.", annuler: "Rückgängig", gardee: "Notiert: Dein langer Lauf am {prevue} bleibt.", annulee: "Rückgängig gemacht, dein Plan ist aktuell.", plusTard: "Rückgängig gemacht. Dein Plan wird beim nächsten Durchlauf des Coachs aktualisiert.", perimee: "Dein Plan hat sich inzwischen geändert, die Frage hat sich erledigt.", erreur: "Antwort nicht gespeichert. Versuch es gleich noch einmal." },
  es: { titre: "¿Era tu tirada larga?", corps: "Corriste {km} km el {jour}, y tu plan pone la tirada larga el {prevue}. Si era esa, tu entrenador aligera el {prevue}.",
    oui: "Sí, era esa", non: "No, la mantengo", notee: "Tirada larga hecha el {jour}.", retiree: "Tu entrenador no pone otra el {prevue}.", attente: "Tu plan se actualizará la próxima vez que pase el entrenador.", annuler: "Deshacer", gardee: "Anotado: mantienes tu tirada larga el {prevue}.", annulee: "Deshecho, tu plan está al día.", plusTard: "Deshecho. Tu plan se actualizará la próxima vez que pase el entrenador.", perimee: "Tu plan ha cambiado entretanto, la pregunta ya no procede.", erreur: "Respuesta no guardada. Inténtalo de nuevo en un momento." },
  pt: { titre: "Foi o teu treino longo?", corps: "Correste {km} km {jour} e o teu plano tem o treino longo marcado para {prevue}. Se foi esse, o teu treinador alivia esse dia.",
    oui: "Sim, foi esse", non: "Não, mantenho-o", notee: "Treino longo feito {jour}.", retiree: "O teu treinador não marca outro para {prevue}.", attente: "O teu plano será atualizado na próxima passagem do treinador.", annuler: "Anular", gardee: "Anotado: manténs o treino longo de {prevue}.", annulee: "Anulado, o teu plano está atualizado.", plusTard: "Anulado. O teu plano será atualizado na próxima passagem do treinador.", perimee: "O teu plano mudou entretanto, a pergunta já não se aplica.", erreur: "Resposta não guardada. Tenta de novo daqui a pouco." },
};

export function LongueAvancee({ etat }: { etat: EtatLongue }) {
  const { lang } = useT();
  const t = T[lang] ?? T.fr;
  const router = useRouter();
  const [envoi, setEnvoi] = useState<"oui" | "non" | "annuler" | null>(null);
  // Les boutons restent bloqués jusqu'à ce que l'accueil soit relu : la question répondue ne se reclique pas.
  const [relecture, relire] = useTransition();
  const occupe = envoi != null || relecture;
  const [erreur, setErreur] = useState<string | null>(null);
  // Midi UTC, lu en UTC : le même jour de la semaine sur le serveur et dans le navigateur.
  const jour = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang, { weekday: "long", timeZone: "UTC" });
  const texte = (s: string) => s.replaceAll("{jour}", lang === "pt" ? `${[0, 6].includes(new Date(`${etat.date}T12:00:00Z`).getUTCDay()) ? "no" : "na"} ${jour(etat.date)}` : jour(etat.date)).replaceAll("{prevue}", jour(etat.prevueLe))
    .replaceAll("{km}", etat.etat === "question" ? etat.km.toLocaleString(lang, { maximumFractionDigits: 1 }) : "");

  async function repondre(reponse: "oui" | "non" | "annuler") {
    setEnvoi(reponse); setErreur(null);
    try {
      const longue = reponse === "annuler" ? null : reponse === "oui";
      const r = await fetch("/api/coach/longue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: etat.date, longue }) });
      const j = await r.json().catch(() => null);
      // 409 : la question n'est plus d'actualité (minuit passé, plan refait). L'accueil se relit et montre l'état réel.
      if (r.status !== 409 && (!r.ok || !j?.ok)) { setErreur(messageApi(j, lang, t.erreur)); return; }
      if (r.status === 409) toast(t.perimee);
      if (r.ok && etat.etat === "notee" && reponse === "annuler") toast.success(j.replanifie === true ? t.annulee : t.plusTard);
      relire(() => router.refresh());
    } catch { setErreur(t.erreur); }
    finally { setEnvoi(null); }
  }

  if (etat.etat !== "question") {
    // Une course déjà enregistrée le jour prévu : le coach n'y touche plus, on n'annonce pas de mise à jour.
    const phrase = etat.etat === "gardee" ? t.gardee : etat.retiree ? `${t.notee} ${t.retiree}` : etat.courue ? t.notee : `${t.notee} ${t.attente}`;
    return (
      <div className="mb-6 rounded-2xl border border-zinc-200 bg-white px-5 py-4 shadow-sm">
        <div className="flex items-center gap-3">
          <Check className="h-5 w-5 flex-shrink-0 text-emerald-600" />
          <p className="min-w-0 flex-1 text-sm text-zinc-700">{texte(phrase)}</p>
          <button onClick={() => repondre("annuler")} disabled={occupe} className="-my-2 inline-flex min-h-11 min-w-11 flex-shrink-0 items-center justify-center text-sm font-semibold text-zinc-500 transition-colors hover:text-zinc-800 disabled:opacity-50">
            {occupe ? <Loader2 className="h-4 w-4 animate-spin" aria-label={t.annuler} /> : t.annuler}
          </button>
        </div>
        {erreur && <p role="alert" className="mt-2 text-sm text-red-600">{erreur}</p>}
      </div>
    );
  }
  return (
    <div className="mb-6 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-zinc-50"><Route className="h-[18px] w-[18px] text-zinc-500" strokeWidth={1.5} /></span>
        <div className="min-w-0">
          <h3 className="font-semibold text-zinc-900">{t.titre}</h3>
          <p className="mt-1 text-sm leading-relaxed text-zinc-600">{texte(t.corps)}</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={() => repondre("oui")} disabled={occupe} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50">
          {envoi === "oui" && <Loader2 className="h-4 w-4 animate-spin" />}{t.oui}
        </button>
        <button onClick={() => repondre("non")} disabled={occupe} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-zinc-700 ring-1 ring-inset ring-zinc-200 transition-colors hover:bg-zinc-50 disabled:opacity-50">
          {envoi === "non" && <Loader2 className="h-4 w-4 animate-spin" />}{t.non}
        </button>
      </div>
      {erreur && <p role="alert" className="mt-3 text-sm text-red-600">{erreur}</p>}
    </div>
  );
}
