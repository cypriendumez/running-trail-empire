import { LegalContent } from "@/components/legal/LegalContent";
import { SUPPRESSION_COMPTE } from "./textes";
import { metaPublique } from "@/lib/i18n/metaPubliques";

// Titre et description dans la langue du visiteur (18/12/2026, `lib/i18n/metaPubliques`).
export const generateMetadata = metaPublique("suppression", "/suppression-compte");

// Page PUBLIQUE, lisible sans connexion : son adresse est demandée par Google (fiche du store, section
// « Sécurité des données ») et citée par la politique de confidentialité. Textes : ./textes.ts.
export default function SuppressionComptePage() {
  return <LegalContent contenu={SUPPRESSION_COMPTE} date="25/12/2026" />;
}
