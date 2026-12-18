"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  CONTRÔLES DE CONFIDENTIALITÉ — l'onglet de Paramètres, façon Strava (29/11/2026).
//
//  Cyprien, captures de Strava à l'appui : « c'est un paramètre majeur, affiche-le là
//  où les gens le voient, fais quelque chose de très similaire à Strava, voire mieux ».
//  Même structure : « Où tu apparais » (une ligne par réglage, sa valeur à droite, un
//  toucher ouvre le choix expliqué) puis « Contrôles supplémentaires ». En mieux :
//  chaque option dit ce qu'elle fait EN CLAIR, et « Voir mon profil comme un inconnu »
//  montre le résultat au lieu de le décrire.
//
//  Chaque choix s'enregistre tout de suite et REVIENT EN ARRIÈRE si le serveur refuse :
//  un réglage de confidentialité affiché sans être appliqué serait un mensonge.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronRight, Eye, Loader2, X } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { DETAILS_MASQUABLES, normaliserDetails, type DetailMasquable, type VisibiliteActivites } from "@/lib/social/confidentialite";

type Cle = "profil" | "activites" | "recherche" | "ligues" | "details" | "bloques";

const L: Record<string, Record<string, string>> = {
  fr: {
    titre: "Contrôles de confidentialité", sous: "Choisis qui voit quoi. Chaque choix s'applique tout de suite.",
    ouApparais: "Où tu apparais", supplementaires: "Contrôles supplémentaires",
    profil: "Page de profil", activites: "Activités", recherche: "Recherche et suggestions", ligues: "Classements des ligues",
    details: "Détails masqués", bloques: "Comptes bloqués", demandes: "Demandes d'abonnement", apercu: "Voir mon profil comme un inconnu",
    apercuD: "Ton profil exactement tel qu'un inscrit qui ne te suit pas le voit.",
    tous: "Tout le monde", abonnes: "Abonnés", moi: "Moi seul", visible: "Visible", masque: "Masqué", avecNom: "Avec mon nom", anonyme: "Anonyme",
    aucun: "Aucun", nDetails: "{n} masqué(s)", nBloques: "{n}",
    "profil.tous.d": "Compte public : tout inscrit peut te suivre d'un geste et voir ton profil.",
    "profil.abonnes.d": "Compte privé : chaque nouvel abonné t'envoie une demande. Sans ton accord, il ne voit que ton nom et ta photo. Tes abonnés actuels le restent.",
    "activites.intro": "Ceux qui voient tes activités (tout le monde si ton compte est public) voient le titre, la description, la date, la distance, la durée, l'allure, le dénivelé, ta montre et tes photos. La carte et la commune de départ restent réservées à tes abonnés. Jamais ta fréquence cardiaque.",
    "activites.tous.d": "Tous ceux qui peuvent voir ton profil.", "activites.abonnes.d": "Seulement tes abonnés acceptés.", "activites.moi.d": "Personne d'autre que toi.",
    "recherche.visible.d": "On te trouve par ton nom, dans les suggestions et dans les contacts.",
    "recherche.masque.d": "Personne ne te trouve par la recherche, les suggestions, les contacts ni les ligues. Seuls ton lien et ton QR code mènent encore à toi : ton prénom, ta photo et de quoi te suivre, rien d'autre. Tes abonnés actuels ne voient plus ton profil.",
    "ligues.visible.d": "Ton prénom et ta photo apparaissent dans le classement de ta ligue.",
    "ligues.masque.d": "Tu gardes ta place et ton score, mais les autres voient « Coureur », sans photo.",
    "details.intro": "Ces détails sont retirés de tes activités avant qu'elles soient montrées aux autres. Toi, tu vois tout.",
    "d.titre": "Titre de la séance", "d.titre.d": "Souvent le nom de ta ville : les autres voient seulement le sport.",
    "d.duree": "Durée et allure", "d.duree.d": "L'allure se calcule avec la durée : les deux sont masquées ensemble.",
    "d.denivele": "Dénivelé", "d.denivele.d": "Le dénivelé positif de la sortie.",
    "d.carte": "Carte", "d.carte.d": "Le tracé GPS entier : il montre d'où tu pars.", "d.lieu": "Commune de départ", "d.lieu.d": "La ville affichée sous ton nom.",
    "bloques.intro": "Un compte bloqué ne te voit plus, et tu ne le vois plus : profil, recherche, activités. Pour bloquer quelqu'un : « … » sur son profil.",
    "bloques.vide": "Aucun compte bloqué.", debloquer: "Débloquer", fermer: "Fermer", ok: "Enregistré", erreur: "Non enregistré, réessaie.",
    athlete: "Athlète", indispo: "Liste momentanément indisponible.",
  },
  en: {
    titre: "Privacy controls", sous: "Choose who sees what. Every choice applies right away.",
    ouApparais: "Where you appear", supplementaires: "Additional controls",
    profil: "Profile page", activites: "Activities", recherche: "Search and suggestions", ligues: "League rankings",
    details: "Hidden details", bloques: "Blocked accounts", demandes: "Follow requests", apercu: "View my profile as a stranger",
    apercuD: "Your profile exactly as a member who doesn't follow you sees it.",
    tous: "Everyone", abonnes: "Followers", moi: "Only me", visible: "Visible", masque: "Hidden", avecNom: "With my name", anonyme: "Anonymous",
    aucun: "None", nDetails: "{n} hidden", nBloques: "{n}",
    "profil.tous.d": "Public account: any member can follow you in one tap and see your profile.",
    "profil.abonnes.d": "Private account: every new follower sends you a request. Until you accept, they only see your name and photo. Your current followers stay.",
    "activites.intro": "Whoever sees your activities (everyone if your account is public) sees the title, description, date, distance, time, pace, elevation, your watch and your photos. The map and starting town stay for your followers only. Never your heart rate.",
    "activites.tous.d": "Everyone who can see your profile.", "activites.abonnes.d": "Only your accepted followers.", "activites.moi.d": "Nobody but you.",
    "recherche.visible.d": "People find you by name, in suggestions and in contacts.",
    "recherche.masque.d": "Nobody finds you through search, suggestions, contacts or leagues. Only your own link and QR code still lead to you: your first name, your photo and a way to follow you, nothing else. Your current followers no longer see your profile.",
    "ligues.visible.d": "Your first name and photo appear in your league ranking.",
    "ligues.masque.d": "You keep your place and score, but others see “Runner”, without a photo.",
    "details.intro": "These details are removed from your activities before others see them. You still see everything.",
    "d.titre": "Activity title", "d.titre.d": "Often your city's name: others only see the sport.",
    "d.duree": "Time and pace", "d.duree.d": "Pace is worked out from time: both are hidden together.",
    "d.denivele": "Elevation", "d.denivele.d": "The run's elevation gain.",
    "d.carte": "Map", "d.carte.d": "The full GPS track: it shows where you start.", "d.lieu": "Starting town", "d.lieu.d": "The town shown under your name.",
    "bloques.intro": "A blocked account no longer sees you, and you no longer see it: profile, search, activities. To block someone: “…” on their profile.",
    "bloques.vide": "No blocked accounts.", debloquer: "Unblock", fermer: "Close", ok: "Saved", erreur: "Not saved, try again.",
    athlete: "Athlete", indispo: "List unavailable right now.",
  },
  de: {
    titre: "Privatsphäre-Einstellungen", sous: "Wähle, wer was sieht. Jede Wahl gilt sofort.",
    ouApparais: "Wo du erscheinst", supplementaires: "Weitere Einstellungen",
    profil: "Profilseite", activites: "Aktivitäten", recherche: "Suche und Vorschläge", ligues: "Liga-Ranglisten",
    details: "Verborgene Details", bloques: "Blockierte Konten", demandes: "Follower-Anfragen", apercu: "Mein Profil als Fremder ansehen",
    apercuD: "Dein Profil genau so, wie ein Mitglied es sieht, das dir nicht folgt.",
    tous: "Alle", abonnes: "Follower", moi: "Nur ich", visible: "Sichtbar", masque: "Verborgen", avecNom: "Mit meinem Namen", anonyme: "Anonym",
    aucun: "Keine", nDetails: "{n} verborgen", nBloques: "{n}",
    "profil.tous.d": "Öffentliches Konto: Jedes Mitglied kann dir mit einem Tipp folgen und dein Profil sehen.",
    "profil.abonnes.d": "Privates Konto: Jeder neue Follower schickt dir eine Anfrage. Ohne deine Zustimmung sieht er nur Name und Foto. Deine bisherigen Follower bleiben.",
    "activites.intro": "Wer deine Aktivitäten sieht (bei einem öffentlichen Konto alle), sieht Titel, Beschreibung, Datum, Distanz, Zeit, Tempo, Höhenmeter, deine Uhr und deine Fotos. Karte und Startort bleiben deinen Followern vorbehalten. Nie deine Herzfrequenz.",
    "activites.tous.d": "Alle, die dein Profil sehen können.", "activites.abonnes.d": "Nur deine angenommenen Follower.", "activites.moi.d": "Niemand außer dir.",
    "recherche.visible.d": "Man findet dich über den Namen, in Vorschlägen und in Kontakten.",
    "recherche.masque.d": "Niemand findet dich über Suche, Vorschläge, Kontakte oder Ligen. Nur dein eigener Link und QR-Code führen noch zu dir: Vorname, Foto und die Möglichkeit, dir zu folgen, sonst nichts. Deine Follower sehen dein Profil nicht mehr.",
    "ligues.visible.d": "Dein Vorname und Foto erscheinen in deiner Liga-Rangliste.",
    "ligues.masque.d": "Du behältst Platz und Punkte, andere sehen aber „Läufer“, ohne Foto.",
    "details.intro": "Diese Details werden aus deinen Aktivitäten entfernt, bevor andere sie sehen. Du siehst weiterhin alles.",
    "d.titre": "Titel der Einheit", "d.titre.d": "Oft dein Ortsname: andere sehen nur die Sportart.",
    "d.duree": "Zeit und Tempo", "d.duree.d": "Das Tempo ergibt sich aus der Zeit: beide werden zusammen verborgen.",
    "d.denivele": "Höhenmeter", "d.denivele.d": "Der positive Höhenunterschied der Einheit.",
    "d.carte": "Karte", "d.carte.d": "Die ganze GPS-Spur: Sie zeigt, wo du startest.", "d.lieu": "Startort", "d.lieu.d": "Der Ort unter deinem Namen.",
    "bloques.intro": "Ein blockiertes Konto sieht dich nicht mehr und du es auch nicht: Profil, Suche, Aktivitäten. Zum Blockieren: „…“ auf dem Profil.",
    "bloques.vide": "Keine blockierten Konten.", debloquer: "Blockierung aufheben", fermer: "Schließen", ok: "Gespeichert", erreur: "Nicht gespeichert, versuche es erneut.",
    athlete: "Athlet", indispo: "Liste gerade nicht verfügbar.",
  },
  es: {
    titre: "Controles de privacidad", sous: "Elige quién ve qué. Cada elección se aplica al momento.",
    ouApparais: "Dónde apareces", supplementaires: "Controles adicionales",
    profil: "Página de perfil", activites: "Actividades", recherche: "Búsqueda y sugerencias", ligues: "Clasificaciones de ligas",
    details: "Detalles ocultos", bloques: "Cuentas bloqueadas", demandes: "Solicitudes de seguimiento", apercu: "Ver mi perfil como un desconocido",
    apercuD: "Tu perfil exactamente como lo ve un miembro que no te sigue.",
    tous: "Todos", abonnes: "Seguidores", moi: "Solo yo", visible: "Visible", masque: "Oculto", avecNom: "Con mi nombre", anonyme: "Anónimo",
    aucun: "Ninguno", nDetails: "{n} oculto(s)", nBloques: "{n}",
    "profil.tous.d": "Cuenta pública: cualquier miembro puede seguirte con un toque y ver tu perfil.",
    "profil.abonnes.d": "Cuenta privada: cada nuevo seguidor te envía una solicitud. Sin tu permiso, solo ve tu nombre y tu foto. Tus seguidores actuales se mantienen.",
    "activites.intro": "Quien ve tus actividades (todo el mundo si tu cuenta es pública) ve el título, la descripción, la fecha, la distancia, el tiempo, el ritmo, el desnivel, tu reloj y tus fotos. El mapa y el municipio de salida quedan reservados a tus seguidores. Nunca tu frecuencia cardiaca.",
    "activites.tous.d": "Todos los que pueden ver tu perfil.", "activites.abonnes.d": "Solo tus seguidores aceptados.", "activites.moi.d": "Nadie más que tú.",
    "recherche.visible.d": "Te encuentran por tu nombre, en las sugerencias y en los contactos.",
    "recherche.masque.d": "Nadie te encuentra por la búsqueda, las sugerencias, los contactos ni las ligas. Solo tu enlace y tu código QR siguen llevando a ti: tu nombre, tu foto y la opción de seguirte, nada más. Tus seguidores ya no ven tu perfil.",
    "ligues.visible.d": "Tu nombre y tu foto aparecen en la clasificación de tu liga.",
    "ligues.masque.d": "Conservas tu puesto y tu puntuación, pero los demás ven «Corredor», sin foto.",
    "details.intro": "Estos detalles se quitan de tus actividades antes de que los demás las vean. Tú lo sigues viendo todo.",
    "d.titre": "Título de la actividad", "d.titre.d": "A menudo el nombre de tu ciudad: los demás solo ven el deporte.",
    "d.duree": "Tiempo y ritmo", "d.duree.d": "El ritmo se calcula con el tiempo: ambos se ocultan juntos.",
    "d.denivele": "Desnivel", "d.denivele.d": "El desnivel positivo de la salida.",
    "d.carte": "Mapa", "d.carte.d": "La traza GPS completa: muestra desde dónde sales.", "d.lieu": "Municipio de salida", "d.lieu.d": "La ciudad que aparece bajo tu nombre.",
    "bloques.intro": "Una cuenta bloqueada ya no te ve, y tú tampoco la ves: perfil, búsqueda, actividades. Para bloquear: «…» en su perfil.",
    "bloques.vide": "Ninguna cuenta bloqueada.", debloquer: "Desbloquear", fermer: "Cerrar", ok: "Guardado", erreur: "No guardado, inténtalo de nuevo.",
    athlete: "Atleta", indispo: "Lista no disponible ahora mismo.",
  },
  pt: {
    titre: "Controlos de privacidade", sous: "Escolhe quem vê o quê. Cada escolha aplica-se logo.",
    ouApparais: "Onde apareces", supplementaires: "Controlos adicionais",
    profil: "Página de perfil", activites: "Atividades", recherche: "Pesquisa e sugestões", ligues: "Classificações das ligas",
    details: "Detalhes ocultos", bloques: "Contas bloqueadas", demandes: "Pedidos para seguir", apercu: "Ver o meu perfil como um desconhecido",
    apercuD: "O teu perfil exatamente como um membro que não te segue o vê.",
    tous: "Todos", abonnes: "Seguidores", moi: "Só eu", visible: "Visível", masque: "Oculto", avecNom: "Com o meu nome", anonyme: "Anónimo",
    aucun: "Nenhum", nDetails: "{n} oculto(s)", nBloques: "{n}",
    "profil.tous.d": "Conta pública: qualquer membro pode seguir-te com um toque e ver o teu perfil.",
    "profil.abonnes.d": "Conta privada: cada novo seguidor envia-te um pedido. Sem o teu acordo, só vê o teu nome e a tua foto. Os teus seguidores atuais mantêm-se.",
    "activites.intro": "Quem vê as tuas atividades (toda a gente, se a tua conta for pública) vê o título, a descrição, a data, a distância, o tempo, o ritmo, o desnível, o teu relógio e as tuas fotos. O mapa e a localidade de partida ficam reservados aos teus seguidores. Nunca a tua frequência cardíaca.",
    "activites.tous.d": "Todos os que podem ver o teu perfil.", "activites.abonnes.d": "Só os teus seguidores aceites.", "activites.moi.d": "Ninguém além de ti.",
    "recherche.visible.d": "Encontram-te pelo nome, nas sugestões e nos contactos.",
    "recherche.masque.d": "Ninguém te encontra pela pesquisa, sugestões, contactos ou ligas. Só a tua ligação e o teu código QR continuam a levar a ti: o teu nome, a tua foto e a opção de te seguir, nada mais. Os teus seguidores deixam de ver o teu perfil.",
    "ligues.visible.d": "O teu nome e a tua foto aparecem na classificação da tua liga.",
    "ligues.masque.d": "Manténs o lugar e a pontuação, mas os outros veem «Corredor», sem foto.",
    "details.intro": "Estes detalhes são retirados das tuas atividades antes de os outros as verem. Tu continuas a ver tudo.",
    "d.titre": "Título da atividade", "d.titre.d": "Muitas vezes o nome da tua cidade: os outros só veem o desporto.",
    "d.duree": "Tempo e ritmo", "d.duree.d": "O ritmo calcula-se com o tempo: ambos são ocultados juntos.",
    "d.denivele": "Desnível", "d.denivele.d": "O desnível positivo da saída.",
    "d.carte": "Mapa", "d.carte.d": "O traçado GPS completo: mostra de onde partes.", "d.lieu": "Localidade de partida", "d.lieu.d": "A cidade mostrada sob o teu nome.",
    "bloques.intro": "Uma conta bloqueada deixa de te ver, e tu deixas de a ver: perfil, pesquisa, atividades. Para bloquear: «…» no perfil dela.",
    "bloques.vide": "Nenhuma conta bloqueada.", debloquer: "Desbloquear", fermer: "Fechar", ok: "Guardado", erreur: "Não guardado, tenta novamente.",
    athlete: "Atleta", indispo: "Lista indisponível de momento.",
  },
};
export const CONFIDENTIALITE_I18N = L;

type Bloque = { id: string; full_name?: string | null; avatar_url?: string | null };

/** Enregistre un réglage ; VRAI si le serveur l'a appliqué. */
async function enregistrer(patch: Record<string, unknown>): Promise<boolean> {
  try {
    const r = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    const j = await r.json().catch(() => ({}));
    return r.ok && j.ok === true;
  } catch { return false; }
}

export function ControlesConfidentialite({ userId, prive: priveInitial, settings }: {
  userId: string; prive: boolean; settings: Record<string, unknown>;
}) {
  const { lang } = useT();
  const d = L[lang] ?? L.fr;
  const router = useRouter();
  const b = (k: string, def: boolean) => (typeof settings[k] === "boolean" ? (settings[k] as boolean) : def);
  const [prive, setPrive] = useState(priveInitial);
  const [activites, setActivites] = useState<VisibiliteActivites>(
    settings.activitesVisibles === "abonnes" || settings.activitesVisibles === "moi" ? settings.activitesVisibles : "tous");
  const [recherche, setRecherche] = useState(b("communityVisible", true));
  const [ligues, setLigues] = useState(b("leaguePublic", true));
  const [details, setDetails] = useState<DetailMasquable[]>(normaliserDetails(settings.detailsMasques));
  const [ouvert, setOuvert] = useState<Cle | null>(null);
  const [bloques, setBloques] = useState<Bloque[] | null>(null);
  const [panneBloques, setPanneBloques] = useState(false);

  // Les comptes bloqués : lus à l'ouverture (le compteur de la ligne en dépend).
  useEffect(() => {
    fetch("/api/social/bloquer").then(async (r) => {
      if (!r.ok) { setPanneBloques(true); return; }
      const j = await r.json();
      setBloques(j.bloques ?? []);
    }).catch(() => setPanneBloques(true));
  }, []);

  // ⚠️ UN ENREGISTREMENT À LA FOIS (relecture du 29/11/2026) : les préférences sont une
  // seule ligne relue puis réécrite ; deux choix envoyés en même temps s'écrasaient, et
  // l'un revenait au rechargement. Chaque choix attend que le précédent soit écrit.
  const [file] = useState(() => ({ derniere: Promise.resolve() as Promise<unknown> }));

  /** Applique tout de suite, revient en arrière si le serveur refuse. */
  function choisir<T>(avant: T, apres: T, poser: (v: T) => void, patch: Record<string, unknown>) {
    poser(apres);
    file.derniere = file.derniere.then(async () => {
      if (await enregistrer(patch)) { toast.success(d.ok); router.refresh(); }
      else { poser(avant); toast.error(d.erreur); }
    });
  }

  async function debloquer(id: string) {
    try {
      const r = await fetch("/api/social/bloquer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ athleteId: id, bloquer: false }) });
      if (!r.ok) throw new Error();
      setBloques((l) => l?.filter((x) => x.id !== id) ?? null);
      toast.success(d.ok);
    } catch { toast.error(d.erreur); }
  }

  const valeur: Record<Cle, string> = {
    profil: prive ? d.abonnes : d.tous,
    activites: d[activites],
    recherche: recherche ? d.visible : d.masque,
    ligues: ligues ? d.avecNom : d.anonyme,
    details: details.length ? d.nDetails.replace("{n}", String(details.length)) : d.aucun,
    bloques: panneBloques ? "—" : bloques === null ? "…" : bloques.length ? d.nBloques.replace("{n}", String(bloques.length)) : d.aucun,
  };

  const Ligne = ({ k }: { k: Cle }) => (
    <button type="button" onClick={() => setOuvert(k)}
      className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition hover:bg-zinc-50 sm:px-5">
      <span className="text-[15px] font-medium text-zinc-900">{d[k]}</span>
      <span className="flex items-center gap-1.5 text-sm text-zinc-500">{valeur[k]}<ChevronRight className="h-4 w-4 text-zinc-400" /></span>
    </button>
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-zinc-900">{d.titre}</h2>
        <p className="mt-0.5 text-sm text-zinc-500">{d.sous}</p>
      </div>

      <section>
        <h3 className="mb-2 px-1 text-[13px] font-medium text-zinc-500">{d.ouApparais}</h3>
        <div className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <Ligne k="profil" /><Ligne k="activites" /><Ligne k="recherche" /><Ligne k="ligues" />
        </div>
      </section>

      <section>
        <h3 className="mb-2 px-1 text-[13px] font-medium text-zinc-500">{d.supplementaires}</h3>
        <div className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <Ligne k="details" /><Ligne k="bloques" />
          {prive && (
            <Link href="/dashboard/communaute" className="flex items-center justify-between gap-3 px-4 py-4 transition hover:bg-zinc-50 sm:px-5">
              <span className="text-[15px] font-medium text-zinc-900">{d.demandes}</span>
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            </Link>
          )}
        </div>
      </section>

      {/* Mieux que Strava : on MONTRE le résultat au lieu de le décrire. */}
      <Link href={`/dashboard/athletes/${userId}?apercu=1`}
        className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-4 transition hover:bg-emerald-100 sm:px-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-700"><Eye className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-zinc-900">{d.apercu}</span>
          <span className="block text-xs text-zinc-600">{d.apercuD}</span>
        </span>
        <ChevronRight className="h-4 w-4 text-emerald-700" />
      </Link>

      {ouvert === "profil" && (
        <Feuille titre={d.profil} d={d} onFermer={() => setOuvert(null)}>
          <Options valeur={prive ? "abonnes" : "tous"} options={[["tous", d.tous, d["profil.tous.d"]], ["abonnes", d.abonnes, d["profil.abonnes.d"]]]}
            onChoix={(v) => choisir(prive, v === "abonnes", setPrive, { comptePrive: v === "abonnes" })} />
        </Feuille>
      )}
      {ouvert === "activites" && (
        <Feuille titre={d.activites} intro={d["activites.intro"]} d={d} onFermer={() => setOuvert(null)}>
          <Options valeur={activites} options={(["tous", "abonnes", "moi"] as const).map((v) => [v, d[v], d[`activites.${v}.d`]])}
            onChoix={(v) => choisir(activites, v as VisibiliteActivites, setActivites, { activitesVisibles: v })} />
        </Feuille>
      )}
      {ouvert === "recherche" && (
        <Feuille titre={d.recherche} d={d} onFermer={() => setOuvert(null)}>
          <Options valeur={recherche ? "visible" : "masque"} options={[["visible", d.visible, d["recherche.visible.d"]], ["masque", d.masque, d["recherche.masque.d"]]]}
            onChoix={(v) => choisir(recherche, v === "visible", setRecherche, { communityVisible: v === "visible" })} />
        </Feuille>
      )}
      {ouvert === "ligues" && (
        <Feuille titre={d.ligues} d={d} onFermer={() => setOuvert(null)}>
          <Options valeur={ligues ? "visible" : "masque"} options={[["visible", d.avecNom, d["ligues.visible.d"]], ["masque", d.anonyme, d["ligues.masque.d"]]]}
            onChoix={(v) => choisir(ligues, v === "visible", setLigues, { leaguePublic: v === "visible" })} />
        </Feuille>
      )}
      {ouvert === "details" && (
        <Feuille titre={d.details} intro={d["details.intro"]} d={d} onFermer={() => setOuvert(null)}>
          <div className="space-y-2">
            {DETAILS_MASQUABLES.map((k) => {
              const on = details.includes(k);
              const apres = on ? details.filter((x) => x !== k) : [...details, k];
              return (
                <button key={k} type="button" role="switch" aria-checked={on} onClick={() => choisir(details, apres, setDetails, { detailsMasques: apres })}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-zinc-200 p-4 text-left transition hover:bg-zinc-50">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-zinc-900">{d[`d.${k}`]}</span>
                    <span className="mt-0.5 block text-xs text-zinc-500">{d[`d.${k}.d`]}</span>
                  </span>
                  <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-emerald-500" : "bg-zinc-300"}`}>
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} />
                  </span>
                </button>
              );
            })}
          </div>
        </Feuille>
      )}
      {ouvert === "bloques" && (
        <Feuille titre={d.bloques} intro={d["bloques.intro"]} d={d} onFermer={() => setOuvert(null)}>
          {panneBloques ? <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">{d.indispo}</p>
            : bloques === null ? <Loader2 className="mx-auto h-5 w-5 animate-spin text-zinc-400" />
            : bloques.length === 0 ? <p className="rounded-2xl bg-zinc-50 p-4 text-center text-sm text-zinc-500">{d["bloques.vide"]}</p>
            : (
              <ul className="space-y-2">
                {bloques.map((x) => (
                  <li key={x.id} className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 p-3">
                    <span className="truncate text-sm font-semibold text-zinc-900">{x.full_name || d.athlete}</span>
                    <button type="button" onClick={() => debloquer(x.id)} className="shrink-0 rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50">{d.debloquer}</button>
                  </li>
                ))}
              </ul>
            )}
        </Feuille>
      )}
    </div>
  );
}

/** Une feuille de choix : en bas sur téléphone, centrée sur ordinateur. */
function Feuille({ titre, intro, d, onFermer, children }: { titre: string; intro?: string; d: Record<string, string>; onFermer: () => void; children: ReactNode }) {
  useEffect(() => {
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") onFermer(); };
    document.addEventListener("keydown", echap);
    return () => document.removeEventListener("keydown", echap);
  }, [onFermer]);
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" aria-label={d.fermer} onClick={onFermer} className="absolute inset-0 bg-black/40" />
      <div role="dialog" aria-modal="true" aria-label={titre}
        className="relative max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 shadow-2xl sm:rounded-3xl sm:pb-5">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h3 className="text-lg font-semibold text-zinc-900">{titre}</h3>
          <button type="button" onClick={onFermer} aria-label={d.fermer} className="rounded-full p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"><X className="h-5 w-5" /></button>
        </div>
        {intro && <p className="mb-4 text-sm leading-relaxed text-zinc-500">{intro}</p>}
        {children}
      </div>
    </div>
  );
}

/** Un choix unique : chaque option dit ce qu'elle fait, en clair. */
function Options({ valeur, options, onChoix }: { valeur: string; options: [string, string, string][]; onChoix: (v: string) => void }) {
  return (
    <div role="radiogroup" className="space-y-2">
      {options.map(([v, titre, desc]) => {
        const on = v === valeur;
        return (
          <button key={v} type="button" role="radio" aria-checked={on} onClick={() => { if (!on) onChoix(v); }}
            className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition ${on ? "border-emerald-500 bg-emerald-50" : "border-zinc-200 hover:bg-zinc-50"}`}>
            <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300"}`}>
              {on && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-zinc-900">{titre}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-zinc-500">{desc}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
