/**
 * LA MESSAGERIE, SANS RÉSEAU NI BASE — ce qui décide à QUI appartient un message, et si un
 * envoi est recevable (06/12/2026, crash-tests de la messagerie).
 *
 * Ces règles vivaient dans la page et dans la route, recopiées à la main : la page rangeait
 * les messages par conversation, la route acceptait n'importe quel corps de requête. Les
 * réunir ici permet de les éprouver sans serveur (`tests/messagerie.crash.test.ts`) et
 * garantit que la page et le rafraîchissement en direct rangent les messages de la même façon.
 *
 * ⚠️ Module PUR : importé par le composant client (`MAX_MESSAGE`), il ne doit rien tirer du
 * serveur (clients Supabase, filtre de grossièretés, secrets).
 */

export type Attachment = { url: string; name: string; type: string };

/**
 * Un message, et la CONVERSATION à laquelle il appartient : `avec` = "coach", ou
 * l'identifiant de l'ami (expéditeur d'un message reçu, destinataire d'un message envoyé).
 * `from` : "client" = moi, "coach" = l'autre (le coach OU l'ami).
 */
export type Msg = {
  id: string; from: "client" | "coach"; subject: string; body: string; ts: string; attachments: Attachment[]; deleted: boolean;
  avec?: string; avecNom?: string;
  /** Message REÇU pas encore lu au moment du chargement : la pastille de la conversation. */
  nonLu?: boolean;
};

export const COACH = "coach";

/**
 * ⚠️ LES QUATRE TYPES. Les messages entre athlètes s'écrivent en deux lignes —
 * `athlete_message` chez le destinataire, `athlete_message_sent` chez l'expéditeur.
 */
export const TYPES_MESSAGES = ["client_message", "coach_message", "athlete_message", "athlete_message_sent"] as const;
/** Les types REÇUS, ceux qui allument la pastille. */
export const TYPES_RECUS = ["coach_message", "athlete_message"] as const;

/** Longueur maximale d'un message. Au-delà, on REFUSE : la route tronquait sans rien dire. */
export const MAX_MESSAGE = 2000;
/** Messages chargés par la page : les PLUS RÉCENTS. */
export const NB_CHARGES = 300;
/** Cadence maximale d'envoi à d'autres athlètes : au-delà, c'est de l'inondation. */
export const CADENCE_MAX = 15;
export const CADENCE_FENETRE_MS = 60_000;

type Ligne = { id: unknown; type: unknown; data?: unknown; created_at?: unknown; read?: unknown };
type Donnees = {
  subject?: unknown; body?: unknown; ts?: unknown; attachments?: unknown; deleted?: unknown;
  from_name?: unknown; from_id?: unknown; to_id?: unknown; to_name?: unknown;
};

const texte = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * Une ligne de `notifications` → un message rangé dans SA conversation, ou null si la ligne
 * n'est pas un message ou ne sait pas à qui elle appartient.
 *
 * ⚠️ UN MESSAGE D'ATHLÈTE SANS INTERLOCUTEUR N'EST PLUS RANGÉ CHEZ LE COACH. L'ancien code
 * repliait `avec` sur "coach" quand `from_id`/`to_id` manquait : le message d'un ami à la
 * ligne abîmée s'affichait dans le fil du coach, et y répondre l'envoyait… au coach.
 */
export function ligneVersMsg(r: Ligne | null | undefined): Msg | null {
  if (!r || typeof r !== "object") return null;
  const type = String(r.type ?? "");
  if (!(TYPES_MESSAGES as readonly string[]).includes(type)) return null;
  const d = (r.data && typeof r.data === "object" ? r.data : {}) as Donnees;
  const recu = type === "coach_message" || type === "athlete_message";
  let avec: string = COACH;
  let avecNom: string | undefined;
  if (type === "athlete_message" || type === "athlete_message_sent") {
    avec = texte(type === "athlete_message" ? d.from_id : d.to_id).trim();
    if (!avec || avec === COACH) return null;
    avecNom = texte(type === "athlete_message" ? d.from_name : d.to_name).trim() || undefined;
  }
  const ts = texte(d.ts) || texte(r.created_at);
  return {
    id: String(r.id ?? ""), from: recu ? "coach" : "client",
    subject: texte(d.subject), body: texte(d.body), ts,
    attachments: Array.isArray(d.attachments)
      ? (d.attachments as unknown[]).filter((a): a is Attachment => !!a && typeof a === "object"
        && typeof (a as Attachment).url === "string" && typeof (a as Attachment).name === "string")
      : [],
    deleted: d.deleted === true,
    avec, avecNom,
    nonLu: recu && r.read === false ? true : undefined,
  };
}

/** Les lignes (dans n'importe quel ordre) → les messages, du plus ancien au plus récent. */
export function lignesVersMsgs(lignes: unknown): Msg[] {
  if (!Array.isArray(lignes)) return [];
  return lignes.map((l) => ligneVersMsg(l as Ligne)).filter((m): m is Msg => !!m && !!m.id)
    .sort((a, b) => a.ts.localeCompare(b.ts));
}

export type Envoi = { body: string; to: string; attachments: unknown };

/**
 * Le corps d'une requête d'envoi, CONTRÔLÉ. Une requête forgée (corps numérique, tableau,
 * destinataire objet…) faisait planter la route en 500 sur `b.body?.trim()`.
 */
export function validerEnvoi(b: unknown): { ok: true; envoi: Envoi } | { ok: false; erreur: string; statut: number } {
  if (!b || typeof b !== "object" || Array.isArray(b)) return { ok: false, erreur: "Requête invalide", statut: 400 };
  const o = b as Record<string, unknown>;
  if (o.body !== undefined && o.body !== null && typeof o.body !== "string") return { ok: false, erreur: "Message invalide", statut: 400 };
  if (o.to !== undefined && o.to !== null && typeof o.to !== "string") return { ok: false, erreur: "Destinataire invalide", statut: 400 };
  const body = (o.body as string | undefined) ?? "";
  if (body.length > MAX_MESSAGE) return { ok: false, erreur: `Message trop long (${MAX_MESSAGE} caractères au plus).`, statut: 413 };
  return { ok: true, envoi: { body, to: String(o.to ?? "").trim(), attachments: o.attachments } };
}

/**
 * Fusionne la liste fraîche du serveur avec l'écran, sans faire revenir un message qu'on vient
 * de supprimer ni disparaître un message encore en cours d'envoi.
 *  · `enCours` : identifiants dont la suppression / restauration n'est pas encore confirmée —
 *    l'écran fait foi pour eux ;
 *  · les messages provisoires (`tmp-…`) restent tant que le serveur ne les a pas.
 *  · un message déjà lu à l'écran ne redevient pas « non lu ».
 */
export function fusionner(ecran: Msg[], serveur: Msg[], enCours: ReadonlySet<string> = new Set()): Msg[] {
  const parId = new Map(ecran.map((m) => [m.id, m]));
  const frais = serveur.map((m) => {
    const local = parId.get(m.id);
    if (!local) return m;
    return { ...m, deleted: enCours.has(m.id) ? local.deleted : m.deleted, nonLu: local.nonLu ? m.nonLu : undefined };
  });
  const connus = new Set(frais.map((m) => m.id));
  const provisoires = ecran.filter((m) => m.id.startsWith("tmp-") && !connus.has(m.id));
  return [...frais, ...provisoires].sort((a, b) => a.ts.localeCompare(b.ts));
}

/**
 * Faut-il refuser un envoi pour cadence excessive ? `recents` = horodatages de mes derniers
 * envois à des athlètes. Une date illisible ne compte pas.
 */
export function cadenceDepassee(recents: unknown[], maintenant = Date.now()): boolean {
  const n = recents.filter((t) => {
    const ms = typeof t === "string" ? Date.parse(t) : NaN;
    return Number.isFinite(ms) && maintenant - ms < CADENCE_FENETRE_MS && ms <= maintenant + 5_000;
  }).length;
  return n >= CADENCE_MAX;
}

/**
 * Deux messages consécutifs forment-ils un même « paquet » de bulles (même auteur, moins de
 * 5 min d'écart) ? Sert au rendu façon Instagram : coins resserrés, avatar une seule fois.
 */
export function memePaquet(a: Msg | undefined, b: Msg | undefined): boolean {
  if (!a || !b || a.from !== b.from) return false;
  const ecart = Math.abs(Date.parse(b.ts) - Date.parse(a.ts));
  return Number.isFinite(ecart) && ecart < 5 * 60_000;
}

/** Faut-il un repère horaire entre deux messages (premier du fil, ou plus de 30 min d'écart) ? */
export function repereHoraire(avant: Msg | undefined, m: Msg): boolean {
  if (!avant) return true;
  const ecart = Date.parse(m.ts) - Date.parse(avant.ts);
  return !Number.isFinite(ecart) || ecart > 30 * 60_000;
}

/**
 * POURQUOI UN ENVOI A ÉCHOUÉ, en code stable (16/12/2026). La route répondait des phrases
 * françaises que l'écran affichait telles quelles : un coureur anglais, allemand, espagnol ou
 * portugais lisait « Message refusé : … » ou « Tu envoies beaucoup de messages d'un coup ».
 * La route envoie désormais un `code` ; l'écran le traduit dans les 5 langues.
 */
export type CodeEnvoi =
  | "vide" | "trop_long" | "invalide" | "grossierete" | "pas_ami" | "cadence" | "panne" | "introuvable";
export const CODES_ENVOI: readonly CodeEnvoi[] = ["vide", "trop_long", "invalide", "grossierete", "pas_ami", "cadence", "panne", "introuvable"];

/** Le code d'une réponse d'échec : celui de la route s'il est connu, sinon déduit du statut HTTP. */
export function codeEchec(statut: number, corps: unknown): CodeEnvoi {
  const c = corps && typeof corps === "object" ? (corps as { code?: unknown; motif?: unknown }) : {};
  if (typeof c.code === "string" && (CODES_ENVOI as readonly string[]).includes(c.code)) return c.code as CodeEnvoi;
  if (c.motif === "grossierete") return "grossierete";
  if (statut === 413) return "trop_long";
  if (statut === 422) return "grossierete";
  if (statut === 403) return "pas_ami";
  if (statut === 429) return "cadence";
  if (statut === 404) return "introuvable";
  if (statut === 400) return "invalide";
  return "panne";
}

/** Un morceau de message : du texte, ou un lien web cliquable. */
export type Morceau = { texte: string; lien?: string };

/**
 * Découpe un message en texte et liens CLIQUABLES (16/12/2026 : un lien collé restait du texte
 * mort, à recopier à la main sur téléphone). Seuls `http(s)://` et `www.` deviennent des liens :
 * jamais `javascript:`, `data:` ni un autre protocole. La ponctuation finale (« . , ; : ! ? »
 * et la parenthèse fermante orpheline) reste hors du lien.
 */
export function decouperLiens(texte: string): Morceau[] {
  if (typeof texte !== "string" || !texte) return [];
  const out: Morceau[] = [];
  const re = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
  let dernier = 0;
  for (const m of texte.matchAll(re)) {
    let brut = m[0];
    // Ponctuation de fin de phrase, et « ) » sans « ( » dans le lien : hors du lien.
    while (/[.,;:!?'»]$/.test(brut) || (brut.endsWith(")") && (brut.match(/\(/g)?.length ?? 0) < (brut.match(/\)/g)?.length ?? 0))) brut = brut.slice(0, -1);
    const debut = m.index ?? 0;
    if (brut.length < 5) continue;
    if (debut > dernier) out.push({ texte: texte.slice(dernier, debut) });
    const url = /^www\./i.test(brut) ? `https://${brut}` : brut;
    let sur: string | undefined;
    // L'expression ne retient que `http(s)://` et `www.` : le protocole est sûr par construction.
    try { sur = new URL(url).href; } catch { /* adresse mal formée : reste du texte */ }
    out.push(sur ? { texte: brut, lien: sur } : { texte: brut });
    dernier = debut + brut.length;
  }
  if (dernier < texte.length) out.push({ texte: texte.slice(dernier) });
  return out;
}
