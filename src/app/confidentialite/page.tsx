import { LegalContent } from "@/components/legal/LegalContent";
import { metaPublique } from "@/lib/i18n/metaPubliques";

// Titre et description dans la langue du visiteur (18/12/2026, `lib/i18n/metaPubliques`).
export const generateMetadata = metaPublique("confidentialite", "/confidentialite");

// Page PUBLIQUE (URL à fournir à Apple App Store / Google Play).
// ⚠️ Remplace les [À RENSEIGNER] (dans legalI18n.ts) par tes informations réelles avant publication.
export default function ConfidentialitePage() {
  return <LegalContent page="privacy" date="25/12/2026" />;
}
