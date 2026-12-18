import { LegalContent } from "@/components/legal/LegalContent";
import { metaPublique } from "@/lib/i18n/metaPubliques";

// Titre et description dans la langue du visiteur (18/12/2026, `lib/i18n/metaPubliques`).
export const generateMetadata = metaPublique("terms", "/terms");

// Page PUBLIQUE (CGU + conditions d'abonnement). ⚠️ Adapte les montants/durées (dans legalI18n.ts) à ton offre réelle.
export default function TermsPage() {
  return <LegalContent page="terms" date="18/12/2026" />;
}
