export const dynamic = "force-dynamic";
/**
 * « RÉSILIER MON ABONNEMENT » — ce que déclenche le bouton de Profil → Abonnement.
 *
 * ⚠️ OBLIGATOIRE (C. conso. L215-1-1 ; décret 2023-417, art. D215-1 à D215-3) : une
 * fonctionnalité « résilier votre contrat » directement accessible, une page récapitulative
 * (l'écran l'affiche avant d'appeler cette route), une confirmation (`confirmation: true`
 * exigé ici), puis un accusé de réception avec la date de fin. Jusqu'au 30/11/2026, le seul
 * chemin passait par « Ouvrir mon espace de facturation » puis le portail Stripe : aucun
 * bouton de Pacevo ne disait « résilier » (audit B3).
 *
 * La résiliation prend effet À LA FIN DE LA PÉRIODE PAYÉE (`cancel_at_period_end`) : l'abonné
 * garde ce qu'il a payé, rien n'est plus prélevé. En essai, la fin de période est la fin de
 * l'essai : aucun prélèvement n'a lieu.
 *
 * L'accusé de réception part du webhook (`customer.subscription.updated`, voir
 * `lib/billing/resiliation`) : une seule porte de sortie, que la résiliation vienne d'ici ou
 * du portail Stripe.
 *
 * Ouverte AUSSI dans l'appli des stores : résilier n'est pas acheter, et le droit de
 * résilier ne dépend pas de l'écran utilisé.
 */
import { NextResponse } from "next/server";
import { finPeriodeStripe } from "@/lib/billing/periodeStripe";
import type Stripe from "stripe";
import { stripe, stripeConfigured } from "@/lib/stripe/client";
import { createClient } from "@/lib/supabase/server";
import { EDITEUR } from "@/lib/brand/editeur";
import { journaliserEchec } from "@/lib/journal/echecServeur";

/** La fin d'accès d'un abonnement résilié, AAAA-MM-JJ. */
function finAcces(sub: Stripe.Subscription): string | null {
  const s = sub as unknown as { cancel_at?: number | null };
  const t = typeof s.cancel_at === "number" && s.cancel_at > 0 ? s.cancel_at : finPeriodeStripe(sub);
  return typeof t === "number" && t > 0 ? new Date(t * 1000).toISOString().slice(0, 10) : null;
}

export async function POST(req: Request) {
  if (!stripeConfigured) return NextResponse.json({ error: `La résiliation en ligne est indisponible pour le moment. Écris-nous à ${EDITEUR.email}.` }, { status: 503 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const corps = await req.json().catch(() => ({})) as { confirmation?: unknown };
  // La confirmation est l'étape que le décret impose après le récapitulatif : sans elle, un
  // clic égaré mettrait fin à un abonnement.
  if (corps.confirmation !== true) {
    return NextResponse.json({ error: "Confirme ta résiliation." }, { status: 400 });
  }

  const { data, error: eProfil } = await supabase.from("profiles")
    .select("stripe_subscription_id, stripe_customer_id, email").eq("id", user.id).single();
  // Un profil illisible n'est pas « aucun abonnement » : on ne dit pas à quelqu'un qui paie
  // qu'il n'a rien à résilier.
  if (eProfil) {
    await journaliserEchec(null, { source: "resiliation", userId: user.id, url: "/api/stripe/resiliation", message: `Profil illisible, résiliation non faite : ${eProfil.message}` });
    return NextResponse.json({ error: `Ta résiliation n'a pas pu être enregistrée. Réessaie dans un instant, ou écris-nous à ${EDITEUR.email}.` }, { status: 503 });
  }
  const profil = (data ?? {}) as { stripe_subscription_id?: string | null; stripe_customer_id?: string | null; email?: string | null };
  const subId = profil.stripe_subscription_id;
  const email = profil.email || user.email || "";
  if (!subId) return NextResponse.json({ error: "Aucun abonnement en cours à résilier." }, { status: 400 });

  let sub: Stripe.Subscription;
  try {
    sub = await stripe.subscriptions.retrieve(subId);
  } catch (e) {
    await journaliserEchec(null, { source: "resiliation", userId: user.id, url: "/api/stripe/resiliation", message: `Abonnement illisible chez Stripe (${subId}) : ${(e as Error).message}` });
    return NextResponse.json({ error: `Impossible de lire ton abonnement pour le moment. Réessaie, ou écris-nous à ${EDITEUR.email}.` }, { status: 502 });
  }
  const client = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
  if (profil.stripe_customer_id && client !== profil.stripe_customer_id) {
    return NextResponse.json({ error: "Cet abonnement ne t'appartient pas." }, { status: 403 });
  }
  if (sub.status === "canceled" || sub.status === "incomplete_expired") {
    return NextResponse.json({ error: "Cet abonnement est déjà terminé." }, { status: 409 });
  }
  // Déjà résilié : on redit la date de fin, sans rien refaire (double clic, second onglet).
  if (sub.cancel_at_period_end === true) {
    return NextResponse.json({ ok: true, deja: true, finAcces: finAcces(sub), email });
  }

  let resilie: Stripe.Subscription;
  try {
    resilie = await stripe.subscriptions.update(subId, {
      cancel_at_period_end: true,
      cancellation_details: { comment: "Résiliation depuis Pacevo (Profil → Abonnement)" },
    });
  } catch (e) {
    await journaliserEchec(null, { source: "resiliation", userId: user.id, url: "/api/stripe/resiliation", message: `Résiliation refusée par Stripe (${subId}) : ${(e as Error).message}` });
    return NextResponse.json({ error: `Ta résiliation n'a pas pu être enregistrée. Réessaie dans un instant, ou écris-nous à ${EDITEUR.email}.` }, { status: 502 });
  }

  return NextResponse.json({ ok: true, finAcces: finAcces(resilie), email });
}
