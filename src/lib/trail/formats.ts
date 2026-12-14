/**
 * Durée et allure affichées sur la Carte.
 *
 * ⚠️ ON ARRONDIT LE TOTAL, PUIS ON DÉCOUPE (crash-test du 06/12/2026). On découpait d'abord
 * (heures, puis minutes arrondies) : 119,6 min s'affichait « 1h60 » au lieu de « 2h00 », et
 * une allure de 5,995 min/km « 5:60 » au lieu de « 6:00 ».
 */
export function formatDuree(min: number): string {
  if (!Number.isFinite(min) || min < 0) return "—";
  // Sans tracé : 0. Un tracé de quelques mètres dure « 1 min », pas « 0 min ».
  const total = min > 0 ? Math.max(1, Math.round(min)) : 0;
  const h = Math.floor(total / 60), m = total % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, "0")}` : `${m} min`;
}

export function formatAllure(minParKm: number): string {
  if (!Number.isFinite(minParKm) || minParKm <= 0) return "—";
  const secondes = Math.round(minParKm * 60);
  return `${Math.floor(secondes / 60)}:${String(secondes % 60).padStart(2, "0")}`;
}
