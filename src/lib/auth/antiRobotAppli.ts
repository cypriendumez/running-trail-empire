import type { SupabaseClient } from "@supabase/supabase-js";
import { autoriserPartage, cleParAdresse, ipDe } from "@/lib/auth/limiteur";
import { JETON_APPLI } from "@/lib/auth/jetonAppli";
import { estAppliNativeUA } from "@/lib/natif/appli";

/**
 * L'APPLI PASSE SANS LA CASE CLOUDFLARE, DANS LA LIMITE DE PLAFONDS (22/12/2026, choix de Cyprien :
 * la case disparaît dans l'appli et reste sur le site).
 *
 * ⚠️ LA SIGNATURE DE L'APPLI NE PROUVE RIEN : n'importe quel script peut l'imiter. La dispense est
 * donc comptée, par route : `PAR_IP` pour un même réseau, et `EN_TOUT` pour tous les réseaux réunis
 * (un robot qui change d'adresse IP s'y heurte), avec un second plafond sur 24 h (`EN_TOUT_JOUR`) :
 * sans lui, 60 par 10 minutes faisaient 8 640 passages par jour (relecture du 22/12/2026).
 *
 * ⚠️ LES ROUTES QUI ENVOIENT UN E-MAIL PARTAGENT UN SEUL PLAFOND DU JOUR (`E_MAILS_JOUR`), très
 * sous le quota d'envoi (100 par jour dans l'offre gratuite de Resend) : le site s'en sert aussi.
 * « Jour » = une tranche qui repart à minuit UTC : autour de minuit, deux tranches s'additionnent (50). Au-delà, plus de dispense : la demande passe par le
 * contrôle normal, qui la refuse faute de jeton, et l'appli montre alors la case
 * (`exigerCaptchaAppli`). Personne n'est bloqué, et un robot retrouve Cloudflare devant lui.
 *
 * Le compteur par IP passe AVANT le compteur général : sinon un seul réseau épuiserait à lui seul la
 * part de tout le monde.
 */
export const FENETRE_MS = 10 * 60_000;
export const PAR_IP = 8;
export const EN_TOUT = 60;
export const JOUR_MS = 24 * 60 * 60_000;
export const EN_TOUT_JOUR = 200;
export const E_MAILS_JOUR = 25;
export const PAR_ADRESSE = 8;
const ROUTES_E_MAIL = new Set(["confirmation", "reset", "proposer", "helloasso"]);

export async function dispenseAppli(
  req: Request, jeton: unknown, admin: SupabaseClient, route: string,
  compter: typeof autoriserPartage = autoriserPartage,
): Promise<boolean> {
  if (jeton !== JETON_APPLI || !estAppliNativeUA(req.headers.get("user-agent"))) return false;
  if (!(await compter(admin, `appli:${route}:${ipDe(req)}`, PAR_IP, FENETRE_MS))) return false;
  if (!(await compter(admin, `appli-total:${route}`, EN_TOUT, FENETRE_MS))) return false;
  return ROUTES_E_MAIL.has(route)
    ? compter(admin, "appli-jour:e-mails", E_MAILS_JOUR, JOUR_MS)
    : compter(admin, `appli-jour:${route}`, EN_TOUT_JOUR, JOUR_MS);
}

/** La connexion, comptée EN PLUS par adresse e-mail : un robot qui change d'IP pour essayer des mots de passe sur UN compte s'arrête là. */
export async function dispenseConnexion(
  req: Request, jeton: unknown, admin: SupabaseClient, adresse: string,
  compter: typeof autoriserPartage = autoriserPartage,
): Promise<boolean> {
  return (await dispenseAppli(req, jeton, admin, "connexion", compter))
    && compter(admin, cleParAdresse("appli-connexion", adresse), PAR_ADRESSE, FENETRE_MS);
}
