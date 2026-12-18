// ─────────────────────────────────────────────────────────────────────────────
//  Courbe d'une métrique le long d'une sortie (FC, cadence, puissance, altitude).
//
//  Lecture « instrument » : trait fin, remplissage qui s'efface vers le bas, quelques
//  graduations discrètes en Y, repères de distance en X, moyenne en pointillé avec son
//  étiquette, chiffres clés en en-tête. Aucune courbe n'est affichée si la métrique
//  manque : mieux vaut un bloc absent qu'une ligne plate inventée là où la montre n'a
//  rien mesuré.
//
//  Le tracé est un SVG étiré (`preserveAspectRatio="none"`, trait non déformé) ; tout
//  le TEXTE (graduations, étiquette de moyenne) est en HTML posé par-dessus en
//  pourcentages, pour ne jamais être écrasé par l'étirement sur un écran étroit.
//  Aucun crochet React : le composant se rend aussi bien côté serveur que client.
// ─────────────────────────────────────────────────────────────────────────────

/** Graduations « rondes » couvrant [min, max] : pas de 1, 2 ou 5 × 10^n, au moins 1. */
function graduations(min: number, max: number, cible = 3): { bas: number; haut: number; pas: number } {
  const brut = Math.max(1, (max - min) / cible);
  const p = 10 ** Math.floor(Math.log10(brut));
  const pas = Math.max(1, [1, 2, 5, 10].map((m) => m * p).find((s) => s >= brut) ?? 10 * p);
  const bas = Math.floor(min / pas) * pas;
  let haut = Math.ceil(max / pas) * pas;
  if (haut <= bas) haut = bas + pas;
  return { bas, haut, pas };
}

/** Pas des repères de distance : au plus 6 repères sur la largeur. */
function pasDistance(dMax: number): number {
  return [0.5, 1, 2, 5, 10, 20, 25, 50, 100].find((s) => dMax / s <= 6) ?? 200;
}

// Le séparateur décimal suit la langue (16/12/2026) : la virgule était forcée pour tous.
const fmtKm = (d: number, lang: string) => d.toLocaleString(lang, { maximumFractionDigits: 1 });

export type ChiffreCourbe = { label: string; valeur: number };

export function MetricChart({ cle, titre, unite, couleur, points, chiffres = [], moyenne, etendue = false, hauteur = "h-32 sm:h-36", lang = "fr" }: {
  /** Identifiant stable (« fc », « cadence »…) : sert à nommer le dégradé du SVG. */
  cle: string;
  titre: string;
  unite: string;
  couleur: string;
  points: { d: number; v: number }[];
  /** Chiffres clés affichés en en-tête (moyenne, max…), déjà calculés depuis la mesure. */
  chiffres?: ChiffreCourbe[];
  /** Ligne de moyenne en pointillé, avec son étiquette. Absente : aucune ligne. */
  moyenne?: ChiffreCourbe;
  /** Affiche l'étendue « min – max » en en-tête (profil d'altitude). */
  etendue?: boolean;
  hauteur?: string;
  /** Langue de l'athlète : virgule ou point dans l'axe des distances. Pas de `useT` : la page serveur rend ce composant. */
  lang?: string;
}) {
  if (points.length < 2) return null;
  const W = 1000, H = 200;
  const vs = points.map((p) => p.v);
  const min = Math.min(...vs), max = Math.max(...vs);
  const dMax = points[points.length - 1].d || 1;
  const { bas, haut, pas } = graduations(min, max);
  const plage = haut - bas;
  const y = (v: number) => H - ((v - bas) / plage) * H;
  const pctY = (v: number) => (1 - (v - bas) / plage) * 100;

  const chemin = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${((p.d / dMax) * W).toFixed(1)} ${y(p.v).toFixed(1)}`)
    .join(" ");
  const gradId = `mc-grad-${cle}`;

  const ticksY: number[] = [];
  for (let v = bas; v <= haut + 1e-9; v += pas) ticksY.push(v);
  const pasX = pasDistance(dMax);
  const ticksX: number[] = [];
  // Un repère trop proche du bord droit est omis : son libellé chevaucherait la distance totale.
  for (let d = pasX; d < dMax * 0.86; d += pasX) ticksX.push(Math.round(d * 10) / 10);

  return (
    <div className="px-4 py-4 sm:px-5">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: couleur }} aria-hidden="true" />
          {titre}
        </h2>
        {(chiffres.length > 0 || etendue) && (
          <dl className="flex items-baseline gap-4">
            {chiffres.map((c) => (
              <div key={c.label} className="flex items-baseline gap-1.5">
                <dt className="text-[11px] font-medium text-zinc-500">{c.label}</dt>
                <dd className="text-base font-semibold tabular-nums tracking-tight text-zinc-900">
                  {Math.round(c.valeur)}<span className="ml-0.5 text-xs font-medium text-zinc-500">{unite}</span>
                </dd>
              </div>
            ))}
            {etendue && (
              <div className="text-sm font-semibold tabular-nums text-zinc-900">
                {Math.round(min)} – {Math.round(max)}<span className="ml-0.5 text-xs font-medium text-zinc-500">{unite}</span>
              </div>
            )}
          </dl>
        )}
      </div>

      <div className="relative pl-9">
        {/* Graduations Y, en HTML pour rester nettes quelle que soit la largeur. */}
        <div className={`relative ${hauteur}`}>
          {ticksY.map((v) => (
            <span key={`y-${v}`} className="pointer-events-none absolute -left-9 w-7 -translate-y-1/2 text-right text-[10px] tabular-nums leading-none text-zinc-400"
              style={{ top: `${pctY(v)}%` }}>
              {Math.round(v)}
            </span>
          ))}
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={couleur} stopOpacity="0.22" />
                <stop offset="100%" stopColor={couleur} stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticksY.map((v) => (
              <line key={`g-${v}`} x1="0" x2={W} y1={y(v)} y2={y(v)} stroke="#e4e4e7" strokeWidth="1"
                vectorEffect="non-scaling-stroke" strokeDasharray={v === bas ? undefined : "2 4"} />
            ))}
            <path d={`${chemin} L ${W} ${H} L 0 ${H} Z`} fill={`url(#${gradId})`} />
            <path d={chemin} fill="none" stroke={couleur} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round"
              vectorEffect="non-scaling-stroke" />
          </svg>
          {moyenne && (
            <>
              <div className="pointer-events-none absolute inset-x-0 border-t border-dashed"
                style={{ top: `${pctY(moyenne.valeur)}%`, borderColor: couleur, opacity: 0.75 }} />
              <span className="pointer-events-none absolute right-0 -translate-y-full rounded bg-white px-1 pb-0.5 text-[10px] font-semibold tabular-nums leading-tight"
                style={{ top: `${pctY(moyenne.valeur)}%`, color: couleur }}>
                {moyenne.label} {Math.round(moyenne.valeur)}
              </span>
            </>
          )}
        </div>
        {/* Repères de distance. */}
        <div className="relative mt-1.5 h-3 text-[10px] tabular-nums leading-none text-zinc-400">
          <span className="absolute left-0">0</span>
          {ticksX.map((d) => (
            <span key={`x-${d}`} className="absolute -translate-x-1/2" style={{ left: `${(d / dMax) * 100}%` }}>{fmtKm(d, lang)}</span>
          ))}
          <span className="absolute right-0">{fmtKm(Math.round(dMax * 10) / 10, lang)} km</span>
        </div>
      </div>
    </div>
  );
}
