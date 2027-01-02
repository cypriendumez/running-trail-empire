"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  LE PROFIL D'UN ATHLÈTE (29/11/2026). Là où mènent le QR code, le lien partagé et
//  chaque carte de l'annuaire. Cyprien : « quand je scanne ou partage le lien, on doit
//  arriver sur le profil de la personne qui partage, pour aller beaucoup plus vite ».
//
//  En haut : photo, nom, ligue, public/privé, abonnés, et LE bouton (Suivre, Abonné,
//  Demande envoyée). Dessous : SES ACTIVITÉS, comme sur Strava (Cyprien : « pas besoin
//  du fil ; sur Strava, sur le profil, on voit ses activités quand il est public »),
//  si son réglage « Qui voit mes activités » et son compte privé le permettent.
// ─────────────────────────────────────────────────────────────────────────────
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Activity, ArrowLeft, Ban, Bike, Eye, Footprints, Globe, Lock, Mountain, MoreHorizontal, Pencil, Share2, Shield, Waves } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { Lang } from "@/lib/i18n/translations";
import { fmtNombre } from "@/lib/i18n/nombres";
import { erreurServeur } from "@/lib/i18n/erreurServeur";
import type { EtatSuivi } from "@/lib/social/confidentialite";
import { lienAmi } from "@/lib/social/amisLiens";
import { BoutonSuivre } from "./BoutonSuivre";
import { nomLigue } from "@/components/gamification/leaguesI18n";
import { BoutonSignaler } from "@/components/moderation/BoutonSignaler";
import { PROFIL_I18N, avecPrenom, type ProfilDict } from "./profilI18n";
import { SOCIAL_I18N, remplir } from "@/components/activity/socialI18n";
import { AidePhotos, EtiquettePhoto } from "@/components/moderation/StatutPhoto";

/** Une séance telle qu'un autre athlète la voit : les colonnes publiques, rien d'autre. */
export type ActivitePublique = {
  id: string; title?: string | null; type?: string | null; sport?: string | null; date?: string | null;
  distance_km?: number | null; duration_seconds?: number | null; elevation_gain_m?: number | null;
  /** Posé par le serveur quand l'athlète a masqué son allure (ou sa durée). */
  sans_allure?: true;
  /** Le nom choisi par l'athlète (retiré s'il a masqué son titre). */
  title_custom?: string | null;
};

/** Une photo de la galerie : l'adresse servie après contrôle, et la séance qu'elle illustre. */
export type PhotoDeGalerie = { id: string; url: string; workoutId: string; statut?: "attente" | "refusee" };

export type ProfilVu = {
  id: string; nom: string | null; avatar: string | null; ligue: string | null;
  abonnes: number | null; abonnements: number | null; prive: boolean;
  etat: EtatSuivi; soiMeme: boolean; visible: boolean;
  /** Pourquoi les activités ne s'affichent pas (null = elles s'affichent). */
  activitesCachees: "prive" | "abonnes" | "moi" | "panne" | "bloque" | "masque" | null;
  /** Athlète masqué ouvert par SON lien : prénom, photo, Suivre ; rien d'autre (16/12/2026). */
  parLien?: boolean;
  /** Le jeton d'invitation : celui du lien suivi (`parLien`), ou le mien sur mon profil (Partager). */
  jeton?: string | null;
  /** J'ai bloqué cet athlète : je ne vois que de quoi le débloquer. */
  bloque?: boolean;
  /** Mon propre profil vu « comme un inconnu » (`?apercu=1`). */
  apercu?: boolean;
  nbActivites: number | null;
};

const initiales = (n?: string | null) => (n ?? "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

const MOIS: Record<string, string[]> = {
  fr: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  de: ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."],
  es: ["ene.", "feb.", "mar.", "abr.", "may.", "jun.", "jul.", "ago.", "sept.", "oct.", "nov.", "dic."],
  pt: ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."],
};
/**
 * « 28 nov. 2026 » à partir de « 2026-11-28 », SANS `Date` ni `Intl` : le même texte au
 * rendu serveur et dans le navigateur, quel que soit le fuseau (erreurs React #418).
 */
export function dateActivite(iso: string | null | undefined, lang: string): string | null {
  const m = typeof iso === "string" ? iso.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  if (!m) return null;
  const mois = (MOIS[lang] ?? MOIS.fr)[Number(m[2]) - 1];
  if (!mois) return null;
  return lang === "en" ? `${mois} ${Number(m[3])}, ${m[1]}` : `${Number(m[3])} ${mois} ${m[1]}`;
}

/** Les chiffres d'une activité : seulement ceux qui existent (jamais un 0 inventé). */
export function chiffresActivite(a: ActivitePublique, lang: Lang | string = "fr"): { k: "distance" | "duree" | "allure" | "denivele"; v: string }[] {
  const out: { k: "distance" | "duree" | "allure" | "denivele"; v: string }[] = [];
  const km = typeof a.distance_km === "number" && a.distance_km > 0 ? a.distance_km : null;
  const s = typeof a.duration_seconds === "number" && a.duration_seconds > 0 ? a.duration_seconds : null;
  if (km) out.push({ k: "distance", v: `${fmtNombre(km, lang, 2)} km` });
  if (s) {
    const h = Math.floor(Math.round(s) / 3600), mi = Math.floor((Math.round(s) % 3600) / 60), se = (Math.round(s) % 60);
    out.push({ k: "duree", v: h > 0 ? `${h} h ${String(mi).padStart(2, "0")}` : `${mi} min ${String(se).padStart(2, "0")}` });
  }
  // L'allure n'a de sens qu'à pied, et seulement si distance ET durée sont mesurées.
  const aPied = !/v[ée]lo|bike|cycl|ride|swim|nata|natation/i.test(`${a.sport ?? ""} ${a.type ?? ""}`);
  if (km && s && aPied && !a.sans_allure) {
    // Arrondie à la seconde AVANT le découpage : 5:59,6 donne 6:00, jamais « 5:60 ».
    const p = Math.round(s / km);
    if (p >= 120 && p <= 1800) out.push({ k: "allure", v: `${Math.floor(p / 60)}:${String(p % 60).padStart(2, "0")} /km` });
  }
  if (typeof a.elevation_gain_m === "number" && a.elevation_gain_m >= 1) out.push({ k: "denivele", v: `${Math.round(a.elevation_gain_m)} m` });
  return out;
}

function IconeSport({ a }: { a: ActivitePublique }) {
  const t = `${a.sport ?? ""} ${a.type ?? ""}`.toLowerCase();
  const I = /v[ée]lo|bike|cycl|ride/.test(t) ? Bike : /swim|nata/.test(t) ? Waves : /trail|rando|hike/.test(t) ? Mountain : /run|course|footing|fractionn|seuil|sortie/.test(t) ? Footprints : Activity;
  return <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><I className="h-5 w-5" /></span>;
}

function CarteActivite({ a, lang, d, lien }: { a: ActivitePublique; lang: string; d: ProfilDict; lien: string | null }) {
  const LIB: Record<string, string> = { distance: d.distance, duree: d.duree, allure: d.allure, denivele: d.denivele };
  const contenu = (
    <>
      <div className="flex items-start gap-3">
        <IconeSport a={a} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-zinc-900">{a.title_custom?.trim() || a.title?.trim() || d.activiteSansTitre}</p>
          <p className="text-xs text-zinc-500">{dateActivite(a.date, lang) ?? ""}</p>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {chiffresActivite(a, lang).map((c) => (
          <div key={c.k}>
            <dt className="text-[11px] font-medium text-zinc-500">{LIB[c.k]}</dt>
            <dd className="text-[17px] font-bold tabular-nums text-zinc-900">{c.v}</dd>
          </div>
        ))}
      </dl>
    </>
  );
  const cls = "block rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm";
  return lien ? <Link href={lien} className={`${cls} transition hover:border-zinc-300 hover:shadow-md`}>{contenu}</Link> : <div className={cls}>{contenu}</div>;
}

/**
 * LA GALERIE (07/12/2026, comme l'onglet Galerie de Strava) : les photos des séances, la plus
 * récente d'abord ; chacune ouvre sa séance. `null` = panne (on le dit).
 */
function Galerie({ photos, soiMeme }: { photos: PhotoDeGalerie[] | null | undefined; soiMeme: boolean }) {
  const { lang } = useT();
  const S = SOCIAL_I18N[lang] ?? SOCIAL_I18N.fr;
  const [tout, setTout] = useState(false);
  // `undefined` : la fonction n'existe pas encore (migration 054) ; rien à proposer.
  if (photos === undefined || (photos !== null && !photos.length && !soiMeme)) return null;
  const montrees = photos ? (tout ? photos : photos.slice(0, 9)) : [];
  return (
    <section className="mt-6">
      <h2 className="mb-3 text-sm font-semibold text-zinc-500">{S.galerie}{photos?.length ? ` (${photos.length})` : ""}</h2>
      {photos === null ? (
        <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-6 text-center text-sm text-amber-900">{S.galeriePanne}</p>
      ) : !photos.length ? (
        <p className="rounded-2xl border border-dashed border-zinc-200 py-8 text-center text-sm text-zinc-500">{S.galerieVideMoi}</p>
      ) : (
        <>
          <ul className="grid grid-cols-3 gap-1 overflow-hidden rounded-2xl">
            {montrees.map((p, k) => (
              <li key={p.id} className="relative aspect-square bg-zinc-100">
                <Link href={`/dashboard/activites?seance=${encodeURIComponent(p.workoutId)}`} className="block h-full w-full"
                  aria-label={remplir(S.photoN, { n: k + 1, t: photos.length })}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover transition hover:opacity-90" />
                  {p.statut && <EtiquettePhoto statut={p.statut} />}
                </Link>
              </li>
            ))}
          </ul>
          <AidePhotos statuts={photos.map((p) => p.statut)} className="mt-2" />
          {!tout && photos.length > 9 && (
            <button type="button" onClick={() => setTout(true)} className="mt-2 w-full rounded-full py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
              {S.toutVoir} ({photos.length})
            </button>
          )}
        </>
      )}
    </section>
  );
}

export function ProfilAthlete({ profil, activites, galerie }: { profil: ProfilVu; activites: ActivitePublique[] | null; galerie?: PhotoDeGalerie[] | null }) {
  const { lang } = useT();
  const d = PROFIL_I18N[lang] ?? PROFIL_I18N.fr;
  const prenom = profil.nom?.trim().split(/\s+/)[0] || d.athlete;
  const [etat, setEtat] = useState<EtatSuivi>(profil.etat);
  const [abonnes, setAbonnes] = useState(profil.abonnes);
  const router = useRouter();

  async function partager() {
    // Mon lien porte mon jeton : masqué, il mène quand même à moi.
    const url = lienAmi(window.location.origin, profil.id, profil.soiMeme ? profil.jeton : null);
    try { await navigator.clipboard.writeText(url); toast.success(d.lienCopie); }
    catch { toast.error(d.copieKo); }
  }

  const changerEtat = (e: EtatSuivi) => {
    // Le compteur suit le bouton : +1 quand on devient abonné, −1 quand on part.
    if (abonnes !== null) setAbonnes(abonnes + (e === "suivi" ? 1 : 0) - (etat === "suivi" && e !== "suivi" ? 1 : 0));
    setEtat(e);
    // Devenir (ou cesser d'être) abonné peut ouvrir ou fermer les activités : c'est le
    // SERVEUR qui décide de ce qui sort, on lui redemande la page.
    if ((e === "suivi") !== (etat === "suivi")) router.refresh();
  };

  const raison = profil.activitesCachees;
  const [menu, setMenu] = useState(false);
  const [occupe, setOccupe] = useState(false);

  /** Bloquer / débloquer : confirmé, puis le serveur redonne la page (il décide ce qui sort). */
  async function basculerBlocage() {
    const bloquer = !profil.bloque;
    if (bloquer && !window.confirm(avecPrenom(d.bloquerConfirme, prenom))) return;
    setOccupe(true);
    setMenu(false);
    try {
      const r = await fetch("/api/social/bloquer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ athleteId: profil.id, bloquer }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(erreurServeur(j.error, lang, d.erreur));
      toast.success(avecPrenom(bloquer ? d.bloqueOk : d.debloqueOk, prenom));
      router.refresh();
    } catch (e) { toast.error((e as Error).message || d.erreur); }
    setOccupe(false);
  }

  // Le bouton principal : modifier (soi), débloquer (bloqué), suivre (les autres), rien en aperçu.
  /** Le bouton principal : modifier (soi), débloquer (bloqué), suivre (les autres), rien en aperçu. */
  function actionPrincipale() {
    if (profil.soiMeme) return (
                <>
                  <Link href="/dashboard/profile" className="inline-flex h-11 items-center gap-1.5 rounded-full border border-zinc-200 px-5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50">
                    <Pencil className="h-4 w-4" />{d.modifier}
                  </Link>
                  <Link href="/dashboard/settings?onglet=confidentialite" aria-label={d.confidentialite} title={d.confidentialite}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-zinc-200 text-zinc-700 hover:bg-zinc-50">
                    <Shield className="h-4 w-4" />
                  </Link>
                </>
    );
    if (profil.bloque) return (
                <button type="button" onClick={basculerBlocage} disabled={occupe}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full border border-zinc-200 px-5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-60">
                  {d.debloquer}
                </button>
    );
    if (profil.apercu) return null;
    return (
                <div className="min-w-[10rem]"><BoutonSuivre id={profil.id} etat={etat} onChange={changerEtat} grand jeton={profil.parLien ? profil.jeton : null} /></div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-20 pt-4 sm:px-6 sm:pt-6">
      <Link href="/dashboard/communaute" className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800">
        <ArrowLeft className="h-4 w-4" />{d.retour}
      </Link>

      {/* L'aperçu « comme un inconnu » se dit en haut, avec la sortie. */}
      {profil.apercu && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-zinc-900 px-4 py-3 text-sm text-white">
          <span className="flex items-center gap-2"><Eye className="h-4 w-4" />{d.apercuBandeau}</span>
          <Link href={`/dashboard/athletes/${profil.id}`} className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900">{d.apercuQuitter}</Link>
        </div>
      )}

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
              {actionPrincipale()}
              {/* Le lien d'un masqué ne se repartage pas d'ici : c'est à lui de le donner. */}
              {!profil.parLien && <button type="button" onClick={partager} aria-label={d.partager} title={d.partager}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-zinc-200 text-zinc-700 hover:bg-zinc-50">
                <Share2 className="h-4 w-4" />
              </button>}
              {/* « … » : signaler et bloquer, comme Strava. Pas sur son propre profil ni en
                  aperçu. Un athlète déjà bloqué reste signalable (audit des stores, 30/11/2026). */}
              {!profil.soiMeme && !profil.apercu && (
                <div className="relative">
                  <button type="button" onClick={() => setMenu((m) => !m)} aria-label={d.plusOptions} aria-expanded={menu} title={d.plusOptions}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-zinc-200 text-zinc-700 hover:bg-zinc-50">
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                  {menu && (
                    <div className="absolute right-0 top-12 z-20 w-56 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-xl">
                      <BoutonSignaler type="profil" id={profil.id} variante="ligne" />
                      {!profil.bloque && (
                        <button type="button" onClick={basculerBlocage} disabled={occupe}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-red-600 hover:bg-red-50">
                          <Ban className="h-4 w-4" />{avecPrenom(d.bloquer, prenom)}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">{profil.nom || d.athlete}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
            {profil.ligue && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-800">{nomLigue(profil.ligue, lang)}</span>}
            <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-zinc-700">
              {profil.prive ? <Lock className="h-3.5 w-3.5" /> : <Globe className="h-3.5 w-3.5" />}{profil.prive ? d.prive : d.public}
            </span>
          </div>
          {profil.soiMeme && <p className="mt-2 text-sm text-zinc-500">{d.soiMeme}</p>}

          {!profil.parLien && <dl className="mt-5 grid max-w-sm grid-cols-3 gap-2">
            {[[d.abonnes, abonnes], [d.abonnements, profil.abonnements], [d.activites, raison ? null : profil.nbActivites]].map(([l, v]) => (
              <div key={String(l)} className="rounded-2xl bg-zinc-50 px-3 py-2.5 text-center">
                {/* Inconnu = « — », jamais 0 : un zéro serait une fausse mesure. */}
                <dd className="text-lg font-bold tabular-nums text-zinc-900">{v ?? "—"}</dd>
                <dt className="text-[11px] font-medium text-zinc-500">{l}</dt>
              </div>
            ))}
          </dl>}
        </div>
      </section>

      {!raison && <Galerie photos={galerie} soiMeme={profil.soiMeme} />}

      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-500">{d.activites}</h2>
          {profil.soiMeme && <Link href="/dashboard/settings?onglet=confidentialite" className="text-xs font-semibold text-emerald-700 hover:underline">{d.quiVoit}</Link>}
        </div>
        {raison ? (
          <div className="rounded-3xl border border-zinc-200/80 bg-white p-8 text-center shadow-sm">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-100"><Lock className="h-6 w-6 text-zinc-500" /></div>
            <p className="mt-3 font-semibold text-zinc-900">{raison === "prive" ? d.priveTitre : raison === "panne" ? d.indispo : raison === "bloque" ? avecPrenom(d.bloqueTitre, prenom) : raison === "masque" ? avecPrenom(d.discretTitre, prenom) : d.activitesCacheesTitre}</p>
            {raison !== "panne" && (
              <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">
                {avecPrenom(raison === "prive" ? d.priveSous : raison === "abonnes" ? d.cacheAbonnes : raison === "bloque" ? d.bloqueSous : raison === "masque" ? (profil.prive ? d.discretSousPrive : d.discretSous) : d.cacheMoi, prenom)}
              </p>
            )}
          </div>
        ) : activites === null ? (
          <p className="rounded-3xl border border-amber-200 bg-amber-50 px-4 py-8 text-center text-sm text-amber-900">{d.indispo}</p>
        ) : activites.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-zinc-200 py-10 text-center text-sm text-zinc-500">
            {profil.soiMeme ? d.aucuneActiviteMoi : avecPrenom(d.aucuneActivite, prenom)}
          </p>
        ) : (
          <div className="space-y-3">
            {activites.map((a) => (
              <CarteActivite key={a.id} a={a} lang={lang} d={d}
                // La page de la séance applique les mêmes règles d'accès (`lireSeanceVisible`).
                lien={`/dashboard/activites?seance=${encodeURIComponent(a.id)}`} />
            ))}
            {profil.nbActivites !== null && profil.nbActivites > activites.length && (
              <p className="pt-1 text-center text-xs text-zinc-500">{d.dernieresActivites.replace("{n}", String(activites.length))}</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
