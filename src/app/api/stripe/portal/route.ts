export const dynamic = "force-dynamic";
/**
 * PORTAIL CLIENT STRIPE.
 *
 * Il n'existait pas : un athlète pouvait s'abonner, mais ni changer de moyen de
 * paiement, ni consulter ses factures, ni RÉSILIER. Outre le fait que c'est le premier
 * motif de litige bancaire, la résiliation en ligne est une obligation légale en Europe
 * dès lors que la souscription s'est faite en ligne — et c'est aussi ce que Stripe exige
 * pour valider un compte.
 *
 * Le portail est hébergé par Stripe : aucune donnée bancaire ne transite par nous.
 */
import { NextResponse } from "next/server";
import { estAppliNativeUA } from "@/lib/natif/appli";
import { stripe, stripeConfigured } from "@/lib/stripe/client";
import { createClient } from "@/lib/supabase/server";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";

export async function POST(req: Request) {
  try {
    // Le portail Stripe permet aussi de CHANGER de formule, donc d'acheter : interdit dans
    // l'appli des stores, comme le paiement (voir /api/stripe/checkout et lib/natif/appli).
    if (estAppliNativeUA(req.headers.get("user-agent"))) {
      return NextResponse.json({ error: "Ton abonnement web se gère sur pacevo.fr, depuis un navigateur." }, { status: 403 });
    }
    if (!stripeConfigured) return NextResponse.json({ error: "Paiement non configuré" }, { status: 503 });
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: profile, error: eProfil } = await supabase
      .from("profiles").select("stripe_customer_id").eq("id", user.id).maybeSingle();
    // ⚠️ UNE PANNE N'EST PAS « AUCUN ABONNEMENT » (18/12/2026) : un abonné qui voulait changer
    // de carte ou résilier lisait « Aucun abonnement à gérer » dès que la base hoquetait.
    if (eProfil) {
      await journaliserEchecUneFois(null, { source: "stripe", userId: user.id, url: "/api/stripe/portal", message: `Portail : profil illisible : ${causeStable(eProfil.message)}` });
      return NextResponse.json({ error: "Ton abonnement est momentanément illisible. Réessaie dans un instant." }, { status: 503 });
    }
    const customerId = (profile as { stripe_customer_id?: string } | null)?.stripe_customer_id;
    if (!customerId) return NextResponse.json({ error: "Aucun abonnement à gérer" }, { status: 400 });

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${process.env.NEXT_PUBLIC_APP_URL}/dashboard/settings`,
    });
    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("[stripe] portail client :", err);
    await journaliserEchecUneFois(null, { source: "stripe", url: "/api/stripe/portal", message: `Portail client en échec : ${causeStable(String(err instanceof Error ? err.message : err).replace(/\b[a-z]{2,5}_[A-Za-z0-9]{6,}/g, "[id]"))}` });
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
