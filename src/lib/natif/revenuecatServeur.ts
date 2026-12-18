/**
 * EFFACER LE CLIENT REVENUECAT D'UN COMPTE SUPPRIMÉ (audit App Store, 5.1.1 (v), 17/12/2026).
 *
 * L'appli iPhone configure RevenueCat avec l'identifiant Supabase du compte comme `appUserID`
 * (`lib/natif/achat.ts`) : RevenueCat garde donc, à ce nom, l'historique des achats et l'adresse
 * IP. Supprimer le compte Pacevo sans le supprimer là-bas laissait ce client en place.
 *
 * API REST v1 (docs RevenueCat, « Delete Customer », relue le 17/12/2026) :
 *   DELETE https://api.revenuecat.com/v1/subscribers/{app_user_id}
 *   Authorization: Bearer <clé SECRÈTE>
 * 200 = suppression demandée (traitée en différé par RevenueCat) ; 404 = ce client n'existe pas
 * (jamais ouvert la page des formules dans l'appli, ou déjà supprimé) : rien à effacer, c'est un
 * succès. `Content-Type: application/json` est envoyé même sans corps : un DELETE sans lui a été
 * vu refusé (code 7227, forum RevenueCat).
 *
 * ⚠️ LA CLÉ SECRÈTE (`REVENUECAT_SECRET_KEY`) NE VIT QUE SUR LE SERVEUR : jamais `NEXT_PUBLIC_`,
 * et ce module n'est importé que par la route serveur de suppression (`tests/bundle.test.ts`
 * garde le bundle client). Supprimer le client RevenueCat n'annule PAS un abonnement en
 * cours chez Apple : c'est l'acheteur qui le résilie dans ses réglages Apple (dit sur la page
 * /suppression-compte).
 */
export const NOM_CLE_REVENUECAT = "REVENUECAT_SECRET_KEY";
const BASE = "https://api.revenuecat.com/v1/subscribers/";

export type IssueRevenueCat =
  | { ok: true; statut: number }
  | { ok: false; raison: "cle_absente" }
  | { ok: false; raison: "refus"; statut: number }
  | { ok: false; raison: "reseau"; cause: string };

export async function supprimerClientRevenueCat(
  appUserId: string,
  options: { cle?: string | null; fetcher?: typeof fetch } = {},
): Promise<IssueRevenueCat> {
  const cle = (options.cle !== undefined ? options.cle : process.env[NOM_CLE_REVENUECAT])?.trim();
  if (!cle) return { ok: false, raison: "cle_absente" };
  const fetcher = options.fetcher ?? fetch;
  try {
    const r = await fetcher(BASE + encodeURIComponent(appUserId), {
      method: "DELETE",
      headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json", Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (r.ok || r.status === 404) return { ok: true, statut: r.status };
    return { ok: false, raison: "refus", statut: r.status };
  } catch (e) {
    return { ok: false, raison: "reseau", cause: e instanceof Error ? e.name : "inconnue" };
  }
}
