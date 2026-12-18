export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { statutCompte } from "@/lib/auth/statutCompte";
import { createAdminClient } from "@/lib/supabase/admin";
import { autoriserPartage, ipDe } from "@/lib/auth/limiteur";
import { controlerCaptcha } from "@/lib/auth/turnstile";

/**
 * « CETTE ADRESSE A-T-ELLE UN COMPTE, ET COMMENT S'OUVRE-T-IL ? »
 *
 * Interrogée par la page de connexion seulement, juste APRÈS un refus de GoTrue (« invalid »), pour
 * dire la VRAIE raison : aucun compte, compte ouvert avec Google, adresse pas encore confirmée, ou
 * mot de passe faux. Voir `lib/auth/statut.ts` pour la décision.
 *
 * ⚠️ C'EST UNE QUESTION « CETTE ADRESSE EST-ELLE INSCRITE ? » (seconde relecture App Store, 17/12/2026).
 * L'inscription ne la pose plus. Ici, la route EXIGE un jeton CAPTCHA (Turnstile) vérifié CÔTÉ SERVEUR
 * par `controlerCaptcha`, comme l'inscription et « mot de passe oublié » : un script ne peut plus
 * parcourir une liste d'adresses sans résoudre un CAPTCHA par adresse. La page de connexion en demande
 * un nouveau après l'échec (le premier est consommé par GoTrue). Limite restante, assumée : tant que
 * `TURNSTILE_SECRET_KEY` n'est pas posée, le contrôle est en sommeil (comme sur les autres routes) et
 * seule la limite par IP protège.
 *
 * Ne rend que `{ compte, methodes }` — jamais un nom, un identifiant ou une date.
 * 30 questions par 10 minutes et par IP, en plus du CAPTCHA.
 */
export async function POST(req: Request) {
  const admin = createAdminClient();
  if (!(await autoriserPartage(admin, `statut:${ipDe(req)}`, 30, 10 * 60_000))) {
    return NextResponse.json({ error: "trop_de_requetes" }, { status: 429 });
  }
  const { email, captcha } = (await req.json().catch(() => ({}))) as { email?: string; captcha?: unknown };
  if ((await controlerCaptcha(captcha, ipDe(req), "/api/auth/statut")) === "refuse") {
    return NextResponse.json({ error: "captcha_refuse" }, { status: 400 });
  }
  const adresse = String(email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(adresse)) {
    return NextResponse.json({ error: "adresse_invalide" }, { status: 400 });
  }
  const statut = await statutCompte(adresse);
  if (!statut) return NextResponse.json({ error: "indisponible" }, { status: 503 });
  return NextResponse.json(statut, { headers: { "Cache-Control": "no-store" } });
}
