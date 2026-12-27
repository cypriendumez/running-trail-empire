// L'appel à Claude Opus pour la semaine du coach. `semaineParClaude` (ecrire.ts) le reçoit en paramètre et garde tout le reste.
// ⚠️ PAS BRANCHÉ. Anthropic en direct : l'invite est gardée 30 jours (Opus 5.6 l'exige) et stockée aux États-Unis. Avant un vrai coureur : son accord et la politique de confidentialité.
import Anthropic from "@anthropic-ai/sdk";
import type { Demande, Reponse } from "./ecrire";

export const MODELE = "claude-opus-5-6";
export type Effort = "low" | "medium" | "high";
/** Dollars par million de jetons (tarif public relu le 27/12/2026). */
export const PRIX = { entree: 4, ecritureCache: 5, lectureCache: 0.2, sortie: 20 } as const;
/** Un dollar en euros, arrondi au-dessus du cours, et la TVA que Pacevo ne récupère pas (franchise en base). Prudent exprès : c'est un plafond de dépense. */
export const EUROS_PAR_DOLLAR = 0.95 * 1.2;

type Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
/** Ce que l'appel a coûté, en euros. La réflexion est déjà dans `output_tokens`. */
export const coutDe = (u: Usage) => ((u.input_tokens * PRIX.entree + (u.cache_creation_input_tokens ?? 0) * PRIX.ecritureCache + (u.cache_read_input_tokens ?? 0) * PRIX.lectureCache + u.output_tokens * PRIX.sortie) / 1e6) * EUROS_PAR_DOLLAR;
/** Le prix, dans le budget de `semaineParClaude`, d'un appel au pire : tout le plafond de sortie, et une invite sans cache (1,5 caractère par jeton : le plus serré mesuré est 1,9). */
export const pireAppel = (caracteres: number, jetonsMax: number) => coutDe({ input_tokens: 0, cache_creation_input_tokens: Math.ceil(caracteres / 1.5), output_tokens: jetonsMax });

export type Mesure = { usage: Usage; ms: number; arret: string | null };

/** Le SDK ajoute les en-têtes de `ANTHROPIC_CUSTOM_HEADERS` APRÈS la clé : un réglage du poste pouvait remplacer la clé donnée. On ne laisse partir que les nôtres. */
const PERMIS = new Set(["accept", "content-type"]);
const seulementLesNotres = (cle: string, envoyer: typeof fetch): typeof fetch => (url, init) => { const h = new Headers({ "x-api-key": cle, "anthropic-version": "2026-10-21" }); new Headers(init?.headers).forEach((v, k) => { if (PERMIS.has(k)) h.set(k, v); }); return envoyer(url, { ...init, headers: h, redirect: "error" }); };

/** Fabrique le `demander` attendu par `semaineParClaude`. Jamais une exception, jamais le message d'une erreur : il pourrait citer l'invite, donc une donnée de santé. */
export function demanderAClaude(cle: string | undefined, o: { effort?: Effort; mesurer?: (m: Mesure) => void; fetch?: typeof fetch } = {}): (d: Demande) => Promise<Reponse> {
  return async (d) => {
    if (!cle) return { ok: false, raison: "clé absente", cout: 0 };
    const debut = Date.now(), reste = d.jusquA - debut;
    if (!(reste > 0)) return { ok: false, raison: "délai dépassé", cout: 0 };
    const signal = AbortSignal.timeout(Math.min(Math.ceil(reste), 2 ** 31 - 1)); let parti = false; const envoyer = o.fetch ?? fetch;
    try {
      // Aucun réessai automatique : une réponse coupée peut être facturée, et le second essai cacherait son prix.
      // Adresse et jeton fixés ici : une variable d'environnement du poste ne doit pas détourner l'appel.
      const client = new Anthropic({ apiKey: cle, authToken: null, baseURL: "https://api.anthropic.com", maxRetries: 0, logLevel: "off", openTelemetry: false, fetch: seulementLesNotres(cle, (u, i) => { parti = true; return envoyer(u, i); }) });
      const r = await client.messages.create({
        model: MODELE, max_tokens: d.jetonsMax,
        thinking: { type: "adaptive" },
        output_config: { effort: d.leger ? "low" : o.effort ?? "medium", format: { type: "json_schema", schema: d.schema as unknown as Record<string, unknown> } },
        // La mission est la même pour tous : elle se relit en cache quand les semaines s'écrivent à la suite.
        system: [{ type: "text", text: d.systeme, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: d.message }],
      }, { signal });
      const cout = coutDe(r.usage); try { o.mesurer?.({ usage: r.usage, ms: Date.now() - debut, arret: r.stop_reason }); } catch { /* une mesure ratée ne jette pas une réponse payée */ }
      if (r.stop_reason === "refusal" || r.stop_reason === "schema_enforcement_failed") return { ok: false, raison: r.stop_reason === "refusal" ? "Claude a refusé" : "format non tenu", cout };
      const texte = r.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim(), coupee = r.stop_reason === "max_tokens" || r.stop_reason === "model_context_window_exceeded";
      return texte || coupee ? { ok: true, texte, coupee, cout } : { ok: false, raison: "réponse vide", cout };
    } catch (e) { return signal.aborted ? { ok: false, raison: "délai dépassé" } : parti ? echec(e) : { ok: false, raison: "appel mal réglé", cout: 0 }; }
  };
}

function echec(e: unknown): Reponse {
  if (e instanceof Anthropic.APIUserAbortError) return { ok: false, raison: "délai dépassé" };
  const statut = e instanceof Anthropic.APIError ? e.status : undefined;
  // Une demande refusée d'emblée n'est pas facturée ; une coupure ou une panne du serveur peut l'être : coût inconnu, donc compté au pire.
  const gratuit = typeof statut === "number" && statut >= 400 && statut < 500 ? { cout: 0 } : {};
  const credits = e instanceof Anthropic.APIError && (statut === 402 || /credit balance|billing|spend limit|usage limit/i.test(e.message));
  return { ok: false, raison: credits ? "crédits épuisés" : statut === 401 || statut === 403 ? "clé refusée" : statut === 429 ? "trop de demandes" : statut ? `Claude indisponible (${statut})` : e instanceof Anthropic.APIConnectionError ? "réseau coupé" : "réponse illisible", ...gratuit };
}
