"use client";
import type { CourbeObjectif } from "@/lib/coach/courbeObjectif";
import { useT } from "@/lib/i18n/LanguageProvider";
import { formatDateCivile } from "@/lib/time/fuseau";

export function chrono(sec: number): string {
  const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")}` : `${m}'${String(r).padStart(2, "0")}`;
}
/** « −1'12 » (plus rapide) ou « +0'40 » (plus lent) ; minutes'secondes, heures au-delà. */
export function ecartChrono(sec: number): string {
  const signe = sec < 0 ? "−" : "+";
  const a = Math.abs(Math.round(sec)), h = Math.floor(a / 3600), m = Math.floor((a % 3600) / 60), r = a % 60;
  return h > 0 ? `${signe}${h} h ${String(m).padStart(2, "0")}` : `${signe}${m}'${String(r).padStart(2, "0")}`;
}

/** La courbe du chrono prédit sur la course visée (Premium) : rien d'inventé, elle part du premier point noté. */
export function CourbeObjectifCarte({ courbe }: { courbe: CourbeObjectif }) {
  const { t, lang } = useT();
  const pts = courbe.points;
  const jourCourt = (j: string) => formatDateCivile(j, lang, { day: "numeric", month: "short" });
  const premier = pts[0], dernier = pts[pts.length - 1];
  const W = 320, H = 72, P = 6;
  const min = Math.min(...pts.map((p) => p.sec)), max = Math.max(...pts.map((p) => p.sec));
  const etendue = Math.max(1, max - min);
  // Plus rapide = plus haut : le coureur lit une courbe qui monte quand il progresse.
  const xy = pts.map((p, i) => [P + (pts.length === 1 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (pts.length - 1)), P + ((p.sec - min) / etendue) * (H - 2 * P)] as const);
  const ecart = dernier.sec - premier.sec;
  return (
    <div className="bento-card">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <div className="metric-label">{t("courbe.titre")}</div>
        <div className="text-lg font-semibold tabular-nums text-zinc-900">{chrono(dernier.sec)}</div>
      </div>
      <p className="mb-3 text-xs text-zinc-500">{courbe.race} · {courbe.distanceKm.toLocaleString(lang)} km</p>
      {pts.length > 1 ? (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="h-20 w-full" role="img" aria-label={t("courbe.titre")}>
            <polyline fill="none" stroke="#059669" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" points={xy.map(([x, y]) => `${x},${y}`).join(" ")} />
            {xy.map(([x, y], i) => <circle key={pts[i].semaine} cx={x} cy={y} r={i === xy.length - 1 ? 3.5 : 2} fill="#059669" />)}
          </svg>
          <p className="mt-2 text-sm text-zinc-700">{ecart === 0 ? t("courbe.stable", { semaine: jourCourt(premier.semaine) }) : t("courbe.ecart", { ecart: ecartChrono(ecart), semaine: jourCourt(premier.semaine) })}</p>
        </>
      ) : (
        <p className="text-sm text-zinc-700">{t("courbe.debut", { chrono: chrono(premier.sec), semaine: jourCourt(premier.semaine) })}</p>
      )}
      <p className="mt-2 text-xs text-zinc-400">{pts.length > 1 && <>{t("courbe.dernier", { semaine: jourCourt(dernier.semaine) })} </>}{t("courbe.note")}</p>
    </div>
  );
}
