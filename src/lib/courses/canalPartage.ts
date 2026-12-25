/**
 * FERMER UN CANAL DE SUIVI EN DIRECT (audit App Store / vie privée, 17/12/2026).
 *
 * `channel.unsubscribe()` seul laisse le canal inscrit dans le client Realtime : à l'arrêt du
 * partage, il est RETIRÉ (`removeChannel`), avec le client qui l'a ouvert. Au mieux : un canal déjà
 * fermé ou une coupure réseau ne doivent rien casser à l'écran.
 */
type ClientRealtime = { removeChannel: (canal: never) => Promise<unknown> };

export async function fermerCanal(client: ClientRealtime | null | undefined, canal: unknown): Promise<void> {
  if (!client || !canal) return;
  try { await client.removeChannel(canal as never); } catch { /* déjà fermé, ou hors ligne */ }
}
