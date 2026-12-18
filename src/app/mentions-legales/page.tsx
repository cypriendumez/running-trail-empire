import { LegalContent } from "@/components/legal/LegalContent";
import { metaPublique } from "@/lib/i18n/metaPubliques";

// Titre et description dans la langue du visiteur (18/12/2026, `lib/i18n/metaPubliques`).
export const generateMetadata = metaPublique("mentions", "/mentions-legales");

// Page PUBLIQUE. ⚠️ Remplace les [À RENSEIGNER] (dans legalI18n.ts) par tes informations réelles avant publication.
export default function MentionsLegalesPage() {
  return <LegalContent page="mentions" date="18/12/2026" />;
}
