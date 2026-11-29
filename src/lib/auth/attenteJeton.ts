/**
 * L'ATTENTE DU JETON ANTI-ROBOT, sans React ni navigateur (29/11/2026) : la logique du widget
 * Turnstile (`components/auth/Turnstile`), sortie ici pour être éprouvée par de VRAIES minuteries
 * dans `tests/captcha.test.ts`, et pas seulement par des faux.
 *
 * - `publier(jeton)` : le jeton arrive (ou s'efface, `null`) ; une attente en cours le reçoit.
 * - `bloquer()` : le script de Cloudflare ne s'est pas chargé — rien ne viendra, les attentes
 *   finissent tout de suite avec `bloque`.
 * - `repartir()` : un nouveau widget va naître — ni jeton ni « bloqué » hérités du précédent.
 * - `abandonner()` : le formulaire disparaît (navigation) ; les attentes finissent avec
 *   `abandonne`, pour qu'aucun message d'échec ne surgisse 15 s plus tard sur une autre page.
 * - Une ERREUR du widget n'apparaît pas ici : Turnstile se relance seul, l'attente continue.
 */
export type ResultatJeton = { jeton: string | null; bloque: boolean; abandonne?: boolean };

export function creerAttenteJeton() {
  let jeton: string | null = null;
  let bloque = false;
  const attentes = new Set<(r: ResultatJeton) => void>();
  const finirToutes = (r: ResultatJeton) => { for (const fin of [...attentes]) fin(r); };
  return {
    publier(j: string | null) {
      jeton = j;
      if (j) finirToutes({ jeton: j, bloque });
    },
    bloquer() {
      bloque = true;
      jeton = null;
      finirToutes({ jeton: null, bloque: true });
    },
    /** Un nouveau widget va naître (montage, changement de langue) : on repart de zéro, les attentes continuent. */
    repartir() {
      jeton = null;
      bloque = false;
    },
    abandonner() {
      finirToutes({ jeton: null, bloque, abandonne: true });
    },
    attendre(delaiMs: number): Promise<ResultatJeton> {
      if (jeton || bloque) return Promise.resolve({ jeton, bloque });
      return new Promise<ResultatJeton>((ok) => {
        const fin = (r: ResultatJeton) => { clearTimeout(minuterie); attentes.delete(fin); ok(r); };
        const minuterie = setTimeout(() => fin({ jeton: null, bloque }), delaiMs);
        attentes.add(fin);
      });
    },
  };
}
