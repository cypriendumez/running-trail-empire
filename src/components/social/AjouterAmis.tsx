"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  AJOUTER DES AMIS — l'annuaire social, façon Strava (Cyprien, 22/09/2026).
//
//  Trois portes, trois onglets : SUGGESTIONS (recherche par nom), CONTACTS (le carnet
//  du téléphone, apparié par adresse), QR CODE (montrer son code, scanner celui d'un
//  ami). Une barre de recherche au-dessus, qui prend la main dès qu'on y tape.
//
//  ⚠️ CE QUE LE NAVIGATEUR NE SAIT PAS FAIRE, ON LE DIT. Le sélecteur de contacts
//  n'existe que sur Chrome Android ; la lecture de QR code en direct (BarcodeDetector)
//  pareil. Sur iPhone — le téléphone de Cyprien — l'onglet Contacts propose d'inviter
//  par message et l'onglet QR code explique qu'on scanne avec l'appareil photo. Un
//  bouton qui ne ferait rien serait pire qu'une phrase honnête.
// ─────────────────────────────────────────────────────────────────────────────
//  ⚠️ REFONTE DU 29/11/2026 (Cyprien : « prends la place sur toute la page, fais
//  quelque chose de similaire à Strava mais en mieux »). Pleine largeur : à gauche
//  l'annuaire en CARTES (chaque carte ouvre le profil de l'athlète), à droite « Ton
//  profil » (abonnés, public/privé, QR code, partage) et les demandes d'abonnement.
//  Le lien et le QR code ouvrent désormais le PROFIL de celui qui les partage.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QrSvg } from "@/components/ui/QrSvg";
import { toast } from "sonner";
import { Search, Users, BookUser, QrCode, Share2, ScanLine, X, Loader2, Lock, Globe, ChevronRight, Check } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { cheminProfil, idDepuisLien, lienAmi } from "@/lib/social/amisLiens";
import type { EtatSuivi } from "@/lib/social/confidentialite";
import { FeuilleInvitation } from "./FeuilleInvitation";
import { BoutonSuivre } from "./BoutonSuivre";
import { PROFIL_I18N, type ProfilDict } from "./profilI18n";

export type Athlete = { id: string; full_name?: string | null; avatar_url?: string | null; league?: string | null; discipline_score?: number | null; following: boolean; etat?: EtatSuivi };

/** Moi, tel que la colonne « Ton profil » l'affiche (chargé côté serveur). */
export type Moi = { id: string; nom: string | null; avatar?: string | null; abonnes?: number | null; abonnements?: number | null; prive?: boolean };

const etatDe = (a: Athlete): EtatSuivi => a.etat ?? (a.following ? "suivi" : "aucun");
const ligue = (l?: string | null) => (l ? l.charAt(0).toUpperCase() + l.slice(1) : null);

const T: Record<string, Record<string, string>> = {
  fr: {
    suggestions: "Suggestions", contacts: "Contacts", qr: "QR code", resultats: "Résultats",
    inviteTitre: "Invite des amis qui ne sont pas sur Pacevo", inviter: "Inviter",
    inviteTexte: "Rejoins-moi sur Pacevo, le coach running qui adapte ton plan chaque jour.",
    inviteSujet: "Rejoins-moi sur Pacevo",
    contactsChoisir: "Choisir dans mes contacts",
    contactsExplique: "Pacevo compare les adresses e-mail des contacts que tu choisis avec les comptes existants. Aucune adresse n'est conservée.",
    contactsIndispo: "Ton navigateur ne donne pas accès aux contacts du téléphone (c'est le cas sur iPhone). Invite tes amis par message : une fois inscrits, tu les retrouves dans Suggestions.",
    contactsBilan: "{n} contacts choisis · {m} déjà sur Pacevo", contactsAucun: "Aucun de ces contacts n'a encore de compte Pacevo.",
    contactsEchec: "Lecture des contacts impossible",
    contactsDebit: "Trop de recherches de contacts d'affilée : réessaie dans une heure.",
    qrExplique: "Fais scanner ce code par un ami avec l'appareil photo de son téléphone : il arrive directement sur ton invitation.",
    qrPartager: "Partager mon lien", qrScanner: "Scanner un code",
    qrScanIndispo: "Pour scanner le code d'un ami, ouvre l'appareil photo de ton téléphone et vise son code.",
    qrCamEchec: "Caméra inaccessible", qrPasPacevo: "Ce code n'est pas un code Pacevo", fermer: "Fermer",
    suivreCarte: "Suivre {nom} ?", introuvable: "Athlète introuvable", indispo: "Liste momentanément indisponible, réessaie dans un instant.",
  },
  en: {
    suggestions: "Suggestions", contacts: "Contacts", qr: "QR code", resultats: "Results",
    inviteTitre: "Invite friends who aren't on Pacevo yet", inviter: "Invite",
    inviteTexte: "Join me on Pacevo, the running coach that adapts your plan every day.",
    inviteSujet: "Join me on Pacevo",
    contactsChoisir: "Pick from my contacts",
    contactsExplique: "Pacevo matches the email addresses of the contacts you pick against existing accounts. No address is stored.",
    contactsIndispo: "Your browser doesn't give access to the phone's contacts (that's the case on iPhone). Invite your friends by message: once signed up, you'll find them under Suggestions.",
    contactsBilan: "{n} contacts picked · {m} already on Pacevo", contactsAucun: "None of these contacts has a Pacevo account yet.",
    contactsEchec: "Couldn't read contacts",
    contactsDebit: "Too many contact searches in a row: try again in an hour.",
    qrExplique: "Have a friend scan this code with their phone camera: they land straight on your invitation.",
    qrPartager: "Share my link", qrScanner: "Scan a code",
    qrScanIndispo: "To scan a friend's code, open your phone camera and point it at their code.",
    qrCamEchec: "Camera unavailable", qrPasPacevo: "This isn't a Pacevo code", fermer: "Close",
    suivreCarte: "Follow {nom}?", introuvable: "Athlete not found", indispo: "List unavailable right now, try again in a moment.",
  },
  de: {
    suggestions: "Vorschläge", contacts: "Kontakte", qr: "QR-Code", resultats: "Ergebnisse",
    inviteTitre: "Lade Freunde ein, die noch nicht bei Pacevo sind", inviter: "Einladen",
    inviteTexte: "Komm zu mir auf Pacevo, den Lauf-Coach, der deinen Plan jeden Tag anpasst.",
    inviteSujet: "Komm zu mir auf Pacevo",
    contactsChoisir: "Aus meinen Kontakten wählen",
    contactsExplique: "Pacevo gleicht die E-Mail-Adressen der gewählten Kontakte mit bestehenden Konten ab. Keine Adresse wird gespeichert.",
    contactsIndispo: "Dein Browser gibt keinen Zugriff auf die Kontakte des Telefons (so ist es auf dem iPhone). Lade deine Freunde per Nachricht ein: nach der Anmeldung findest du sie unter Vorschläge.",
    contactsBilan: "{n} Kontakte gewählt · {m} bereits bei Pacevo", contactsAucun: "Keiner dieser Kontakte hat bisher ein Pacevo-Konto.",
    contactsEchec: "Kontakte konnten nicht gelesen werden",
    contactsDebit: "Zu viele Kontaktsuchen hintereinander: versuche es in einer Stunde erneut.",
    qrExplique: "Lass einen Freund diesen Code mit der Kamera seines Telefons scannen: er landet direkt auf deiner Einladung.",
    qrPartager: "Meinen Link teilen", qrScanner: "Code scannen",
    qrScanIndispo: "Um den Code eines Freundes zu scannen, öffne die Kamera deines Telefons und richte sie auf seinen Code.",
    qrCamEchec: "Kamera nicht verfügbar", qrPasPacevo: "Das ist kein Pacevo-Code", fermer: "Schließen",
    suivreCarte: "{nom} folgen?", introuvable: "Athlet nicht gefunden", indispo: "Liste gerade nicht verfügbar, versuche es gleich noch einmal.",
  },
  es: {
    suggestions: "Sugerencias", contacts: "Contactos", qr: "Código QR", resultats: "Resultados",
    inviteTitre: "Invita a amigos que aún no están en Pacevo", inviter: "Invitar",
    inviteTexte: "Únete a mí en Pacevo, el coach de running que adapta tu plan cada día.",
    inviteSujet: "Únete a mí en Pacevo",
    contactsChoisir: "Elegir entre mis contactos",
    contactsExplique: "Pacevo compara las direcciones de correo de los contactos que eliges con las cuentas existentes. No se guarda ninguna dirección.",
    contactsIndispo: "Tu navegador no da acceso a los contactos del teléfono (es el caso en iPhone). Invita a tus amigos por mensaje: una vez registrados, los encontrarás en Sugerencias.",
    contactsBilan: "{n} contactos elegidos · {m} ya en Pacevo", contactsAucun: "Ninguno de estos contactos tiene todavía cuenta en Pacevo.",
    contactsEchec: "No se pudieron leer los contactos",
    contactsDebit: "Demasiadas búsquedas de contactos seguidas: inténtalo de nuevo dentro de una hora.",
    qrExplique: "Haz que un amigo escanee este código con la cámara de su teléfono: llegará directamente a tu invitación.",
    qrPartager: "Compartir mi enlace", qrScanner: "Escanear un código",
    qrScanIndispo: "Para escanear el código de un amigo, abre la cámara de tu teléfono y apunta a su código.",
    qrCamEchec: "Cámara no disponible", qrPasPacevo: "Este no es un código Pacevo", fermer: "Cerrar",
    suivreCarte: "¿Seguir a {nom}?", introuvable: "Atleta no encontrado", indispo: "Lista no disponible ahora mismo, inténtalo de nuevo en un momento.",
  },
  pt: {
    suggestions: "Sugestões", contacts: "Contactos", qr: "Código QR", resultats: "Resultados",
    inviteTitre: "Convida amigos que ainda não estão na Pacevo", inviter: "Convidar",
    inviteTexte: "Junta-te a mim na Pacevo, o coach de corrida que adapta o teu plano todos os dias.",
    inviteSujet: "Junta-te a mim na Pacevo",
    contactsChoisir: "Escolher nos meus contactos",
    contactsExplique: "A Pacevo compara os e-mails dos contactos que escolhes com as contas existentes. Nenhum endereço é guardado.",
    contactsIndispo: "O teu navegador não dá acesso aos contactos do telemóvel (é o caso no iPhone). Convida os teus amigos por mensagem: depois de inscritos, encontra-los em Sugestões.",
    contactsBilan: "{n} contactos escolhidos · {m} já na Pacevo", contactsAucun: "Nenhum destes contactos tem ainda conta na Pacevo.",
    contactsEchec: "Não foi possível ler os contactos",
    contactsDebit: "Demasiadas pesquisas de contactos seguidas: tenta novamente daqui a uma hora.",
    qrExplique: "Pede a um amigo para ler este código com a câmara do telemóvel: chega diretamente ao teu convite.",
    qrPartager: "Partilhar a minha ligação", qrScanner: "Ler um código",
    qrScanIndispo: "Para ler o código de um amigo, abre a câmara do telemóvel e aponta para o código dele.",
    qrCamEchec: "Câmara indisponível", qrPasPacevo: "Este não é um código Pacevo", fermer: "Fechar",
    suivreCarte: "Seguir {nom}?", introuvable: "Atleta não encontrado", indispo: "Lista indisponível de momento, tenta novamente daqui a pouco.",
  },
};

const initials = (name?: string | null) =>
  (name ?? "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

function Avatar({ a, size = 40 }: { a: { full_name?: string | null; avatar_url?: string | null }; size?: number }) {
  const s = { width: size, height: size };
  if (a.avatar_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={a.avatar_url} alt="" style={s} className="shrink-0 rounded-full object-cover" />;
  }
  return (
    <div style={s} className="flex shrink-0 items-center justify-center rounded-full bg-emerald-700 text-xs font-semibold text-white">
      {initials(a.full_name)}
    </div>
  );
}

// Le navigateur : sélecteur de contacts et lecteur de codes-barres n'ont pas de types DOM.
type ContactChoisi = { email?: string[]; name?: string[] };
type NavigateurContacts = Navigator & { contacts?: { select: (props: string[], opts?: { multiple?: boolean }) => Promise<ContactChoisi[]> } };
type Detecteur = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type FenetreDetecteur = Window & { BarcodeDetector?: new (opts?: { formats?: string[] }) => Detecteur };

const peutChoisirContacts = () => typeof navigator !== "undefined" && !!(navigator as NavigateurContacts).contacts?.select;
const peutScanner = () => typeof window !== "undefined" && !!(window as FenetreDetecteur).BarcodeDetector && !!navigator.mediaDevices?.getUserMedia;

export function AjouterAmis({ moi }: { moi: Moi }) {
  const { t, lang } = useT();
  const d = T[lang] ?? T.fr;
  const p = PROFIL_I18N[lang] ?? PROFIL_I18N.fr;
  const dd = (k: string, x?: Record<string, string | number>) => Object.entries(x ?? {}).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), d[k] ?? k);
  const router = useRouter();
  const [onglet, setOnglet] = useState<"suggestions" | "contacts" | "qr">("suggestions");
  const [q, setQ] = useState("");
  const [athletes, setAthletes] = useState<Athlete[] | null>(null);
  // ⚠️ Une panne n'est PAS « personne à suggérer » : elle a son propre écran, avec « Réessayer ».
  const [panne, setPanne] = useState(false);
  const [feuille, setFeuille] = useState(false);
  const [origine, setOrigine] = useState<string | null>(null);
  useEffect(() => { setOrigine(window.location.origin); }, []);
  // Le lien PERSONNEL (/amis/<id>) : il ouvre le PROFIL de celui qui l'envoie, où l'ami
  // le suit d'un geste (et, sans compte, après son inscription).
  const invitation = { texte: d.inviteTexte, sujet: d.inviteSujet, url: origine ? lienAmi(origine, moi.id) : "" };

  const load = useCallback(async (query: string) => {
    try {
      const r = await fetch(`/api/social/follow?q=${encodeURIComponent(query)}`);
      // ⚠️ Une panne n'est pas « personne à suggérer » (08/11/2026) : on garde la liste
      // affichée et on le dit.
      if (!r.ok) { toast.error(d.indispo); setPanne(true); return; }
      const j = await r.json();
      setPanne(false);
      setAthletes(j.athletes ?? []);
    } catch { toast.error(d.indispo); setPanne(true); }
  }, [d]);

  // Recherche différée : sans ce délai, chaque frappe déclenchait une requête.
  useEffect(() => {
    const id = setTimeout(() => void load(q), q ? 300 : 0);
    return () => clearTimeout(id);
  }, [q, load]);

  // ⚠️ PLUS DE `navigator.share` NU : sur Mac, choisir une application dans la feuille du
  // système levait une erreur, affichée « Partage impossible », et Instagram n'y figurait
  // pas. La feuille à nous propose les applications, puis « Plus » pour celle du système.
  const inviter = () => { if (origine) setFeuille(true); };

  const ONGLETS = [
    { k: "suggestions" as const, l: d.suggestions, I: Users },
    { k: "contacts" as const, l: d.contacts, I: BookUser },
    { k: "qr" as const, l: d.qr, I: QrCode },
  ];

  // La liste : la panne d'abord (jamais un faux vide), puis le chargement, le vide, la grille.
  const liste = (vide: string) => panne && athletes === null ? (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-8 text-center">
      <p className="text-sm text-amber-900">{d.indispo}</p>
      <button type="button" onClick={() => { setPanne(false); void load(q); }} className="mt-3 rounded-full bg-zinc-900 px-4 py-2 text-xs font-semibold text-white">{p.reessayer}</button>
    </div>
  ) : athletes === null ? <Squelette /> : athletes.length === 0
    ? <p className="rounded-2xl border border-dashed border-zinc-200 py-10 text-center text-sm text-zinc-500">{vide}</p>
    : grille(athletes);

  const grille = (liste: Athlete[]) => (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
      {liste.map((a) => <CarteAthlete key={a.id} a={a} p={p} />)}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-20 pt-5 sm:px-6 sm:pt-8 lg:px-8">
      <header className="mb-6 sm:mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">{p.titrePage}</h1>
        <p className="mt-1.5 text-sm text-zinc-500 sm:text-[15px]">{p.sousPage}</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:gap-8">
        <div className="min-w-0">
          {/* Les demandes d'abonnement d'abord sur téléphone : c'est à elles qu'on répond. */}
          <div className="mb-5 lg:hidden"><Demandes p={p} /></div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("club.searchPh")} aria-label={t("club.searchPh")}
              className="h-12 w-full rounded-2xl border border-zinc-200 bg-white pl-12 pr-11 text-[15px] shadow-sm outline-none transition placeholder:text-zinc-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10" />
            {q && (
              <button type="button" onClick={() => setQ("")} aria-label={d.fermer} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {q ? (
            /* La recherche prend la main sur l'onglet, quel qu'il soit. */
            <section className="mt-6">
              <h2 className="mb-3 text-sm font-semibold text-zinc-500">{d.resultats}</h2>
              {liste(t("club.noMatch", { q }))}
            </section>
          ) : (
            <>
              {/* Trois onglets en commande segmentée : lisible au premier coup d'œil. */}
              <div role="tablist" className="mt-5 inline-flex w-full rounded-2xl bg-zinc-100 p-1 sm:w-auto">
                {ONGLETS.map(({ k, l, I }) => (
                  <button key={k} role="tab" type="button" aria-selected={onglet === k} onClick={() => setOnglet(k)}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-[13px] font-semibold transition sm:flex-none ${onglet === k ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`}>
                    <I className="h-4 w-4" />{l}
                  </button>
                ))}
              </div>

              {onglet === "suggestions" && (
                <section className="mt-6">
                  <h2 className="mb-3 text-sm font-semibold text-zinc-500">{p.pourToi}</h2>
                  {liste(t("club.noSuggestion"))}
                </section>
              )}

              {onglet === "contacts" && <Contacts d={d} dd={dd} grille={grille} />}

              {onglet === "qr" && <CodeQr moi={moi} d={d} p={p} onPartager={inviter} onScan={(id) => router.push(cheminProfil(id))} />}
            </>
          )}

          <BandeauInvitation p={p} d={d} onInviter={inviter} />
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <CarteMoi moi={moi} p={p} origine={origine} onPartager={inviter} />
          <div className="hidden lg:block"><Demandes p={p} /></div>
        </aside>
      </div>
      {origine && <FeuilleInvitation ouverte={feuille} onFermer={() => setFeuille(false)} invitation={invitation} />}
    </div>
  );
}

/** Une carte d'athlète : sa photo et son nom ouvrent son profil ; le bouton suit. */
function CarteAthlete({ a, p }: { a: Athlete; p: ProfilDict }) {
  const { t } = useT();
  return (
    <div className="flex flex-col items-center rounded-2xl border border-zinc-200/80 bg-white p-4 text-center shadow-sm transition hover:border-zinc-300 hover:shadow-md sm:p-5">
      <Link href={cheminProfil(a.id)} className="group flex w-full flex-col items-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
        <Avatar a={a} size={64} />
        <span className="mt-3 line-clamp-2 text-[15px] font-semibold leading-tight text-zinc-900 group-hover:underline">{a.full_name || p.athlete}</span>
        {/* La ligue et le score SEULEMENT s'ils existent : un « Ligue —, score 0 » ferait
            passer un compte neuf pour un compte à l'abandon. */}
        <span className="mt-1 min-h-[1rem] text-xs text-zinc-500">
          {[ligue(a.league), (a.discipline_score ?? 0) > 0 ? t("club.discipline", { n: a.discipline_score ?? 0 }) : null].filter(Boolean).join(" · ")}
        </span>
      </Link>
      <div className="mt-3 w-full"><BoutonSuivre id={a.id} etat={etatDe(a)} /></div>
    </div>
  );
}

/** « Ton profil » : qui tu es pour les autres, en un coup d'œil, et de quoi le partager. */
function CarteMoi({ moi, p, origine, onPartager }: { moi: Moi; p: ProfilDict; origine: string | null; onPartager: () => void }) {
  const lien = origine ? lienAmi(origine, moi.id) : null;
  return (
    <section className="overflow-hidden rounded-3xl border border-zinc-200/80 bg-white shadow-sm">
      <div className="h-16 bg-gradient-to-br from-emerald-600 via-emerald-700 to-zinc-900" />
      <div className="-mt-9 px-5 pb-5">
        <div className="rounded-full ring-4 ring-white w-fit"><Avatar a={{ full_name: moi.nom, avatar_url: moi.avatar }} size={64} /></div>
        <p className="mt-2 text-xs font-semibold text-zinc-500">{p.monProfil}</p>
        <p className="truncate text-lg font-bold text-zinc-900">{moi.nom || p.athlete}</p>
        {moi.prive !== undefined && <Link href="/dashboard/settings?onglet=confidentialite" title={p.rendrePrive}
          className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-200">
          {moi.prive ? <Lock className="h-3.5 w-3.5" /> : <Globe className="h-3.5 w-3.5" />}
          {moi.prive ? p.prive : p.public}
          <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
        </Link>}
        <div className="mt-4 grid grid-cols-2 divide-x divide-zinc-100 rounded-2xl bg-zinc-50 py-3 text-center">
          <div><div className="text-lg font-bold tabular-nums text-zinc-900">{moi.abonnes ?? "—"}</div><div className="text-[11px] font-medium text-zinc-500">{p.abonnes}</div></div>
          <div><div className="text-lg font-bold tabular-nums text-zinc-900">{moi.abonnements ?? "—"}</div><div className="text-[11px] font-medium text-zinc-500">{p.abonnements}</div></div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Link href={cheminProfil(moi.id)} className="flex h-10 items-center justify-center rounded-full border border-zinc-200 text-[13px] font-semibold text-zinc-800 hover:bg-zinc-50">{p.voirProfil}</Link>
          <button type="button" onClick={onPartager} disabled={!origine} className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-zinc-900 text-[13px] font-semibold text-white hover:bg-zinc-700 disabled:opacity-60">
            <Share2 className="h-4 w-4" />{p.partager}
          </button>
        </div>
        {/* Le QR code sur ordinateur : on le montre à quelqu'un à côté de soi. Sur
            téléphone, il a son onglet. */}
        <div className="mt-5 hidden border-t border-zinc-100 pt-5 lg:block">
          <p className="text-sm font-semibold text-zinc-900">{p.qrTitre}</p>
          <p className="mt-0.5 text-xs text-zinc-500">{p.qrSous}</p>
          <div className="mx-auto mt-3 w-40">{lien ? <QrSvg texte={lien} /> : <div className="h-40 w-40 animate-pulse rounded-xl bg-zinc-100" />}</div>
        </div>
      </div>
    </section>
  );
}

/** Les demandes d'abonnement (compte privé) : accepter ou refuser d'un geste. */
function Demandes({ p }: { p: ProfilDict }) {
  const [demandes, setDemandes] = useState<Athlete[] | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  // ⚠️ Des demandes illisibles ne sont pas « aucune demande » (relecture du 29/11) : un
  // compte privé croirait n'en avoir aucune et les demandeurs resteraient bloqués.
  const [panne, setPanne] = useState(false);
  const charger = useCallback(async () => {
    setPanne(false);
    try {
      const r = await fetch("/api/social/demandes");
      if (!r.ok) { setPanne(true); return; }
      const j = await r.json();
      setDemandes(j.demandes ?? []);
    } catch { setPanne(true); }
  }, []);
  useEffect(() => { void charger(); }, [charger]);
  if (panne) {
    return (
      <section className="flex items-center justify-between gap-3 rounded-3xl border border-amber-200 bg-amber-50 px-4 py-3">
        <p className="text-sm text-amber-900">{p.demandes} : {p.indispo}</p>
        <button type="button" onClick={() => void charger()} className="shrink-0 rounded-full bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white">{p.reessayer}</button>
      </section>
    );
  }
  // Rien à montrer tant qu'il n'y a pas de demande : un cadre vide encombrerait la page.
  if (!demandes?.length) return null;
  async function repondre(id: string, accepter: boolean) {
    setOccupe(id);
    try {
      const r = await fetch("/api/social/demandes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ followerId: id, accepter }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok && r.status !== 404) throw new Error(j.error || p.erreur);
      setDemandes((l) => l?.filter((x) => x.id !== id) ?? null);
    } catch (e) { toast.error((e as Error).message || p.erreur); }
    setOccupe(null);
  }
  return (
    <section className="rounded-3xl border border-emerald-200 bg-emerald-50/50 p-4">
      <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
        {p.demandes}<span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] text-white">{demandes.length}</span>
      </h2>
      <ul className="mt-3 space-y-2.5">
        {demandes.map((a) => (
          <li key={a.id} className="flex items-center gap-3 rounded-2xl bg-white p-2.5 shadow-sm">
            <Link href={cheminProfil(a.id)} className="flex min-w-0 flex-1 items-center gap-2.5">
              <Avatar a={a} size={40} />
              <span className="truncate text-sm font-semibold text-zinc-900">{a.full_name || p.athlete}</span>
            </Link>
            <button type="button" onClick={() => repondre(a.id, true)} disabled={occupe === a.id} aria-label={p.accepter} title={p.accepter}
              className="flex h-9 items-center gap-1 rounded-full bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
              <Check className="h-3.5 w-3.5" />{p.accepter}
            </button>
            <button type="button" onClick={() => repondre(a.id, false)} disabled={occupe === a.id} aria-label={p.refuser} title={p.refuser}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 text-zinc-500 hover:bg-zinc-50 disabled:opacity-60">
              <X className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** L'invitation des amis qui ne sont pas encore sur Pacevo. */
function BandeauInvitation({ p, d, onInviter }: { p: ProfilDict; d: Record<string, string>; onInviter: () => void }) {
  return (
    <section className="mt-8 flex flex-col items-start gap-4 overflow-hidden rounded-3xl bg-gradient-to-br from-zinc-900 via-zinc-900 to-emerald-900 p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-7">
      <div>
        <h2 className="text-lg font-bold">{p.invitationTitre}</h2>
        <p className="mt-1 max-w-md text-sm text-white/70">{p.invitationSous}</p>
      </div>
      <button type="button" onClick={onInviter} className="flex h-11 w-full flex-shrink-0 items-center justify-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-zinc-900 transition hover:bg-emerald-50 sm:w-auto">
        <Share2 className="h-4 w-4" />{d.inviter}
      </button>
    </section>
  );
}

const Squelette = () => <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-zinc-100" />)}</div>;

/** L'onglet Contacts : le sélecteur du navigateur quand il existe, l'invitation sinon. */
function Contacts({ d, dd, grille }: {
  d: Record<string, string>; dd: (k: string, p?: Record<string, string | number>) => string;
  grille: (liste: Athlete[]) => React.JSX.Element;
}) {
  const [dispo, setDispo] = useState<boolean | null>(null);
  const [chargement, setChargement] = useState(false);
  const [bilan, setBilan] = useState<{ soumis: number; athletes: Athlete[] } | null>(null);
  // Décidé APRÈS le montage : au rendu serveur, `navigator` n'existe pas.
  useEffect(() => { setDispo(peutChoisirContacts()); }, []);

  async function choisir() {
    setChargement(true);
    try {
      const choisis = await (navigator as NavigateurContacts).contacts!.select(["email", "name"], { multiple: true });
      const emails = choisis.flatMap((c) => c.email ?? []);
      const r = await fetch("/api/social/contacts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emails }) });
      const j = await r.json().catch(() => ({}));
      // Trop d'appariements dans l'heure (429) : on dit QUOI faire, pas « lecture impossible ».
      if (r.status === 429) { toast.error(d.contactsDebit); setChargement(false); return; }
      if (!r.ok) throw new Error(j.error);
      setBilan({ soumis: choisis.length, athletes: j.athletes ?? [] });
    } catch (e) {
      if ((e as { name?: string })?.name !== "AbortError") toast.error(d.contactsEchec);
    }
    setChargement(false);
  }

  if (dispo === null) return <Squelette />;
  if (!dispo) {
    return (
      <div className="mt-6">
        <p className="rounded-2xl bg-zinc-50 px-4 py-3 text-sm leading-relaxed text-zinc-600">{d.contactsIndispo}</p>
      </div>
    );
  }
  return (
    <div className="mt-6">
      <button type="button" onClick={choisir} disabled={chargement}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-emerald-600 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60">
        {chargement ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookUser className="h-4 w-4" />}{d.contactsChoisir}
      </button>
      <p className="mt-2 px-1 text-xs leading-relaxed text-zinc-500">{d.contactsExplique}</p>
      {bilan && (
        <div className="mt-4">
          <p className="px-1 pb-1 text-[11px] font-semibold text-zinc-500 first-letter:uppercase">{dd("contactsBilan", { n: bilan.soumis, m: bilan.athletes.length })}</p>
          {bilan.athletes.length === 0
            ? <p className="py-6 text-center text-sm text-zinc-400">{d.contactsAucun}</p>
            : grille(bilan.athletes)}
        </div>
      )}
    </div>
  );
}

/** L'onglet QR code : mon code (à faire scanner) et, quand le navigateur sait lire, un scanner. */
function CodeQr({ moi, d, p, onScan, onPartager }: { moi: Moi; d: Record<string, string>; p: ProfilDict; onScan: (id: string) => void; onPartager: () => void }) {
  const [origine, setOrigine] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  useEffect(() => { setOrigine(window.location.origin); }, []);
  const lien = origine ? lienAmi(origine, moi.id) : null;

  return (
    <div className="mt-6">
      <div className="mx-auto max-w-xs rounded-3xl border border-zinc-200/80 bg-white p-6 text-center shadow-sm">
        {lien ? <QrSvg texte={lien} /> : <div className="mx-auto h-48 w-48 animate-pulse rounded-xl bg-zinc-100" />}
        <p className="mt-3 text-base font-semibold text-zinc-900">{moi.nom || "Pacevo"}</p>
        <p className="mt-1 text-xs leading-relaxed text-zinc-500">{p.qrSous}</p>
      </div>
      <div className="mx-auto mt-4 flex max-w-xs flex-col gap-2">
        <button type="button" onClick={onPartager} className="flex items-center justify-center gap-2 rounded-full bg-emerald-600 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700">
          <Share2 className="h-4 w-4" />{d.qrPartager}
        </button>
        {origine !== null && (peutScanner()
          ? <button type="button" onClick={() => setScan(true)} className="flex items-center justify-center gap-2 rounded-full border border-zinc-200 py-2.5 text-sm font-semibold text-zinc-800 transition hover:border-zinc-300">
              <ScanLine className="h-4 w-4" />{d.qrScanner}
            </button>
          : <p className="px-2 text-center text-xs leading-relaxed text-zinc-500">{d.qrScanIndispo}</p>)}
      </div>
      {scan && origine && <Scanner origine={origine} d={d} onFermer={() => setScan(false)} onTrouve={(id) => { setScan(false); onScan(id); }} />}
    </div>
  );
}

/** Lecture en direct par la caméra — uniquement là où `BarcodeDetector` existe. */
function Scanner({ origine, d, onFermer, onTrouve }: { origine: string; d: Record<string, string>; onFermer: () => void; onTrouve: (id: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let flux: MediaStream | null = null;
    let minuterie: ReturnType<typeof setInterval> | null = null;
    let fini = false;
    const arreter = () => { if (minuterie) clearInterval(minuterie); flux?.getTracks().forEach((t) => t.stop()); };
    (async () => {
      try {
        flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (fini || !video.current) { flux.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = flux;
        await video.current.play();
        const detecteur = new (window as FenetreDetecteur).BarcodeDetector!({ formats: ["qr_code"] });
        let avertit = false;
        minuterie = setInterval(async () => {
          if (!video.current || fini) return;
          try {
            const codes = await detecteur.detect(video.current);
            for (const c of codes) {
              const id = idDepuisLien(c.rawValue, origine);
              if (id) { fini = true; arreter(); onTrouve(id); return; }
              if (!avertit) { avertit = true; toast.info(d.qrPasPacevo); }
            }
          } catch { /* une image non décodable : on réessaie au tour suivant */ }
        }, 300);
      } catch {
        toast.error(d.qrCamEchec);
        onFermer();
      }
    })();
    return () => { fini = true; arreter(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black">
      <video ref={video} className="h-full w-full object-cover" muted playsInline />
      <button type="button" onClick={onFermer} aria-label={d.fermer} className="absolute right-4 top-4 rounded-full bg-white/90 p-2 text-zinc-900" style={{ top: "calc(1rem + env(safe-area-inset-top))" }}>
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}
