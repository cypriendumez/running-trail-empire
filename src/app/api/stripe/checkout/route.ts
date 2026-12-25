export const dynamic = "force-dynamic";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { NextResponse } from "next/server";
import { stripe, priceIdDe, estFormule, estPeriode, stripeConfigured, TARIFS } from "@/lib/stripe/client";
import { createClient } from "@/lib/supabase/server";
import { joursEssaiStripe } from "@/lib/billing/access";
import { etatVente, raisonVenteFermee, messagePaiement } from "@/lib/billing/vente";
import { estAppliNativeUA } from "@/lib/natif/appli";
import { abonnementEnCours } from "@/lib/billing/abonnementEnCours";

export async function POST(req: Request) {
  try {
    // ⚠️ JAMAIS DE PAIEMENT WEB DANS L'APPLI DES STORES : Apple et Google imposent leur achat
    // intégré pour un abonnement numérique (règle 3.1.1 d'Apple), et une appli qui ouvre un
    // paiement Stripe est refusée — ou retirée. La page d'abonnement de l'appli passe par
    // l'achat intégré (lib/natif/achat) ; ce refus est le filet si un lien y menait quand même.
    if (estAppliNativeUA(req.headers.get("user-agent"))) {
      return NextResponse.json({ error: "Dans l'appli, l'abonnement se prend par l'achat intégré.", code: "appli" }, { status: 403 });
    }
    if (!stripeConfigured) {
      return NextResponse.json({ error: "Le paiement n'est pas encore ouvert. Reviens très bientôt.", code: "ferme" }, { status: 503 });
    }
    // ⚠️ PAS DE VENTE AVANT QUE L'IDENTITÉ LÉGALE SOIT COMPLÈTE : SIREN publié, médiateur
    // nommé, début d'activité atteint (`lib/billing/vente`, le verrou UNIQUE). Seul le
    // médiateur était vérifié ici : posé avant l'immatriculation, il aurait ouvert la vente
    // (audit du 30/11/2026, B1). On refuse AVANT toute écriture chez Stripe, et le journal
    // dit exactement pourquoi.
    const vente = etatVente();
    if (!vente.ouverte) {
      console.error(`[stripe] paiement refusé : ${raisonVenteFermee(vente)}`);
      return NextResponse.json({ error: "Le paiement n'est pas encore ouvert. Reviens très bientôt.", code: "ferme" }, { status: 503 });
    }
    // Deux formules × deux périodicités. L'ancien contrat n'acceptait que
    // « monthly » / « yearly » : une périodicité seule ne suffit plus à désigner un
    // tarif depuis qu'il y a deux formules.
    const { formule, periode } = await req.json() as { formule?: unknown; periode?: unknown };
    if (!estFormule(formule) || !estPeriode(periode)) {
      return NextResponse.json({ error: "Formule ou périodicité inconnue", code: "formule" }, { status: 400 });
    }
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // ⚠️ LE PRIX DÉBITÉ DOIT ÊTRE LE PRIX AFFICHÉ. L'identifiant du tarif vit dans une
    // variable d'environnement, et un prix Stripe ne se modifie pas : un tarif créé à
    // l'ancien montant (Premium annuel à 149,90 € avant le 30/10/2026) ferait débiter autre
    // chose que ce que la page annonce — un litige, pas un défaut d'affichage. On relit le
    // montant chez Stripe AVANT de créer quoi que ce soit, client compris.
    const idPrix = priceIdDe(formule, periode);
    const prixStripe = idPrix ? await stripe.prices.retrieve(idPrix) : null;
    const attendu = TARIFS[formule][periode].centimes;
    if (!prixStripe || prixStripe.unit_amount !== attendu || prixStripe.currency !== "eur") {
      console.error(`[stripe] paiement refusé : ${formule}/${periode} vaut ${prixStripe?.unit_amount ?? "?"} ${prixStripe?.currency ?? "(aucun tarif)"} chez Stripe, ${attendu} eur affichés`);
      // Dans /admin › Bugs aussi (18/12/2026) : chaque vente était refusée sans que Cyprien le voie.
      await journaliserEchecUneFois(null, { source: "stripe", url: "/api/stripe/checkout",
        message: `Paiement refusé : ${formule}/${periode} vaut ${prixStripe?.unit_amount ?? "?"} ${prixStripe?.currency ?? "(aucun tarif)"} chez Stripe, ${attendu} eur affichés` });
      return NextResponse.json({ error: "Le paiement n'est pas encore ouvert. Reviens très bientôt.", code: "ferme" }, { status: 503 });
    }

    // `created_at` et `subscription_tier` servent à calculer les jours d'essai RESTANTS :
    // sans eux, on ne peut pas distinguer un athlète qui vient de s'inscrire d'un autre
    // dont l'essai gratuit est terminé depuis un mois.
    const { data: profile, error: eProfil } = await supabase
      .from("profiles").select("stripe_customer_id, stripe_subscription_id, email, full_name, created_at, subscription_tier")
      .eq("id", user.id).single();
    // ⚠️ AUCUNE CRÉATION CHEZ STRIPE SUR UN PROFIL ILLISIBLE (08/11/2026). Sans lui, un NOUVEAU
    // client était créé et remplaçait l'ancien lien (l'abonnement existant devenait orphelin),
    // et `created_at` absent valait un essai gratuit de 7 jours que personne n'avait décidé.
    if (eProfil || !profile) {
      return NextResponse.json({ error: "Paiement indisponible pour le moment, réessaie dans un instant.", code: "indispo" }, { status: 503 });
    }

    // ⚠️ JAMAIS UN SECOND ABONNEMENT (03/12/2026, `lib/billing/abonnementEnCours`). Un abonné
    // du site qui cliquait une autre formule ouvrait un DEUXIÈME abonnement Stripe ; un abonné
    // de l'appli des stores payait le même service deux fois (règle 3.1.2(b) d'Apple). Refusé
    // AVANT toute écriture chez Stripe ; le message dit où se gère l'abonnement existant.
    const enCours = abonnementEnCours(profile);
    if (enCours) {
      return NextResponse.json({
        // `code` : la page de tarifs affiche le message dans la langue du visiteur (16/12/2026).
        code: enCours === "site" ? "deja_site" : "deja_autre",
        error: enCours === "site"
          ? "Tu es déjà abonné. Pour changer de formule ou de rythme, passe par Profil → Abonnement."
          : "Ton compte a déjà un abonnement actif, pris dans l'application mobile ou offert. Il se gère là où il a été souscrit.",
      }, { status: 409 });
    }

    let customerId = profile?.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: profile?.email ?? user.email,
        name: profile?.full_name ?? undefined,
        metadata: { supabase_user_id: user.id },
      });
      customerId = customer.id;
      const { error } = await supabase.from("profiles")
        .update({ stripe_customer_id: customerId }).eq("id", user.id);
      if (error) {
        /**
         * ⚠️ ON REFUSE DE FAIRE PAYER PLUTÔT QUE DE PAYER POUR RIEN.
         *
         * Cette écriture était lancée sans jamais lire son échec. Le premier paiement
         * s'en serait sorti — la session de paiement pose `supabase_user_id` dans les
         * métadonnées de l'abonnement, et le webhook les lit en premier. Mais TOUT CE
         * QUI SUIT dépend de ce lien : un changement de formule depuis le portail
         * client, une reprise après échec de carte, une modification faite dans le
         * tableau de bord Stripe n'emportent AUCUNE métadonnée. Le webhook retombe
         * alors sur `stripe_customer_id` — absent — et journalise « abonnement sans
         * athlète identifiable » : l'athlète paie une formule qui ne s'applique plus.
         *
         * Échouer AVANT le paiement coûte un client Stripe orphelin, sans le moindre
         * débit. Échouer après coûte un client qui paie sans rien recevoir.
         */
        console.error("[stripe] lien client non enregistré, paiement refusé :", error.message);
        return NextResponse.json(
          { error: "Impossible de préparer le paiement pour le moment. Réessaie dans un instant.", code: "indispo" },
          { status: 500 },
        );
      }
    }

    const joursEssai = joursEssaiStripe(profile);

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      // PAS de `payment_method_types: ["card"]`. Le figer sur la carte privait l'athlète
      // des moyens de paiement locaux (SEPA, iDEAL, Bancontact…), qui coûtent nettement
      // moins cher en commission ET convertissent mieux dans leur pays d'origine.
      // Sans ce champ, Stripe propose automatiquement ceux qui sont activés sur le compte
      // et pertinents pour le pays de l'acheteur.
      line_items: [{ price: priceIdDe(formule, periode), quantity: 1 }],
      success_url: `${process.env.NEXT_PUBLIC_APP_URL}/dashboard?success=true`,
      cancel_url: `${process.env.NEXT_PUBLIC_APP_URL}/pricing?cancelled=true`,
      subscription_data: {
        metadata: { supabase_user_id: user.id },
        // ⚠️ LES JOURS RESTANTS, PAS SEPT. Voir `joursEssaiStripe` : l'application offre
        // déjà un essai gratuit sans carte qui démarre à l'inscription. Poser sept jours
        // ici les AJOUTAIT aux premiers — quatorze jours avant le premier euro pour qui
        // s'inscrivait et s'abonnait le même jour, sans que personne l'ait décidé.
        //
        // ⚠️ ET ON OMET LE CHAMP QUAND IL VAUT ZÉRO : Stripe REFUSE
        // `trial_period_days: 0`. Le paiement est alors immédiat, ce que le bouton de
        // /pricing annonce en changeant de libellé — sinon on retomberait exactement
        // dans le mensonge qu'on vient de corriger.
        ...(joursEssai > 0 ? {
          trial_period_days: joursEssai,
          // Sans moyen de paiement valide à la fin de l'essai, on annule plutôt que de
          // laisser traîner un impayé : l'athlète retombe sur le palier gratuit.
          trial_settings: { end_behavior: { missing_payment_method: "cancel" as const } },
        } : {}),
      },
      // La carte est demandée dès l'inscription à l'essai — sinon rien ne se déclenche au
      // huitième jour et l'essai devient un abonnement gratuit permanent.
      payment_method_collection: "always",
      // ⚠️ ACCEPTATION EXPRESSE DES CONDITIONS, cochée par l'acheteur lui-même.
      //
      // Les CGV portent DÉJÀ une clause de rétractation (section 6, dans les cinq
      // langues) : quatorze jours, sauf renonciation quand l'exécution commence tout de
      // suite. Mais une clause que personne n'accepte n'oppose rien à personne — le
      // renoncement doit être EXPRÈS. Sans cette case, la clause était écrite pour
      // rien : en cas de litige, il n'existait aucune trace du consentement.
      //
      // Stripe horodate l'acceptation et la conserve sur la session : c'est la preuve.
      //
      // ⚠️ LA DEMANDE D'ACCÈS IMMÉDIAT DOIT ÊTRE EXPRESSE, ET SA CONSÉQUENCE DITE. Un
      // abonné qui renonce dans les 14 jours ne paie la part déjà fournie QUE s'il a
      // demandé que le service démarre tout de suite (art. L221-25). Sans cette phrase
      // cochée, il faudrait tout lui rembourser, accès consommé compris.
      consent_collection: { terms_of_service: "required" },
      custom_text: {
        terms_of_service_acceptance: {
          message: `J'accepte les [conditions générales](${process.env.NEXT_PUBLIC_APP_URL}/terms) et je demande que l'accès démarre immédiatement. Si je renonce dans les 14 jours, je paierai seulement la part du service déjà fournie.`,
        },
        // ⚠️ LE BOUTON FINAL EST CELUI DE STRIPE, ET SES MOTS NE NOUS APPARTIENNENT PAS
        // (« S'abonner », ou « Démarrer l'essai » avec un essai, qui ne dit pas qu'un
        // paiement suivra). La Cour de justice ne juge que les mots du bouton (CJUE,
        // 7/04/2022, C-249/21 ; C. conso. L221-14) : `submit_type` n'existe pas en mode
        // abonnement (SDK 16). Faute de mieux, la phrase posée JUSTE À CÔTÉ du bouton dit
        // l'obligation de payer, le montant, le rythme et la date du premier prélèvement.
        submit: { message: messagePaiement(formule, periode, joursEssai) },
      },
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      // ⚠️ TVA : L'ÉDITEUR EST EN FRANCHISE EN BASE (document de création du 08/12/2026,
      // « Franchise en base TVA »). Il ne facture AUCUNE TVA : `STRIPE_TAX_ENABLED` doit rester
      // absent, sinon Stripe Tax AJOUTERAIT une TVA au prix affiché TTC. Les factures Stripe
      // portent la mention « TVA non applicable, art. 293 B du CGI » (pied de facture réglé dans
      // le tableau de bord Stripe). Ce branchement ne sert que le jour où la franchise prend fin
      // (seuil dépassé) : la TVA serait alors due dans le pays de l'acheteur.
      ...(process.env.STRIPE_TAX_ENABLED === "true"
        ? { automatic_tax: { enabled: true }, customer_update: { address: "auto" as const, name: "auto" as const } }
        : {}),
      // Évite de créer deux abonnements si l'athlète double-clique ou recharge la page.
      client_reference_id: user.id,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("Stripe checkout error:", err);
    await journaliserEchecUneFois(null, { source: "stripe", url: "/api/stripe/checkout",
      message: `Création du paiement en échec : ${causeStable(String(err instanceof Error ? err.message : err).replace(/\b[a-z]{2,5}_[A-Za-z0-9]{6,}/g, "[id]"))}` });
    return NextResponse.json({ error: "Internal error", code: "interne" }, { status: 500 });
  }
}
