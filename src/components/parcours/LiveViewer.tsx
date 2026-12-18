"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/lib/i18n/LanguageProvider";
import { fill } from "@/lib/i18n/base";
import { fmtNombre } from "@/lib/i18n/nombres";
import { SUIVI_DIRECT_T } from "./liveViewerI18n";
import { fermerCanal } from "@/lib/courses/canalPartage";

// Page publique : reçoit en temps réel la position d'un coureur qui partage sa
// sortie (Supabase Realtime broadcast) et l'affiche bouger sur la carte.
export function LiveViewer({ id }: { id: string }) {
  const { t, lang } = useT();
  const d = SUIVI_DIRECT_T[lang] ?? SUIVI_DIRECT_T.fr;
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<unknown>(null);
  const dotRef = useRef<unknown>(null);
  const lineRef = useRef<unknown>(null);
  const [connected, setConnected] = useState(false);
  const [hasPos, setHasPos] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let channel: any = null;
    let client: ReturnType<typeof createClient> | null = null;
    /**
     * Le tracé affiché : ce que le coureur a déjà parcouru (réponse à `req`, REMPLACÉE à chaque
     * réponse : un autre spectateur qui arrive la fait renvoyer à tous), puis les positions reçues.
     */
    let deja: [number, number][] = [];
    const positions: [number, number][] = [];

    import("leaflet").then((L) => {
      if (cancelled || !mapContainer.current || mapRef.current) return;
      const map = L.map(mapContainer.current, { center: [46.7, 2.4], zoom: 6 });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap", maxZoom: 19 }).addTo(map);
      mapRef.current = map;

      const supabase = createClient();
      client = supabase;
      channel = supabase.channel(`run-${id}`, { config: { broadcast: { self: false } } });

      // Le tracé n'est plus le parcours PRÉVU (audit du 17/12/2026) : à un spectateur qui ARRIVE en cours
      // de route, le coureur ne renvoie que ce qu'il a déjà parcouru, sans ses 200 premiers mètres.
      // ⚠️ CE MASQUE NE VAUT QUE POUR CE RENVOI (seconde relecture, 17/12/2026 ; la politique de
      // confidentialité, § 2, dit la même chose) : une personne qui suit DÈS LE DÉPART reçoit chaque
      // position (`pos`) depuis le départ, et voit donc la position en direct dès le départ. Si un autre
      // spectateur arrive ensuite, la ligne de chacun est redessinée depuis le renvoi (départ masqué).
      const dessiner = (cadrer: boolean) => {
        if (lineRef.current) map.removeLayer(lineRef.current as L.Layer);
        lineRef.current = null;
        const trace = [...deja, ...positions];
        if (trace.length < 2) return;
        const casing = L.polyline(trace, { color: "#ffffff", weight: 7, opacity: 0.9 });
        const core = L.polyline(trace, { color: "#2563eb", weight: 4 });
        lineRef.current = L.layerGroup([casing, core]).addTo(map);
        if (cadrer) map.fitBounds(L.latLngBounds(trace), { padding: [40, 40] });
      };

      channel.on("broadcast", { event: "route" }, (msg: { payload?: { coordinates?: [number, number][] } }) => {
        const coords = msg.payload?.coordinates;
        if (!Array.isArray(coords)) return;
        deja = coords.filter((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])).map(([lng, lat]) => [lat, lng] as [number, number]);
        // Les positions reçues AVANT cette réponse sont déjà dans le tracé renvoyé : on ne garde que la suite.
        positions.length = 0;
        dessiner(deja.length >= 2);
      });

      channel.on("broadcast", { event: "pos" }, (msg: { payload?: { lat?: number; lng?: number; remaining?: number } }) => {
        const lat = msg.payload?.lat, lng = msg.payload?.lng;
        if (typeof lat !== "number" || typeof lng !== "number") return;
        setHasPos(true);
        if (typeof msg.payload?.remaining === "number") setRemaining(msg.payload.remaining);
        positions.push([lat, lng]);
        if (positions.length > 5000) positions.shift();
        dessiner(false);
        if (dotRef.current) {
          (dotRef.current as L.Marker).setLatLng([lat, lng]);
        } else {
          const icon = L.divIcon({
            className: "",
            html: `<div style="width:18px;height:18px;background:#2563eb;border:3px solid #fff;border-radius:50%;box-shadow:0 0 0 3px rgba(37,99,235,.35),0 1px 6px rgba(0,0,0,.45)"></div>`,
            iconAnchor: [9, 9],
          });
          dotRef.current = L.marker([lat, lng], { icon, zIndexOffset: 1000 }).addTo(map);
        }
        map.panTo([lat, lng], { animate: true, duration: 0.5 });
      });

      channel.subscribe((status: string) => {
        if (status === "SUBSCRIBED") { setConnected(true); channel.send({ type: "broadcast", event: "req", payload: {} }); }
      });
    });

    return () => {
      cancelled = true;
      void fermerCanal(client, channel);
      (mapRef.current as { remove?: () => void } | null)?.remove?.();
      mapRef.current = null;
    };
  }, [id]);

  return (
    <div className="relative h-[100dvh] w-full bg-zinc-100">
      <div ref={mapContainer} className="absolute inset-0" />
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] flex items-center gap-2 px-4 py-2 bg-white/95 backdrop-blur rounded-full shadow-lg border border-zinc-100">
        {!hasPos ? (
          <span className="flex items-center gap-2 text-sm font-medium text-zinc-600">
            <Loader2 className="w-4 h-4 animate-spin text-blue-500" /> {connected ? d.attente : d.connexion}
          </span>
        ) : (
          <span className="flex items-center gap-2 text-sm font-semibold text-blue-700">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-600" />
            </span>
            {d.direct}{remaining != null && <span className="font-normal text-zinc-600"> · {fill(d.restants, { d: remaining < 1 ? `${Math.round(remaining * 1000)} m` : `${fmtNombre(remaining, lang, 1)} km` })}</span>}
          </span>
        )}
      </div>
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-[1000] text-[11px] text-zinc-500 bg-white/90 px-3 py-1 rounded-full">
        {t("map.osm")}
      </div>
    </div>
  );
}
