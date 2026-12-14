/**
 * LIENS À RETIRER, D'APRÈS LE RAPPORT DE `courses-verifier-sites.ts` (29/11/2026).
 *
 * Deux cas, deux preuves différentes :
 * - un DOMAINE RACHETÉ (casino, paris, domaine à vendre : `pageSquattee`) : la page lue suffit,
 *   et toutes les adresses de ce domaine, dans tous les champs, sont vidées ;
 * - une page MORTE (404 ou 410) : il faut DEUX relevés sur DEUX passages différents (règle de
 *   `lib/races/liens` : un site en maintenance renvoie parfois 404 pendant une heure). Une
 *   adresse n'est retirée que si elle était déjà morte dans le rapport de la semaine passée
 *   (`--precedent`) ET qu'elle l'est encore à la relecture. Sans rapport précédent : rien.
 *   Un 403, un délai ou une erreur ne prouvent rien.
 * Il écrit un rapport au format de `courses-audit-complet.ts`, à appliquer (après relecture)
 * par `courses-corriger.ts`. Jamais d'écriture ici.
 *
 *   npx tsx --env-file=.env.local scripts/courses-liens-a-retirer.ts rapport-sites.json sortie.json [--precedent ancien.json]
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { lirePoliment } from "../src/lib/races/lecturePolie";
import { pageSquattee, CHAMPS_LIENS, type Operation } from "../src/lib/races/auditCatalogue";
import type { Verdict } from "./courses-verifier-sites";

const argv = process.argv.slice(2);
const iPrec = argv.indexOf("--precedent");
const precedent = iPrec >= 0 ? argv[iPrec + 1] : null;
const [entree, sortie] = argv.filter((a, i) => !a.startsWith("--") && argv[i - 1] !== "--precedent");
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const hote = (u: unknown) => { try { return new URL(String(u)).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };

(async () => {
  const verdicts = JSON.parse(readFileSync(entree, "utf8")) as Verdict[];
  const rachetes = new Set(verdicts.filter((v) => typeof v.statut === "number" && v.statut < 400 && pageSquattee(v.titre)).map((v) => hote(v.url)));
  const mortes = new Set<string>();
  const dejaMortes = new Set<string>();
  if (precedent && existsSync(precedent)) {
    for (const v of JSON.parse(readFileSync(precedent, "utf8")) as Verdict[]) if (v.statut === 404 || v.statut === 410) dejaMortes.add(v.url);
  }
  for (const v of verdicts.filter((x) => (x.statut === 404 || x.statut === 410) && dejaMortes.has(x.url))) {
    try {
      const r = await lirePoliment(v.url, { redirect: "follow", signal: AbortSignal.timeout(15_000) });
      if (r && (r.status === 404 || r.status === 410)) mortes.add(v.url);
      await r?.body?.cancel();
    } catch { /* une erreur ne prouve rien */ }
    await new Promise((res) => setTimeout(res, 400));
  }
  const lignes: Record<string, unknown>[] = [];
  const colonnes: string = `id,name,city,${CHAMPS_LIENS.join(",")}`;
  for (let p = 0; ; p++) {
    const { data, error } = await sb.from("races").select(colonnes).order("id").range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(error.message);
    lignes.push(...((data ?? []) as unknown as Record<string, unknown>[])); if (!data || data.length < 1000) break;
  }
  const ops: Operation[] = [];
  for (const l of lignes) {
    const champs: Record<string, unknown> = {}, avant: Record<string, unknown> = {}, pourquoi: string[] = [];
    for (const c of CHAMPS_LIENS) {
      const u = l[c];
      if (typeof u !== "string" || !u) continue;
      if (rachetes.has(hote(u))) { champs[c] = null; avant[c] = u; pourquoi.push(`${c} : domaine ${hote(u)} racheté (jeux d'argent ou à vendre)`); }
      else if (mortes.has(u)) { champs[c] = null; avant[c] = u; pourquoi.push(`${c} : page morte (404/410, deux relevés)`); }
    }
    if (Object.keys(champs).length) ops.push({ id: String(l.id), action: "modifier", code: rachetes.size && pourquoi.some((x) => x.includes("racheté")) ? "lien.domaine_rachete" : "lien.page_morte", champs, avant, raison: `${l.name} (${l.city}) — ${pourquoi.join(" ; ")}` });
  }
  writeFileSync(sortie, JSON.stringify({ operations: ops }, null, 1));
  console.log(JSON.stringify({ domainesRachetes: [...rachetes], mortesCetteSemaine: verdicts.filter((x) => x.statut === 404 || x.statut === 410).length, dejaMortesLaSemainePassee: dejaMortes.size, pagesMortesConfirmees: mortes.size, lignesTouchees: ops.length }, null, 1));
})().catch((e) => { console.error(e?.message ?? e); process.exit(1); });
