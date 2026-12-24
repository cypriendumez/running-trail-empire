"use client";

import { useEffect, useState, useId } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, ShieldCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Logo } from "@/components/brand/Logo";
import { Wordmark } from "@/components/brand/Wordmark";
import { useT } from "@/lib/i18n/LanguageProvider";
import { AUTH } from "@/components/auth/authI18n";
import { SupprimerInscription } from "@/components/auth/SupprimerInscription";
import { CasesAccord } from "@/components/auth/CasesAccord";
import { createClient } from "@/lib/supabase/client";
import { cheminSur } from "@/lib/social/amisLiens";
import { deconnexion } from "@/lib/auth/deconnexion";

/**
 * LES DEUX ACCORDS, POUR TOUT COMPTE QUI N'EN A PAS D'ENREGISTRÉ À LA VERSION EN VIGUEUR.
 *
 * On y arrive après « Continuer avec Google » depuis la CONNEXION (un compte neuf, qui n'a
 * jamais vu les cases de l'inscription), et pour tout compte dont l'accord est absent ou
 * d'une version ancienne : avant le 11/10/2026 rien n'était conservé, et jusqu'au 30/11/2026
 * une case UNIQUE mêlait CGU et données de santé (audit RGPD, B2). Voir `lib/auth/consentement`.
 *
 * Les mêmes cases que l'inscription (`CasesAccord`), jamais pré-cochées : un accord
 * explicite est un geste, et chacun des deux en est un. Refuser = se déconnecter — sans
 * l'accord santé, il n'y a pas de coaching possible.
 */
export default function ConsentementPage() {
  const cid = useId();
  const router = useRouter();
  const { lang } = useT();
  const L = (AUTH[lang] ?? AUTH.fr).consentement;
  const [accordCgu, setAccordCgu] = useState(false);
  const [accordSante, setAccordSante] = useState(false);
  const [loading, setLoading] = useState(false);
  // Un accord de l'ancienne case unique existe : on dit pourquoi on le redemande.
  const [relance, setRelance] = useState(false);

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => {
      const le = data.user?.app_metadata?.consentement_sante_le;
      if (typeof le === "string" && le.length > 0) setRelance(true);
    }).catch(() => { /* sans réponse, l'écran reste celui d'un premier accord */ });
  }, []);

  async function valider(e: React.FormEvent) {
    e.preventDefault();
    if (!accordCgu || !accordSante) return;
    setLoading(true);
    const r = await fetch("/api/auth/consentement", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accordCgu, accordSante }),
    }).catch(() => null);
    if (r?.status === 401) { router.push("/login"); return; }
    if (!r?.ok) { setLoading(false); toast.error(L.erreur); return; }
    // `?next=` : un chemin SUR le site (jamais une adresse externe).
    router.push(cheminSur(new URLSearchParams(window.location.search).get("next")));
    router.refresh();
  }

  async function refuser() {
    await deconnexion();
    router.push("/");
  }

  return (
    <AuthShell>
      <div className="text-center mb-8">
        <div className="inline-flex items-center gap-2.5 mb-6 lg:hidden">
          <Logo size={40} />
          <Wordmark className="text-xl" />
        </div>
        <div className="w-12 h-12 bg-emerald-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <ShieldCheck className="w-6 h-6 text-emerald-700" />
        </div>
        <h1 className="text-2xl font-semibold text-zinc-900">{L.title}</h1>
        <p className="text-zinc-600 text-sm mt-3 leading-relaxed">{L.intro}</p>
        {relance && <p className="text-zinc-600 text-sm mt-2 leading-relaxed">{L.relance}</p>}
      </div>

      <form onSubmit={valider} className="space-y-5">
        <CasesAccord lang={lang} idCgu={`${cid}-accord-cgu`} idSante={`${cid}-accord-sante`}
          cgu={accordCgu} sante={accordSante} onCgu={setAccordCgu} onSante={setAccordSante} />
        <button type="submit" disabled={!accordCgu || !accordSante || loading} className="btn-brand w-full justify-center py-3 disabled:opacity-60">
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          {L.submit}
        </button>
      </form>

      <p className="text-center mt-6">
        <button type="button" onClick={refuser} className="text-sm text-zinc-600 hover:text-zinc-900 underline underline-offset-2">
          {L.logout}
        </button>
      </p>
      <SupprimerInscription lang={lang} />
    </AuthShell>
  );
}
