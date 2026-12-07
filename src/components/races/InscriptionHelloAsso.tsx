/**
 * MENTION HELLOASSO (30/11/2026) — condition de HelloAsso pour chaque course venue de chez eux :
 * leur logo ET un lien vers la page d'inscription.
 *
 * Logo officiel (nouvelle charte, « wordmark » vert) : `public/partenaires/helloasso-logo.svg`, fourni par
 * Cyprien (brand.helloasso.com/socle/logotype). Proportions d'origine 279,18 × 60,13 : on ne fixe que la
 * HAUTEUR (largeur automatique) et on ne le recolore pas. Texte alternatif « HelloAsso ».
 * Aucun état ni effet : utilisable depuis une page serveur comme depuis un composant client.
 */
export const LOGO_HELLOASSO = "/partenaires/helloasso-logo.svg";
/** Rapport largeur / hauteur du fichier (viewBox 279.1758 × 60.1348). */
export const RATIO_LOGO_HELLOASSO = 279.1758 / 60.1348;

export function LogoHelloAsso({ hauteur = 20 }: { hauteur?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- SVG de marque servi tel quel, sans redimensionnement
    <img src={LOGO_HELLOASSO} alt="HelloAsso" height={hauteur} width={Math.round(hauteur * RATIO_LOGO_HELLOASSO)}
      style={{ height: hauteur, width: "auto" }} className="inline-block" />
  );
}

/** Le bloc « S'inscrire sur HelloAsso » de la fiche course (textes passés par l'appelant, 5 langues). */
export function InscriptionHelloAsso({ url, bouton, mention, note }: { url: string; bouton: string; mention: string; note: string }) {
  return (
    <div className="mt-8 rounded-2xl border border-zinc-200 bg-white p-5">
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-zinc-700">
        <span>{mention}</span>
        <a href={url} target="_blank" rel="noopener noreferrer nofollow" aria-label="HelloAsso">
          <LogoHelloAsso hauteur={20} />
        </a>
      </p>
      <a href={url} target="_blank" rel="noopener noreferrer nofollow"
        className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 font-semibold text-white transition-colors hover:bg-emerald-700">
        {bouton}
      </a>
      <p className="mt-3 text-xs text-zinc-500">{note}</p>
    </div>
  );
}
