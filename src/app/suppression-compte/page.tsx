import type { Metadata } from "next";
import { LegalContent } from "@/components/legal/LegalContent";
import { SUPPRESSION_COMPTE } from "./textes";

export const metadata: Metadata = {
  title: "Supprimer ton compte",
  description: "Comment supprimer ton compte Pacevo et ses données : depuis l'application, le site ou par e-mail.",
  alternates: { canonical: "/suppression-compte" },
};

// Page PUBLIQUE, lisible sans connexion : son adresse est demandée par Google (fiche du store, section
// « Sécurité des données ») et citée par la politique de confidentialité. Textes : ./textes.ts.
export default function SuppressionComptePage() {
  return <LegalContent contenu={SUPPRESSION_COMPTE} date="03/12/2026" />;
}
