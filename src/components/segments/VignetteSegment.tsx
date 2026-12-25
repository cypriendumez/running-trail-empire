"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  La vignette d'un segment : quelques images de carte et le tracé en SVG, sans Leaflet.
//
//  ⚠️ CE QUI N'ALLAIT PAS (Cyprien, 25/12/2026 : « y a pas la carte qui charge »). Chaque ligne
//  montait une carte Leaflet : le navigateur devait d'abord charger la bibliothèque, puis demander
//  ses images, pour les douze segments à la fois. Le tracé restait plusieurs secondes sur du gris.
//  Ici les images sont dans la page dès sa réception, celles du haut d'abord. Pas de chargement différé
//  au défilement : la quatrième carte, pourtant à l'écran, restait grise plusieurs secondes à l'essai.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useRef, type CSSProperties } from "react";
import { flechesLeLongDe } from "@/lib/activities/fleches";
import { attributionCarte, mondePx, planCarte, tailleTuileDe, urlTuile } from "@/lib/activities/tuiles";
import { decodePolyline } from "@/lib/segments/geo";

const CLE = process.env.NEXT_PUBLIC_MAPTILER_KEY ?? "";
/** La carte est plus large que le cadre (200 px sur ordinateur) : le tracé tient au milieu, jamais coupé. */
const LARGEUR = 384, HAUTEUR = 120, CADRE = 200, MARGE = 18;
const ESSAIS_MAX = 2;

/** `planCarte` refuse les tracés de moins de huit points ; une ligne droite en a parfois deux. */
export function etoffer<P extends { lat: number; lon: number }>(pts: P[]): { lat: number; lon: number }[] {
  let out: { lat: number; lon: number }[] = pts;
  while (out.length >= 2 && out.length < 8) {
    out = out.flatMap((p, i) => (i === 0 ? [p] : [{ lat: (out[i - 1].lat + p.lat) / 2, lon: (out[i - 1].lon + p.lon) / 2 }, p]));
  }
  return out;
}

export function planVignette(polyline: string, cle: string) {
  const pts = etoffer(decodePolyline(polyline));
  const tailleTuile = tailleTuileDe(cle);
  const plan = planCarte(pts, { largeur: LARGEUR, hauteur: HAUTEUR, tailleTuile, margeX: (LARGEUR - CADRE) / 2 + MARGE, margeY: MARGE });
  if (!plan) return null;
  // Même repère que le tracé : le premier point y est connu.
  const o = mondePx(pts[0].lat, pts[0].lon, plan.zoom, tailleTuile);
  const fleches = flechesLeLongDe(pts, 4).map((f) => {
    const p = mondePx(f.lat, f.lon, plan.zoom, tailleTuile);
    return { x: p.x - o.x + plan.depart.x, y: p.y - o.y + plan.depart.y, cap: f.cap };
  });
  return { plan, fleches };
}

type Image = Pick<HTMLImageElement, "src" | "dataset" | "complete" | "naturalWidth">;

/** Une image refusée par le réseau est redemandée deux fois ; `r` évite de resservir l'échec gardé en cache. */
export function redemander(img: Image, attendre: (f: () => void, ms: number) => unknown = setTimeout) {
  const n = Number(img.dataset.essais ?? 0) + 1;
  if (n > ESSAIS_MAX) return;
  img.dataset.essais = String(n);
  const base = img.dataset.adresse!;
  attendre(() => { img.src = `${base}${base.includes("?") ? "&" : "?"}r=${n}`; }, 1000 * n);
}

/**
 * ⚠️ Les images partent avec le HTML, AVANT que React écoute `error` : un refus arrivé entre-temps
 * passait inaperçu et laissait un carré gris (relecture du 25/12/2026). On le rattrape au montage.
 */
export function rattraper(img: Image | null, attendre?: (f: () => void, ms: number) => unknown) {
  if (img && img.complete && img.naturalWidth === 0 && !img.dataset.essais) redemander(img, attendre);
}

function ImageCarte({ url, prioritaire, style }: { url: string; prioritaire: boolean; style: CSSProperties }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => { rattraper(ref.current); }, []);
  return (
    // Une carte qui grandit avec l'écran se décalerait du tracé : taille fixe, `max-width` du site annulé.
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={ref} src={url} data-adresse={url} alt="" decoding="async" draggable={false}
      fetchPriority={prioritaire ? "high" : "low"} onError={(e) => redemander(e.currentTarget)} className="absolute max-w-none" style={style} />
  );
}

export function VignetteSegment({ polyline, prioritaire }: { polyline: string; prioritaire: boolean }) {
  const v = planVignette(polyline, CLE);
  if (!v) return null;
  const { plan, fleches } = v;
  return (
    <div className="relative w-full max-w-sm overflow-hidden rounded-xl bg-zinc-100" style={{ height: HAUTEUR }}>
      <div className="absolute left-1/2 top-0 -translate-x-1/2" style={{ width: LARGEUR, height: HAUTEUR }} aria-hidden="true">
        {/* Au pixel entier : sinon un trait clair entre deux images, et un écart d'arrondi avec le rendu du serveur. */}
        {plan.tuiles.map((t) => (
          <ImageCarte key={`${t.z}/${t.x}/${t.y}`} url={urlTuile(t, CLE, false)} prioritaire={prioritaire}
            style={{ left: Math.round(t.gauche), top: Math.round(t.haut), width: plan.tailleTuile, height: plan.tailleTuile }} />
        ))}
        <svg viewBox={`0 0 ${LARGEUR} ${HAUTEUR}`} width={LARGEUR} height={HAUTEUR} className="absolute inset-0">
          <path d={plan.chemin} fill="none" stroke="#ffffff" strokeWidth={6} strokeOpacity={0.9} strokeLinecap="round" strokeLinejoin="round" />
          <path d={plan.chemin} fill="none" stroke="#059669" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
          {fleches.map((f, i) => (
            <path key={i} d="M0 -7.5 L6.2 4.1 L0 0.8 L-6.2 4.1 Z" transform={`translate(${f.x.toFixed(1)} ${f.y.toFixed(1)}) rotate(${Math.round(f.cap)})`}
              fill="#059669" stroke="#ffffff" strokeWidth={1.8} strokeLinejoin="round" />
          ))}
          <circle cx={plan.depart.x} cy={plan.depart.y} r={5} fill="#059669" stroke="#ffffff" strokeWidth={2} />
          <circle cx={plan.arrivee.x} cy={plan.arrivee.y} r={5} fill="#dc2626" stroke="#ffffff" strokeWidth={2} />
        </svg>
      </div>
      {/* Crédit OBLIGATOIRE (OpenStreetMap, MapTiler), en petit. */}
      <span className="absolute bottom-0 left-0 bg-white/60 px-1 text-[8px] leading-[11px] text-zinc-500">{attributionCarte(CLE)}</span>
    </div>
  );
}
