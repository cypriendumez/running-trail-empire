import { redirect } from "next/navigation";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const generateMetadata = metadataTitre("journal");

// Le Journal a été intégré au hub Santé (onglet « Journal »).
export default function JournalPage() {
  redirect("/dashboard/health");
}
