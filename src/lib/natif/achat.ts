/**
 * L'ACHAT INTÉGRÉ DANS L'APPLI NATIVE (RevenueCat, par le pont Capacitor) — 05/11/2026.
 *
 * Côté client seulement. Le module natif « Purchases » (paquet
 * `@revenuecat/purchases-capacitor`, installé dans `appli/`) est appelé par le pont
 * (`window.Capacitor.Plugins.Purchases`) : le site n'embarque aucun paquet natif.
 *
 * L'acheteur est identifié par son identifiant Pacevo (`appUserID` = id Supabase) : c'est
 * lui que le webhook RevenueCat reçoit, et sur lui que l'accès est accordé
 * (`/api/revenuecat/webhook`). Sans la clé publique RevenueCat de la plateforme
 * (`NEXT_PUBLIC_REVENUECAT_IOS` / `NEXT_PUBLIC_REVENUECAT_ANDROID`), l'achat est
 * « indisponible » — on le dit, on ne fait pas semblant.
 */
import { moduleNatif, plateformeNative } from "@/lib/natif/appli";
import { PRODUITS_STORES, type FormuleStore, type PeriodeStore } from "@/lib/billing/stores";

type ProduitStore = { identifier: string; priceString?: string };
/** Ce que RevenueCat dit du client (`CustomerInfo`) : seuls les droits actifs nous servent. */
type InfoClient = { entitlements?: { active?: Record<string, unknown> } };
/**
 * L'API du module « Purchases », relue dans `@revenuecat/purchases-capacitor` 13.7.4 (la version
 * de `appli/package.json`, `dist/esm/definitions.d.ts`) : `configure`, `isConfigured`, `logIn`,
 * `restorePurchases` → `{ customerInfo }`, `getProducts`, `purchaseStoreProduct`.
 */
type ModuleAchats = {
  configure(o: { apiKey: string; appUserID: string }): Promise<void>;
  isConfigured?(): Promise<{ isConfigured: boolean }>;
  logIn?(o: { appUserID: string }): Promise<{ customerInfo?: InfoClient; created?: boolean }>;
  getProducts(o: { productIdentifiers: string[] }): Promise<{ products: ProduitStore[] }>;
  purchaseStoreProduct(o: { product: ProduitStore }): Promise<unknown>;
  restorePurchases(): Promise<{ customerInfo?: InfoClient } | unknown>;
};

export type ResultatAchat = "achete" | "annule" | "indisponible" | "erreur";
/** « Restaurer mes achats » : `rien` = le store n'a rendu AUCUN droit actif (17/12/2026). */
export type ResultatRestauration = "restaure" | "rien" | "annule" | "indisponible" | "erreur";

/** La clé publique RevenueCat de la plateforme, ou `null` si elle n'est pas posée. */
export function cleRevenueCat(plateforme: "ios" | "android" | null): string | null {
  const cle = plateforme === "ios" ? process.env.NEXT_PUBLIC_REVENUECAT_IOS
    : plateforme === "android" ? process.env.NEXT_PUBLIC_REVENUECAT_ANDROID : undefined;
  return cle && cle.trim() ? cle.trim() : null;
}

/**
 * ⚠️ `configure` UNE SEULE FOIS, PUIS `logIn` (17/12/2026). Auparavant, chaque changement de compte
 * rappelait `configure` : RevenueCat recrée alors son instance (la documentation demande de ne
 * l'appeler qu'une fois), et l'acheteur pouvait rester rattaché à l'ancien identifiant. Le module
 * natif survit au rechargement de la page : `isConfigured` le dit, et un module déjà configuré
 * change de compte par `logIn`. Les appels sont mis en file : deux écrans qui demandent le module
 * en même temps (prix, restauration) ne le configurent pas deux fois.
 */
let identifiePour: string | null = null;
let file: Promise<unknown> = Promise.resolve();
async function achats(userId: string): Promise<ModuleAchats | null> {
  const m = moduleNatif<ModuleAchats>("Purchases");
  const cle = cleRevenueCat(plateformeNative());
  if (!m || !cle) return null;
  const etape = file.then(async () => {
    if (identifiePour === userId) return;
    const dejaConfigure = identifiePour !== null
      || (m.isConfigured ? (await m.isConfigured().catch(() => ({ isConfigured: false }))).isConfigured === true : false);
    if (dejaConfigure && m.logIn) await m.logIn({ appUserID: userId });
    else await m.configure({ apiKey: cle, appUserID: userId });
    identifiePour = userId;
  });
  file = etape.catch(() => {});
  await etape;
  return m;
}

/** Le client a-t-il au moins un droit ACTIF (abonnement en cours) ? */
export function aUnDroitActif(info: unknown): boolean {
  const actifs = (info as InfoClient | null | undefined)?.entitlements?.active;
  return !!actifs && typeof actifs === "object" && Object.keys(actifs).length > 0;
}

/** L'annulation par l'acheteur n'est pas une panne (code RevenueCat 1 / `userCancelled`). */
const estAnnulation = (e: unknown): boolean => {
  const o = e as { code?: unknown; userCancelled?: unknown; message?: unknown } | null;
  return o?.userCancelled === true || String(o?.code) === "1" || /cancel/i.test(String(o?.message ?? ""));
};

/**
 * ⚠️ `venteOuverte` EST OBLIGATOIRE, ET C'EST LE SERVEUR QUI LE DONNE (`/api/billing/essai`,
 * lu dans `lib/billing/vente`). Avant le 30/11/2026, seule la présence de la clé RevenueCat
 * décidait : posée avant l'immatriculation, elle ouvrait la vente dans l'appli sans SIREN ni
 * médiateur (audit B1). Ce module est client et ne peut pas lire l'identité légale ; il
 * refuse donc d'acheter tant qu'on ne lui a pas dit, explicitement, que la vente est ouverte.
 */
export async function acheterDansLAppli(formule: FormuleStore, periode: PeriodeStore, userId: string, venteOuverte: boolean): Promise<ResultatAchat> {
  if (venteOuverte !== true) return "indisponible";
  try {
    const m = await achats(userId);
    if (!m) return "indisponible";
    const id = PRODUITS_STORES[formule][periode];
    const { products } = await m.getProducts({ productIdentifiers: [id] });
    const produit = products.find((p) => p.identifier === id || p.identifier.split(":")[0] === id);
    if (!produit) return "indisponible";
    await m.purchaseStoreProduct({ product: produit });
    return "achete";
  } catch (e) {
    return estAnnulation(e) ? "annule" : "erreur";
  }
}

/**
 * « Restaurer mes achats » : exigé par Apple pour tout abonnement vendu dans l'appli.
 *
 * ⚠️ « Achats restaurés » SEULEMENT SI UN DROIT EST ACTIF (17/12/2026). `restorePurchases` réussit
 * aussi pour un compte qui n'a jamais rien acheté : l'écran disait « Achats restaurés » à un
 * examinateur qui n'avait rien restauré. Sans droit actif dans `customerInfo`, c'est `rien`.
 */
export async function restaurerAchats(userId: string): Promise<ResultatRestauration> {
  try {
    const m = await achats(userId);
    if (!m) return "indisponible";
    const r = await m.restorePurchases();
    return aUnDroitActif((r as { customerInfo?: unknown } | null)?.customerInfo) ? "restaure" : "rien";
  } catch (e) {
    return estAnnulation(e) ? "annule" : "erreur";
  }
}

/**
 * Les prix que le store facturera réellement (« 9,99 € »), par identifiant de produit. Dans
 * l'appli, la page d'abonnement affiche CEUX-LÀ : Apple fixe ses paliers de prix, et afficher
 * le tarif du site pour facturer celui du store serait un prix trompeur.
 */
export async function prixDansLAppli(userId: string): Promise<Record<string, string>> {
  try {
    const m = await achats(userId);
    if (!m) return {};
    const ids = Object.values(PRODUITS_STORES).flatMap((p) => Object.values(p));
    const { products } = await m.getProducts({ productIdentifiers: ids });
    const out: Record<string, string> = {};
    for (const p of products) if (p.priceString) out[p.identifier.split(":")[0]] = p.priceString;
    return out;
  } catch {
    return {};
  }
}
