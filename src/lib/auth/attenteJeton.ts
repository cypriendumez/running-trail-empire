/**
 * L'ATTENTE DU JETON ANTI-ROBOT, sans React ni navigateur (29/11/2026) : la logique du widget
 * Turnstile (`components/auth/Turnstile`), sortie ici pour être éprouvée par de VRAIES minuteries
 * dans `tests/captcha.test.ts`, et pas seulement par des faux.
 *
 * - `publier(jeton)` : le jeton arrive (ou s'efface, `null`) ; une attente en cours le reçoit.
 * - `bloquer()` : le script de Cloudflare ne s'est pas chargé — rien ne viendra, les attentes
 *   finissent tout de suite avec `bloque`.
 * - `repartir()` : un nouveau widget va naître — ni jeton, ni « bloqué », ni case héritée du précédent.
 * - `abandonner()` : le formulaire disparaît (navigation) ; les attentes finissent avec
 *   `abandonne`, pour qu'aucun message d'échec ne surgisse 15 s plus tard sur une autre page.
 * - `interaction(oui)` : Cloudflare demande (ou ne demande plus) à la personne de cocher sa case.
 * - `erreur(visible)` : le widget signale une erreur. Turnstile se relance seul : l'attente continue,
 *   SAUF si la personne voit l'échec (case déjà montrée, ou widget visible) et que rien ne revient en
 *   `DELAI_ECHEC_MS` (ni jeton, ni nouvelle case), ou à la `ERREURS_MAX`e erreur de suite.
 *
 * ⚠️ LA CASE QUI ÉCHOUE (22/12/2026, capture de Cyprien) : Cloudflare affichait « Échec de la
 * vérification » à la place de sa case, et l'envoi disait encore « Coche la case » : bouton qui tourne
 * et consigne impossible à suivre, jusqu'à 90 s. L'échec confirmé finit l'attente avec `echec`,
 * et reste connu (`enEchec`) même si personne n'attendait : le clic suivant repart d'un widget neuf.
 *
 * ⚠️ LA CASE À COCHER (15/12/2026, capture de Cyprien sur Chrome). En mode « Managed », Cloudflare
 * montre à une partie des visiteurs de Chrome une case « Vérifiez que vous êtes humain » : aucun
 * jeton ne viendra tant qu'elle n'est pas cochée. Rien ne le savait : l'envoi affichait « un
 * instant… » (attendre, alors qu'il fallait AGIR), puis, au bout de 6 s, DÉTRUISAIT le widget et
 * sa case pour le recréer, et attendait encore 15 s. Une attente en cours finit donc dès que la
 * case apparaît (`interaction: true`), pour que l'envoi le dise et attende la coche, sans relancer.
 *
 * ⚠️ UN JETON VIT 300 s (doc Cloudflare). Chrome endort les onglets en arrière-plan : le rappel
 * « jeton expiré » de Cloudflare arrive alors trop tard, et la page envoyait un jeton mort (refusé
 * par Supabase : « Recharge la page »). `jetonFrais()` ne rend qu'un jeton reçu il y a moins de
 * `DUREE_JETON_MS`, à l'horloge murale (elle avance pendant le sommeil de l'onglet).
 */
export type ResultatJeton = { jeton: string | null; bloque: boolean; abandonne?: boolean; interaction?: boolean; echec?: boolean };

/** Durée de vie d'un jeton chez Cloudflare (300 s), moins une marge pour le trajet jusqu'à Supabase. */
export const DUREE_JETON_MS = 270_000;

/** Ce qu'on laisse à Cloudflare pour se relancer seul (toutes les 3 s) avant de dire que sa case a échoué. */
export const DELAI_ECHEC_MS = 10_000;
/**
 * Une case qui revient lève le sursis ; mais autant d'échecs de suite sans jeton, c'est un refus. Assez haut
 * pour que, sans case, le sursis finisse toujours le premier (une reprise toutes les 3 s).
 */
export const ERREURS_MAX = 6;

export function creerAttenteJeton(horloge: () => number = Date.now, delaiEchecMs: number = DELAI_ECHEC_MS) {
  let jeton: string | null = null;
  let recuLe = 0;
  let bloque = false;
  let caseAffichee = false;
  // Une case a été montrée, et aucun jeton n'est venu depuis (elle a pu disparaître une fois cochée).
  let caseVue = false;
  let sursis: ReturnType<typeof setTimeout> | null = null;
  let erreurs = 0;
  let echec = false;
  let prevenir: (enEchec: boolean) => void = () => {};
  const marquerEchec = (oui: boolean) => { if (echec !== oui) { echec = oui; prevenir(oui); } };
  /** Le widget repart de zéro : ni case vue, ni erreur comptée, ni échec. */
  const oublier = () => { leverSursis(); caseVue = false; erreurs = 0; marquerEchec(false); };
  const confirmer = () => {
    oublier();
    caseAffichee = false; // il n'y a plus de case à cocher, seulement un échec
    marquerEchec(true);
    finirToutes({ jeton: null, bloque, echec: true });
  };
  const leverSursis = () => { if (sursis) clearTimeout(sursis); sursis = null; };
  const attentes = new Set<(r: ResultatJeton) => void>();
  const finirToutes = (r: ResultatJeton) => { for (const fin of [...attentes]) fin(r); };
  const frais = () => (jeton && horloge() - recuLe < DUREE_JETON_MS ? jeton : null);
  return {
    publier(j: string | null) {
      jeton = j;
      recuLe = horloge();
      // Un jeton est arrivé : la case (s'il y en avait une) a été cochée.
      if (j) { oublier(); caseAffichee = false; finirToutes({ jeton: j, bloque }); }
    },
    bloquer() {
      oublier();
      bloque = true;
      jeton = null;
      finirToutes({ jeton: null, bloque: true });
    },
    /** Un nouveau widget va naître (montage, changement de langue) : on repart de zéro, les attentes continuent. */
    repartir() {
      oublier();
      jeton = null;
      bloque = false;
      caseAffichee = false;
    },
    abandonner() {
      leverSursis();
      finirToutes({ jeton: null, bloque, abandonne: true });
    },
    /** La case de Cloudflare apparaît (`true`) ou disparaît : son apparition met fin aux attentes en cours. */
    interaction(oui: boolean) {
      const nouvelle = oui && !caseAffichee;
      caseAffichee = oui;
      if (oui) { leverSursis(); marquerEchec(false); caseVue = true; } // une case à cocher est là : plus d'échec en vue
      if (nouvelle && !frais()) finirToutes({ jeton: null, bloque, interaction: true });
    },
    /** Une erreur du widget. Répétée à chaque reprise de Cloudflare : le sursis court depuis la PREMIÈRE. */
    erreur(visible = false) {
      if (echec || !(caseVue || visible)) return;
      if (++erreurs >= ERREURS_MAX) { confirmer(); return; }
      sursis ??= setTimeout(confirmer, delaiEchecMs);
    },
    /** L'échec est confirmé, et rien n'est revenu depuis. */
    enEchec: () => echec,
    /** Prévenu quand l'échec est confirmé (`true`), puis quand il est levé (`false`). */
    surEchec(f: (enEchec: boolean) => void) { prevenir = f; },
    /** La case est affichée, en attente d'une coche. */
    caseAffichee: () => caseAffichee,
    /** Le jeton, s'il est encore valable (jamais un jeton de plus de `DUREE_JETON_MS`). */
    jetonFrais: () => frais(),
    attendre(delaiMs: number): Promise<ResultatJeton> {
      const j = frais();
      if (j || bloque) return Promise.resolve({ jeton: j, bloque });
      return new Promise<ResultatJeton>((ok) => {
        const fin = (r: ResultatJeton) => { clearTimeout(minuterie); attentes.delete(fin); ok(r); };
        // Au bout du délai, une erreur encore sans suite EST la raison : on le dit, sans attendre la fin du sursis.
        const minuterie = setTimeout(() => fin({ jeton: null, bloque, ...(sursis ? { echec: true } : {}) }), delaiMs);
        attentes.add(fin);
      });
    },
  };
}
