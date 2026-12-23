/**
 * UN COUREUR « ANTÉCÉDENT CARDIAQUE » OU « HYPERTENSION » NE COURT QU'APRÈS L'AVIS D'UN MÉDECIN (lib/health/aptitude,
 * `avisAttenduAvecProfil`, 23/12/2026) : sans cet avis, son plan ne contient aucune course.
 *
 * Les tests du cadre « effort maximal interdit » (seuil bas, course à effort contrôlé, pas de test VMA…) décrivent ce
 * coureur APRÈS cet avis. Leur faux client pose donc son questionnaire et l'avis qui couvre ses pathologies — sauf si
 * le test fournit lui-même un questionnaire (type `aptitude`), qui reste alors seul juge. Aucune assertion ne change.
 */
import { pathologiesLiees } from "../../src/lib/health/aptitude";

type Ligne = Record<string, unknown>;

export function avecAvisMedecin(tables: Record<string, Ligne[]>): Record<string, Ligne[]> {
  const profils = tables.profiles ?? [];
  const liees = [...new Set(profils.flatMap((p) => pathologiesLiees(p.health_conditions)))];
  const notifications = tables.notifications ?? [];
  if (!liees.length || notifications.some((n) => n.type === "aptitude")) return tables;
  const jour = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  return { ...tables, notifications: [...notifications, {
    user_id: profils[0]?.id ?? "u", type: "aptitude", created_at: `${jour}T08:00:00Z`,
    data: { oui: [], date: jour, avisMedecin: jour, couvre: liees },
  }] };
}
