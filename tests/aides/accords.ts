import { champsConsentement } from "../../src/lib/auth/consentement";

/**
 * Le faux `auth` d'un client admin : tous les comptes ont un accord santé en vigueur, sauf ceux de
 * `sans` (accord d'une version dépassée) ; `panne` = l'accord de ce compte est illisible.
 */
export function authAccords(o: { sans?: readonly string[]; panne?: string } = {}, demandes: string[] = []) {
  const oui = champsConsentement("ecran", new Date("2026-12-01T10:00:00Z"));
  return { admin: { getUserById: async (id: string) => {
    demandes.push(id);
    if (id === o.panne) return { data: { user: null }, error: { message: "service indisponible", status: 503 } };
    return { data: { user: { id, app_metadata: o.sans?.includes(id) ? { ...oui, consentement_version: "2026-10-11" } : oui } }, error: null };
  } } };
}
