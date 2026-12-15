/**
 * L'ATTENTE DE LA CARTE A LA FORME DE LA CARTE (15/12/2026).
 *
 * Même boîte que la section du constructeur (`TrailBuilder`, hors grand écran) : même
 * hauteur, mêmes marges, et le fond beige que la carte montre avant ses tuiles
 * (`CarteDirect`). Quand la vraie carte arrive, rien ne saute : elle se dessine à la même
 * place. Aucun chiffre ni faux tracé — seulement les emplacements, qui pulsent.
 *
 * Composant SANS état ni effet : il sert aussi au `loading.tsx` de la route, rendu côté
 * serveur avant même que la page ait lu la base.
 */
export function SqueletteCarte() {
  return (
    <div aria-hidden="true"
      className="relative isolate -mx-3 h-[calc(100dvh-12rem)] min-h-[520px] overflow-hidden bg-[#f2f1ed] md:mx-0 md:rounded-2xl md:border md:border-zinc-200">
      <div className="absolute right-3 top-3 flex animate-pulse flex-col gap-2">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-11 w-11 rounded-full bg-white/80" />)}
      </div>
      <div className="absolute inset-x-0 bottom-0 animate-pulse p-3 md:p-0">
        <div className="h-24 rounded-2xl bg-white/80 md:h-16 md:rounded-none" />
      </div>
    </div>
  );
}
