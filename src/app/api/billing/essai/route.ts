export const dynamic = "force-dynamic";
/**
 * COMBIEN DE JOURS D'ESSAI CE VISITEUR OBTIENDRAIT-IL S'IL S'ABONNAIT MAINTENANT ?
 *
 * ⚠️ CETTE ROUTE EXISTE POUR QUE LE BOUTON NE MENTE PAS. Depuis que l'essai Stripe ne
 * dure plus que les jours RESTANTS de l'essai gratuit, un libellé figé « Essayer 7 jours »
 * serait faux pour tout le monde sauf le jour de l'inscription : trois jours accordés
 * sous un bouton qui en promet sept, c'est le même défaut que celui qu'on vient de
 * corriger, déplacé d'un cran.
 *
 * Elle ne renvoie qu'un ENTIER, deux booléens et l'origine d'un abonnement en cours
 * (« site », « autre » ou rien) — aucune autre donnée de profil, aucun montant, rien qui
 * puisse servir à autre chose qu'à écrire le bon bouton.
 *
 * Un visiteur non connecté obtient l'essai complet : il n'a pas encore de compte, donc
 * son essai gratuit n'a pas commencé. Le bouton l'enverra créer un compte.
 */
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { joursEssaiStripe, JOURS_ESSAI, COLONNES_ACCES } from "@/lib/billing/access";
import { etatVente, etatVenteAppli } from "@/lib/billing/vente";
import { abonnementEnCours } from "@/lib/billing/abonnementEnCours";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { stripeConfigured } from "@/lib/stripe/client";
import { estAppliNativeUA } from "@/lib/natif/appli";

export async function GET(req: Request) {
  // ⚠️ `vente` : LE VERROU UNIQUE, tel que le serveur le lit (`lib/billing/vente`). Le bouton
  // de /pricing et des réglages, web ET appli des stores, s'y règle : vente fermée, il laisse
  // place à un message honnête au lieu d'ouvrir Stripe ou l'achat intégré. Un booléen, rien
  // de plus : la raison (SIREN, médiateur, date) reste dans le journal du serveur.
  // ⚠️ L'APPLI ET LE SITE N'OUVRENT PAS FORCÉMENT ENSEMBLE (01/01/2027). L'appli a son achat intégré
  // et sa date (`etatVenteAppli`) ; le site exige aussi les clés Stripe, sinon il montrerait un
  // bouton « S'abonner » que `/api/stripe/checkout` refuse.
  const vente = estAppliNativeUA(req.headers.get("user-agent"))
    ? etatVenteAppli().ouverte
    : etatVente().ouverte && stripeConfigured;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ connecte: false, jours: JOURS_ESSAI, vente });

  // `COLONNES_ACCES` est la liste que `accesDe` attend : la nommer ici plutôt que de
  // recopier « created_at, subscription_tier » évite qu'un ajout de colonne côté accès
  // laisse cette route en arrière, avec un calcul qui diverge en silence.
  const { data: profile, error: eProfil } = await supabase
    .from("profiles").select(`${COLONNES_ACCES}, stripe_subscription_id` as const).eq("id", user.id).single();
  // ⚠️ PROFIL ILLISIBLE : on ne répond pas « aucun abonnement » (03/12/2026). Lu comme tel, un
  // abonné du site se voyait proposer l'achat dans l'appli et payait deux fois (règle
  // 3.1.2(b)). Sans `jours`, la page ignore la réponse et l'appli refuse d'acheter.
  if (eProfil || !profile) {
    await journaliserEchec(null, { source: "essai", userId: user.id, message: `Profil illisible : ${eProfil?.message ?? "aucune ligne"}` });
    return NextResponse.json({ connecte: true, error: "Profil illisible" }, { status: 503 });
  }

  // `abonnement` (03/12/2026) : « site », « autre » ou `null`, rien de plus (ni formule ni
  // date). Dans l'appli, un abonné du site ne se voit pas proposer un second abonnement par
  // l'achat intégré (règle 3.1.2(b) d'Apple, `lib/billing/abonnementEnCours`).
  return NextResponse.json({ connecte: true, abonnement: abonnementEnCours(profile), jours: joursEssaiStripe(profile), vente });
}
