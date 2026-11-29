"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  LE PROFIL D'UN ATHLÈTE (29/11/2026). Là où mènent le QR code, le lien partagé et
//  chaque carte de l'annuaire. Cyprien : « quand je scanne ou partage le lien, on doit
//  arriver sur le profil de la personne qui partage, pour aller beaucoup plus vite ».
//
//  En haut : photo, nom, ligue, public/privé, abonnés, et LE bouton (Suivre, Abonné,
//  Demande envoyée). Dessous : ses publications, si on a le droit de les voir. Sur son
//  propre profil : de quoi partager une séance (le compositeur de l'ancien fil).
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, Globe, Lock, Pencil, Share2 } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { EtatSuivi } from "@/lib/social/confidentialite";
import { lienAmi } from "@/lib/social/amisLiens";
import { BoutonSuivre } from "./BoutonSuivre";
import { Composer, PostCard, type Post, type Workout } from "./SocialHub";
import { PROFIL_I18N, avecPrenom } from "./profilI18n";

export type ProfilVu = {
  id: string; nom: string | null; avatar: string | null; ligue: string | null;
  abonnes: number | null; abonnements: number | null; prive: boolean;
  etat: EtatSuivi; soiMeme: boolean; visible: boolean;
};

const initiales = (n?: string | null) => (n ?? "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

export function ProfilAthlete({ profil, seances = [] }: { profil: ProfilVu; seances?: Workout[] }) {
  const { lang } = useT();
  const d = PROFIL_I18N[lang] ?? PROFIL_I18N.fr;
  const prenom = profil.nom?.trim().split(/\s+/)[0] || d.athlete;
  const [etat, setEtat] = useState<EtatSuivi>(profil.etat);
  const [posts, setPosts] = useState<Post[] | null>(null);
  // ⚠️ Une panne n'est pas « aucune publication » (relecture du 29/11) : elle a son message.
  const [panne, setPanne] = useState(false);
  const [abonnes, setAbonnes] = useState(profil.abonnes);
  // Visible = soi, compte public, ou abonné accepté. Un abonnement accepté à l'instant
  // (compte public) ouvre les publications sans recharger.
  // Recalculé à chaque bascule : se désabonner d'un compte privé referme le profil aussitôt.
  const visible = profil.soiMeme || !profil.prive || etat === "suivi";

  const charger = useCallback(async () => {
    if (!visible) { setPosts([]); return; }
    setPanne(false);
    try {
      const r = await fetch(`/api/social/feed?auteur=${profil.id}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setPanne(true); return; }
      setPosts(j.posts ?? []);
    } catch { setPanne(true); }
  }, [profil.id, visible]);
  useEffect(() => { void charger(); }, [charger]);

  async function partager() {
    const url = lienAmi(window.location.origin, profil.id);
    try { await navigator.clipboard.writeText(url); toast.success(d.lienCopie); }
    catch { toast.error(d.copieKo); }
  }

  const changerEtat = (e: EtatSuivi) => {
    // Le compteur suit le bouton : +1 quand on devient abonné, −1 quand on part.
    if (abonnes !== null) setAbonnes(abonnes + (e === "suivi" ? 1 : 0) - (etat === "suivi" && e !== "suivi" ? 1 : 0));
    setEtat(e);
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-20 pt-4 sm:px-6 sm:pt-6">
      <Link href="/dashboard/communaute" className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800">
        <ArrowLeft className="h-4 w-4" />{d.retour}
      </Link>

      <section className="mt-3 overflow-hidden rounded-3xl border border-zinc-200/80 bg-white shadow-sm">
        <div className="h-28 bg-gradient-to-br from-emerald-500 via-emerald-700 to-zinc-900 sm:h-36" />
        <div className="px-5 pb-6 sm:px-8">
          <div className="-mt-12 flex flex-col gap-4 sm:-mt-14 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-end gap-4">
              {profil.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={profil.avatar} alt="" className="h-24 w-24 rounded-full object-cover ring-4 ring-white sm:h-28 sm:w-28" />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center rounded-full bg-emerald-700 text-3xl font-bold text-white ring-4 ring-white sm:h-28 sm:w-28">{initiales(profil.nom)}</div>
              )}
            </div>
            <div className="flex gap-2 sm:pb-1">
              {profil.soiMeme ? (
                <Link href="/dashboard/profile" className="inline-flex h-11 items-center gap-1.5 rounded-full border border-zinc-200 px-5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50">
                  <Pencil className="h-4 w-4" />{d.modifier}
                </Link>
              ) : (
                <div className="min-w-[10rem]"><BoutonSuivre id={profil.id} etat={etat} onChange={changerEtat} grand /></div>
              )}
              <button type="button" onClick={partager} aria-label={d.partager} title={d.partager}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-zinc-200 text-zinc-700 hover:bg-zinc-50">
                <Share2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">{profil.nom || d.athlete}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
            {profil.ligue && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">{profil.ligue.charAt(0).toUpperCase() + profil.ligue.slice(1)}</span>}
            <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-zinc-700">
              {profil.prive ? <Lock className="h-3.5 w-3.5" /> : <Globe className="h-3.5 w-3.5" />}{profil.prive ? d.prive : d.public}
            </span>
          </div>
          {profil.soiMeme && <p className="mt-2 text-sm text-zinc-500">{d.soiMeme}</p>}

          <dl className="mt-5 grid max-w-sm grid-cols-3 gap-2">
            {/* Le fil en renvoie 20 au plus : au-delà, « 20+ », pas un faux total. */}
            {[[d.abonnes, abonnes], [d.abonnements, profil.abonnements], [d.publications, visible && !panne && posts ? (posts.length >= 20 ? "20+" : posts.length) : null]].map(([l, v]) => (
              <div key={String(l)} className="rounded-2xl bg-zinc-50 px-3 py-2.5 text-center">
                {/* Inconnu = « — », jamais 0 : un zéro serait une fausse mesure. */}
                <dd className="text-lg font-bold tabular-nums text-zinc-900">{v ?? "—"}</dd>
                <dt className="text-[11px] font-medium text-zinc-500">{l}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {profil.soiMeme && (
        <section className="mt-6">
          <h2 className="mb-3 text-sm font-semibold text-zinc-500">{d.publierTitre}</h2>
          <Composer workouts={seances} onPublished={charger} />
        </section>
      )}

      <section className="mt-6">
        <h2 className="mb-3 text-sm font-semibold text-zinc-500">{d.publications}</h2>
        {!visible ? (
          <div className="rounded-3xl border border-zinc-200/80 bg-white p-8 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100"><Lock className="h-6 w-6 text-zinc-500" /></div>
            <p className="mt-3 font-semibold text-zinc-900">{d.priveTitre}</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">{avecPrenom(d.priveSous, prenom)}</p>
          </div>
        ) : panne ? (
          <div className="rounded-3xl border border-amber-200 bg-amber-50 px-4 py-8 text-center">
            <p className="text-sm text-amber-900">{d.indispo}</p>
            <button type="button" onClick={() => void charger()} className="mt-3 rounded-full bg-zinc-900 px-4 py-2 text-xs font-semibold text-white">{d.reessayer}</button>
          </div>
        ) : posts === null ? (
          <div className="space-y-4">{[0, 1].map((i) => <div key={i} className="h-44 animate-pulse rounded-2xl bg-zinc-100" />)}</div>
        ) : posts.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-zinc-200 py-10 text-center text-sm text-zinc-500">
            {profil.soiMeme ? d.aucunePublicationMoi : avecPrenom(d.aucunePublication, prenom)}
          </p>
        ) : (
          <div className="space-y-4">{posts.map((p) => <PostCard key={p.id} post={p} onChange={charger} />)}</div>
        )}
      </section>
    </div>
  );
}
