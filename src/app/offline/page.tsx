"use client";

/**
 * PAGE HORS-LIGNE — servie par le service worker quand une navigation échoue faute de réseau.
 *
 * Elle est volontairement autonome : aucune donnée à charger, aucun appel réseau. Le service
 * worker la précharge à l'installation, donc elle s'affiche même sans connexion. Le bouton
 * recharge simplement la page — dès que le réseau revient, l'app reprend normalement.
 */
import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { Wordmark } from "@/components/brand/Wordmark";
import { useT } from "@/lib/i18n/LanguageProvider";
import { PWA_I18N } from "@/components/pwa/pwaI18n";
import { PAGES_GARDEES } from "@/lib/pwa/pagesGardees";

export default function OfflinePage() {
  const { lang } = useT();
  const L = PWA_I18N[lang] ?? PWA_I18N.fr;
  // Les pages VRAIMENT gardées sur ce téléphone : on n'ouvre pas un lien vers une autre impasse.
  const [gardees, setGardees] = useState<string[]>([]);
  useEffect(() => {
    if (typeof caches === "undefined") return;
    Promise.all(PAGES_GARDEES.map((p) => caches.match(p, { ignoreVary: true }).then((r) => (r ? p : null))))
      .then((l) => setGardees(l.filter((p): p is (typeof PAGES_GARDEES)[number] => p !== null))).catch(() => undefined);
  }, []);
  const noms: Record<string, string> = { "/dashboard/ghost-runner": L.offlineRun, "/dashboard": L.offlineHome, "/dashboard/calendrier": L.offlineCalendar };
  return (
    <main className="min-h-screen flex flex-col items-center justify-center text-center px-6 bg-[#FAFAFA]">
      <div className="inline-flex items-center gap-2.5 mb-8">
        <Logo size={40} />
        <Wordmark className="text-xl" />
      </div>
      <div className="w-16 h-16 bg-zinc-100 rounded-2xl flex items-center justify-center mb-6">
        <WifiOff className="w-8 h-8 text-zinc-500" />
      </div>
      <h1 className="text-2xl font-semibold text-zinc-900 mb-3">{L.offlineTitle}</h1>
      <p className="text-zinc-500 max-w-sm mb-8">{L.offlineBody}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="btn-brand justify-center inline-flex px-8 py-3"
      >
        {L.offlineRetry}
      </button>
      {gardees.length > 0 && (
        <nav className="mt-8 w-full max-w-sm">
          <p className="mb-3 text-sm text-zinc-500">{L.offlineStill}</p>
          <ul className="space-y-2">
            {gardees.map((p) => (
              // Un `<a>` et pas un `<Link>` : sans réseau, seule une vraie navigation passe par le service worker.
              <li key={p}><a href={p} className="block rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm font-semibold text-zinc-900">{noms[p]}</a></li>
            ))}
          </ul>
        </nav>
      )}
    </main>
  );
}
