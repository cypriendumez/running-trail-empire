import { coquilleEmail, ligneDesinscription, ech } from "./gabarit";
import type { ArticleResume } from "./resume";
import { bouton } from "@/lib/notify/gabarit";
import { EDITEUR } from "@/lib/brand/editeur";

/**
 * L'HABILLAGE DE LA LETTRE, DANS LES CINQ LANGUES.
 *
 * La lettre partait en français pour tout le monde, alors que le reste du produit vit en
 * cinq langues. Un abonné allemand recevait un objet et un pied de page français.
 *
 * ⚠️ Le pied de page contient TOUJOURS le lien de désinscription, dans chaque langue.
 * Ce n'est pas une politesse : un envoi de prospection sans moyen de s'y soustraire est
 * contraire au RGPD, et le pied de page du site le promet déjà.
 *
 * ⚠️ La mention « résumés rédigés par IA (Gemini, de Google) » est délibérée. Le blog a dû
 * retirer un auteur « Équipe Pacevo » qui n'avait rien écrit ; on n'invente pas davantage une
 * plume pour la newsletter. « Produits automatiquement » et « rédigé par nos soins » ne
 * disaient pas qu'une IA écrit (règlement IA, art. 50 ; relecture du 30/11/2026) : la mention
 * nomme le modèle, en HTML (`data-ai-generated`) comme en texte.
 */

/** Une rubrique de la lettre. Elle n'est rendue QUE si elle a du contenu — une section
 *  vide qui s'affiche quand même donne une lettre creuse, ce qu'on refuse par ailleurs. */
export type Section = { cle: CleSection; articles: ArticleResume[] };
export type CleSection = "une" | "conseils" | "trail" | "elite" | "materiel" | "nutrition";

/** Une course à venir, telle qu'elle sort de la base — jamais inventée. */
export type Course = {
  nom: string; date: string; ville: string | null;
  distance: number | null; url: string | null;
  /** Mention de source exigée par un accord (TickRace, 14/12/2026) : nom affiché et lien. */
  source?: { nom: string; lien: string } | null;
};

export type Lang = "fr" | "en" | "de" | "es" | "pt";
export const LANGS: Lang[] = ["fr", "en", "de", "es", "pt"];
/**
 * Les libellés des rubriques, pour qui doit les CITER ailleurs.
 *
 * ⚠️ L'accusé d'inscription annonce ce que contient la lettre. S'il recopiait la liste,
 * elle se périmerait au premier ajout — « Élites » et « Nutrition » sont apparues le
 * 21/08/2026, et un accusé écrit la veille aurait promis moins que ce qu'on envoie.
 */
export const libellesSections = (lang: Lang): string[] =>
  RUBRIQUES_CITEES.map((c) => (T[lang] ?? T.fr).sections[c]);

/** Les rubriques qu'on ANNONCE — dans l'ordre où elles arrivent dans la lettre. */
const RUBRIQUES_CITEES: CleSection[] = ["une", "conseils", "trail", "elite", "materiel", "nutrition"];

export const estLang = (v: unknown): v is Lang => LANGS.includes(v as Lang);

type Chrome = {
  objet: (semaine: string) => string;
  surtitre: (semaine: string) => string;
  titre: string;
  chapo: string;
  auto: string;
  /** Mention quand au moins un titre a été traduit par le modèle (`titreTraduit`). */
  titresTraduits: string;
  /**
   * ⚠️ LA MENTION DE REVUE DE PRESSE. Elle n'est pas décorative : elle dit exactement ce
   * que fait cette lettre — citer un titre, nommer l'éditeur, renvoyer chez lui, et
   * résumer avec nos mots — et elle donne à un éditeur une adresse pour demander le
   * retrait. Sans destinataire identifiable, une demande de retrait n'a nulle part où
   * aller, et c'est ce silence qui transforme un désaccord en litige.
   */
  /** `resumes` : vrai quand au moins un résumé (rédigé par IA) figure dans la lettre ; sinon la
   *  revue de presse n'affirme rien sur un résumé absent. */
  revuePresse: (contact: string, resumes: boolean) => string;
  /**
   * « et N autres médias », à côté de la source d'un sujet de la une. Son résumé vient
   * des titres de tous ces médias : ne citer qu'une source laisserait croire qu'il
   * résume un seul article.
   */
  autresMedias: (n: number) => string;
  pourquoi: string;
  desinscrire: string;
  locale: string;
  sections: Record<CleSection, string>;
  courses: string;
  coursesNote: string;
  voirCourses: string;
  /** « Source : » devant le nom d'une source citée (TickRace). */
  source: string;
};

/**
 * L'adresse à laquelle un éditeur peut demander un retrait.
 *
 * ⚠️ C'est celle des MENTIONS LÉGALES (`app/legalI18n`), pas une adresse inventée pour
 * l'occasion. Une mention de retrait qui pointe vers une boîte inexistante est pire que
 * pas de mention : elle affiche une voie de recours qui n'aboutit nulle part.
 */
const CONTACT = EDITEUR.email;

const T: Record<Lang, Chrome> = {
  fr: {
    objet: (s) => `Running & trail — la semaine du ${s}`,
    surtitre: (s) => `Semaine du ${s}`,
    titre: "L'actualité running et trail",
    chapo: "Ce qu'il fallait retenir cette semaine.",
    auto: "Résumés rédigés par IA (Gemini, de Google) à partir des articles cités ; pour les sujets repris par plusieurs médias, à partir de leurs titres. Peuvent contenir des erreurs. Tout chiffre absent de la source d'origine est retiré avant l'envoi.",
    titresTraduits: "Titres traduits par IA (Gemini, de Google) ; le lien mène à l'article d'origine.",
    autresMedias: (n) => (n === 1 ? "et 1 autre média" : `et ${n} autres médias`),
    revuePresse: (c, r) => `Revue de presse : chaque entrée cite le titre et l\u2019éditeur et renvoie vers son site${r ? " ; le résumé est rédigé par IA (Gemini, de Google)" : ""}. Aucun article ni aucune photo n\u2019est reproduit. Un éditeur peut demander le retrait de ses contenus à ${c}.`,
    pourquoi: "Tu reçois cet e-mail parce que tu t'es inscrit sur Pacevo.",
    desinscrire: "Se désinscrire en un clic",
    sections: { une: "À la une", conseils: "Conseils d'entraînement", trail: "Trail & ultra", elite: "Élites & résultats", materiel: "Matériel & chaussures", nutrition: "Nutrition" },
    courses: "Les courses qui approchent",
    coursesNote: "Extraites du calendrier de Pacevo. Les modalités font foi sur le site de l'organisateur.",
    voirCourses: "Voir toutes les courses",
    source: "Source :",
    locale: "fr-FR",
  },
  en: {
    objet: (s) => `Running & trail — week of ${s}`,
    surtitre: (s) => `Week of ${s}`,
    titre: "This week in running and trail",
    chapo: "What mattered this week.",
    auto: "Summaries written by AI (Gemini, by Google) from the articles cited; for stories covered by several outlets, from their headlines. They may contain mistakes. Any figure absent from the original source is removed before sending.",
    titresTraduits: "Headlines translated by AI (Gemini, by Google); the link leads to the original article.",
    autresMedias: (n) => (n === 1 ? "and 1 other outlet" : `and ${n} other outlets`),
    revuePresse: (c, r) => `Press review: each entry cites the headline and the publisher and links to their site${r ? "; the summary is written by AI (Gemini, by Google)" : ""}. No article or photograph is reproduced. Publishers may request removal of their content at ${c}.`,
    pourquoi: "You're receiving this because you subscribed on Pacevo.",
    desinscrire: "Unsubscribe in one click",
    sections: { une: "Headlines", conseils: "Training tips", trail: "Trail & ultra", elite: "Elites & results", materiel: "Gear & shoes", nutrition: "Nutrition" },
    courses: "Races coming up",
    coursesNote: "Taken from Pacevo's race calendar. The organiser's site is the authority on entry terms.",
    voirCourses: "See all races",
    source: "Source:",
    locale: "en-GB",
  },
  de: {
    objet: (s) => `Laufen & Trail — Woche vom ${s}`,
    surtitre: (s) => `Woche vom ${s}`,
    titre: "Die Woche im Laufsport",
    chapo: "Was diese Woche zählte.",
    auto: "Die Zusammenfassungen sind von KI verfasst (Gemini von Google), aus den genannten Artikeln; bei Themen, über die mehrere Medien berichten, aus deren Schlagzeilen. Sie können Fehler enthalten. Jede Zahl, die in der Originalquelle fehlt, wird vor dem Versand entfernt.",
    titresTraduits: "Schlagzeilen von KI übersetzt (Gemini von Google); der Link führt zum Originalartikel.",
    autresMedias: (n) => (n === 1 ? "und 1 weiteres Medium" : `und ${n} weitere Medien`),
    revuePresse: (c, r) => `Pressespiegel: Jeder Eintrag nennt Titel und Verlag und verlinkt auf dessen Website${r ? "; die Zusammenfassung ist von KI verfasst (Gemini von Google)" : ""}. Kein Artikel und kein Foto wird wiedergegeben. Verlage können die Entfernung ihrer Inhalte unter ${c} verlangen.`,
    pourquoi: "Du erhältst diese E-Mail, weil du dich auf Pacevo angemeldet hast.",
    desinscrire: "Mit einem Klick abmelden",
    sections: { une: "Schlagzeilen", conseils: "Trainingstipps", trail: "Trail & Ultra", elite: "Elite & Ergebnisse", materiel: "Ausrüstung & Schuhe", nutrition: "Ernährung" },
    courses: "Anstehende Rennen",
    coursesNote: "Aus dem Rennkalender von Pacevo. Maßgeblich sind die Angaben des Veranstalters.",
    voirCourses: "Alle Rennen ansehen",
    source: "Quelle:",
    locale: "de-DE",
  },
  es: {
    objet: (s) => `Running y trail — semana del ${s}`,
    surtitre: (s) => `Semana del ${s}`,
    titre: "La actualidad del running y el trail",
    chapo: "Lo que ha contado esta semana.",
    auto: "Resúmenes redactados por IA (Gemini, de Google) a partir de los artículos citados; para los temas cubiertos por varios medios, a partir de sus titulares. Pueden contener errores. Toda cifra ausente de la fuente original se elimina antes del envío.",
    titresTraduits: "Titulares traducidos por IA (Gemini, de Google); el enlace lleva al artículo original.",
    autresMedias: (n) => (n === 1 ? "y 1 medio más" : `y ${n} medios más`),
    revuePresse: (c, r) => `Revista de prensa: cada entrada cita el titular y el editor y enlaza a su sitio${r ? "; el resumen está redactado por IA (Gemini, de Google)" : ""}. No se reproduce ningún artículo ni fotografía. Los editores pueden solicitar la retirada de sus contenidos en ${c}.`,
    pourquoi: "Recibes este correo porque te suscribiste en Pacevo.",
    desinscrire: "Darse de baja en un clic",
    sections: { une: "Titulares", conseils: "Consejos de entrenamiento", trail: "Trail y ultra", elite: "Élites y resultados", materiel: "Material y zapatillas", nutrition: "Nutrición" },
    courses: "Carreras que se acercan",
    coursesNote: "Extraídas del calendario de Pacevo. La web del organizador es la referencia para inscribirse.",
    voirCourses: "Ver todas las carreras",
    source: "Fuente:",
    locale: "es-ES",
  },
  pt: {
    objet: (s) => `Corrida e trail — semana de ${s}`,
    surtitre: (s) => `Semana de ${s}`,
    titre: "A atualidade da corrida e do trail",
    chapo: "O que contou esta semana.",
    auto: "Resumos redigidos por IA (Gemini, da Google) a partir dos artigos citados; para os temas cobertos por vários meios, a partir dos seus títulos. Podem conter erros. Qualquer número ausente da fonte original é removido antes do envio.",
    titresTraduits: "Títulos traduzidos por IA (Gemini, da Google); a ligação leva ao artigo original.",
    autresMedias: (n) => (n === 1 ? "e mais 1 meio" : `e mais ${n} meios`),
    revuePresse: (c, r) => `Revista de imprensa: cada entrada cita o título e o editor e remete para o seu site${r ? "; o resumo é redigido por IA (Gemini, da Google)" : ""}. Nenhum artigo ou fotografia é reproduzido. Os editores podem pedir a remoção dos seus conteúdos em ${c}.`,
    pourquoi: "Recebes este e-mail porque te inscreveste no Pacevo.",
    desinscrire: "Cancelar a subscrição num clique",
    sections: { une: "Destaques", conseils: "Dicas de treino", trail: "Trail e ultra", elite: "Elites e resultados", materiel: "Equipamento e sapatilhas", nutrition: "Nutrição" },
    courses: "Provas que se aproximam",
    coursesNote: "Retiradas do calendário do Pacevo. O site do organizador é a referência para inscrição.",
    voirCourses: "Ver todas as provas",
    source: "Fonte:",
    locale: "pt-PT",
  },
};


export const semaineDe = (lang: Lang, d = new Date()) =>
  d.toLocaleDateString(T[lang].locale, { day: "numeric", month: "long" });

/** La source, et pour un sujet de la une le nombre d'autres médias qui en ont parlé. */
const ligneSource = (a: ArticleResume, t: Chrome) =>
  a.medias && a.medias > 1 ? `${a.source} · ${t.autresMedias(a.medias - 1)}` : a.source;

/**
 * LA MISE EN PAGE (21/12/2026, Cyprien : « c'est le mieux que tu puisses faire ? »). Dix-huit
 * articles avaient tous le même poids, rien ne disait où cliquer, et sources et dates étaient
 * en #a1a1aa, sous 3:1 sur blanc. Désormais : un sujet d'ouverture en grand, des rubriques séparées par
 * un filet, la source en vert souligné (c'est elle qui mène à l'article). Tailles en px :
 * Outlook pour Windows ne lit pas les `rem`.
 */
const ENCRE = "#0f172a", TEXTE = "#475569", DISCRET = "#64748b", LIEN = "#047857", FILET = "#e2e8f0";

const article = (a: ArticleResume, t: Chrome, ouverture: boolean) =>
  `<li style="margin:0 0 ${ouverture ? 28 : 22}px;padding:0">
  <a href="${ech(a.link)}" style="color:${ENCRE};text-decoration:none;font-weight:${ouverture ? 800 : 700};font-size:${ouverture ? 22 : 16}px;line-height:${ouverture ? 1.3 : 1.4}">${ech(a.title)}</a>
  ${a.resume ? `<p data-ai-generated="true" style="margin:${ouverture ? 10 : 6}px 0 0;font-size:${ouverture ? 16 : 15}px;line-height:1.6;color:${TEXTE}">${ech(a.resume)}</p>` : ""}
  <div style="margin:${ouverture ? 10 : 6}px 0 0;font-size:13px;line-height:1.5"><a href="${ech(a.link)}" style="color:${LIEN};text-decoration:underline">${ech(ligneSource(a, t))}</a></div>
</li>`;

/** `ouvre` : le premier article de la lettre passe en grand. */
const listeArticles = (articles: ArticleResume[], t: Chrome, ouvre: boolean) =>
  articles.map((a, i) => article(a, t, ouvre && i === 0)).join("");

const titreRubrique = (texte: string) =>
  `<h2 style="margin:32px 0 18px;padding:22px 0 0;border-top:1px solid ${FILET};font-size:19px;line-height:1.3;font-weight:800;color:${LIEN}">${ech(texte)}</h2>`;

/**
 * Construit la lettre.
 *
 * ⚠️ Une rubrique VIDE n'est pas rendue. La lettre refuse déjà de partir quand la semaine
 * compte moins de cinq articles ; afficher « Matériel & chaussures » suivi de rien serait
 * la même faute en plus petit — annoncer un contenu qu'on n'a pas.
 */
export function construireEmail(
  lang: Lang,
  sections: Section[],
  courses: Course[],
  lienDesinscription: string,
  base: string,
): { objet: string; html: string; texte: string } {
  const t = T[lang];
  const semaine = semaineDe(lang);
  const tous = sections.flatMap((sec) => sec.articles);
  const auMoinsUnResume = tous.some((a) => a.resume);
  // Un titre traduit par le modèle est aussi un texte d'IA : la lettre le dit (relecture du 30/11/2026).
  const auMoinsUnTitreTraduit = tous.some((a) => a.titreTraduit === true);
  const pleines = sections.filter((sec) => sec.articles.length);

  const corpsSections = pleines
    .map((sec, i) => `${titreRubrique(t.sections[sec.cle])}<ul style="margin:0;padding:0;list-style:none">${listeArticles(sec.articles, t, i === 0)}</ul>`)
    .join("");

  // Les courses viennent de la base, jamais d'un modèle : nom, date, ville et distance
  // sont des faits. C'est la seule rubrique de la lettre qui ne dépend d'aucune IA.
  const dateCourse = (iso: string) =>
    new Date(`${iso}T00:00:00`).toLocaleDateString(T[lang].locale, { day: "numeric", month: "short" });

  // « 10,8 km » en français, « 10.8 km » en anglais : la virgule suit la langue.
  const km = (n: number) => `${n.toLocaleString(T[lang].locale, { maximumFractionDigits: 1 })} km`;

  // Une table : la date garde sa colonne quand le nom de la course passe à la ligne.
  // Le bouton mène au calendrier PUBLIC : /dashboard/races renvoyait à la connexion un
  // abonné de la lettre qui n'a pas de compte.
  const corpsCourses = courses.length
    ? `${titreRubrique(t.courses)}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${courses
        .map(
          (c) => `<tr>
  <td width="76" style="width:76px;padding:0 12px 14px 0;vertical-align:top;font-size:14px;line-height:1.5;color:${DISCRET};white-space:nowrap">${ech(dateCourse(c.date))}</td>
  <td style="padding:0 0 14px;vertical-align:top;font-size:15px;line-height:1.45;color:${ENCRE}">
    ${c.url ? `<a href="${ech(c.url)}" style="color:${ENCRE};text-decoration:none;font-weight:700">${ech(c.nom)}</a>` : `<span style="font-weight:700">${ech(c.nom)}</span>`}
    <br><span style="font-size:14px;color:${DISCRET}">${[c.ville, c.distance ? km(c.distance) : null].filter((x): x is string => Boolean(x)).map(ech).join(" · ")}</span>
    ${c.source ? `<br><span style="font-size:13px;color:${DISCRET}">${ech(t.source)} <a href="${ech(c.source.lien)}" style="color:${DISCRET}">${ech(c.source.nom)}</a></span>` : ""}
  </td>
</tr>`,
        )
        .join("")}</table>
${bouton(`${base}/courses`, t.voirCourses)}
<p style="margin:16px 0 0;font-size:13px;color:${DISCRET};line-height:1.55">${ech(t.coursesNote)}</p>`
    : "";

  const corps = `
      <h1 style="margin:0;font-size:28px;line-height:1.2;letter-spacing:-.02em;color:${ENCRE};font-weight:800">${ech(t.titre)}</h1>
      ${corpsSections}
      ${corpsCourses}`;

  const pied = `
      ${auMoinsUnResume ? `<p data-ai-generated="true" style="margin:0 0 8px">${ech(t.auto)}</p>` : ""}
      ${auMoinsUnTitreTraduit ? `<p data-ai-generated="true" style="margin:0 0 8px">${ech(t.titresTraduits)}</p>` : ""}
      <p style="margin:0 0 8px">${ech(t.revuePresse(CONTACT, auMoinsUnResume))}</p>
      <p style="margin:0">${ech(t.pourquoi)}<br>${ligneDesinscription(t.desinscrire, lienDesinscription)}</p>`;

  // Langue, objet et ligne d'aperçu partent avec l'habillage : sans eux, la lettre
  // allemande portait `lang="fr"` et la liste des messages affichait le début du corps.
  const html = coquilleEmail({
    base, repere: t.surtitre(semaine), corps, pied,
    // La liste des messages montre le premier titre, pas une phrase identique chaque lundi.
    lang, sujet: t.objet(semaine), apercu: tous[0]?.title ?? t.chapo,
  });

  const texteSections = pleines
    .map((sec) => `\n\n## ${t.sections[sec.cle].toUpperCase()}\n\n${sec.articles.map((a) => `• ${a.title}\n  ${ligneSource(a, t)} — ${a.link}${a.resume ? `\n  ${a.resume}` : ""}`).join("\n\n")}`)
    .join("");
  const texteCourses = courses.length
    ? `\n\n## ${t.courses.toUpperCase()}\n\n${courses.map((c) => `• ${dateCourse(c.date)} — ${c.nom}${c.ville ? ` (${c.ville})` : ""}${c.distance ? ` · ${km(c.distance)}` : ""}${c.url ? `\n  ${c.url}` : ""}${c.source ? `\n  ${t.source} ${c.source.nom} (${c.source.lien})` : ""}`).join("\n")}\n\n${t.coursesNote}`
    : "";

  const texte = `PACEVO — ${t.surtitre(semaine)}
${t.titre}
${t.chapo}${texteSections}${texteCourses}

—
${auMoinsUnResume ? `${t.auto}\n` : ""}${auMoinsUnTitreTraduit ? `${t.titresTraduits}\n` : ""}${t.revuePresse(CONTACT, auMoinsUnResume)}\n${t.pourquoi}
${t.desinscrire} : ${lienDesinscription}`;

  return { objet: t.objet(semaine), html, texte };
}
