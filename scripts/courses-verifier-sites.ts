/**
 * LES LIENS « SITE OFFICIEL » ET « INSCRIPTION » MÈNENT-ILS À LA BONNE COURSE ? (29/11/2026)
 *
 * Cyprien : « sur des courses, ça envoie pas le bon lien ». Ce script ouvre UNE fois chaque
 * adresse d'organisateur du catalogue, par la porte polie (`lirePoliment` : PacevoBot,
 * robots.txt respecté, liste d'opposition), une adresse à la fois par site, et note :
 * le code HTTP, l'adresse d'arrivée, et si la page nomme la course (ses mots identifiants)
 * ou sa ville. Lecture seule : il écrit un RAPPORT, jamais dans la base.
 *
 * Les plateformes d'inscription et de chronométrage ne sont PAS lues : leurs conditions
 * interdisent les robots (inventaire juridique du 29/11/2026) — on ne contrôle que les sites
 * des organisateurs, source primaire de leur propre course.
 *
 *   npx tsx --env-file=.env.local scripts/courses-verifier-sites.ts rapport-sites.json [--max N]
 */
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { lirePoliment } from "../src/lib/races/lecturePolie";
import { motsIdentifiants, cleVille } from "../src/lib/races/auditCatalogue";

/** Plateformes dont les conditions refusent les robots (rapport juridique du 29/11/2026). */
export const PLATEFORMES = /(^|\.)(finishers\.com|jogging-plus\.com|running\.life|klikego\.com|njuko\.(com|net)|protiming\.fr|ats-sport\.com|le-sportif\.com|chronopuces\.fr|yaka-chrono\.com|timepulse\.fr|i-run\.fr|utmb\.world|betrail\.run|kikourou\.net|ahotu\.com|milesrepublic\.com|facebook\.com|instagram\.com|helloasso\.com|google\.[a-z.]+|athle\.fr)$/i;

const argv = process.argv.slice(2);
const [sortie] = argv.filter((a) => !a.startsWith("--"));
const iMax = argv.indexOf("--max");
const MAX = iMax >= 0 ? Number(argv[iMax + 1]) : Infinity;
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

type Course = { id: string; name: string; city: string | null; site_officiel: string | null; inscription_url: string | null; date: string };
export type Verdict = {
  url: string; champ: "site_officiel" | "inscription_url"; statut: number | "refuse_robots" | "erreur" | "plateforme";
  finale?: string; titre?: string; nomTrouve?: boolean; villeTrouvee?: boolean; courses: { id: string; name: string; city: string | null; date: string }[];
};

const sansBalises = (s: string) => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");

(async () => {
  const courses: Course[] = [];
  for (let p = 0; ; p++) {
    const { data, error } = await sb.from("races").select("id,name,city,site_officiel,inscription_url,date").order("id").range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(error.message);
    courses.push(...((data ?? []) as Course[])); if (!data || data.length < 1000) break;
  }
  const parUrl = new Map<string, Verdict>();
  for (const c of courses) for (const champ of ["site_officiel", "inscription_url"] as const) {
    const u = c[champ];
    if (!u || !/^https?:\/\//.test(u)) continue;
    const v = parUrl.get(u) ?? { url: u, champ, statut: "erreur" as const, courses: [] };
    v.courses.push({ id: c.id, name: c.name, city: c.city, date: c.date });
    parUrl.set(u, v);
  }
  const verdicts = [...parUrl.values()].slice(0, MAX);
  const parHote = new Map<string, Verdict[]>();
  for (const v of verdicts) {
    let h = ""; try { h = new URL(v.url).hostname.replace(/^www\./, ""); } catch { continue; }
    if (PLATEFORMES.test(h)) { v.statut = "plateforme"; continue; }
    (parHote.get(h) ?? parHote.set(h, []).get(h)!).push(v);
  }
  const hotes = [...parHote.values()];
  console.log(`${verdicts.length} adresses, ${hotes.length} sites d'organisateurs à lire`);
  let fait = 0;
  async function ouvrier() {
    for (let g; (g = hotes.shift());) {
      for (const v of g) {
        try {
          const r = await lirePoliment(v.url, { redirect: "follow", signal: AbortSignal.timeout(15_000) });
          if (!r) { v.statut = "refuse_robots"; continue; }
          v.statut = r.status; v.finale = r.url;
          if (r.ok && /html/i.test(r.headers.get("content-type") ?? "html")) {
            const html = (await r.text()).slice(0, 400_000);
            v.titre = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
            const texte = cleVille(sansBalises(html) + " " + v.finale + " " + v.url.replace(/[/._-]+/g, " "));
            const ici = (m: string) => texte.includes(m);
            v.nomTrouve = v.courses.some((c) => { const ms = [...motsIdentifiants(c.name, c.city)].filter((m) => m.length >= 4); return ms.length === 0 || ms.some(ici); });
            v.villeTrouvee = v.courses.some((c) => cleVille(c.city).split(" ").filter((m) => m.length >= 4).some(ici));
          } else await r.body?.cancel();
        } catch { v.statut = "erreur"; }
        await new Promise((res) => setTimeout(res, 800));
      }
      if (++fait % 200 === 0) { console.log(`${fait} sites lus`); writeFileSync(sortie, JSON.stringify(verdicts)); }
    }
  }
  await Promise.all(Array.from({ length: 16 }, ouvrier));
  writeFileSync(sortie, JSON.stringify(verdicts, null, 1));
  const compte = verdicts.reduce<Record<string, number>>((m, v) => {
    const k = typeof v.statut === "number" ? (v.statut < 400 ? (v.nomTrouve === false && v.villeTrouvee === false ? "200_sans_la_course" : "200_ok") : String(v.statut)) : v.statut;
    m[k] = (m[k] ?? 0) + 1; return m;
  }, {});
  console.log(JSON.stringify(compte));
})().catch((e) => { console.error(e?.message ?? e); process.exit(1); });
