"use client";

/**
 * PAGE HORS-LIGNE — servie par le service worker quand une navigation échoue faute de réseau.
 *
 * Elle est volontairement autonome : aucune donnée à charger, aucun appel réseau. Le service
 * worker la précharge à l'installation, donc elle s'affiche même sans connexion.
 *
 * ⚠️ « RÉESSAYER » NE FAISAIT RIEN (Cyprien, 21/12/2026, Wi-Fi coupé puis rallumé). L'ancien worker
 * gardait cette page SANS son JavaScript : à l'écran, un bouton que rien n'écoutait. Et sur sa propre
 * adresse (`/offline`), recharger ramenait ici pour toujours. Le bouton est donc un vrai LIEN, qui
 * marche sans aucun script, et la relance vit dans un petit script écrit DANS la page (`RELANCE`).
 */
import { useEffect, useState } from "react";
import { Play, WifiOff } from "lucide-react";
import { Wordmark } from "@/components/brand/Wordmark";
import { useT } from "@/lib/i18n/LanguageProvider";
import { PWA_I18N } from "@/components/pwa/pwaI18n";
import { PAGES_GARDEES } from "@/lib/pwa/pagesGardees";

const ENREGISTRER = "/dashboard/ghost-runner";

/**
 * Relance l'appli : à l'appui, et TOUTE SEULE quand le réseau revient (événement `online`, retour sur
 * l'écran, essai toutes les 10 s). On vérifie d'abord que Pacevo répond : `online` ne dit que « une antenne
 * est là ». Une relance automatique par 30 s au plus : si le site répond mais pas la page, pas de boucle.
 */
const RELANCE = `(function(){
var lien=document.getElementById("reessayer"),etat=document.getElementById("etat-reseau"),occupe=false;
if(!lien||!etat)return;
var texte,cible=location.pathname==="/offline"?"/dashboard":location.pathname+location.search;
function essayer(manuel){
if(occupe)return;
if(!manuel){if(document.visibilityState!=="visible")return;try{if(Date.now()-Number(sessionStorage.getItem("pacevo_relance")||0)<30000)return}catch(e){}}
occupe=true;texte=lien.textContent;if(manuel){lien.textContent=lien.dataset.essai;etat.textContent=""}
var c=new AbortController(),m=setTimeout(function(){c.abort()},10000);
fetch("/version.json",{cache:"no-store",signal:c.signal}).then(function(){
clearTimeout(m);if(!manuel)try{sessionStorage.setItem("pacevo_relance",String(Date.now()))}catch(e){}
location.replace(cible);setTimeout(function(){occupe=false;lien.textContent=texte},15000)
},function(){clearTimeout(m);occupe=false;lien.textContent=texte;if(manuel)etat.textContent=etat.dataset.echec})
}
lien.addEventListener("click",function(e){e.preventDefault();essayer(true)});
addEventListener("online",function(){essayer(false)});
addEventListener("pageshow",function(){essayer(false)});
document.addEventListener("visibilitychange",function(){essayer(false)});
setInterval(function(){essayer(false)},10000);
})()`;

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
  const noms: Record<string, string> = { "/dashboard": L.offlineHome, "/dashboard/calendrier": L.offlineCalendar };
  return (
    <main className="min-h-screen flex flex-col items-center justify-center text-center px-6 bg-[#FAFAFA]">
      {/* Le nom seul : l'image du logo n'est pas gardée sans réseau, elle s'affichait cassée. */}
      <Wordmark className="mb-8 text-2xl" />
      <div className="w-16 h-16 bg-zinc-100 rounded-2xl flex items-center justify-center mb-6">
        <WifiOff className="w-8 h-8 text-zinc-500" />
      </div>
      <h1 className="text-2xl font-semibold text-zinc-900 mb-3">{L.offlineTitle}</h1>
      <p className="text-zinc-500 max-w-sm mb-8">{L.offlineBody}</p>
      {/* Courir n'a pas besoin de réseau : c'est le premier bouton, dès que la page est gardée. */}
      {gardees.includes(ENREGISTRER) && (
        <a href={ENREGISTRER} className="btn-brand mb-3 inline-flex w-full max-w-sm items-center justify-center gap-2 px-8 py-3">
          <Play className="h-5 w-5" fill="currentColor" aria-hidden /> {L.offlineRun}
        </a>
      )}
      <a id="reessayer" href="/dashboard" data-essai={L.offlineTrying} suppressHydrationWarning
        className={gardees.includes(ENREGISTRER)
          ? "inline-flex w-full max-w-sm justify-center rounded-xl border border-zinc-300 bg-white px-8 py-3 text-sm font-semibold text-zinc-900"
          : "btn-brand justify-center inline-flex px-8 py-3"}>
        {L.offlineRetry}
      </a>
      <p id="etat-reseau" role="status" data-echec={L.offlineNoLuck} suppressHydrationWarning className="mt-3 max-w-sm text-sm text-zinc-500" />
      <script dangerouslySetInnerHTML={{ __html: RELANCE }} />
      {gardees.some((p) => p !== ENREGISTRER) && (
        <nav className="mt-8 w-full max-w-sm">
          <p className="mb-3 text-sm text-zinc-500">{L.offlineStill}</p>
          <ul className="space-y-2">
            {gardees.filter((p) => p !== ENREGISTRER).map((p) => (
              // Un `<a>` et pas un `<Link>` : sans réseau, seule une vraie navigation passe par le service worker.
              <li key={p}><a href={p} className="block rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm font-semibold text-zinc-900">{noms[p]}</a></li>
            ))}
          </ul>
        </nav>
      )}
    </main>
  );
}
