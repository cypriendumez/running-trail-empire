import { connect } from "node:http2";
import { createPrivateKey, sign } from "node:crypto";
import { ID_APPLI } from "@/lib/natif/appli";

/**
 * LES NOTIFICATIONS DE L'APPLI IPHONE, PAR LE SERVICE D'APPLE (APNs) — 03/12/2026.
 *
 * Dans l'appli des stores, le site s'affiche dans une fenêtre web qui n'a PAS le push du web
 * (il n'existe sur iPhone que pour un site ajouté à l'écran d'accueil). Le téléphone donne donc
 * un « jeton d'appareil » (module PushNotifications de Capacitor, `src/lib/push/natif.ts`),
 * gardé dans `push_natifs`, et le serveur écrit directement à Apple.
 *
 * Documentation suivie (developer.apple.com, « Sending notification requests to APNs » et
 * « Establishing a token-based connection to APNs ») :
 *  · HTTP/2 vers api.push.apple.com (api.sandbox.push.apple.com pour une construction de
 *    développement ; TestFlight et l'App Store utilisent la production) ;
 *  · POST /3/device/<jeton>, en-têtes `apns-topic` (identifiant de l'appli), `apns-push-type`
 *    (alert), `apns-priority` (10 : tout de suite) ;
 *  · authentification par un jeton JWT ES256 signé avec la clé .p8 « Apple Push Notifications
 *    service », en-tête { alg, kid }, contenu { iss: identifiant d'équipe, iat } ; Apple le
 *    refuse au-delà d'une heure et demande de ne pas le refaire plus d'une fois toutes les
 *    20 minutes : on le garde 50 minutes.
 *
 * ⚠️ SANS LES TROIS VARIABLES, ON NE FAIT RIEN. `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_KEY_P8` :
 * tant qu'elles ne sont pas posées sur Vercel, l'envoi natif est simplement inactif (comme le
 * push du web sans clés VAPID). La clé .p8 ouvre l'envoi de notifications au nom de l'appli :
 * jamais dans ce dépôt public.
 */

export type ConfigApns = { cleId: string; equipeId: string; cle: string; sujet: string; hote: string };

export function configApns(env: Record<string, string | undefined> = process.env): ConfigApns | null {
  const cleId = env.APNS_KEY_ID?.trim();
  const equipeId = env.APNS_TEAM_ID?.trim();
  // Vercel garde les retours à la ligne d'une valeur collée ; on accepte aussi la forme « \n ».
  const cle = env.APNS_KEY_P8?.trim().replace(/\\n/g, "\n");
  if (!cleId || !equipeId || !cle) return null;
  return {
    cleId,
    equipeId,
    cle,
    sujet: env.APNS_BUNDLE_ID?.trim() || ID_APPLI,
    hote: env.APNS_ENV?.trim() === "sandbox" ? "api.sandbox.push.apple.com" : "api.push.apple.com",
  };
}

const b64url = (b: Buffer | string): string => Buffer.from(b).toString("base64url");

/** Le jeton du fournisseur (JWT ES256), à l'heure `iat` (secondes depuis 1970). */
export function jetonFournisseur(cfg: ConfigApns, iat: number): string {
  const entete = b64url(JSON.stringify({ alg: "ES256", kid: cfg.cleId }));
  const contenu = b64url(JSON.stringify({ iss: cfg.equipeId, iat }));
  // `ieee-p1363` : la signature brute r‖s de 64 octets que JWT exige (Node rend sinon du DER).
  const signature = sign("sha256", Buffer.from(`${entete}.${contenu}`), {
    key: createPrivateKey(cfg.cle),
    dsaEncoding: "ieee-p1363",
  });
  return `${entete}.${contenu}.${b64url(signature)}`;
}

let enCache: { cleId: string; iat: number; jeton: string } | null = null;
const DUREE_JETON_S = 50 * 60;

function jetonDuMoment(cfg: ConfigApns, maintenantS: number): string {
  if (enCache && enCache.cleId === cfg.cleId && maintenantS - enCache.iat < DUREE_JETON_S) return enCache.jeton;
  const jeton = jetonFournisseur(cfg, maintenantS);
  enCache = { cleId: cfg.cleId, iat: maintenantS, jeton };
  return jeton;
}

export type ChargeNatif = { title: string; body: string; url?: string; tag?: string };
export type RequeteApns = { entetes: Record<string, string>; corps: string };

/** La requête pour UN appareil : en-têtes HTTP/2 et corps JSON. */
export function requeteApns(cfg: ConfigApns, jetonFourn: string, jetonAppareil: string, charge: ChargeNatif): RequeteApns {
  const entetes: Record<string, string> = {
    ":method": "POST",
    ":path": `/3/device/${jetonAppareil}`,
    authorization: `bearer ${jetonFourn}`,
    "apns-topic": cfg.sujet,
    "apns-push-type": "alert",
    "apns-priority": "10",
    "content-type": "application/json",
  };
  // Même rôle que le `tag` du web : une notification du même sujet remplace la précédente.
  // Apple limite cet identifiant à 64 octets.
  if (charge.tag && Buffer.byteLength(charge.tag) <= 64) entetes["apns-collapse-id"] = charge.tag;
  const corps = JSON.stringify({
    aps: { alert: { title: charge.title, body: charge.body }, sound: "default" },
    // Lu par l'appli au toucher de la notification (`brancherOuvertures`), qui n'ouvre qu'un
    // CHEMIN du site : les appelants donnent souvent une adresse complète (`${appUrl}/dashboard`).
    url: cheminDe(charge.url),
  });
  return { entetes, corps };
}

/** « https://pacevo.fr/dashboard?x#y » → « /dashboard?x#y » ; rien ou illisible → « /dashboard ». */
export function cheminDe(url: string | undefined): string {
  if (!url) return "/dashboard";
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  try {
    const u = new URL(url);
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return "/dashboard";
  }
}

export type ReponseApns = { statut: number; raison: string | null };
export type TransportApns = (hote: string, requetes: RequeteApns[]) => Promise<ReponseApns[]>;

/** Le vrai transport : une connexion HTTP/2 par envoi, fermée à la fin. Ne lève jamais. */
export const transportHttp2: TransportApns = async (hote, requetes) => {
  const session = connect(`https://${hote}`);
  // Sans écouteur, une erreur de connexion ferait tomber le processus.
  session.on("error", () => undefined);
  try {
    return await Promise.all(
      requetes.map(
        (r) =>
          new Promise<ReponseApns>((resolve) => {
            let statut = 0;
            let texte = "";
            const req = session.request(r.entetes);
            req.setTimeout(10_000, () => { req.close(); resolve({ statut: 0, raison: "delai_depasse" }); });
            req.on("response", (h) => { statut = Number(h[":status"]) || 0; });
            req.setEncoding("utf8");
            req.on("data", (morceau: string) => { texte += morceau; });
            req.on("end", () => {
              let raison: string | null = null;
              try { raison = texte ? ((JSON.parse(texte) as { reason?: string }).reason ?? null) : null; } catch { raison = texte.slice(0, 100) || null; }
              resolve({ statut, raison });
            });
            req.on("error", (e) => resolve({ statut: 0, raison: e.message }));
            req.end(r.corps);
          }),
      ),
    );
  } finally {
    session.close();
  }
};

export type ResultatApns = { jeton: string; statut: number; raison: string | null };

/**
 * Envoie la même notification à des appareils. `null` si la configuration manque (rien n'est
 * tenté). Chaque réponse est rendue telle qu'Apple l'a donnée : 200 envoyé, 410 appareil qui
 * n'existe plus (`Unregistered`), le reste à journaliser par l'appelant.
 */
export async function envoyerApns(
  jetons: string[],
  charge: ChargeNatif,
  opts: { cfg?: ConfigApns | null; transport?: TransportApns; maintenantS?: number } = {},
): Promise<ResultatApns[] | null> {
  const cfg = opts.cfg === undefined ? configApns() : opts.cfg;
  if (!cfg || !jetons.length) return cfg ? [] : null;
  let jf: string;
  try {
    jf = jetonDuMoment(cfg, opts.maintenantS ?? Math.floor(Date.now() / 1000));
  } catch (e) {
    // Clé .p8 illisible : chaque appareil reçoit la même raison, l'appelant la journalise.
    const raison = `cle_illisible: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200);
    return jetons.map((jeton) => ({ jeton, statut: 0, raison }));
  }
  const reponses = await (opts.transport ?? transportHttp2)(cfg.hote, jetons.map((j) => requeteApns(cfg, jf, j, charge)));
  return jetons.map((jeton, i) => ({ jeton, statut: reponses[i]?.statut ?? 0, raison: reponses[i]?.raison ?? null }));
}

/** Pour les tests : oublier le jeton gardé. */
export function oublierJetonFournisseur(): void { enCache = null; }
