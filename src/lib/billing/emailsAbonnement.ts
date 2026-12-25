/**
 * DEUX E-MAILS QUE LA LOI EXIGE, DANS LA LANGUE DE L'ABONNÉ.
 *
 *  · L'ACCUSÉ DE RÉCEPTION D'UNE RÉTRACTATION : il doit partir « sans retard », sur un
 *    support durable, et dire ce qui a été reçu et quand (art. L221-21). C'est la preuve de
 *    l'abonné : sans lui, rien ne montre qu'il a renoncé dans le délai.
 *  · LE RAPPEL AVANT RECONDUCTION D'UN ABONNEMENT ANNUEL : entre trois mois et un mois
 *    avant l'échéance, il rappelle qu'on peut ne pas le reconduire (art. L215-1). Faute de
 *    quoi l'abonné peut résilier à tout moment et se faire rembourser la période entamée.
 *
 * ⚠️ FONCTIONS PURES : aucune lecture d'environnement, aucun envoi. Les routes construisent
 * le message ici et l'envoient par `lib/email/envoyer`, la seule porte de sortie.
 */
import { EDITEUR } from "@/lib/brand/editeur";
import { designationMediateur, type Mediateur } from "@/lib/brand/mediateur";
import { normLang, type Lang } from "@/lib/i18n/translations";
import { coquille, bouton } from "@/lib/notify/gabarit";
import { SITE_URL } from "@/lib/brand/entite";

const LOCALE: Record<Lang, string> = { fr: "fr-FR", en: "en-GB", de: "de-DE", es: "es-ES", pt: "pt-PT" };

/** Le nom d'une formule tel qu'on l'écrit (« starter » → « Starter »). */
const nomFormule = (f: string) => (f ? f.charAt(0).toUpperCase() + f.slice(1) : "");

/** Échappe ce qui vient de l'abonné (son nom) avant de l'écrire dans du HTML. */
function echapper(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

const montant = (centimes: number, lang: Lang) =>
  (centimes / 100).toLocaleString(LOCALE[lang], { style: "currency", currency: "EUR", minimumFractionDigits: 2 });

const date = (d: Date, lang: Lang) =>
  d.toLocaleDateString(LOCALE[lang], { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" });

const heure = (d: Date, lang: Lang) =>
  d.toLocaleTimeString(LOCALE[lang], { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });

/** Une date civile AAAA-MM-JJ, écrite en toutes lettres (sans glisser d'un jour). */
const dateCivile = (jour: string, lang: Lang) => date(new Date(`${jour}T12:00:00Z`), lang);

/** Le libellé du bouton qui mène à l'onglet Abonnement. */
const VOIR_ABO: Record<Lang, string> = {
  fr: "Gérer mon abonnement", en: "Manage my subscription", de: "Mein Abo verwalten",
  es: "Gestionar mi suscripción", pt: "Gerir a minha subscrição",
};

/** Le pied des e-mails d'abonnement : pourquoi on les reçoit (l'adresse est déjà dans la signature). */
const POURQUOI: Record<Lang, string> = {
  fr: "Tu reçois cet e-mail parce que tu as souscrit un abonnement Pacevo.",
  en: "You are receiving this email because you subscribed to Pacevo.",
  de: "Du erhältst diese E-Mail, weil du ein Pacevo-Abo abgeschlossen hast.",
  es: "Recibes este correo porque te suscribiste a Pacevo.",
  pt: "Recebes este e-mail porque subscreveste o Pacevo.",
};

/**
 * Des paragraphes en texte brut → le même message dans l'HABILLAGE PACEVO (logo, carte,
 * titre, bouton, pied de page), celui des e-mails de plan et de la lettre.
 *
 * ⚠️ AVANT LE 14/12/2026, CES E-MAILS PARTAIENT EN HTML NU : quelques paragraphes gris, sans
 * logo ni mise en page, une adresse brute à copier. Ce sont pourtant ceux qu'un abonné garde
 * comme PREUVE (résiliation, rétractation, reconduction) : ils doivent se reconnaître au
 * premier coup d'œil comme venant de Pacevo. Le texte, lui, ne change pas d'un mot : seul
 * l'habillage du HTML est commun (`lib/notify/gabarit`).
 *
 * `lien` : l'adresse qui figure dans un paragraphe devient un vrai bouton ; la phrase reste,
 * sans l'adresse brute. `mentions` : les derniers paragraphes (article de loi, signature)
 * passent en petit, sous un filet, comme une note. Exportée pour les tests (vente-conformite A124).
 */
export function enHtml(o: { lang: Lang; objet: string; paragraphes: string[]; mentions?: number; lien?: string }): string {
  const nbMentions = o.mentions ?? 0;
  const corps = o.paragraphes.slice(0, o.paragraphes.length - nbMentions);
  const notes = o.paragraphes.slice(o.paragraphes.length - nbMentions);
  const para = (p: string) => {
    // « … Profil → Abonnement : https://… » → « … Profil → Abonnement. » : le bouton porte le lien.
    // Seul le deux-points QUI PRÉCÈDE l'adresse devient un point (relecture de la PR 198) :
    // un autre « … : » en fin de ligne du même paragraphe ne doit pas être touché.
    const lienRe = o.lien ? o.lien.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "";
    const sansLien = o.lien && p.includes(o.lien)
      ? p.replace(new RegExp(`[\\s\\u00a0]*:[\\s\\u00a0]*${lienRe}`), ".").split(o.lien).join("")
      : p;
    return `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1e293b">${echapper(sansLien).replace(/\n/g, "<br>")}</p>`;
  };
  const contenu = `
    <h1 style="margin:0 0 18px;font-size:21px;line-height:1.3;font-weight:700;color:#0f172a">${echapper(o.objet)}</h1>
    ${corps.map(para).join("")}
    ${o.lien ? bouton(o.lien, VOIR_ABO[o.lang]) : ""}
    ${notes.length ? `<div style="margin-top:24px;padding-top:16px;border-top:1px solid #e2e8f0">${
      notes.map((n) => `<p style="margin:0 0 6px;font-size:13px;line-height:1.5;color:#64748b">${echapper(n).replace(/\n/g, "<br>")}</p>`).join("")
    }</div>` : ""}`;
  return coquille({
    lang: o.lang, sujet: o.objet, apercu: o.paragraphes[0] ?? o.objet, contenu, appUrl: SITE_URL,
    // Le pied disait l'adresse de contact, déjà écrite dans la signature juste au-dessus :
    // elle apparaissait deux fois (capture du 14/12/2026). Il dit désormais POURQUOI on reçoit ce message.
    pied: echapper(POURQUOI[o.lang] ?? POURQUOI.fr),
  });
}

const signature = `${EDITEUR.nom} — ${EDITEUR.email}`;

// ── ABONNEMENT PAYÉ DANS L'APPLI (04/12/2026) ────────────────────────────────────
//
// Pacevo doit à l'abonné de l'appli le même accusé et le même rappel qu'à celui du site.
// Mais la boutique qui a encaissé (Apple, pour notre compte) est la seule à pouvoir
// rembourser ou arrêter le renouvellement : le message dit donc OÙ le faire, sans rien
// promettre que Pacevo ne peut pas faire lui-même. Ces e-mails ne sont pas des écrans de
// l'appli : ils peuvent nommer la boutique (la règle 2.3.10 vise l'appli).

/** La boutique qui a encaissé, telle que l'état d'abonnement la connaît. */
export type MagasinAchat = "apple" | "google" | null;

type TexteBoutique = {
  /** Le nom de la boutique, article compris, pour « c'est {b} qui… ». */
  nom: Record<"apple" | "autre", string>;
  /** Où l'on arrête le renouvellement. Apple : la formule de SES conditions (France,
   *  14/09/2026, « section Gérer les abonnements des réglages de votre compte ») ; aucun
   *  chemin d'écran, qui changerait sans prévenir. Google : rien de vérifié, texte neutre. */
  reglages: Record<"apple" | "autre", string>;
};

const BOUTIQUE: Record<Lang, TexteBoutique> = {
  fr: {
    nom: { apple: "Apple", autre: "la boutique d'applications de ton téléphone" },
    reglages: { apple: "dans la section « Gérer les abonnements » des réglages de ton compte Apple", autre: "dans la gestion des abonnements de ton compte" },
  },
  en: {
    nom: { apple: "Apple", autre: "your phone's app store" },
    reglages: { apple: "in the subscription management section of your Apple account settings", autre: "in your account's subscription settings" },
  },
  de: {
    nom: { apple: "Apple", autre: "der App-Store deines Telefons" },
    reglages: { apple: "in der Abo-Verwaltung in den Einstellungen deines Apple-Kontos", autre: "in der Abo-Verwaltung deines Kontos" },
  },
  es: {
    nom: { apple: "Apple", autre: "la tienda de aplicaciones de tu teléfono" },
    reglages: { apple: "en la gestión de suscripciones de los ajustes de tu cuenta de Apple", autre: "en la gestión de suscripciones de tu cuenta" },
  },
  pt: {
    nom: { apple: "a Apple", autre: "a loja de aplicações do teu telemóvel" },
    reglages: { apple: "na gestão de subscrições das definições da tua conta Apple", autre: "na gestão de subscrições da tua conta" },
  },
};

const nomBoutique = (lang: Lang, m: MagasinAchat) => BOUTIQUE[lang].nom[m === "apple" ? "apple" : "autre"];
const reglagesBoutique = (lang: Lang, m: MagasinAchat) => BOUTIQUE[lang].reglages[m === "apple" ? "apple" : "autre"];

// ── ACCUSÉ DE RÉCEPTION D'UNE RÉTRACTATION ───────────────────────────────────────

export type AccuseRetractation = {
  lang: string;
  /** Le nom saisi par l'abonné dans le formulaire de rétractation. */
  nom: string;
  email: string;
  recueLe: Date;
  souscritLe: Date | null;
  formule: string;
  /** Centimes remboursés ; 0 = rien n'avait été prélevé ; `null` = remboursement à
   *  effectuer à la main (Stripe n'a pas répondu). Sans objet pour un achat dans l'appli. */
  rembourseCentimes: number | null;
  /** Abonnement payé dans l'appli : la boutique qui a encaissé. Absent = le site. */
  store?: { magasin: MagasinAchat; essai?: boolean };
};

type TexteAccuse = {
  objet: string;
  bonjour: (nom: string) => string;
  recue: (d: string, h: string) => string;
  contrat: (f: string, d: string | null) => string;
  envoye: (e: string) => string;
  arrete: string;
  rembourse: (m: string) => string;
  rien: string;
  aRembourser: string;
  garde: string;
  /** Achat dans l'appli : qui rembourse, et comment le demander. */
  storeRembourse: (b: string) => string;
  /** Achat chez Apple : les deux voies et le délai qu'Apple donne dans ses conditions (France,
   *  14/09/2026 ; preuve datée dans le dossier des preuves, sources/PREUVES.md). */
  storeApple: string;
  /** Autre boutique, ou boutique inconnue : PACEVO rembourse sous 14 jours (L221-24 ; décision
   *  de Cyprien du 04/12/2026). Rien n'est affirmé à l'abonné sur les règles de la boutique. */
  storeAutre: (e: string) => string;
  /** Ce que devient l'accès, et comment arrêter le renouvellement. */
  storeAcces: (reglages: string) => string;
  /** Si la boutique ne rembourse pas : Pacevo reste l'interlocuteur. */
  storeAide: (e: string) => string;
  /** Pendant l'essai gratuit de la boutique : rien n'a été prélevé, rien à rembourser. */
  /** `apple` : Apple demande de résilier au moins 24 h avant la fin de l'essai (ses conditions, l. 193). */
  storeEssai: (reglages: string, apple: boolean) => string;
};

const ACCUSE: Record<Lang, TexteAccuse> = {
  fr: {
    objet: "Accusé de réception de ta rétractation",
    bonjour: (n) => `Bonjour ${n},`,
    recue: (d, h) => `Nous avons bien reçu ta demande de rétractation le ${d} à ${h} (heure de Paris).`,
    contrat: (f, d) => `Contrat concerné : abonnement ${f}${d ? `, souscrit le ${d}` : ""}.`,
    envoye: (e) => `Accusé de réception envoyé à : ${e}.`,
    arrete: "Ton abonnement est arrêté dès maintenant.",
    rembourse: (m) => `Remboursement : ${m}, sur le moyen de paiement utilisé, au plus tard dans les 14 jours (en pratique, sous quelques jours). Tu paies seulement la part du service déjà fournie.`,
    rien: "Aucun montant n'avait été prélevé : il n'y a rien à rembourser.",
    aRembourser: "La part non utilisée de ton paiement te sera remboursée au plus tard dans les 14 jours, sur le moyen de paiement utilisé.",
    garde: "Garde cet e-mail : il prouve la date de ta demande.",
    storeRembourse: (b) => `Ton abonnement a été payé dans l'application : c'est ${b}, qui a encaissé le paiement pour notre compte, qui te rembourse. Demande-le aujourd'hui même :`,
    storeApple: "depuis l'historique des achats de ton compte Apple, ou en écrivant à rightofwithdrawal@apple.com. Apple applique son propre délai : envoie-lui ta demande avant la fin des 14 jours qui suivent la réception de son reçu.",
    storeAutre: (e) => `Ton abonnement a été payé dans l'application. Nous te remboursons la part du prix qui n'a pas servi au plus tard dans les 14 jours ; si nous avons besoin d'une précision, nous t'écrivons à cette adresse. Pour toute question, écris-nous à ${e}.`,
    storeAcces: (r) => `Nous mettons fin à ton accès une fois le remboursement effectué. Pour arrêter aussi le renouvellement, désactive-le ${r}.`,
    storeEssai: (r, apple) => `Ton abonnement est encore dans son essai gratuit : rien n'a été prélevé, il n'y a rien à rembourser. Pour ne pas être prélevé, désactive le renouvellement ${r} ${apple ? "au moins 24 heures avant" : "avant"} la fin de l'essai.`,
    storeAide: (e) => `Si le remboursement n'a pas eu lieu dans les 14 jours, écris-nous à ${e} : nous restons responsables de ton contrat et nous t'aidons à l'obtenir.`,
  },
  en: {
    objet: "Acknowledgement of your withdrawal",
    bonjour: (n) => `Hello ${n},`,
    recue: (d, h) => `We received your withdrawal request on ${d} at ${h} (Paris time).`,
    contrat: (f, d) => `Contract concerned: ${f} subscription${d ? `, taken out on ${d}` : ""}.`,
    envoye: (e) => `Acknowledgement sent to: ${e}.`,
    arrete: "Your subscription has been stopped as of now.",
    rembourse: (m) => `Refund: ${m}, to the payment method you used, within 14 days at the latest (in practice, within a few days). You only pay for the part of the service already provided.`,
    rien: "Nothing had been charged: there is nothing to refund.",
    aRembourser: "The unused part of your payment will be refunded within 14 days at the latest, to the payment method you used.",
    garde: "Keep this email: it proves the date of your request.",
    storeRembourse: (b) => `Your subscription was paid in the app: ${b}, which collected the payment on our behalf, is the one that refunds you. Ask for it today:`,
    storeApple: "from the purchase history of your Apple account, or by writing to rightofwithdrawal@apple.com. Apple applies its own deadline: you must send your request before the end of the 14 days after you receive its receipt.",
    storeAutre: (e) => `Your subscription was paid in the app. We refund the unused part of the price within 14 days at the latest; if we need any detail, we will write to you at this address. For any question, write to us at ${e}.`,
    storeAcces: (r) => `We end your access once the refund has been made. To stop the renewal as well, turn it off ${r}.`,
    storeEssai: (r, apple) => `Your subscription is still in its free trial: nothing has been charged, so there is nothing to refund. To avoid being charged, turn off the renewal ${r} ${apple ? "at least 24 hours before" : "before"} the trial ends.`,
    storeAide: (e) => `If the refund has not been made within 14 days, write to us at ${e}: we remain responsible for your contract and will help you get it.`,
  },
  de: {
    objet: "Eingangsbestätigung deines Widerrufs",
    bonjour: (n) => `Hallo ${n},`,
    recue: (d, h) => `Wir haben deinen Widerruf am ${d} um ${h} Uhr (Pariser Zeit) erhalten.`,
    contrat: (f, d) => `Betroffener Vertrag: ${f}-Abo${d ? `, abgeschlossen am ${d}` : ""}.`,
    envoye: (e) => `Eingangsbestätigung gesendet an: ${e}.`,
    arrete: "Dein Abo ist ab sofort beendet.",
    rembourse: (m) => `Erstattung: ${m} auf das verwendete Zahlungsmittel, spätestens innerhalb von 14 Tagen (in der Praxis innerhalb weniger Tage). Du zahlst nur den bereits erbrachten Teil der Leistung.`,
    rien: "Es war noch nichts abgebucht: Es gibt nichts zu erstatten.",
    aRembourser: "Der nicht genutzte Teil deiner Zahlung wird dir spätestens innerhalb von 14 Tagen auf das verwendete Zahlungsmittel erstattet.",
    garde: "Bewahre diese E-Mail auf: Sie belegt das Datum deines Widerrufs.",
    storeRembourse: (b) => `Dein Abo wurde in der App bezahlt, und die Zahlung hat ${b} in unserem Auftrag eingezogen: Die Erstattung erfolgt daher dort. Beantrage sie noch heute:`,
    storeApple: "über den Kaufverlauf deines Apple-Kontos oder per E-Mail an rightofwithdrawal@apple.com. Apple wendet eine eigene Frist an: Du musst deinen Antrag vor Ablauf von 14 Tagen nach Erhalt der Quittung von Apple absenden.",
    storeAutre: (e) => `Dein Abo wurde in der App bezahlt. Wir erstatten dir den nicht genutzten Teil des Preises spätestens innerhalb von 14 Tagen; falls wir etwas klären müssen, schreiben wir dir an diese Adresse. Bei Fragen schreib uns an ${e}.`,
    storeAcces: (r) => `Wir beenden deinen Zugang, sobald die Erstattung erfolgt ist. Um auch die Verlängerung zu stoppen, deaktiviere sie ${r}.`,
    storeEssai: (r, apple) => `Dein Abo ist noch in der kostenlosen Testphase: Es wurde nichts abgebucht, es gibt also nichts zu erstatten. Damit nichts abgebucht wird, deaktiviere die Verlängerung ${r} ${apple ? "mindestens 24 Stunden vor" : "vor"} dem Ende der Testphase.`,
    storeAide: (e) => `Ist die Erstattung nach 14 Tagen nicht erfolgt, schreib uns an ${e}: Wir bleiben für deinen Vertrag verantwortlich und helfen dir, sie zu erhalten.`,
  },
  es: {
    objet: "Acuse de recibo de tu desistimiento",
    bonjour: (n) => `Hola ${n}:`,
    recue: (d, h) => `Hemos recibido tu solicitud de desistimiento el ${d} a las ${h} (hora de París).`,
    contrat: (f, d) => `Contrato afectado: suscripción ${f}${d ? `, contratada el ${d}` : ""}.`,
    envoye: (e) => `Acuse de recibo enviado a: ${e}.`,
    arrete: "Tu suscripción queda detenida desde ahora.",
    rembourse: (m) => `Reembolso: ${m}, en el medio de pago utilizado, en un plazo máximo de 14 días (en la práctica, en pocos días). Solo pagas la parte del servicio ya prestada.`,
    rien: "No se había cobrado nada: no hay nada que reembolsar.",
    aRembourser: "La parte no utilizada de tu pago se te reembolsará en un plazo máximo de 14 días, en el medio de pago utilizado.",
    garde: "Conserva este correo: demuestra la fecha de tu solicitud.",
    storeRembourse: (b) => `Tu suscripción se pagó en la aplicación: quien te reembolsa es ${b}, que cobró el pago por cuenta nuestra. Solicítalo hoy mismo:`,
    storeApple: "desde el historial de compras de tu cuenta de Apple, o escribiendo a rightofwithdrawal@apple.com. Apple aplica su propio plazo: debes enviarle tu solicitud antes de que terminen los 14 días siguientes a la recepción de su recibo.",
    storeAutre: (e) => `Tu suscripción se pagó en la aplicación. Te reembolsamos la parte del precio no utilizada en un plazo máximo de 14 días; si necesitamos alguna aclaración, te escribiremos a esta dirección. Para cualquier pregunta, escríbenos a ${e}.`,
    storeAcces: (r) => `Ponemos fin a tu acceso una vez hecho el reembolso. Para detener también la renovación, desactívala ${r}.`,
    storeEssai: (r, apple) => `Tu suscripción sigue en su prueba gratuita: no se ha cobrado nada, así que no hay nada que reembolsar. Para que no se te cobre, desactiva la renovación ${r} ${apple ? "al menos 24 horas antes de" : "antes de"} que termine la prueba.`,
    storeAide: (e) => `Si el reembolso no se ha hecho en 14 días, escríbenos a ${e}: seguimos siendo responsables de tu contrato y te ayudamos a obtenerlo.`,
  },
  pt: {
    objet: "Aviso de receção da tua retratação",
    bonjour: (n) => `Olá ${n},`,
    recue: (d, h) => `Recebemos o teu pedido de retratação em ${d} às ${h} (hora de Paris).`,
    contrat: (f, d) => `Contrato em causa: subscrição ${f}${d ? `, feita em ${d}` : ""}.`,
    envoye: (e) => `Aviso de receção enviado para: ${e}.`,
    arrete: "A tua subscrição termina a partir de agora.",
    rembourse: (m) => `Reembolso: ${m}, no meio de pagamento utilizado, no prazo máximo de 14 dias (na prática, em poucos dias). Pagas apenas a parte do serviço já prestada.`,
    rien: "Não tinha sido cobrado nenhum valor: não há nada a reembolsar.",
    aRembourser: "A parte não utilizada do teu pagamento será reembolsada no prazo máximo de 14 dias, no meio de pagamento utilizado.",
    garde: "Guarda este e-mail: comprova a data do teu pedido.",
    storeRembourse: (b) => `A tua subscrição foi paga na aplicação: quem te reembolsa é ${b}, que cobrou o pagamento por nossa conta. Pede-o hoje mesmo:`,
    storeApple: "no histórico de compras da tua conta Apple, ou escrevendo para rightofwithdrawal@apple.com. A Apple aplica o seu próprio prazo: tens de lhe enviar o teu pedido antes de terminarem os 14 dias seguintes à receção do recibo da Apple.",
    storeAutre: (e) => `A tua subscrição foi paga na aplicação. Reembolsamos-te a parte do preço não utilizada no prazo máximo de 14 dias; se precisarmos de algum esclarecimento, escrevemos-te para este endereço. Para qualquer questão, escreve-nos para ${e}.`,
    storeAcces: (r) => `Pomos fim ao teu acesso depois de o reembolso ser feito. Para parar também a renovação, desativa-a ${r}.`,
    storeEssai: (r, apple) => `A tua subscrição ainda está no teste gratuito: nada foi cobrado, por isso não há nada a reembolsar. Para não seres cobrado, desativa a renovação ${r} ${apple ? "pelo menos 24 horas antes do" : "antes do"} fim do teste.`,
    storeAide: (e) => `Se o reembolso não tiver sido feito em 14 dias, escreve-nos para ${e}: continuamos responsáveis pelo teu contrato e ajudamos-te a obtê-lo.`,
  },
};

export function emailAccuseRetractation(i: AccuseRetractation): { objet: string; texte: string; html: string } {
  const lang = normLang(i.lang);
  const t = ACCUSE[lang];
  const remboursement = i.rembourseCentimes === null
    ? t.aRembourser
    : i.rembourseCentimes > 0 ? t.rembourse(montant(i.rembourseCentimes, lang)) : t.rien;
  // ⚠️ ACHAT DANS L'APPLI : ni « abonnement arrêté » ni montant. Pacevo ne peut ni arrêter
  // le renouvellement ni rembourser un paiement encaissé par la boutique ; l'accusé dit qui
  // le fait, comment, et que Pacevo reste l'interlocuteur si rien ne vient.
  const suite = i.store
    ? i.store.essai
      // ⚠️ ESSAI GRATUIT : rien n'a été prélevé. Dire « demande le remboursement » ferait
      // croire à un paiement qui n'a pas eu lieu (CGV : « pendant l'essai, rien n'est prélevé »).
      ? t.storeEssai(reglagesBoutique(lang, i.store.magasin), i.store.magasin === "apple")
      : i.store.magasin === "apple"
      ? `${t.storeRembourse(nomBoutique(lang, "apple"))} ${t.storeApple}\n${t.storeAcces(reglagesBoutique(lang, "apple"))}\n${t.storeAide(EDITEUR.email)}`
      : `${t.storeAutre(EDITEUR.email)}\n${t.storeAcces(reglagesBoutique(lang, i.store.magasin))}`
    : `${t.arrete}\n${remboursement}`;
  const paragraphes = [
    t.bonjour(i.nom),
    t.recue(date(i.recueLe, lang), heure(i.recueLe, lang)),
    `${t.contrat(nomFormule(i.formule), i.souscritLe ? date(i.souscritLe, lang) : null)}\n${t.envoye(i.email)}`,
    suite,
    t.garde,
    signature,
  ];
  return { objet: t.objet, texte: paragraphes.join("\n\n"), html: enHtml({ lang, objet: t.objet, paragraphes, mentions: 1 }) };
}

// ── RAPPEL AVANT RECONDUCTION D'UN ABONNEMENT ANNUEL ─────────────────────────────

export type RappelReconduction = {
  lang: string;
  formule: string;
  /** Date de reconduction, AAAA-MM-JJ. */
  echeance: string;
  /** Lien direct vers Profil → Abonnement. */
  lien: string;
} & (
  /** Le site : prix du renouvellement, en centimes (plein tarif : une remise de première
   *  année ne se reconduit pas). Toujours connu : jamais « 0 € » par défaut. */
  | { montantCentimes: number; store?: undefined }
  /** Abonnement payé dans l'appli (04/12/2026) : la boutique a fixé le prix et seule elle
   *  arrête le renouvellement. Le montant n'est pas écrit : RevenueCat ne le donne pas sous
   *  une forme sûre, et un prix inventé dans un e-mail légal serait pire qu'aucun prix. */
  | { montantCentimes: null; store: { magasin: MagasinAchat } }
);

type TexteRappel = {
  objet: (d: string) => string;
  corps: (f: string, d: string, m: string) => string;
  resilier: (lien: string, d: string) => string;
  sinon: string;
  loi: string;
  corpsStore: (f: string, d: string, b: string) => string;
  resilierStore: (r: string, d: string, avant: string) => string;
  /** Apple débite jusqu'à 24 heures avant la nouvelle période (conditions d'Apple, France,
   *  14/09/2026) : ce délai n'est écrit que pour un achat chez Apple. */
  avant24h: string;
  avant: string;
};

const RAPPEL: Record<Lang, TexteRappel> = {
  fr: {
    objet: (d) => `Ton abonnement annuel sera renouvelé le ${d}`,
    corps: (f, d, m) => `Ton abonnement annuel ${f} sera reconduit automatiquement le ${d}, pour ${m}.`,
    resilier: (l, d) => `Si tu ne souhaites pas le reconduire, tu peux le résilier à tout moment d'ici là, depuis Profil → Abonnement : ${l}\nTon accès restera ouvert jusqu'au ${d}.`,
    sinon: "Sans action de ta part, il sera renouvelé pour un an.",
    corpsStore: (f, d, b) => `Ton abonnement annuel ${f}, payé dans l'application, sera reconduit automatiquement le ${d}, au prix indiqué par ${b}.`,
    resilierStore: (r, d, a) => `Si tu ne souhaites pas le reconduire, désactive le renouvellement ${r}${a}.\nTon accès restera ouvert jusqu'au ${d}.`,
    avant24h: ", au moins 24 heures avant cette date",
    avant: " avant cette date",
    loi: "Ce message t'est envoyé en application de l'article L215-1 du code de la consommation.",
  },
  en: {
    objet: (d) => `Your annual subscription renews on ${d}`,
    corps: (f, d, m) => `Your annual ${f} subscription will renew automatically on ${d}, for ${m}.`,
    resilier: (l, d) => `If you do not want it renewed, you can cancel it at any time before then, from Profile → Subscription: ${l}\nYour access stays open until ${d}.`,
    sinon: "If you do nothing, it will be renewed for one year.",
    corpsStore: (f, d, b) => `Your annual ${f} subscription, paid in the app, will renew automatically on ${d}, at the price shown by ${b}.`,
    resilierStore: (r, d, a) => `If you do not want it renewed, turn off the renewal ${r}${a}.\nYour access stays open until ${d}.`,
    avant24h: ", at least 24 hours before that date",
    avant: " before that date",
    loi: "This message is sent under article L215-1 of the French Consumer Code.",
  },
  de: {
    objet: (d) => `Dein Jahresabo verlängert sich am ${d}`,
    corps: (f, d, m) => `Dein Jahresabo ${f} verlängert sich automatisch am ${d}, für ${m}.`,
    resilier: (l, d) => `Wenn du keine Verlängerung möchtest, kannst du es bis dahin jederzeit kündigen, unter Profil → Abo: ${l}\nDein Zugang bleibt bis zum ${d} offen.`,
    sinon: "Ohne dein Zutun verlängert es sich um ein Jahr.",
    corpsStore: (f, d, b) => `Dein Jahresabo ${f}, in der App bezahlt, verlängert sich automatisch am ${d}, zu dem Preis, den ${b} angezeigt hat.`,
    resilierStore: (r, d, a) => `Wenn du keine Verlängerung möchtest, deaktiviere sie ${r}${a}.\nDein Zugang bleibt bis zum ${d} offen.`,
    avant24h: ", spätestens 24 Stunden vor diesem Datum",
    avant: " vor diesem Datum",
    loi: "Diese Nachricht wird gemäß Artikel L215-1 des französischen Verbrauchergesetzbuchs versendet.",
  },
  es: {
    objet: (d) => `Tu suscripción anual se renueva el ${d}`,
    corps: (f, d, m) => `Tu suscripción anual ${f} se renovará automáticamente el ${d}, por ${m}.`,
    resilier: (l, d) => `Si no quieres renovarla, puedes cancelarla en cualquier momento antes de esa fecha, desde Perfil → Suscripción: ${l}\nTu acceso seguirá abierto hasta el ${d}.`,
    sinon: "Si no haces nada, se renovará por un año.",
    corpsStore: (f, d, b) => `Tu suscripción anual ${f}, pagada en la aplicación, se renovará automáticamente el ${d}, al precio indicado por ${b}.`,
    resilierStore: (r, d, a) => `Si no quieres renovarla, desactiva la renovación ${r}${a}.\nTu acceso seguirá abierto hasta el ${d}.`,
    avant24h: ", al menos 24 horas antes de esa fecha",
    avant: " antes de esa fecha",
    loi: "Este mensaje se envía en aplicación del artículo L215-1 del Código de Consumo francés.",
  },
  pt: {
    objet: (d) => `A tua subscrição anual renova-se a ${d}`,
    corps: (f, d, m) => `A tua subscrição anual ${f} será renovada automaticamente a ${d}, por ${m}.`,
    resilier: (l, d) => `Se não a quiseres renovar, podes cancelá-la a qualquer momento até lá, em Perfil → Subscrição: ${l}\nO teu acesso mantém-se aberto até ${d}.`,
    sinon: "Se não fizeres nada, será renovada por um ano.",
    corpsStore: (f, d, b) => `A tua subscrição anual ${f}, paga na aplicação, será renovada automaticamente a ${d}, ao preço que ${b} indicou.`,
    resilierStore: (r, d, a) => `Se não a quiseres renovar, desativa a renovação ${r}${a}.\nO teu acesso mantém-se aberto até ${d}.`,
    avant24h: ", pelo menos 24 horas antes dessa data",
    avant: " antes dessa data",
    loi: "Esta mensagem é enviada nos termos do artigo L215-1 do Código do Consumo francês.",
  },
};

export function emailRappelReconduction(i: RappelReconduction): { objet: string; texte: string; html: string } {
  const lang = normLang(i.lang);
  const t = RAPPEL[lang];
  const d = dateCivile(i.echeance, lang);
  const paragraphes = [
    ...(i.store
      ? [t.corpsStore(nomFormule(i.formule), d, nomBoutique(lang, i.store.magasin)), t.resilierStore(reglagesBoutique(lang, i.store.magasin), d, i.store.magasin === "apple" ? t.avant24h : t.avant)]
      : [t.corps(nomFormule(i.formule), d, montant(i.montantCentimes, lang)), t.resilier(i.lien, d)]),
    t.sinon,
    t.loi,
    signature,
  ];
  return { objet: t.objet(d), texte: paragraphes.join("\n\n"), html: enHtml({ lang, objet: t.objet(d), paragraphes, mentions: 2, lien: i.store ? undefined : i.lien }) };
}

// ── CONFIRMATION D'UNE RÉSILIATION ───────────────────────────────────────────────
//
// ⚠️ OBLIGATOIRE (art. L215-1-1 du code de la consommation, en vigueur depuis le
// 01/06/2023) : après une résiliation en ligne, le professionnel confirme la réception
// de la notification, sur un support durable, avec la DATE de fin du contrat et ses
// EFFETS. Le webhook ne faisait que noter `cancel_at_period_end` : l'abonné qui résiliait
// ne recevait rien de Pacevo (audit du 30/11/2026, B3).

export type ConfirmationResiliationEmail = {
  lang: string;
  formule: string;
  /** Instant où la demande a été reçue. */
  recueLe: Date;
  /** Dernier jour d'accès, AAAA-MM-JJ, ou `null` si Stripe ne l'a pas donné. */
  finAcces: string | null;
  /** Lien direct vers Profil → Abonnement. */
  lien: string;
};

type TexteResiliation = {
  objet: string;
  recue: (d: string, h: string) => string;
  contrat: (f: string) => string;
  fin: (d: string) => string;
  finInconnue: string;
  effets: string;
  revenir: (lien: string) => string;
  garde: string;
  loi: string;
};

const RESILIATION: Record<Lang, TexteResiliation> = {
  fr: {
    objet: "Confirmation de ta résiliation",
    recue: (d, h) => `Nous avons bien reçu ta demande de résiliation le ${d} à ${h} (heure de Paris).`,
    contrat: (f) => `Contrat résilié : abonnement ${f}.`,
    fin: (d) => `Ton accès reste ouvert jusqu'au ${d}. Aucun prélèvement n'aura lieu après cette date.`,
    finInconnue: "Ton accès reste ouvert jusqu'à la fin de la période déjà payée. Aucun prélèvement n'aura lieu ensuite.",
    effets: "Ensuite, ton compte passe au palier gratuit : rien n'est effacé, tes activités continuent d'être synchronisées et ton plan continue, bâti sur ton objectif.",
    revenir: (l) => `Tu as changé d'avis ? Tu peux réactiver ton abonnement avant cette date depuis Profil → Abonnement : ${l}`,
    garde: "Garde cet e-mail : il prouve la date de ta demande.",
    loi: "Ce message t'est envoyé en application de l'article L215-1-1 du code de la consommation.",
  },
  en: {
    objet: "Confirmation of your cancellation",
    recue: (d, h) => `We received your cancellation request on ${d} at ${h} (Paris time).`,
    contrat: (f) => `Contract cancelled: ${f} subscription.`,
    fin: (d) => `Your access stays open until ${d}. Nothing will be charged after that date.`,
    finInconnue: "Your access stays open until the end of the period already paid for. Nothing will be charged after that.",
    effets: "After that, your account moves to the free tier: nothing is deleted, your activities keep syncing and your plan carries on, built on your goal.",
    revenir: (l) => `Changed your mind? You can reactivate your subscription before that date from Profile → Subscription: ${l}`,
    garde: "Keep this email: it proves the date of your request.",
    loi: "This message is sent under article L215-1-1 of the French Consumer Code.",
  },
  de: {
    objet: "Bestätigung deiner Kündigung",
    recue: (d, h) => `Wir haben deine Kündigung am ${d} um ${h} Uhr (Pariser Zeit) erhalten.`,
    contrat: (f) => `Gekündigter Vertrag: ${f}-Abo.`,
    fin: (d) => `Dein Zugang bleibt bis zum ${d} offen. Nach diesem Datum wird nichts mehr abgebucht.`,
    finInconnue: "Dein Zugang bleibt bis zum Ende des bereits bezahlten Zeitraums offen. Danach wird nichts mehr abgebucht.",
    effets: "Danach wechselt dein Konto auf die Gratis-Stufe: Nichts wird gelöscht, deine Aktivitäten werden weiter synchronisiert und dein Plan läuft weiter, gebaut auf dein Ziel.",
    revenir: (l) => `Du hast es dir anders überlegt? Du kannst dein Abo vor diesem Datum unter Profil → Abo wieder aktivieren: ${l}`,
    garde: "Bewahre diese E-Mail auf: Sie belegt das Datum deiner Kündigung.",
    loi: "Diese Nachricht wird gemäß Artikel L215-1-1 des französischen Verbrauchergesetzbuchs versendet.",
  },
  es: {
    objet: "Confirmación de tu cancelación",
    recue: (d, h) => `Hemos recibido tu solicitud de cancelación el ${d} a las ${h} (hora de París).`,
    contrat: (f) => `Contrato cancelado: suscripción ${f}.`,
    fin: (d) => `Tu acceso sigue abierto hasta el ${d}. No se cobrará nada después de esa fecha.`,
    finInconnue: "Tu acceso sigue abierto hasta el final del periodo ya pagado. No se cobrará nada después.",
    effets: "Después, tu cuenta pasa al nivel gratuito: no se borra nada, tus actividades se siguen sincronizando y tu plan continúa, construido sobre tu objetivo.",
    revenir: (l) => `¿Has cambiado de opinión? Puedes reactivar tu suscripción antes de esa fecha desde Perfil → Suscripción: ${l}`,
    garde: "Conserva este correo: demuestra la fecha de tu solicitud.",
    loi: "Este mensaje se envía en aplicación del artículo L215-1-1 del Código de Consumo francés.",
  },
  pt: {
    objet: "Confirmação do teu cancelamento",
    recue: (d, h) => `Recebemos o teu pedido de cancelamento em ${d} às ${h} (hora de Paris).`,
    contrat: (f) => `Contrato cancelado: subscrição ${f}.`,
    fin: (d) => `O teu acesso fica aberto até ${d}. Nada será cobrado depois dessa data.`,
    finInconnue: "O teu acesso fica aberto até ao fim do período já pago. Nada será cobrado depois.",
    effets: "Depois, a tua conta passa ao nível gratuito: nada é apagado, as tuas atividades continuam a sincronizar e o teu plano continua, construído sobre o teu objetivo.",
    revenir: (l) => `Mudaste de ideias? Podes reativar a tua subscrição antes dessa data em Perfil → Subscrição: ${l}`,
    garde: "Guarda este e-mail: comprova a data do teu pedido.",
    loi: "Esta mensagem é enviada nos termos do artigo L215-1-1 do Código do Consumo francês.",
  },
};

export function emailConfirmationResiliation(i: ConfirmationResiliationEmail): { objet: string; texte: string; html: string } {
  const lang = normLang(i.lang);
  const t = RESILIATION[lang];
  const paragraphes = [
    t.recue(date(i.recueLe, lang), heure(i.recueLe, lang)),
    t.contrat(nomFormule(i.formule)),
    `${i.finAcces ? t.fin(dateCivile(i.finAcces, lang)) : t.finInconnue}\n${t.effets}`,
    t.revenir(i.lien),
    t.garde,
    t.loi,
    signature,
  ];
  return { objet: t.objet, texte: paragraphes.join("\n\n"), html: enHtml({ lang, objet: t.objet, paragraphes, mentions: 2, lien: i.lien }) };
}

// ── LA CONFIRMATION DU CONTRAT (18/12/2026) ─────────────────────────────────────
//
// ⚠️ CE QUE LA LOI EXIGE (C. conso. L221-13) : après une vente à distance, le professionnel
// confirme le contrat sur un SUPPORT DURABLE, avec les informations de L221-5 : qui il est,
// ce qui est vendu, le prix TTC, le rythme des prélèvements, la reconduction et la façon de
// résilier, le droit de rétractation et ce qu'il coûte une fois l'accès commencé, la garantie
// légale de conformité, le médiateur. AVANT CE JOUR, AUCUN E-MAIL NE PARTAIT À L'ABONNÉ (audit
// du 18/12/2026) : sans ces informations, le délai de rétractation est prolongé jusqu'à douze
// mois (L221-20), et un abonné qui renonce peut ne rien devoir pour l'accès déjà consommé (L221-25).
// Fonction pure : l'identité légale et le médiateur arrivent en paramètres.

export type ConfirmationAbonnement = {
  lang: string;
  formule: string;
  periode: "mois" | "an";
  /** Le prix du tarif, en centimes TTC. */
  prixCentimes: number;
  /** Remise en % qu'un code promo applique (offre fondateur, étudiante), ou `null`. */
  remisePct: number | null;
  /** Remise en montant fixe, en centimes, ou `null`. */
  remiseCentimes?: number | null;
  souscritLe: Date;
  /** Fin de l'essai (premier prélèvement), AAAA-MM-JJ, ou `null` si le paiement est immédiat. */
  finEssai: string | null;
  /** Prochaine échéance quand il n'y a pas d'essai, AAAA-MM-JJ, ou `null`. */
  prochaineEcheance: string | null;
  /** Statut légal de l'éditeur dans la langue de l'abonné (SIREN compris). */
  statut: string;
  mediateur: Mediateur | null;
  /** Lien direct vers Profil → Abonnement. */
  lien: string;
  /** Lien vers les conditions générales en vigueur (formulaire de rétractation compris). */
  lienConditions: string;
};

type TexteConfirmation = {
  objet: string;
  merci: (d: string, h: string) => string;
  contrat: (f: string, prix: string, rythme: string) => string;
  tva: string;
  /** `p` : « 30 % » ou « 5,00 € », déjà écrit. */
  remise: (p: string) => string;
  essai: (d: string, rythme: string) => string;
  immediat: (rythme: string, d: string | null) => string;
  reconduction: (lien: string) => string;
  retractation: string;
  garantie: string;
  conditions: (lien: string) => string;
  mediation: (m: Mediateur | null) => string;
  editeur: (statut: string, adresse: string, tel: string) => string;
  garde: string;
  loi: string;
  mois: string;
  an: string;
};

const CONFIRMATION: Record<Lang, TexteConfirmation> = {
  fr: {
    objet: "Confirmation de ton abonnement Pacevo",
    merci: (d, h) => `Merci ! Ton abonnement a bien été souscrit le ${d} à ${h} (heure de Paris).`,
    contrat: (f, p, r) => `Contrat : abonnement ${f}, ${p} ${r}, toutes taxes comprises.`,
    tva: "TVA non applicable, article 293 B du code général des impôts.",
    remise: (p) => `Une remise de ${p} s'applique selon les conditions de l'offre utilisée.`,
    essai: (d, r) => `Rien n'est prélevé pendant ton essai. Premier prélèvement le ${d}, puis automatiquement ${r}.`,
    immediat: (r, d) => `Premier prélèvement aujourd'hui, puis automatiquement ${r}${d ? ` (prochaine échéance le ${d})` : ""}.`,
    reconduction: (l) => `L'abonnement se reconduit à chaque échéance. Tu peux le résilier à tout moment, en ligne, depuis Profil → Abonnement : ${l}`,
    retractation: "Droit de rétractation : tu peux renoncer au contrat pendant 14 jours à compter d'aujourd'hui, sans justification, avec le bouton « Renoncer au contrat ici » de Profil → Abonnement ou par une déclaration claire à notre adresse. Tu as demandé que l'accès démarre immédiatement : si tu renonces, tu paies seulement la part du service déjà fournie, et nous te remboursons le reste sous 14 jours.",
    garantie: "Tu bénéficies de la garantie légale de conformité des services numériques pendant toute la durée de ton abonnement : si le service ne fonctionne pas comme annoncé, écris-nous, nous le remettons en conformité sans frais.",
    conditions: (l) => `Les conditions générales que tu as acceptées, avec le formulaire de rétractation : ${l}`,
    mediation: (m) => m ? `En cas de litige non résolu avec nous, tu peux recourir gratuitement au médiateur de la consommation : ${designationMediateur(m)}.` : "En cas de litige non résolu avec nous, tu peux recourir gratuitement à un médiateur de la consommation.",
    editeur: (s, a, t) => `Vendeur : ${s}, ${a}, France — ${t}.`,
    garde: "Garde cet e-mail : il récapitule ton contrat.",
    loi: "Ce message t'est envoyé en application de l'article L221-13 du code de la consommation.",
    mois: "chaque mois", an: "chaque année",
  },
  en: {
    objet: "Confirmation of your Pacevo subscription",
    merci: (d, h) => `Thank you! Your subscription was taken out on ${d} at ${h} (Paris time).`,
    contrat: (f, p, r) => `Contract: ${f} subscription, ${p} ${r}, all taxes included.`,
    tva: "VAT not applicable, article 293 B of the French General Tax Code.",
    remise: (p) => `A ${p} discount applies under the terms of the offer you used.`,
    essai: (d, r) => `Nothing is charged during your trial. First charge on ${d}, then automatically ${r}.`,
    immediat: (r, d) => `First charge today, then automatically ${r}${d ? ` (next renewal on ${d})` : ""}.`,
    reconduction: (l) => `The subscription renews at each due date. You can cancel at any time, online, from Profile → Subscription: ${l}`,
    retractation: "Right of withdrawal: you can withdraw from the contract within 14 days from today, without giving a reason, with the “Withdraw from contract here” button in Profile → Subscription or by a clear statement sent to our address. You asked for access to start immediately: if you withdraw, you only pay for the part of the service already provided, and we refund the rest within 14 days.",
    garantie: "You benefit from the legal guarantee of conformity for digital services throughout your subscription: if the service does not work as described, write to us and we will bring it back into conformity free of charge.",
    conditions: (l) => `The terms you accepted, with the withdrawal form: ${l}`,
    mediation: (m) => m ? `If a dispute with us remains unresolved, you can turn free of charge to the consumer mediator: ${designationMediateur(m)}.` : "If a dispute with us remains unresolved, you can turn free of charge to a consumer mediator.",
    editeur: (s, a, t) => `Seller: ${s}, ${a}, France — ${t}.`,
    garde: "Keep this email: it summarises your contract.",
    loi: "This message is sent under article L221-13 of the French Consumer Code.",
    mois: "every month", an: "every year",
  },
  de: {
    objet: "Bestätigung deines Pacevo-Abos",
    merci: (d, h) => `Danke! Dein Abo wurde am ${d} um ${h} Uhr (Pariser Zeit) abgeschlossen.`,
    contrat: (f, p, r) => `Vertrag: ${f}-Abo, ${p} ${r}, inklusive aller Steuern.`,
    tva: "Keine Umsatzsteuer gemäß Art. 293 B des französischen Steuergesetzbuchs (Kleinunternehmerregelung).",
    remise: (p) => `Ein Rabatt von ${p} gilt nach den Bedingungen des genutzten Angebots.`,
    essai: (d, r) => `Während deines Tests wird nichts abgebucht. Erste Abbuchung am ${d}, danach automatisch ${r}.`,
    immediat: (r, d) => `Erste Abbuchung heute, danach automatisch ${r}${d ? ` (nächste Fälligkeit am ${d})` : ""}.`,
    reconduction: (l) => `Das Abo verlängert sich zu jeder Fälligkeit. Du kannst jederzeit online kündigen, unter Profil → Abo: ${l}`,
    retractation: "Widerrufsrecht: Du kannst den Vertrag innerhalb von 14 Tagen ab heute ohne Angabe von Gründen widerrufen, mit der Schaltfläche „Vertrag hier widerrufen“ unter Profil → Abo oder mit einer eindeutigen Erklärung an unsere Adresse. Du hast verlangt, dass der Zugang sofort beginnt: Bei einem Widerruf zahlst du nur den bereits erbrachten Teil des Dienstes, den Rest erstatten wir innerhalb von 14 Tagen.",
    garantie: "Während deines gesamten Abos gilt die gesetzliche Gewährleistung für digitale Dienste: Funktioniert der Dienst nicht wie beschrieben, schreib uns, wir stellen ihn kostenlos wieder her.",
    conditions: (l) => `Die akzeptierten Bedingungen, mit dem Widerrufsformular: ${l}`,
    mediation: (m) => m ? `Bei einem ungelösten Streit kannst du dich kostenlos an die Verbraucherschlichtungsstelle wenden: ${designationMediateur(m)}.` : "Bei einem ungelösten Streit kannst du dich kostenlos an eine Verbraucherschlichtungsstelle wenden.",
    editeur: (s, a, t) => `Verkäufer: ${s}, ${a}, Frankreich — ${t}.`,
    garde: "Bewahre diese E-Mail auf: Sie fasst deinen Vertrag zusammen.",
    loi: "Diese Nachricht wird gemäß Artikel L221-13 des französischen Verbrauchergesetzbuchs versendet.",
    mois: "jeden Monat", an: "jedes Jahr",
  },
  es: {
    objet: "Confirmación de tu suscripción a Pacevo",
    merci: (d, h) => `¡Gracias! Tu suscripción se contrató el ${d} a las ${h} (hora de París).`,
    contrat: (f, p, r) => `Contrato: suscripción ${f}, ${p} ${r}, impuestos incluidos.`,
    tva: "IVA no aplicable, artículo 293 B del Código General de Impuestos francés.",
    remise: (p) => `Se aplica un descuento de ${p} según las condiciones de la oferta utilizada.`,
    essai: (d, r) => `No se cobra nada durante tu prueba. Primer cobro el ${d}, y luego automáticamente ${r}.`,
    immediat: (r, d) => `Primer cobro hoy, y luego automáticamente ${r}${d ? ` (próximo vencimiento el ${d})` : ""}.`,
    reconduction: (l) => `La suscripción se renueva en cada vencimiento. Puedes cancelarla en cualquier momento, en línea, desde Perfil → Suscripción: ${l}`,
    retractation: "Derecho de desistimiento: puedes desistir del contrato durante 14 días a partir de hoy, sin justificación, con el botón «Desistir del contrato aquí» de Perfil → Suscripción o con una declaración clara enviada a nuestra dirección. Pediste que el acceso empezara de inmediato: si desistes, solo pagas la parte del servicio ya prestada y te devolvemos el resto en 14 días.",
    garantie: "Durante toda tu suscripción te beneficias de la garantía legal de conformidad de los servicios digitales: si el servicio no funciona como se describe, escríbenos y lo pondremos en conformidad sin coste.",
    conditions: (l) => `Las condiciones que aceptaste, con el formulario de desistimiento: ${l}`,
    mediation: (m) => m ? `Si un litigio con nosotros no se resuelve, puedes acudir gratuitamente al mediador de consumo: ${designationMediateur(m)}.` : "Si un litigio con nosotros no se resuelve, puedes acudir gratuitamente a un mediador de consumo.",
    editeur: (s, a, t) => `Vendedor: ${s}, ${a}, Francia — ${t}.`,
    garde: "Conserva este correo: resume tu contrato.",
    loi: "Este mensaje se envía en aplicación del artículo L221-13 del Código de Consumo francés.",
    mois: "cada mes", an: "cada año",
  },
  pt: {
    objet: "Confirmação da tua subscrição Pacevo",
    merci: (d, h) => `Obrigado! A tua subscrição foi feita em ${d} às ${h} (hora de Paris).`,
    contrat: (f, p, r) => `Contrato: subscrição ${f}, ${p} ${r}, impostos incluídos.`,
    tva: "IVA não aplicável, artigo 293 B do Código Geral dos Impostos francês.",
    remise: (p) => `Aplica-se um desconto de ${p} segundo as condições da oferta utilizada.`,
    essai: (d, r) => `Nada é cobrado durante o teu teste. Primeira cobrança em ${d}, depois automaticamente ${r}.`,
    immediat: (r, d) => `Primeira cobrança hoje, depois automaticamente ${r}${d ? ` (próximo vencimento em ${d})` : ""}.`,
    reconduction: (l) => `A subscrição renova-se em cada vencimento. Podes cancelá-la a qualquer momento, online, em Perfil → Subscrição: ${l}`,
    retractation: "Direito de livre resolução: podes desistir do contrato durante 14 dias a contar de hoje, sem justificação, com o botão «Retratar-me do contrato aqui» em Perfil → Subscrição ou com uma declaração clara enviada para o nosso endereço. Pediste que o acesso começasse de imediato: se desistires, pagas apenas a parte do serviço já prestada e reembolsamos o resto em 14 dias.",
    garantie: "Durante toda a subscrição beneficias da garantia legal de conformidade dos serviços digitais: se o serviço não funcionar como descrito, escreve-nos e repomos a conformidade sem custos.",
    conditions: (l) => `As condições que aceitaste, com o formulário de livre resolução: ${l}`,
    mediation: (m) => m ? `Se um litígio connosco não for resolvido, podes recorrer gratuitamente ao mediador de consumo: ${designationMediateur(m)}.` : "Se um litígio connosco não for resolvido, podes recorrer gratuitamente a um mediador de consumo.",
    editeur: (s, a, t) => `Vendedor: ${s}, ${a}, França — ${t}.`,
    garde: "Guarda este e-mail: resume o teu contrato.",
    loi: "Esta mensagem é enviada nos termos do artigo L221-13 do Código do Consumo francês.",
    mois: "todos os meses", an: "todos os anos",
  },
};

export function emailConfirmationAbonnement(i: ConfirmationAbonnement): { objet: string; texte: string; html: string } {
  const lang = normLang(i.lang);
  const t = CONFIRMATION[lang];
  const rythme = i.periode === "an" ? t.an : t.mois;
  const prix = [t.contrat(nomFormule(i.formule), montant(i.prixCentimes, lang), rythme), t.tva];
  if (i.remisePct) prix.push(t.remise(`${i.remisePct} %`));
  else if (i.remiseCentimes) prix.push(t.remise(montant(i.remiseCentimes, lang)));
  const paragraphes = [
    t.merci(date(i.souscritLe, lang), heure(i.souscritLe, lang)),
    prix.join("\n"),
    i.finEssai ? t.essai(dateCivile(i.finEssai, lang), rythme) : t.immediat(rythme, i.prochaineEcheance ? dateCivile(i.prochaineEcheance, lang) : null),
    t.reconduction(i.lien),
    t.retractation,
    t.garantie,
    t.conditions(i.lienConditions),
    t.mediation(i.mediateur),
    t.editeur(i.statut, EDITEUR.adresse, `${EDITEUR.email}, ${EDITEUR.telephone}`),
    t.garde,
    t.loi,
    signature,
  ];
  return { objet: t.objet, texte: paragraphes.join("\n\n"), html: enHtml({ lang, objet: t.objet, paragraphes, mentions: 3, lien: i.lien }) };
}
