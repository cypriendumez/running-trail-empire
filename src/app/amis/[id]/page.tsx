import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { accesAthlete, athletesMasques, estMasque, prenomSeul } from "@/lib/social/visibilite";
import { cheminProfil, estUuid, porteInvitation } from "@/lib/social/amisLiens";
import { aConsenti } from "@/lib/auth/consentement";
import { jetonValide } from "@/lib/social/jetonInvitation";
import { getPublicLang } from "@/lib/i18n/serverLang";
import { AMI_I18N, textesInvitation } from "./amiI18n";
import { RetenirIntention } from "./RetenirIntention";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invitation" };

/**
 * LA PAGE DERRIÈRE LE QR CODE D'UN ATHLÈTE — publique, lisible sans compte.
 *
 * Un ami scanne le code avec l'appareil photo de son téléphone et arrive ici.
 *  - Connecté : on l'envoie tout droit sur le PROFIL de l'athlète (29/11/2026, Cyprien :
 *    « on doit arriver sur le profil de la personne qui partage »).
 *  - Sans compte : la page montre QUI invite et propose de se connecter ou de
 *    s'inscrire, en RETENANT l'intention (stockage local, voir `RetenirIntention`)
 *    pour que le suivi se fasse juste après — sinon le lien scanné serait perdu
 *    à la première redirection vers /login.
 *
 * ⚠️ ON NE MONTRE QUE LE PRÉNOM ET L'AVATAR, et rien si l'athlète n'a pas fini son
 * inscription. Un athlète MASQUÉ (Paramètres › Confidentialité › Recherche) n'apparaît
 * que par SON lien, celui qu'il a partagé (`?c=<jeton>`, 16/12/2026 : « le lien doit
 * vraiment mener au coureur qui l'a partagé ») : l'identifiant seul, qui circule ailleurs,
 * ne le dévoile pas.
 */
export default async function AmiPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ c?: string | string[] }> }) {
  const { id } = await params;
  const { c } = await searchParams;
  // `id` est une colonne uuid : filtrer la forme AVANT la requête, sinon PostgREST lève.
  const valide = estUuid(id) ? id.toLowerCase() : null;
  // Le jeton n'est gardé que s'il est CELUI de cet athlète : un faux ne traverse pas.
  const jeton = valide && typeof c === "string" && jetonValide(valide, c) ? c : null;

  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (user && valide) {
    // ⚠️ COMPTE PAS ENCORE PRÊT (16/12/2026) : le tableau de bord renvoie vers /consentement ou
    // /onboarding et le `?c=` s'y perdait. L'intention est retenue ICI, avant tout détour.
    // Profil illisible : on retient aussi (sans risque, le profil revérifie le jeton).
    const { data: moi, error: eMoi } = await sb.from("profiles").select("onboarding_completed").eq("id", user.id).maybeSingle();
    const profilIncomplet = !!eMoi || (moi !== null && (moi as { onboarding_completed?: boolean | null }).onboarding_completed !== true);
    const porte = porteInvitation({ connecte: true, idValide: true, consenti: aConsenti(user.app_metadata), profilIncomplet });
    if (porte === "profil") redirect(cheminProfil(valide, jeton));
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FAFAFA]">
        <Logo size={40} />
        <RetenirIntention id={valide} jeton={jeton} suite={cheminProfil(valide, jeton)} />
      </main>
    );
  }

  let athlete: { full_name: string | null; avatar_url: string | null } | null = null;
  // ⚠️ UNE PANNE N'EST PAS « INVITATION INTROUVABLE » (crash test du 16/12/2026) : la lecture
  // en échec rendait `data: null`, et l'ami lisait que le lien ne mène à personne — il le
  // jetait, alors qu'un rechargement aurait suffi.
  let panne = false;
  if (valide) {
    const admin = createAdminClient();
    const [{ data, error }, masques] = await Promise.all([
      admin.from("profiles").select("full_name, avatar_url, onboarding_completed").eq("id", valide).maybeSingle(),
      athletesMasques(admin, [valide]),
    ]);
    // Les réglages illisibles masquent tout le monde (`*`, jamais exposer) : c'est aussi une
    // panne — sauf par le lien de l'athlète, qui mène à lui masqué ou non.
    if (error || (masques.has("*") && !jeton)) {
      panne = true;
      console.error("[amis] invitation illisible :", error?.code ?? "reglages");
    }
    const p = data as { full_name?: string | null; avatar_url?: string | null; onboarding_completed?: boolean | null } | null;
    const acces = accesAthlete({ soiMeme: false, inscrit: p?.onboarding_completed === true, masque: estMasque(masques, valide), parLien: jeton !== null });
    if (p && acces !== "aucun") {
      athlete = { full_name: prenomSeul(p.full_name), avatar_url: p.avatar_url ?? null };
    }
  }

  const prenom = prenomSeul(athlete?.full_name);
  const initiale = (prenom ?? "?")[0]?.toUpperCase() ?? "?";
  // Page publique : la langue vient du navigateur (cookie, puis Accept-Language).
  const L = AMI_I18N[await getPublicLang()] ?? AMI_I18N.fr;
  const textes = textesInvitation(L, prenom);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-6 py-12 text-center">
      <Logo size={40} />
      {athlete && valide ? (
        <>
          <RetenirIntention id={valide} jeton={jeton} />
          {athlete.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={athlete.avatar_url} alt="" className="mt-8 h-20 w-20 rounded-full object-cover ring-4 ring-white shadow" />
          ) : (
            <div className="mt-8 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-700 text-2xl font-semibold text-white ring-4 ring-white shadow">{initiale}</div>
          )}
          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-zinc-900">{textes.titre}</h1>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-zinc-500">{textes.sous}</p>
          <div className="mt-7 flex w-full max-w-xs flex-col gap-2">
            <Link href={`/login?next=${encodeURIComponent(cheminProfil(valide, jeton))}`} className="rounded-full bg-emerald-600 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700">{L.connexion}</Link>
            <Link href="/signup" className="rounded-full border border-zinc-200 bg-white py-3 text-sm font-semibold text-zinc-800 transition hover:border-zinc-300">{L.inscription}</Link>
          </div>
        </>
      ) : (
        <>
          <h1 className="mt-8 text-2xl font-semibold tracking-tight text-zinc-900">{panne ? L.panne : L.introuvable}</h1>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-zinc-500">{panne ? L.panneSous : L.introuvableSous}</p>
          <Link href="/" className="mt-7 rounded-full bg-zinc-900 px-6 py-3 text-sm font-semibold text-white">{L.decouvrir}</Link>
        </>
      )}
    </main>
  );
}
