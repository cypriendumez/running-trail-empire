"use client";

// ─────────────────────────────────────────────────────────────────────────────
//  PAGE TARIFS — elle partage DÉSORMAIS le dictionnaire de la page d'accueil.
//
//  Elle avait le sien (`pricingI18n.ts`), et les deux avaient divergé au point de
//  ne plus vendre le même produit : trois paliers ici contre trois autres là, et
//  une liste de fonctionnalités qui n'existent pour la plupart nulle part —
//  « Guardian Mode », « Nutrition Lab », « Posture Lab (IA Vision caméra) »,
//  « API Access (Terra / Webhooks) », « Dashboard équipe », « Life Stress Sync »,
//  « Score Bio-Compat ». Deux vitrines pour un seul produit, c'est deux fois plus
//  d'occasions de promettre ce qu'on n'a pas.
//
//  Un seul dictionnaire, donc : celui de la landing. Changer un prix ou une
//  fonctionnalité à un endroit les change aux deux.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useState } from "react";
import Link from "next/link";
import { JOURS_ESSAI } from "@/lib/billing/access";
import { fonctionsVisibles } from "@/lib/shop/fonctionsFormule";
import { PRIX_AFFICHES as PRIX, euros, moisOfferts, MOIS_OFFERTS_MAX } from "@/lib/billing/prix";
import { Check, ChevronLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Container, Section, SectionHeading } from "@/components/ui/Container";
import { btnClass } from "@/components/ui/Button";
import { useT } from "@/lib/i18n/LanguageProvider";
import { NotePauseIA } from "@/components/auth/NotePauseIA";
import { LANDING } from "@/components/landing/landingI18n";
import { polarSansEnvoi } from "@/lib/watch/polarSansEnvoi";
import { estAppliNative, plateformeNative } from "@/lib/natif/appli";
import { EDITEUR } from "@/lib/brand/editeur";
import { acheterDansLAppli, restaurerAchats, prixDansLAppli } from "@/lib/natif/achat";
import { ACHAT_NATIF, GESTION_ABONNEMENTS, type PlateformeStore } from "@/lib/natif/achatI18n";
import { carteGratuite, attendreAcces, chargerPrixStore, type EtatEssai, type EtatPrix, abonnementOuvert, achatEnAttente, ecrireAchatEnAttente, CLE_ACHAT_EN_ATTENTE } from "@/lib/natif/ecranFormules";
import { texteRefusPaiement } from "@/lib/billing/checkoutI18n";
import { PRODUITS_STORES } from "@/lib/billing/stores";
import { CHROME } from "@/components/layout/chromeI18n";
import { createClient } from "@/lib/supabase/client";
import type { Lang } from "@/lib/i18n/translations";

/** Au-delà, le store ne répondra plus : on le dit et on propose de réessayer, plutôt qu'un « … » sans fin. */
const DELAI_PRIX_MS = 15_000;

export default function PricingPage() {
  const { lang } = useT();
  const P = (LANDING[lang] ?? LANDING.fr).pricing;
  const [periode, setPeriode] = useState<"mois" | "an">("mois");
  const [loading, setLoading] = useState<string | null>(null);
  /**
   * JOURS D'ESSAI RÉELLEMENT ACCORDÉS À CE VISITEUR.
   *
   * ⚠️ SANS ÇA, LE BOUTON MENT DÈS LE LENDEMAIN DE L'INSCRIPTION. L'essai Stripe ne dure
   * plus que les jours RESTANTS de l'essai gratuit (voir `joursEssaiStripe`) : un libellé
   * figé « Essayer 7 jours » promettrait sept jours à quelqu'un qui n'en obtiendra que
   * trois — le même défaut que celui qu'on vient de corriger, déplacé d'un cran.
   *
   * `null` = on ne sait pas encore. Tant qu'on ne sait pas, le bouton reste NEUTRE : on
   * n'affiche pas un chiffre optimiste en attendant la réponse.
   */
  const [essai, setEssai] = useState<EtatEssai>(null);
  /**
   * DANS L'APPLI DES STORES, L'ACHAT INTÉGRÉ — JAMAIS STRIPE (règle 3.1.1 d'Apple : aucun
   * autre moyen de paiement, ni invitation à en utiliser un). Lu APRÈS le montage : le
   * serveur ne connaît pas l'appli, et deux rendus différents feraient une erreur #418.
   * Les prix affichés sont alors ceux du STORE (ce qui sera réellement facturé), pas ceux du site.
   */
  const [natif, setNatif] = useState(false);
  const [plateforme, setPlateforme] = useState<PlateformeStore>("ios");
  const [prixStore, setPrixStore] = useState<Record<string, string>>({});
  /**
   * OÙ EN SONT LES PRIX DU STORE (17/12/2026). Avant, un store muet (produits non approuvés,
   * réseau) laissait « … » à la place du prix, sans fin ; un visiteur non connecté ne les voyait
   * jamais (ils se lisent pour un compte). `vide` → un message et « Réessayer » ; `deconnecte` →
   * un lien de connexion. `attente` est bornée par `DELAI_PRIX_MS`.
   */
  const [etatPrix, setEtatPrix] = useState<EtatPrix>("attente");
  const N = ACHAT_NATIF[lang as Lang] ?? ACHAT_NATIF.fr;
  /** Les libellés des liens légaux : ceux du pied de page, une seule copie. */
  const F = (CHROME[lang] ?? CHROME.fr).footer;
  const idUtilisateur = async (): Promise<string | null> => {
    try { return (await createClient().auth.getUser()).data.user?.id ?? null; } catch { return null; }
  };
  async function chargerPrix() {
    setEtatPrix("attente");
    const { etat, prix } = await chargerPrixStore(idUtilisateur, prixDansLAppli, DELAI_PRIX_MS);
    setPrixStore(prix);
    setEtatPrix(etat);
  }
  useEffect(() => {
    if (!estAppliNative()) return;
    setNatif(true);
    setPlateforme(plateformeNative() ?? "ios");
    void chargerPrix();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    fetch("/api/billing/essai")
      .then((r) => (r.ok ? r.json() : null))
      // ⚠️ `vente` absent = fermée : seul un `true` explicite du serveur ouvre la vente.
      .then((j) => { if (j && typeof j.jours === "number") setEssai({ connecte: !!j.connecte, jours: j.jours, vente: j.vente === true, abonnement: j.abonnement === "site" || j.abonnement === "autre" ? j.abonnement : null }); })
      .catch(() => { /* le bouton reste neutre : mieux qu'un chiffre inventé */ });
  }, []);

  /** Porte une Polar : dit au-dessus du bouton que sa montre ne recevra pas la séance, AVANT de payer. */
  const [polar, setPolar] = useState(false);
  const peutAcheter = essai?.connecte === true && essai.abonnement === null;
  useEffect(() => {
    if (!peutAcheter) return;
    const lire = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    // Lecture ratée : rien d'affiché ici, la ligne de la carte Premium le dit déjà à tout le monde.
    void Promise.all([lire("/api/polar/status"), lire("/api/watch/status")]).then(([p, m]) => setPolar(polarSansEnvoi(p, m)));
  }, [peutAcheter]);

  /** Le libellé d'une formule payante, ou `null` tant qu'on ne sait pas quoi promettre. */
  const libelleAbo = (): string | null => {
    if (!essai) return null;
    return essai.jours > 0 ? P.ctaEssai.replace("{n}", String(essai.jours)) : P.ctaAbo;
  };

  /** Sous le bouton : ce qui sera prélevé, et quand. Rien tant qu'on ne sait pas. */
  const notePaiement = (formule: "premium"): string | null => {
    if (!essai) return null;
    const prix = euros(PRIX[formule][periode], lang);
    const rythme = periode === "an" ? P.rythme.an : P.rythme.mois;
    return (essai.jours > 0 ? P.noteEssai.replace("{n}", String(essai.jours)) : P.noteAbo)
      .replace("{prix}", prix).replace("{rythme}", rythme);
  };

  /** Achat encaissé par le store, accès pas encore ouvert : le message remplace le bouton (pas de second achat). */
  const [activation, setActivation] = useState(false);
  /** L'achat en attente a été cherché sur le téléphone : avant, le bouton d'achat de l'appli reste éteint. */
  const [noteLue, setNoteLue] = useState(false);
  const accesOuvert = async (): Promise<boolean> => {
    const r = await fetch("/api/billing/essai", { cache: "no-store" });
    return abonnementOuvert(r.ok ? await r.json() : null);
  };
  // Appli rouverte avant l'ouverture de l'accès : on redit que l'achat est reçu, et l'accès ouvert efface la note.
  useEffect(() => {
    if (!natif || !essai) return;
    try {
      if (essai.abonnement !== null) { setActivation(false); setNoteLue(true); localStorage.removeItem(CLE_ACHAT_EN_ATTENTE); return; }
      const brut = localStorage.getItem(CLE_ACHAT_EN_ATTENTE);
      if (!brut) { setNoteLue(true); return; }
      void idUtilisateur().then((id) => { if (achatEnAttente(brut, id, Date.now())) setActivation(true); setNoteLue(true); });
    } catch { setNoteLue(true); /* stockage refusé par le téléphone : le message reste valable jusqu'à la fermeture */ }
  }, [natif, essai]);
  // Une appli revenue au premier plan ne recharge pas la page : le message resterait, accès ouvert.
  useEffect(() => {
    if (!activation) return;
    const relire = () => {
      if (document.visibilityState !== "visible") return;
      void attendreAcces(accesOuvert, [0]).then((ouvert) => { if (ouvert) setEssai((e) => (e && e.abonnement === null ? { ...e, abonnement: "autre" } : e)); });
    };
    document.addEventListener("visibilitychange", relire);
    return () => document.removeEventListener("visibilitychange", relire);
  }, [activation]);
  const noterAchat = (id: string) => { try { localStorage.setItem(CLE_ACHAT_EN_ATTENTE, ecrireAchatEnAttente(id, Date.now())); } catch { /* stockage refusé */ } };
  const [restauration, setRestauration] = useState(false);
  /** Dans l'appli, vente fermée : ni choix de durée, ni prix, ni note de paiement pour un achat impossible. */
  const fermeeAppli = natif && essai?.vente === false;

  async function souscrireDansLAppli(formule: "premium") {
    // Un abonné du site ne paie pas une seconde fois dans l'appli (règle 3.1.2(b) d'Apple) :
    // le bouton est déjà remplacé par un message, ceci est le filet. Réponse du serveur absente
    // (profil illisible, réseau) : on ne sait pas s'il est abonné, donc on n'achète pas.
    if (!essai) { toast.error(N.inconnu); return; }
    if (essai.abonnement === "site") { toast(N.dejaAbonne); return; }
    setLoading(formule);
    let redirige = false;
    try {
      const id = await idUtilisateur();
      if (!id) { window.location.href = `/signup?formule=${formule}&periode=${periode}`; return; }
      // La vente n'est ouverte que si le serveur l'a dit (`/api/billing/essai`).
      const r = await acheterDansLAppli(formule, periode, id, essai?.vente === true);
      if (r === "achete") {
        // Payé au store ≠ accès ouvert : on relit le serveur avant de dire « actif ».
        noterAchat(id);
        if (await attendreAcces(accesOuvert)) {
          redirige = true; // le bouton reste en attente jusqu'au départ : pas de second achat
          try { localStorage.removeItem(CLE_ACHAT_EN_ATTENTE); } catch { /* stockage refusé */ }
          toast.success(N.merci);
          setTimeout(() => { window.location.href = "/dashboard"; }, 1500);
        } else setActivation(true);
      }
      else if (r === "indisponible") toast.error(N.indispo);
      else if (r === "erreur") toast.error(N.erreur);
    } finally {
      if (!redirige) setLoading(null);
    }
  }

  async function restaurer() {
    if (restauration || loading !== null) return;
    setRestauration(true);
    try {
      const id = await idUtilisateur();
      if (!id) { window.location.href = "/login"; return; }
      const r = await restaurerAchats(id);
      if (r === "restaure") {
        if (await attendreAcces(accesOuvert)) { toast.success(N.restaure); setEssai((e) => (e && e.abonnement === null ? { ...e, abonnement: "autre" } : e)); }
        // Dit aussi près du bouton : la carte Premium est plus haut, hors de vue.
        else { noterAchat(id); setActivation(true); toast(N.activation.replace("{email}", EDITEUR.email)); }
      }
      else if (r === "rien") toast(N.rien);
      else if (r === "indisponible") toast.error(N.indispo);
      else if (r === "erreur") toast.error(N.erreur);
    } finally {
      setRestauration(false);
    }
  }

  async function souscrire(formule: "premium") {
    if (natif) return souscrireDansLAppli(formule);
    setLoading(formule);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // La formule ET la périodicité : le serveur refuse tout ce qu'il ne vend pas.
        body: JSON.stringify({ formule, periode }),
      });
      const data = (await res.json()) as { url?: string; error?: string; code?: string };
      // ⚠️ 401 = pas de compte, pas une panne. Le message brut du serveur est
      // « Unauthorized » — un mot anglais et technique, affiché à quelqu'un dont le seul
      // tort est de ne pas être inscrit. On l'emmène s'inscrire, en gardant la formule
      // qu'il visait pour qu'il la retrouve après création du compte.
      if (res.status === 401) { window.location.href = `/signup?formule=${formule}&periode=${periode}`; return; }
      if (data.url) window.location.href = data.url;
      // C'est le serveur qui sait pourquoi ça a échoué (paiement pas encore ouvert, tarif
      // inconnu…) ; son `code` choisit le texte dans la langue du visiteur (16/12/2026).
      else toast.error(texteRefusPaiement(lang as Lang, data.code, data.error));
    } catch {
      toast.error(texteRefusPaiement(lang as Lang, "reseau"));
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="min-h-screen bg-white font-sans text-zinc-900 antialiased">
      {/* ⚠️ DANS L'APPLI, NI L'EN-TÊTE NI LE PIED DU SITE (17/12/2026) : « Programmes », « Blog »,
          « Avis », « Se connecter » / « Créer un compte » à un coureur déjà connecté. Masqués par
          le SERVEUR (`data-hors-appli`, globals.css), avant la première peinture ; à leur place,
          le chemin du retour. `contents` : l'en-tête reste collé en haut sur le site. */}
      <div data-hors-appli className="contents"><SiteHeader /></div>
      <div data-seul-appli className="border-b border-zinc-200/70 bg-white" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <Container>
          <Link href="/dashboard" className="inline-flex min-h-11 items-center gap-1.5 py-2 text-sm font-semibold text-zinc-700 hover:text-zinc-900">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />{N.retour}
          </Link>
        </Container>
      </div>

      <Section>
        <Container>
          <SectionHeading niveau="h1" eyebrow={P.eyebrow} title={P.title} subtitle={P.subtitle} />

          <div className={`mt-10 flex justify-center ${fermeeAppli ? "hidden" : ""}`}>
            <div className="inline-flex items-center rounded-full border border-zinc-200 bg-white p-1">
              {(["mois", "an"] as const).map((p) => (
                <button key={p} onClick={() => setPeriode(p)}
                  className={`rounded-full px-5 py-2 text-sm font-semibold transition-colors ${
                    periode === p ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"}`}>
                  {p === "mois" ? P.mois : P.an}
                  {/* « Jusqu'à N mois offerts » se calcule sur les prix du SITE : pas dans l'appli. */}
                  {p === "an" && <span data-hors-appli className={`ml-2 text-[11px] font-semibold ${periode === "an" ? "text-[#34d399]" : "text-[#059669]"}`}>{P.economie.replace("{n}", String(MOIS_OFFERTS_MAX))}</span>}
                </button>
              ))}
            </div>
          </div>

          {/* PAS DANS L'APPLI (17/12/2026, relecture @Maestro) : « 7 jours d'essai offerts à
              l'inscription, sans carte bancaire » ne parle pas de l'abonnement vendu par le store,
              prélevé dès l'achat, mais un examinateur pouvait les confondre ; et un compte dont
              l'essai est fini le lisait aussi. */}
          <p data-hors-appli className="mt-4 text-center text-sm text-zinc-500">{P.essai.replace("{n}", String(JOURS_ESSAI))}</p>
          <NotePauseIA lang={lang} className="mx-auto mt-2 max-w-2xl text-center text-sm text-zinc-500" />
          {/* TTC ET FRANCHISE DE TVA (18/12/2026) : un prix affiché à un consommateur est TTC, et un
              micro-entrepreneur en franchise en base doit écrire « TVA non applicable, art. 293 B du
              CGI ». Pas dans l'appli : là, Apple ou Google vendent en leur nom, à leurs prix. */}
          <p data-hors-appli className="mt-2 text-center text-xs text-zinc-500">{P.taxes}</p>

          {/* Dans l'appli : le store n'a rendu aucun prix, ou la personne n'est pas connectée. */}
          {etatPrix === "vide" && !fermeeAppli && (
            <p data-seul-appli role="status" className="mx-auto mt-4 max-w-md text-center text-sm text-zinc-600">
              {N.prixIndispo}{" "}
              <button type="button" onClick={() => void chargerPrix()} className="font-semibold text-zinc-900 underline underline-offset-2">{N.reessayer}</button>
            </p>
          )}
          {etatPrix === "deconnecte" && !fermeeAppli && (
            <p data-seul-appli className="mx-auto mt-4 max-w-md text-center text-sm text-zinc-600">
              {N.prixConnexion}{" "}
              <Link href="/login?next=/pricing" className="font-semibold text-zinc-900 underline underline-offset-2">{N.seConnecter}</Link>
            </p>
          )}

          <div className="mx-auto mt-10 grid max-w-4xl items-start gap-6 md:grid-cols-2">
            {P.plans.map((plan) => {
              const centimes = PRIX[plan.cle][periode];
              const grand = periode === "an" ? Math.round(centimes / 12) : centimes;
              const vedette = plan.cle === "premium";
              const prixDuStore = plan.cle === "gratuit" || fermeeAppli ? undefined : prixStore[PRODUITS_STORES[plan.cle][periode]];
              // Carte Gratuit d'un compte connecté : jamais « Créer mon compte ». « Ta formule
              // actuelle » seulement s'il n'a ni essai ni abonnement en cours ; sinon, rien.
              const gratuit = plan.cle === "gratuit" ? carteGratuite(essai) : null;
              // ⚠️ DANS L'APPLI, PAS D'ACHAT SANS SON PRIX (17/12/2026, relecture @Maestro) : store muet ou
              // visiteur sans compte, la carte n'a pas de chiffre ; son bouton ne s'active pas.
              const achatSansPrix = natif && plan.cle !== "gratuit" && !prixDuStore;
              return (
                <div key={plan.cle}
                  className={`relative flex flex-col rounded-2xl p-8 ${vedette ? "surface-brand ring-2 ring-[#059669]" : "bg-white ring-1 ring-inset ring-zinc-200"}`}>
                  {plan.badge && (
                    <span className="absolute -top-3 left-8 rounded-full bg-[#10b981] px-3 py-1 text-[11px] font-semibold text-[#04120c]">
                      {plan.badge}
                    </span>
                  )}
                  <div className={`text-sm font-semibold ${vedette ? "text-white/70" : "text-zinc-500"}`}>{plan.name}</div>
                  {/* ⚠️ DEUX PRIX RENDUS, UN SEUL VISIBLE (17/12/2026). Le choix suivait `natif`, connu
                      APRÈS le montage : au premier rendu, l'appli montrait le prix du SITE et « /mois »
                      avant de basculer. Le serveur pose `data-appli` : le prix du site porte
                      `data-hors-appli`, celui du store `data-seul-appli`. Sans prix du store, aucun
                      chiffre : le sablier tant qu'on attend, puis rien (le message est plus haut). */}
                  <div className="mt-2 flex items-baseline gap-1">
                    {plan.cle === "gratuit" ? (
                      <span className="text-5xl font-semibold tracking-tight">{euros(0, lang)}</span>
                    ) : (
                      <>
                        <span data-hors-appli className="text-5xl font-semibold tracking-tight">{euros(grand, lang)}</span>
                        <span data-hors-appli className={`text-sm ${vedette ? "text-white/70" : "text-zinc-500"}`}>{P.parMois}</span>
                        <span data-seul-appli className="text-5xl font-semibold tracking-tight">
                          {prixDuStore ?? (etatPrix === "attente" && !fermeeAppli ? <Loader2 className="h-8 w-8 animate-spin opacity-40" aria-hidden="true" /> : null)}
                        </span>
                      </>
                    )}
                  </div>
                  <div className={`mt-1 min-h-[1.25rem] text-xs ${vedette ? "text-white/70" : "text-zinc-500"}`}>
                    {plan.cle === "gratuit" ? P.gratuitNote : (
                      <>
                        <span data-hors-appli>{periode === "an" ? `${euros(centimes, lang)} ${P.parAn} · ${P.moisOfferts.replace("{n}", String(moisOfferts(plan.cle as "premium")))}` : P.resiliable}</span>
                        <span data-seul-appli>{prixDuStore ? (periode === "an" ? P.rythme.an : P.rythme.mois) : ""}</span>
                      </>
                    )}
                  </div>
                  <p className={`mt-4 text-sm ${vedette ? "text-white/70" : "text-zinc-500"}`}>{plan.pitch}</p>
                  <ul className="mt-6 flex-1 space-y-3">
                    {fonctionsVisibles(plan.features, (LANDING[lang] ?? LANDING.fr).features.comparateur).map((f) => (
                      <li key={f} className={`flex items-start gap-2.5 text-sm ${vedette ? "text-white/75" : "text-zinc-600"}`}>
                        <Check className={`mt-0.5 h-4 w-4 flex-shrink-0 ${vedette ? "text-[#34d399]" : "text-[#059669]"}`} />
                        {f}
                      </li>
                    ))}
                  </ul>
                  {plan.cle === "premium" && peutAcheter && polar && (
                    <p className="mt-6 rounded-xl bg-white/10 px-4 py-3 text-sm leading-relaxed text-white/80">{P.polar}</p>
                  )}
                  {/* ⚠️ VENTE FERMÉE (`lib/billing/vente` : SIREN, médiateur, début d'activité) :
                      pas de bouton qui mènerait à un refus, un message honnête à la place —
                      sur le web comme dans l'appli des stores. */}
                  {plan.cle !== "gratuit" && natif && activation ? (
                    <p role="status" className={`mt-8 rounded-xl px-4 py-3 text-center text-sm ${vedette ? "bg-white/10 text-white/80" : "bg-zinc-100 text-zinc-600"}`}>
                      {N.activation.replace("{email}", EDITEUR.email)}
                    </p>
                  ) : plan.cle !== "gratuit" && essai?.vente === false ? (
                    <p className={`mt-8 rounded-xl px-4 py-3 text-center text-sm ${vedette ? "bg-white/10 text-white/80" : "bg-zinc-100 text-zinc-600"}`}>
                      {natif ? N.indispo : P.venteFermee}
                    </p>
                  ) : plan.cle !== "gratuit" && natif && essai?.abonnement === "site" ? (
                    // ⚠️ DANS L'APPLI, UN ABONNÉ DU SITE N'ACHÈTE PAS UNE SECONDE FOIS (03/12/2026,
                    // règle 3.1.2(b)). Son abonnement vaut dans l'appli ; le message ne nomme pas le
                    // site et n'invite à aucun paiement hors de l'appli (règle 3.1.1).
                    <p className={`mt-8 rounded-xl px-4 py-3 text-center text-sm ${vedette ? "bg-white/10 text-white/80" : "bg-zinc-100 text-zinc-600"}`}>
                      {N.dejaAbonne}
                    </p>
                  ) : plan.cle !== "gratuit" && natif && essai?.abonnement === "autre" ? (
                    // Déjà abonné par le store (22/12/2026) : changer de formule ou résilier se fait chez
                    // lui ; « S'abonner et payer » restait affiché, y compris sur sa propre formule.
                    <a href={GESTION_ABONNEMENTS[plateforme]} className={btnClass("secondary", "md", "mt-8 w-full")}>{N.gerer}</a>
                  ) : gratuit === "actuelle" || gratuit === "rien" ? (
                    gratuit === "actuelle" ? (
                      <p className="mt-8 rounded-xl bg-zinc-100 px-4 py-3 text-center text-sm font-semibold text-zinc-700">{N.formuleActuelle}</p>
                    ) : null
                  ) : (
                    <>
                      {/* Tant qu'on ne sait pas qui regarde, « Créer mon compte » reste masqué dans
                          l'appli : la personne y est presque toujours déjà connectée. */}
                      <button data-hors-appli={gratuit === "inconnu" ? "" : undefined} onClick={() => plan.cle === "gratuit" ? (window.location.href = "/signup") : souscrire(plan.cle as "premium")} disabled={loading !== null || restauration || achatSansPrix || (natif && plan.cle !== "gratuit" && !noteLue)}
                        // ⚠️ `!whitespace-normal` (14/12/2026) : `btnClass` interdit le retour à la
                        // ligne, et « Essai de 7 jours, puis abonnement payant » était coupé aux deux
                        // bouts dans la carte. Sans `!`, `whitespace-nowrap`, émis APRÈS, l'emporte.
                        className={btnClass(vedette ? "secondary" : "primary", "md", "mt-8 w-full !whitespace-normal text-center leading-snug disabled:opacity-60")}>
                        {loading === plan.cle
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          // Le palier gratuit garde son libellé propre (« Créer mon compte ») :
                          // il ne passe pas par Stripe et n'a donc aucun essai à annoncer.
                          // Tant qu'on ne sait pas, « S'abonner et payer » : aucun essai promis.
                          // Le libellé de la carte (« Essayer 7 jours ») promettait sept jours
                          // à quelqu'un qui n'en aurait peut-être aucun.
                          // ⚠️ DANS L'APPLI, JAMAIS « Essai de N jours » (02/12/2026). Ces jours
                          // sont le report que le paiement du SITE accorde (`joursEssaiStripe`) ;
                          // l'achat du store est prélevé aux conditions de sa feuille d'achat,
                          // d'ordinaire tout de suite. Le bouton annonçait un report que le
                          // store n'accorde pas.
                          : plan.cle === "gratuit" ? plan.cta : natif ? P.ctaAbo : (libelleAbo() ?? P.ctaAbo)}
                      </button>
                      {/* Ce qui sera prélevé, et quand — sur le web, où ce bouton ouvre Stripe.
                          Dans l'appli, c'est la feuille d'achat du store qui l'affiche. */}
                      {plan.cle !== "gratuit" && !natif && notePaiement(plan.cle as "premium") && (
                        <p data-hors-appli className={`mt-3 text-xs leading-relaxed ${vedette ? "text-white/60" : "text-zinc-500"}`}>
                          {notePaiement(plan.cle as "premium")}
                        </p>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Dans l'appli seulement : ce qu'Apple exige à l'écran d'achat d'un abonnement (règle 3.1.2) : le
              renouvellement automatique et la façon de résilier (`N.note`, propre à chaque store),
              les conditions d'utilisation et la politique de confidentialité. */}
          {natif && (
            <div className="mx-auto mt-8 max-w-2xl text-center">
              {!fermeeAppli && <p className="text-sm leading-relaxed text-zinc-500">{N.note[plateforme]}</p>}
              <p className="mt-3 text-sm text-zinc-500">
                <Link href="/terms" className="underline underline-offset-2 hover:text-zinc-900">{F.cgu}</Link>
                <span aria-hidden="true"> · </span>
                <Link href="/confidentialite" className="underline underline-offset-2 hover:text-zinc-900">{F.privacy}</Link>
              </p>
              <button type="button" onClick={restaurer} disabled={restauration || loading !== null} aria-busy={restauration} className={btnClass("ghost", "sm", "mt-3 disabled:opacity-60")}>
                {restauration && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}{N.restaurer}
              </button>
            </div>
          )}
          {/* ⚠️ PAS DANS L'APPLI (02/12/2026) : ce paragraphe finit par « ta carte bancaire est
              demandée : l'abonnement est prélevé à la fin des jours d'essai qui te restent », vrai
              pour le paiement du site, faux pour l'achat du store (ni carte demandée par Pacevo,
              ni report). La note du store, juste au-dessus, dit ce qui s'applique. */}
          {!natif && <p data-hors-appli className="mx-auto mt-8 max-w-2xl text-center text-sm leading-relaxed text-zinc-500">{P.apres}</p>}
        </Container>
      </Section>

      <div data-hors-appli><SiteFooter /></div>
    </div>
  );
}
