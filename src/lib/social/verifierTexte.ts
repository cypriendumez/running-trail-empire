/**
 * DEMANDER AU SERVEUR SI UN TEXTE PASSE LE FILTRE (03/12/2026), depuis une page.
 *
 * ⚠️ N'IMPORTE PAS `lib/social/moderation` : ce fichier est appelé par des composants
 * clients, et tout ce qu'ils importent part dans le navigateur — la liste des grossièretés
 * comprise (`tests/chiffres.test.ts`). La question passe par `/api/moderation`.
 *
 *  · « propre » : le texte peut s'enregistrer (un texte vide l'est, sans appel) ;
 *  · « refuse » : il contient un mot filtré ;
 *  · « injoignable » : pas de réponse exploitable. On ne la prend PAS pour un « propre » :
 *    la page le dit et n'enregistre pas.
 */
export type VerdictTexte = "propre" | "refuse" | "injoignable";

export async function verifierTexte(texte: string): Promise<VerdictTexte> {
  if (!texte.trim()) return "propre";
  const rep = await fetch("/api/moderation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ texte }),
  }).catch(() => null);
  if (!rep?.ok) return "injoignable";
  const j = await rep.json().catch(() => null) as { propre?: unknown } | null;
  if (j?.propre === true) return "propre";
  if (j?.propre === false) return "refuse";
  return "injoignable";
}
