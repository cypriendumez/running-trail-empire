"use client";

/**
 * PACEVO SANS RÉSEAU (21/12/2026). Cyprien : « il faut qu'ils puissent courir avec leur téléphone
 * sans 4G… les fonctionnalités où tu as besoin de 4G, il faudrait les bloquer quand tu captes pas ».
 *
 *  1. Avec du réseau : demande au service worker de garder Accueil, Calendrier et Enregistrer.
 *  2. Sans réseau : un bandeau le dit, avec la DATE des données (elles ne sont plus fraîches) ;
 *     les liens vers les autres pages et les boutons marqués `data-reseau` sont estompés
 *     (globals.css) et expliquent pourquoi au lieu d'échouer en silence.
 *  3. Au retour du réseau : les données se rafraîchissent, sauf pendant qu'on est sur Enregistrer.
 *
 * ⚠️ `navigator.onLine` VAUT `true` AVEC UNE BARRE QUI NE CHARGE RIEN : ce cas-là est traité par le
 * délai du service worker, qui ouvre alors la page gardée ; on la reconnaît à son âge.
 */
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { WifiOff } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/LanguageProvider";
import { useFuseau } from "@/lib/time/FuseauProvider";
import { CLE_GARDE, REPIT_GARDE_MS, REPONSE_PRET, gardeAFaire, relireQuandLeReseauRepond, sortDuLien } from "@/lib/pwa/pagesGardees";

const T: Record<string, { pret: string; titre: string; courir: string; donnees: string; bloque: string }> = {
  fr: { pret: "C'est prêt : tu peux maintenant ouvrir Pacevo et courir sans réseau.", titre: "Sans réseau", courir: "Tu peux courir et enregistrer : ta course partira au retour du réseau.", donnees: "Données du {d}.", bloque: "Il faut Internet pour ça. Sans réseau, tu gardes l'accueil, le calendrier et Enregistrer." },
  en: { pret: "All set: you can now open Pacevo and run without a network.", titre: "No network", courir: "You can run and record: your run will be sent once you're back online.", donnees: "Data from {d}.", bloque: "This needs the internet. Offline you still have Home, Calendar and Record." },
  de: { pret: "Fertig: Du kannst Pacevo jetzt auch ohne Netz öffnen und laufen.", titre: "Kein Netz", courir: "Du kannst laufen und aufzeichnen: Dein Lauf wird gesendet, sobald du wieder Netz hast.", donnees: "Daten vom {d}.", bloque: "Dafür brauchst du Internet. Ohne Netz bleiben Start, Kalender und Aufzeichnen." },
  es: { pret: "Listo: ya puedes abrir Pacevo y correr sin conexión.", titre: "Sin conexión", courir: "Puedes correr y grabar: tu carrera se enviará cuando vuelva la red.", donnees: "Datos del {d}.", bloque: "Para esto necesitas internet. Sin conexión tienes Inicio, Calendario y Grabar." },
  pt: { pret: "Pronto: já podes abrir a Pacevo e correr sem rede.", titre: "Sem rede", courir: "Podes correr e gravar: a tua corrida será enviada quando a rede voltar.", donnees: "Dados de {d}.", bloque: "Isto precisa de internet. Sem rede, tens o Início, o Calendário e o Gravar." },
};
const ENREGISTRER = "/dashboard/ghost-runner";
/** Une page affichée plus de 5 min après son calcul par le serveur vient du téléphone. */
const AGE_GARDEE_MS = 5 * 60_000;

/** Un message au service worker ; `true` s'il répond `attendu` à temps. */
async function direAuWorker(type: string, delaiMs: number, attendu = "ok"): Promise<boolean> {
  const sw = (await navigator.serviceWorker.ready).active;
  if (!sw) return false;
  return new Promise((fini) => {
    const canal = new MessageChannel();
    const minuterie = setTimeout(() => fini(false), delaiMs);
    canal.port1.onmessage = (e) => { clearTimeout(minuterie); fini(e.data === attendu); };
    sw.postMessage({ type }, [canal.port2]);
  });
}

export function SansReseau({ compte, renduA }: { compte: string; renduA: number }) {
  const { lang } = useT();
  const t = T[lang] ?? T.fr;
  const fuseau = useFuseau();
  const pathname = usePathname();
  const router = useRouter();
  const [sansReseau, setSansReseau] = useState(false);
  /** Le rendu gardé sur le téléphone, tant qu'un rendu frais ne l'a pas remplacé. */
  const [gardee, setGardee] = useState<number | null>(null);
  const cheminRef = useRef(pathname);
  cheminRef.current = pathname;

  useEffect(() => {
    const vieille = performance.timeOrigin - renduA > AGE_GARDEE_MS;
    if (vieille) setGardee(renduA);
    const suivre = () => {
      const hors = navigator.onLine === false;
      setSansReseau(hors);
      document.documentElement.toggleAttribute("data-sans-reseau", hors);
    };
    // Réseau mort mais « en ligne » (iPhone) : relire la page la rechargerait en boucle. On vérifie qu'il répond,
    // on réessaie à 5, 15 et 45 s, jamais plus d'une relecture par 30 s, et jamais sur Enregistrer.
    let arreter: (() => void) | null = null;
    const relire = () => { arreter?.(); arreter = relireQuandLeReseauRepond(() => router.refresh(), () => cheminRef.current !== ENREGISTRER); };
    const retour = () => { suivre(); relire(); };
    suivre();
    if (vieille) relire();
    window.addEventListener("online", retour);
    window.addEventListener("offline", suivre);
    return () => {
      arreter?.();
      window.removeEventListener("online", retour);
      window.removeEventListener("offline", suivre);
      document.documentElement.removeAttribute("data-sans-reseau");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Garder les pages : téléphone et tablette, en production (le worker n'existe pas en développement).
  const messageRef = useRef(t.pret);
  messageRef.current = t.pret;
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // Un autre compte sur cet appareil : les pages du précédent partent TOUT DE SUITE, ordinateur
    // compris (le worker y garde aussi les pages ouvertes).
    const noter = (quand: number, complet = false) => localStorage.setItem(CLE_GARDE, JSON.stringify({ compte, quand, complet }));
    const dejaGarde = () => { try { return JSON.parse(localStorage.getItem(CLE_GARDE) ?? "null")?.complet === true; } catch { return false; } };
    const purger = async () => {
      if (gardeAFaire(localStorage.getItem(CLE_GARDE), compte, Date.now()).oublier && await direAuWorker("oublier-pages", 5000)) noter(0);
    };
    void purger().catch(() => undefined);
    if (!navigator.maxTouchPoints) return;
    let essais = 0, reprise: ReturnType<typeof setTimeout> | undefined;
    const garder = async () => {
      if (navigator.onLine === false || document.visibilityState !== "visible") return;
      try {
        await purger();
        const { garder: oui, oublier } = gardeAFaire(localStorage.getItem(CLE_GARDE), compte, Date.now());
        if (!oui || oublier) return;
        const complet = await direAuWorker("garder-pages", 45_000, REPONSE_PRET);
        // Une page en panne : nouvel essai dans 5 min, pas à chaque retour sur l'écran. Les trois premières
        // fois, au bout d'une minute : l'iPhone coupe un worker trop long, et la garde reprend où elle en était.
        const vite = !complet && essais++ < 3;
        if (vite) reprise = setTimeout(garder, 61_000);
        const premiereFois = !dejaGarde();
        noter(complet ? Date.now() : Date.now() - REPIT_GARDE_MS + (vite ? 1 : 5) * 60_000, complet || !premiereFois);
        if (complet && premiereFois) toast.success(messageRef.current, { id: "pret-sans-reseau", duration: 6000 });
      } catch { /* pas de worker ou de stockage : la page marche comme avant, en ligne */ }
    };
    // Après l'affichage : garder les pages ne doit pas ralentir celle qu'on regarde. La toute première
    // fois part plus tôt : on peut ouvrir Pacevo chez soi et sortir courir aussitôt.
    const premiere = setTimeout(garder, dejaGarde() ? 6000 : 1500);
    // Un nouveau worker prend la main (mise à jour) : il a effacé les caches, on regarde tout de suite.
    const releve = () => { try { if (!gardeAFaire(localStorage.getItem(CLE_GARDE), compte, Date.now()).oublier) noter(0); } catch { /* stockage bloqué */ } void garder(); };
    document.addEventListener("visibilitychange", garder);
    navigator.serviceWorker.addEventListener("controllerchange", releve);
    return () => { clearTimeout(premiere); clearTimeout(reprise); document.removeEventListener("visibilitychange", garder); navigator.serviceWorker.removeEventListener("controllerchange", releve); };
  }, [compte]);

  // Sans réseau, un lien ouvre la page gardée ou dit qu'il lui faut Internet.
  // ⚠️ En CAPTURE sur le document : avant React, sinon Next lancerait sa propre navigation.
  useEffect(() => {
    if (!sansReseau) return;
    const refuser = (e: Event) => { e.preventDefault(); e.stopPropagation(); toast.info(t.bloque, { id: "sans-reseau", duration: 5000 }); };
    const surClic = (e: MouseEvent) => {
      const cible = e.target instanceof Element ? e.target : null;
      const requis = cible?.closest("[data-reseau]");
      if (requis && requis.tagName !== "FORM") { refuser(e); return; }
      const lien = cible?.closest("a[href]") as HTMLAnchorElement | null;
      if (!lien) return;
      const sort = sortDuLien(lien.href, window.location);
      if (!sort) return;
      if (sort.type === "bloquer") { refuser(e); return; }
      e.preventDefault(); e.stopPropagation();
      window.location.assign(sort.chemin);
    };
    const surEnvoi = (e: Event) => { if (e.target instanceof Element && e.target.closest("[data-reseau]")) refuser(e); };
    document.addEventListener("click", surClic, true);
    document.addEventListener("submit", surEnvoi, true);
    return () => { document.removeEventListener("click", surClic, true); document.removeEventListener("submit", surEnvoi, true); };
  }, [sansReseau, t]);

  if (!sansReseau && !(gardee === renduA && pathname !== ENREGISTRER)) return null;
  const quand = new Date(renduA).toLocaleString(lang, { timeZone: fuseau, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  return (
    <div role="status" className="mb-3 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] leading-snug text-amber-900">
      <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden />
      <p>
        {sansReseau && <><b className="font-semibold">{t.titre}.</b> {t.courir} </>}
        {t.donnees.replace("{d}", quand)}
      </p>
    </div>
  );
}
