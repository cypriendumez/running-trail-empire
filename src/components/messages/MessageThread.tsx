"use client";

/**
 * LA MESSAGERIE, EN MESSAGES PRIVÉS — refaite le 30/09/2026, puis « façon Instagram » le 06/12/2026.
 *
 * Cyprien (30/09) : « ça fait trop formel, boîte mail pro ; fais plutôt en mode Instagram ».
 * Puis (06/12) : « tu penses pas faire mieux ? est-ce que c'est intuitif ? un peu dans le style
 * Instagram ». Ce qui a changé ce jour-là :
 *  · les AMIS en rangée d'avatars en haut (comme les notes d'Instagram), la liste en dessous ne
 *    montre que les conversations qui existent (coach épinglé) — plus de lignes vides ;
 *  · une pastille et un nom en gras sur la conversation qui a du nouveau ;
 *  · les bulles par PAQUETS (même auteur, moins de 5 min) : coins resserrés, avatar une fois ;
 *    l'heure en repère centré quand le fil fait une pause, plus sous chaque bulle ;
 *  · on TOUCHE une bulle pour Copier / Supprimer / Signaler : les corbeilles toujours visibles
 *    encombraient chaque ligne sur téléphone ;
 *  · le message apparaît AUSSITÔT (« Envoi… » puis « Envoyé ») ; un refus (grossièreté, plus
 *    ami) le retire, rend le texte au champ et dit pourquoi, sous le champ ;
 *  · le fil se met à jour TOUT SEUL (toutes les 8 s quand l'onglet est visible) : il fallait
 *    recharger la page pour voir la réponse d'un ami ;
 *  · une conversation avec quelqu'un qui n'est plus un ami le dit, au lieu d'un champ qui échoue.
 *
 * Inchangé : Entrée envoie, Maj+Entrée va à la ligne ; brouillon gardé par conversation ;
 * suppression rattrapable (« Annuler ») ; chaque message au coach part aussi dans sa boîte mail.
 */
import { useState, useRef, useEffect, useMemo, useCallback, Fragment } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Paperclip, Trash2, FileText, X, Mail, Search, GraduationCap, ChevronLeft, Copy, MoreHorizontal } from "lucide-react";
import { timeAgo } from "@/lib/utils/time";
import { useT } from "@/lib/i18n/LanguageProvider";
import { EDITEUR } from "@/lib/brand/editeur";
import { BoutonSignaler } from "@/components/moderation/BoutonSignaler";
import { ACCEPT_FICHIERS } from "@/lib/upload/sniff";
import { COACH, MAX_MESSAGE, fusionner, memePaquet, repereHoraire, type Attachment, type Msg } from "@/lib/messages/conversation";

export type { Attachment, Msg };

const brouillonCle = (conv: string) => `rte:draft:${conv}`;
/** Cadence du rafraîchissement en direct, onglet visible. */
const RAFRAICHIR_MS = 8000;
/** Un message « envoi… » à l'écran : identifiant provisoire, inconnu de la base. */
const estProvisoire = (id: string) => id.startsWith("tmp-");

// ── i18n local (5 langues). ─────────────────────────────────────────────────
const M: Record<string, Record<string, string>> = {
  fr: {
    "titre": "Messages", "searchPh": "Rechercher", "coachYou": "Ton coach", "sla": "Répond sous 24-48 h",
    "amis": "Tes amis", "amisVides": "Aucun ami pour l'instant. Suis un athlète depuis le Club — vous pourrez échanger dès qu'il te suivra en retour.",
    "toi": "Toi", "ami": "Ami", "retour": "Retour", "aujourdhui": "Aujourd'hui", "hier": "Hier",
    "vide.coach": "Une question, un imprévu, une douleur, un objectif ? Écris à ton coach, il te répond ici.",
    "vide.ami": "Écris le premier message à {nom}.",
    "ecrire": "Écris un message…", "envoyer": "Envoyer", "joindre": "Joindre un fichier", "pj": "Pièce jointe",
    "suppr": "Supprimer", "supprime": "Message supprimé", "annuler": "Annuler",
    "mail": "Écrire par e-mail", "mailNote": "Tes messages au coach arrivent aussi directement dans sa boîte mail.",
    "messages": "Messages", "copier": "Copier", "copie": "Message copié", "envoye": "Envoyé", "envoi": "Envoi…",
    "plusAmi": "Vous ne vous suivez plus mutuellement : tu ne peux plus écrire à {nom}. Suivez-vous de nouveau depuis le Club pour reprendre la conversation.",
    "erreurLecture": "Tes messages n'ont pas pu être chargés. Recharge la page dans un instant.",
    "profil": "Voir le profil", "supprFail": "Suppression impossible, le message est revenu", "restFail": "Restauration impossible",
    "actions": "Actions sur le message", "nonLu": "Nouveau",
    "suggestions": "Suggestions",
    "t.upFail": "Envoi du fichier échoué", "t.upErr": "Fichier impossible à envoyer", "t.fail": "Échec", "t.sendErr": "Envoi impossible",
    "tp1.l": "Signaler une douleur", "tp1.b": "Bonjour coach, je ressens une douleur à [zone] depuis [quand]. C'est plutôt [à l'effort / au repos / le matin].",
    "tp2.l": "Décaler une séance", "tp2.b": "Bonjour coach, je ne pourrai pas faire la séance de [jour] ([raison]). Peut-on la décaler à [autre jour] ?",
    "tp3.l": "Ajuster mon plan", "tp3.b": "Bonjour coach, j'aimerais ajuster mon plan : [plus de volume / moins d'intensité / objectif modifié].",
    "tp4.l": "Question nutrition", "tp4.b": "Bonjour coach, une question nutrition : ",
  },
  en: {
    "titre": "Messages", "searchPh": "Search", "coachYou": "Your coach", "sla": "Replies within 24-48 h",
    "amis": "Your friends", "amisVides": "No friends yet. Follow an athlete from the Club — you can talk as soon as they follow you back.",
    "toi": "You", "ami": "Friend", "retour": "Back", "aujourdhui": "Today", "hier": "Yesterday",
    "vide.coach": "A question, a hiccup, an ache, a goal? Write to your coach — the reply lands here.",
    "vide.ami": "Send the first message to {nom}.",
    "ecrire": "Write a message…", "envoyer": "Send", "joindre": "Attach a file", "pj": "Attachment",
    "suppr": "Delete", "supprime": "Message deleted", "annuler": "Undo",
    "mail": "Write by email", "mailNote": "Your messages to the coach also land straight in their inbox.",
    "messages": "Messages", "copier": "Copy", "copie": "Message copied", "envoye": "Sent", "envoi": "Sending…",
    "plusAmi": "You no longer follow each other: you can't write to {nom} anymore. Follow each other again from the Club to pick the conversation back up.",
    "erreurLecture": "Your messages couldn't be loaded. Reload the page in a moment.",
    "profil": "View profile", "supprFail": "Couldn't delete — the message is back", "restFail": "Couldn't restore",
    "actions": "Message actions", "nonLu": "New",
    "suggestions": "Suggestions",
    "t.upFail": "File upload failed", "t.upErr": "Couldn't upload the file", "t.fail": "Failed", "t.sendErr": "Couldn't send",
    "tp1.l": "Report a pain", "tp1.b": "Hi coach, I've been feeling pain in [area] since [when]. It mostly shows up [during effort / at rest / in the morning].",
    "tp2.l": "Reschedule a session", "tp2.b": "Hi coach, I won't be able to do the [day] session ([reason]). Could we move it to [another day]?",
    "tp3.l": "Adjust my plan", "tp3.b": "Hi coach, I'd like to adjust my plan: [more volume / less intensity / new goal].",
    "tp4.l": "Nutrition question", "tp4.b": "Hi coach, a nutrition question: ",
  },
  de: {
    "titre": "Nachrichten", "searchPh": "Suchen", "coachYou": "Dein Coach", "sla": "Antwortet innerhalb von 24-48 h",
    "amis": "Deine Freunde", "amisVides": "Noch keine Freunde. Folge einem Athleten im Club — ihr könnt schreiben, sobald er zurückfolgt.",
    "toi": "Du", "ami": "Freund", "retour": "Zurück", "aujourdhui": "Heute", "hier": "Gestern",
    "vide.coach": "Eine Frage, etwas Unvorhergesehenes, ein Schmerz, ein Ziel? Schreib deinem Coach — die Antwort kommt hier an.",
    "vide.ami": "Schreib {nom} die erste Nachricht.",
    "ecrire": "Nachricht schreiben…", "envoyer": "Senden", "joindre": "Datei anhängen", "pj": "Anhang",
    "suppr": "Löschen", "supprime": "Nachricht gelöscht", "annuler": "Rückgängig",
    "mail": "Per E-Mail schreiben", "mailNote": "Deine Nachrichten an den Coach landen auch direkt in seinem Postfach.",
    "messages": "Nachrichten", "copier": "Kopieren", "copie": "Nachricht kopiert", "envoye": "Gesendet", "envoi": "Wird gesendet…",
    "plusAmi": "Ihr folgt euch nicht mehr gegenseitig: Du kannst {nom} nicht mehr schreiben. Folgt euch im Club wieder, um das Gespräch fortzusetzen.",
    "erreurLecture": "Deine Nachrichten konnten nicht geladen werden. Lade die Seite gleich neu.",
    "profil": "Profil ansehen", "supprFail": "Löschen nicht möglich — die Nachricht ist zurück", "restFail": "Wiederherstellen nicht möglich",
    "actions": "Aktionen zur Nachricht", "nonLu": "Neu",
    "suggestions": "Vorschläge",
    "t.upFail": "Datei-Upload fehlgeschlagen", "t.upErr": "Datei konnte nicht hochgeladen werden", "t.fail": "Fehlgeschlagen", "t.sendErr": "Senden nicht möglich",
    "tp1.l": "Schmerz melden", "tp1.b": "Hallo Coach, ich spüre seit [wann] einen Schmerz an [Stelle]. Er tritt eher [bei Belastung / in Ruhe / morgens] auf.",
    "tp2.l": "Einheit verschieben", "tp2.b": "Hallo Coach, ich kann die Einheit am [Tag] nicht machen ([Grund]). Können wir sie auf [anderen Tag] verschieben?",
    "tp3.l": "Plan anpassen", "tp3.b": "Hallo Coach, ich würde meinen Plan gern anpassen: [mehr Umfang / weniger Intensität / neues Ziel].",
    "tp4.l": "Ernährungsfrage", "tp4.b": "Hallo Coach, eine Frage zur Ernährung: ",
  },
  es: {
    "titre": "Mensajes", "searchPh": "Buscar", "coachYou": "Tu coach", "sla": "Responde en 24-48 h",
    "amis": "Tus amigos", "amisVides": "Aún no tienes amigos. Sigue a un atleta desde el Club — podréis hablar en cuanto te siga de vuelta.",
    "toi": "Tú", "ami": "Amigo", "retour": "Volver", "aujourdhui": "Hoy", "hier": "Ayer",
    "vide.coach": "¿Una pregunta, un imprevisto, un dolor, un objetivo? Escribe a tu coach: la respuesta llega aquí.",
    "vide.ami": "Envía el primer mensaje a {nom}.",
    "ecrire": "Escribe un mensaje…", "envoyer": "Enviar", "joindre": "Adjuntar un archivo", "pj": "Archivo adjunto",
    "suppr": "Eliminar", "supprime": "Mensaje eliminado", "annuler": "Deshacer",
    "mail": "Escribir por e-mail", "mailNote": "Tus mensajes al coach también llegan directamente a su correo.",
    "messages": "Mensajes", "copier": "Copiar", "copie": "Mensaje copiado", "envoye": "Enviado", "envoi": "Enviando…",
    "plusAmi": "Ya no os seguís mutuamente: no puedes escribir a {nom}. Volved a seguiros desde el Club para retomar la conversación.",
    "erreurLecture": "No se pudieron cargar tus mensajes. Recarga la página en un momento.",
    "profil": "Ver perfil", "supprFail": "No se pudo eliminar: el mensaje ha vuelto", "restFail": "No se pudo restaurar",
    "actions": "Acciones del mensaje", "nonLu": "Nuevo",
    "suggestions": "Sugerencias",
    "t.upFail": "Error al subir el archivo", "t.upErr": "No se pudo subir el archivo", "t.fail": "Error", "t.sendErr": "No se pudo enviar",
    "tp1.l": "Avisar de un dolor", "tp1.b": "Hola coach, siento un dolor en [zona] desde [cuándo]. Aparece sobre todo [durante el esfuerzo / en reposo / por la mañana].",
    "tp2.l": "Mover una sesión", "tp2.b": "Hola coach, no podré hacer la sesión del [día] ([motivo]). ¿Podemos pasarla a [otro día]?",
    "tp3.l": "Ajustar mi plan", "tp3.b": "Hola coach, me gustaría ajustar mi plan: [más volumen / menos intensidad / objetivo modificado].",
    "tp4.l": "Pregunta de nutrición", "tp4.b": "Hola coach, una pregunta de nutrición: ",
  },
  pt: {
    "titre": "Mensagens", "searchPh": "Pesquisar", "coachYou": "O teu coach", "sla": "Responde em 24-48 h",
    "amis": "Os teus amigos", "amisVides": "Ainda sem amigos. Segue um atleta no Clube — podem falar assim que ele te seguir de volta.",
    "toi": "Tu", "ami": "Amigo", "retour": "Voltar", "aujourdhui": "Hoje", "hier": "Ontem",
    "vide.coach": "Uma pergunta, um imprevisto, uma dor, um objetivo? Escreve ao teu coach — a resposta chega aqui.",
    "vide.ami": "Envia a primeira mensagem a {nom}.",
    "ecrire": "Escreve uma mensagem…", "envoyer": "Enviar", "joindre": "Anexar um ficheiro", "pj": "Anexo",
    "suppr": "Eliminar", "supprime": "Mensagem eliminada", "annuler": "Anular",
    "mail": "Escrever por e-mail", "mailNote": "As tuas mensagens ao coach também chegam diretamente à caixa de correio dele.",
    "messages": "Mensagens", "copier": "Copiar", "copie": "Mensagem copiada", "envoye": "Enviada", "envoi": "A enviar…",
    "plusAmi": "Já não se seguem mutuamente: não podes escrever a {nom}. Voltem a seguir-se no Clube para retomar a conversa.",
    "erreurLecture": "Não foi possível carregar as tuas mensagens. Recarrega a página daqui a pouco.",
    "profil": "Ver perfil", "supprFail": "Não foi possível eliminar — a mensagem voltou", "restFail": "Não foi possível restaurar",
    "actions": "Ações da mensagem", "nonLu": "Nova",
    "suggestions": "Sugestões",
    "t.upFail": "Falha no envio do ficheiro", "t.upErr": "Não foi possível enviar o ficheiro", "t.fail": "Falhou", "t.sendErr": "Não foi possível enviar",
    "tp1.l": "Comunicar uma dor", "tp1.b": "Olá coach, sinto uma dor em [zona] desde [quando]. Surge sobretudo [no esforço / em repouso / de manhã].",
    "tp2.l": "Adiar uma sessão", "tp2.b": "Olá coach, não vou conseguir fazer a sessão de [dia] ([motivo]). Podemos passá-la para [outro dia]?",
    "tp3.l": "Ajustar o meu plano", "tp3.b": "Olá coach, gostava de ajustar o meu plano: [mais volume / menos intensidade / objetivo alterado].",
    "tp4.l": "Pergunta de nutrição", "tp4.b": "Olá coach, uma pergunta de nutrição: ",
  },
};

/** « 2026-09-30 » d'un horodatage, en heure locale — la clé des séparateurs de jour. */
const jourDe = (ts: string) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

type Ami = { id: string; nom: string; avatar?: string | null };

function Avatar({ coach, nom, src, taille = "md", anneau }: { coach?: boolean; nom?: string; src?: string | null; taille?: "xs" | "sm" | "md" | "lg"; anneau?: boolean }) {
  const t = { xs: "h-7 w-7 text-xs", sm: "h-9 w-9 text-sm", md: "h-14 w-14 text-lg", lg: "h-20 w-20 text-2xl" }[taille];
  const icone = { xs: "h-3.5 w-3.5", sm: "h-4 w-4", md: "h-6 w-6", lg: "h-8 w-8" }[taille];
  const rond = coach
    ? <span className={`flex flex-shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white ${t}`}><GraduationCap className={icone} /></span>
    : src
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={src} alt="" className={`flex-shrink-0 rounded-full bg-zinc-100 object-cover ${t}`} />
      : <span className={`flex flex-shrink-0 items-center justify-center rounded-full bg-zinc-900 font-semibold text-white ${t}`}>{(nom || "?").trim().charAt(0).toUpperCase()}</span>;
  // L'anneau dégradé d'Instagram, ici aux couleurs de Pacevo : il signale du NOUVEAU.
  return anneau
    ? <span className="flex-shrink-0 rounded-full bg-gradient-to-tr from-emerald-400 via-teal-500 to-sky-500 p-[2px]"><span className="block rounded-full bg-white p-[2px]">{rond}</span></span>
    : rond;
}

export function MessageThread({ initial, lectureEnEchec = false }: { initial: Msg[]; lectureEnEchec?: boolean }) {
  const { lang } = useT();
  const d = M[lang] ?? M.fr;
  const tr = (k: string, p?: Record<string, string>) => { let s = d[k] ?? M.fr[k] ?? k; for (const [c, v] of Object.entries(p ?? {})) s = s.split(`{${c}}`).join(v); return s; };
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [query, setQuery] = useState("");
  /** La conversation ouverte : "" = le coach, sinon l'identifiant de l'ami. */
  const [aQui, setAQui] = useState<string>("");
  /** Sur téléphone : la liste OU la conversation, comme Instagram. */
  const [ouverte, setOuverte] = useState(false);
  const [body, setBody] = useState("");
  const [pending, setPending] = useState<Attachment[]>([]);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  /** Pourquoi le dernier envoi a été refusé — affiché SOUS le champ, là où l'on regarde. */
  const [erreur, setErreur] = useState("");
  /** La bulle touchée, dont on montre l'heure et les actions. */
  const [choisi, setChoisi] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const filRef = useRef<HTMLDivElement>(null);
  const saisieRef = useRef<HTMLTextAreaElement>(null);
  /** Suppressions / restaurations pas encore confirmées : le rafraîchissement ne les écrase pas. */
  const enCoursRef = useRef<Set<string>>(new Set());
  const conv = aQui || COACH;

  // ⚠️ LA LISTE VIENT DU SERVEUR, ET LE DROIT D'ÉCRIRE Y EST REVÉRIFIÉ. Ce qu'on
  // affiche ici n'est qu'un confort : la route refuse un destinataire non réciproque,
  // qu'il soit dans cette liste ou non.
  const [amis, setAmis] = useState<Ami[]>([]);
  /** La liste d'amis a-t-elle VRAIMENT été lue ? Sans elle, on ne conclut pas « plus ami ». */
  const [amisLus, setAmisLus] = useState(false);
  useEffect(() => {
    let vivant = true;
    fetch("/api/social/amis")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => { if (vivant) { setAmis(Array.isArray(j.amis) ? j.amis : []); setAmisLus(true); } })
      .catch(() => { /* la messagerie du coach doit marcher même si cette liste échoue */ });
    return () => { vivant = false; };
  }, []);

  // ── En direct : le fil se met à jour tout seul, onglet visible. ──────────────
  const rafraichir = useCallback(async () => {
    try {
      const r = await fetch("/api/messages", { cache: "no-store" });
      if (!r.ok) return; // une panne garde l'écran tel quel, on réessaie au prochain tour
      const j = await r.json() as { msgs?: Msg[] };
      if (Array.isArray(j.msgs)) setMsgs((ecran) => fusionner(ecran, j.msgs!, enCoursRef.current));
    } catch { /* hors ligne : prochain tour */ }
  }, []);
  useEffect(() => {
    const tour = () => { if (document.visibilityState === "visible") void rafraichir(); };
    const i = setInterval(tour, RAFRAICHIR_MS);
    document.addEventListener("visibilitychange", tour);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", tour); };
  }, [rafraichir]);

  // « il y a 3 min » se rafraîchit chaque minute.
  useEffect(() => { const i = setInterval(() => setTick((t) => t + 1), 60000); return () => clearInterval(i); }, []);
  // Le brouillon est gardé PAR conversation, et revient quand on la rouvre.
  useEffect(() => {
    try { setBody(localStorage.getItem(brouillonCle(conv)) ?? ""); } catch { setBody(""); }
    setPending([]); setErreur(""); setChoisi(null);
  }, [conv]);
  useEffect(() => {
    try { if (body.trim()) localStorage.setItem(brouillonCle(conv), body); else localStorage.removeItem(brouillonCle(conv)); } catch { /* navigation privée */ }
  }, [body, conv]);

  const visibles = msgs.filter((m) => !m.deleted);
  const amiDe = (id: string) => amis.find((a) => a.id === id);
  const nomDe = (id: string) => amiDe(id)?.nom ?? visibles.find((m) => m.avec === id && m.avecNom)?.avecNom ?? d["ami"];

  // Les conversations qui EXISTENT : le coach toujours (épinglé), puis celles qui ont au moins
  // un message, la plus récente d'abord. Les amis sans message sont dans la rangée du haut.
  const conversations = useMemo(() => {
    const q = query.trim().toLowerCase();
    const ids = new Set<string>([COACH, ...visibles.map((m) => m.avec ?? COACH)]);
    return [...ids].map((id) => {
      const fil = visibles.filter((m) => (m.avec ?? COACH) === id);
      return { id, nom: id === COACH ? d["coachYou"] : nomDe(id), dernier: fil.at(-1) ?? null, nonLu: fil.some((m) => m.nonLu) };
    })
      .filter((c) => !q || c.nom.toLowerCase().includes(q) || visibles.some((m) => (m.avec ?? COACH) === c.id && m.body.toLowerCase().includes(q)))
      .sort((a, b) => Number(b.id === COACH) - Number(a.id === COACH) || (b.dernier?.ts ?? "").localeCompare(a.dernier?.ts ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs, amis, query, lang]);
  const amisFiltres = amis.filter((a) => !query.trim() || a.nom.toLowerCase().includes(query.trim().toLowerCase()));
  const nonLuDe = (id: string) => visibles.some((m) => (m.avec ?? COACH) === id && m.nonLu);

  const fil = visibles.filter((m) => (m.avec ?? COACH) === conv).sort((a, b) => a.ts.localeCompare(b.ts));

  // Ouvrir une conversation, c'est la lire : sa pastille s'éteint.
  useEffect(() => {
    if (!fil.some((m) => m.nonLu)) return;
    if (!ouverte && typeof window !== "undefined" && window.innerWidth < 768) return; // sur téléphone, la liste est devant
    setMsgs((ms) => ms.map((m) => ((m.avec ?? COACH) === conv && m.nonLu ? { ...m, nonLu: undefined } : m)));
  }, [conv, ouverte, fil]);

  // Le fil s'ouvre en bas ; un message qui arrive y ramène, sauf si l'on relit plus haut.
  const nbFil = fil.length;
  const dernierEstMoi = fil.at(-1)?.from === "client";
  useEffect(() => { filRef.current?.scrollTo({ top: filRef.current.scrollHeight }); }, [conv, ouverte]);
  useEffect(() => {
    const el = filRef.current; if (!el) return;
    if (dernierEstMoi || el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [nbFil, dernierEstMoi]);

  const ouvrir = (id: string) => { setAQui(id === COACH ? "" : id); setOuverte(true); setQuery(""); setTimeout(() => saisieRef.current?.focus(), 50); };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    setUploading(true);
    try {
      const fd = new FormData(); fd.append("file", f);
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (j.ok) setPending((p) => [...p, { url: j.url, name: j.name, type: j.type }]);
      else toast.error(j.error || d["t.upFail"]);
    } catch { toast.error(d["t.upErr"]); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const doSend = async () => {
    if ((!body.trim() && pending.length === 0) || sending) return;
    setSending(true); setErreur("");
    const texte = body, pieces = pending, ici = conv, dest = aQui;
    // Le message apparaît AUSSITÔT (« Envoi… ») ; le champ se vide comme dans toute messagerie.
    const tmp = `tmp-${Date.now()}`;
    setMsgs((m) => [...m, { id: tmp, from: "client", subject: "", body: texte, ts: new Date().toISOString(), attachments: pieces, deleted: false, avec: ici, avecNom: dest ? amis.find((a) => a.id === aQui)?.nom : undefined }]);
    setBody(""); setPending([]);
    if (saisieRef.current) saisieRef.current.style.height = "auto";
    const echec = (raison: string) => {
      // Refusé : la bulle disparaît, le texte revient dans le champ, et on dit POURQUOI.
      setMsgs((m) => m.filter((x) => x.id !== tmp));
      setBody(texte); setPending(pieces); setErreur(raison);
    };
    try {
      // Pas d'objet à remplir : la route le déduit du texte pour l'e-mail du coach.
      const r = await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subject: "", body: texte, attachments: pieces, to: aQui || undefined }) });
      const j = await r.json().catch(() => ({})) as { ok?: boolean; id?: string; error?: string };
      if (r.ok && j.ok && j.id) {
        setMsgs((m) => m.map((x) => (x.id === tmp ? { ...x, id: j.id! } : x)));
        try { localStorage.removeItem(brouillonCle(ici)); } catch { /* */ }
      } else if (r.ok && j.ok) {
        // Parti, mais sans identifiant : le prochain rafraîchissement le remplacera.
        void rafraichir();
      } else echec(j.error || d["t.fail"]);
    } catch { echec(d["t.sendErr"]); }
    finally { setSending(false); }
  };

  // ⚠️ SUPPRIMER ET RESTAURER LISENT LA RÉPONSE (06/12/2026). Un échec laissait le message
  // effacé à l'écran ; il revenait au rechargement, sans un mot.
  const restore = async (id: string) => {
    enCoursRef.current.add(id);
    setMsgs((m) => m.map((x) => x.id === id ? { ...x, deleted: false } : x));
    let ok = false;
    try { ok = (await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore", id }) })).ok; } catch { /* */ }
    if (!ok) { setMsgs((m) => m.map((x) => x.id === id ? { ...x, deleted: true } : x)); toast.error(d["restFail"]); }
    enCoursRef.current.delete(id);
  };
  const softDelete = async (id: string) => {
    if (estProvisoire(id)) return;
    setChoisi(null);
    enCoursRef.current.add(id);
    setMsgs((m) => m.map((x) => x.id === id ? { ...x, deleted: true } : x));
    toast(d["supprime"], { action: { label: d["annuler"], onClick: () => { void restore(id); } } });
    let ok = false;
    try { ok = (await fetch(`/api/messages?id=${encodeURIComponent(id)}`, { method: "DELETE" })).ok; } catch { /* */ }
    if (!ok) { setMsgs((m) => m.map((x) => x.id === id ? { ...x, deleted: false } : x)); toast.error(d["supprFail"]); }
    enCoursRef.current.delete(id);
  };
  const copier = async (texte: string) => {
    setChoisi(null);
    try { await navigator.clipboard.writeText(texte); toast(d["copie"]); } catch { /* presse-papiers refusé */ }
  };

  const heure = (ts: string) => new Date(ts).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });
  const repere = (ts: string) => {
    const j = jourDe(ts), auj = jourDe(new Date().toISOString());
    const hier = jourDe(new Date(Date.now() - 864e5).toISOString());
    const jour = j === auj ? d["aujourdhui"] : j === hier ? d["hier"] : new Date(ts).toLocaleDateString(lang, { weekday: "short", day: "numeric", month: "short" });
    return `${jour} ${heure(ts)}`;
  };
  const nomConv = aQui ? (amis.find((a) => a.id === aQui)?.nom ?? nomDe(aQui)) : d["coachYou"];
  const avatarConv = aQui ? amiDe(aQui)?.avatar : null;
  /** Une conversation avec quelqu'un qui n'est plus un ami : on le dit, au lieu d'un champ qui échoue. */
  const plusAmi = !!aQui && amisLus && !amiDe(aQui);
  const TEMPLATES = [1, 2, 3, 4].map((n) => ({ label: d[`tp${n}.l`], body: d[`tp${n}.b`] }));
  const mailto = `mailto:${EDITEUR.email}?subject=${encodeURIComponent("Pacevo — ")}`;
  const peutEnvoyer = !!body.trim() || pending.length > 0;
  const iDernierMoi = fil.map((m) => m.from).lastIndexOf("client");

  return (
    <div className="flex h-full min-h-[480px] overflow-hidden bg-white md:rounded-2xl md:border md:border-zinc-200"
      onKeyDown={(e) => { if (e.key === "Escape") setChoisi(null); }}>
      {/* ░░ Conversations ░░ */}
      <aside className={`${ouverte ? "hidden" : "flex"} w-full flex-shrink-0 flex-col border-zinc-100 md:flex md:w-96 md:border-r`}>
        <div className="px-4 pb-2 pt-4">
          <h1 className="mb-3 text-xl font-bold tracking-tight text-zinc-900">{d["titre"]}</h1>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={d["searchPh"]} aria-label={d["searchPh"]}
              className="h-10 w-full rounded-xl bg-zinc-100 pl-9 pr-3 text-[15px] text-zinc-800 outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-emerald-500/30" />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto pb-3">
          {lectureEnEchec && (
            <p role="alert" className="mx-4 mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-800">{d["erreurLecture"]}</p>
          )}

          {/* Les amis, en rangée d'avatars : un toucher ouvre la conversation. */}
          {amisFiltres.length > 0 && (
            <div className="border-b border-zinc-100 pb-3">
              <div className="px-4 pb-2 pt-2 text-[13px] font-semibold text-zinc-900">{d["amis"]}</div>
              <div className="flex gap-3 overflow-x-auto px-4 [scrollbar-width:none]">
                {amisFiltres.map((a) => (
                  <button key={a.id} type="button" onClick={() => ouvrir(a.id)} className="flex w-[72px] flex-shrink-0 flex-col items-center gap-1 rounded-xl py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
                    <Avatar nom={a.nom} src={a.avatar} anneau={nonLuDe(a.id)} />
                    <span className="w-full truncate text-center text-xs text-zinc-700">{a.nom.split(/\s+/)[0]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="px-4 pb-1 pt-3 text-[13px] font-semibold text-zinc-900">{d["messages"]}</div>
          <div className="px-2">
            {conversations.map((c) => {
              const active = conv === c.id;
              const moiDernier = c.dernier?.from === "client";
              const apercu = c.dernier
                ? `${moiDernier ? `${d["toi"]} : ` : ""}${c.dernier.body || d["pj"]}`
                : c.id === COACH ? d["sla"] : "";
              return (
                <button key={c.id} type="button" onClick={() => ouvrir(c.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left transition-colors ${active ? "md:bg-zinc-100" : ""} hover:bg-zinc-50 active:bg-zinc-100`}>
                  <Avatar coach={c.id === COACH} nom={c.nom} src={c.id === COACH ? null : amiDe(c.id)?.avatar} />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[15px] ${c.nonLu ? "font-bold text-zinc-900" : "font-medium text-zinc-900"}`}>{c.nom}</span>
                    <span className={`flex min-w-0 items-baseline gap-1 text-[13px] ${c.nonLu ? "font-semibold text-zinc-900" : "text-zinc-500"}`}>
                      <span className="truncate">{apercu}</span>
                      {c.dernier && <span className="flex-shrink-0">· {timeAgo(c.dernier.ts, lang)}</span>}
                    </span>
                  </span>
                  {c.nonLu && <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full bg-emerald-500" aria-label={d["nonLu"]} />}
                </button>
              );
            })}
          </div>
          {/* L'explication seulement s'il n'y a AUCUN ami ni conversation d'ami. */}
          {amis.length === 0 && !conversations.some((c) => c.id !== COACH) && !query.trim() && (
            <p className="mx-4 mt-4 rounded-2xl bg-zinc-50 px-3 py-2.5 text-[13px] leading-relaxed text-zinc-600">{d["amisVides"]}</p>
          )}
        </div>
      </aside>

      {/* ░░ La conversation ░░ */}
      <section className={`${ouverte ? "flex" : "hidden"} min-w-0 flex-1 flex-col md:flex`}>
        <header className="flex items-center gap-3 border-b border-zinc-100 px-2 py-2 sm:px-4">
          <button type="button" onClick={() => setOuverte(false)} aria-label={d["retour"]} className="flex h-10 w-10 items-center justify-center rounded-full text-zinc-800 hover:bg-zinc-100 md:hidden">
            <ChevronLeft className="h-6 w-6" />
          </button>
          <Avatar coach={!aQui} nom={nomConv} src={avatarConv} taille="sm" />
          <div className="min-w-0 flex-1">
            {/* À QUI on écrit, toujours visible : un message ne part jamais chez un autre que prévu. */}
            <div className="truncate text-[15px] font-semibold text-zinc-900">{aQui ? (amis.find((a) => a.id === aQui)?.nom ?? nomDe(aQui)) : d["coachYou"]}</div>
            <div className="truncate text-xs text-zinc-500">{aQui ? d["ami"] : d["sla"]}</div>
          </div>
          {!aQui ? (
            <a href={mailto} title={d["mailNote"]} aria-label={d["mail"]}
              className="flex flex-shrink-0 items-center gap-1.5 rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50">
              <Mail className="h-3.5 w-3.5" /><span className="hidden sm:inline">{d["mail"]}</span>
            </a>
          ) : (
            <Link href={`/dashboard/athletes/${aQui}`} className="flex-shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">{d["profil"]}</Link>
          )}
        </header>

        <div ref={filRef} className="flex-1 overflow-y-auto px-3 py-4 sm:px-5" onClick={(e) => { if (e.target === e.currentTarget) setChoisi(null); }}>
          {fil.length === 0 ? (
            <div className="mx-auto mt-8 flex max-w-sm flex-col items-center text-center">
              <Avatar coach={!aQui} nom={nomConv} src={avatarConv} taille="lg" />
              <p className="mt-3 text-lg font-semibold text-zinc-900">{nomConv}</p>
              <p className="mt-1 text-sm text-zinc-600">{aQui ? tr("vide.ami", { nom: nomConv }) : d["vide.coach"]}</p>
              {!aQui && <p className="mt-2 text-xs text-zinc-500">{d["mailNote"]}</p>}
              {aQui && <Link href={`/dashboard/athletes/${aQui}`} className="mt-4 rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-900 hover:bg-zinc-200">{d["profil"]}</Link>}
            </div>
          ) : fil.map((m, i) => {
            const moi = m.from === "client";
            const avant = fil[i - 1], apres = fil[i + 1];
            const marque = repereHoraire(avant, m);
            const colleAvant = !marque && memePaquet(avant, m);
            const colleApres = !!apres && !repereHoraire(m, apres) && memePaquet(m, apres);
            const provisoire = estProvisoire(m.id);
            const ouvert = choisi === m.id;
            // Coins resserrés côté auteur dans un paquet, comme Instagram.
            const coins = moi
              ? `rounded-3xl ${colleAvant ? "rounded-tr-md" : ""} ${colleApres ? "rounded-br-md" : ""}`
              : `rounded-3xl ${colleAvant ? "rounded-tl-md" : ""} ${colleApres ? "rounded-bl-md" : ""}`;
            return (
              <Fragment key={m.id}>
                {marque && <div className="pb-2 pt-4 text-center text-[11px] font-medium text-zinc-500">{repere(m.ts)}</div>}
                <div className={`group flex items-end gap-2 ${colleAvant ? "mt-0.5" : "mt-2"} ${moi ? "justify-end" : "justify-start"}`}>
                  {!moi && (colleApres
                    ? <span className="w-7 flex-shrink-0" />
                    : <Avatar coach={!aQui} nom={nomConv} src={avatarConv} taille="xs" />)}
                  {moi && !provisoire && (
                    <button type="button" onClick={() => setChoisi(ouvert ? null : m.id)} aria-label={d["actions"]}
                      className="mb-1 hidden h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 md:flex md:opacity-0 md:focus:opacity-100 md:group-hover:opacity-100">
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  )}
                  {/* La bulle se TOUCHE (téléphone) ; au clavier et à la souris, le bouton « ⋯ » à côté. */}
                  <div onClick={() => setChoisi(ouvert ? null : m.id)}
                    className={`max-w-[75%] cursor-pointer px-4 py-2 text-left text-[15px] leading-snug transition-opacity ${coins} ${moi ? "bg-gradient-to-br from-emerald-500 to-teal-600 text-white" : "bg-zinc-100 text-zinc-900"} ${provisoire ? "opacity-60" : ""}`}>
                    {m.body && <span className="block whitespace-pre-wrap break-words">{m.body}</span>}
                    {m.attachments.length > 0 && (
                      <span className={`flex flex-col gap-1 ${m.body ? "mt-1.5" : ""}`}>
                        {m.attachments.map((a, k) => a.type?.startsWith("image/") ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <a key={k} href={a.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}><img src={a.url} alt={a.name} className="max-h-60 rounded-2xl object-cover" /></a>
                        ) : (
                          <a key={k} href={a.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                            className={`flex items-center gap-1.5 text-sm underline underline-offset-2 ${moi ? "text-white" : "text-emerald-700"}`}>
                            <FileText className="h-4 w-4 flex-shrink-0" /><span className="max-w-[200px] truncate">{a.name}</span>
                          </a>
                        ))}
                      </span>
                    )}
                  </div>
                  {!moi && (
                    <button type="button" onClick={() => setChoisi(ouvert ? null : m.id)} aria-label={d["actions"]}
                      className="mb-1 hidden h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 md:flex md:opacity-0 md:focus:opacity-100 md:group-hover:opacity-100">
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {/* La bulle touchée : son heure, et ce qu'on peut en faire. */}
                {ouvert && (
                  <div className={`mt-1 flex flex-wrap items-center gap-1 ${moi ? "justify-end" : "justify-start pl-9"}`}>
                    <span className="px-1 text-[11px] text-zinc-500">{heure(m.ts)}</span>
                    {m.body && (
                      <button type="button" onClick={() => void copier(m.body)} className="flex items-center gap-1 rounded-full bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-200">
                        <Copy className="h-3.5 w-3.5" />{d["copier"]}
                      </button>
                    )}
                    <button type="button" onClick={() => void softDelete(m.id)} className="flex items-center gap-1 rounded-full bg-zinc-100 px-3 py-1 text-xs font-semibold text-red-600 hover:bg-red-50">
                      <Trash2 className="h-3.5 w-3.5" />{d["suppr"]}
                    </button>
                    {/* Audit des stores (30/11/2026, B1) : un message REÇU d'un autre athlète se
                        signale (pas ceux du coach : c'est l'éditeur lui-même). */}
                    {!moi && m.avec && m.avec !== COACH && (
                      <BoutonSignaler type="message" id={m.id} className="bg-zinc-100 text-zinc-500" />
                    )}
                  </div>
                )}
                {/* Sous MON dernier message : où il en est. */}
                {moi && i === iDernierMoi && !ouvert && (
                  <div className="mt-0.5 pr-1 text-right text-[11px] text-zinc-500">{provisoire ? d["envoi"] : d["envoye"]}</div>
                )}
              </Fragment>
            );
          })}
        </div>

        {plusAmi ? (
          <p className="border-t border-zinc-100 px-4 py-4 text-center text-[13px] leading-relaxed text-zinc-600">{tr("plusAmi", { nom: nomConv })}</p>
        ) : (
          <>
            {/* Suggestions au coach, tant que le champ est vide. */}
            {!aQui && !body.trim() && (
              <div className="flex gap-2 overflow-x-auto px-3 pb-2 pt-1 [scrollbar-width:none] sm:px-4" aria-label={d["suggestions"]}>
                {TEMPLATES.map((t) => (
                  <button key={t.label} type="button" onClick={() => { setBody(t.body); saisieRef.current?.focus(); }}
                    className="flex-shrink-0 whitespace-nowrap rounded-full border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50">
                    {t.label}
                  </button>
                ))}
              </div>
            )}

            {erreur && <p role="alert" className="mx-3 mb-2 rounded-xl bg-red-50 px-3 py-2 text-[13px] text-red-700 sm:mx-4">{erreur}</p>}

            {pending.length > 0 && (
              <div className="flex flex-wrap gap-2 px-3 pb-2 sm:px-4">
                {pending.map((a, i) => (
                  <span key={i} className="flex items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-700">
                    <FileText className="h-3.5 w-3.5" /><span className="max-w-[160px] truncate">{a.name}</span>
                    <button type="button" onClick={() => setPending((p) => p.filter((_, k) => k !== i))} aria-label={d["suppr"]}><X className="h-3.5 w-3.5" /></button>
                  </span>
                ))}
              </div>
            )}

            <form onSubmit={(e) => { e.preventDefault(); void doSend(); }} className="px-3 pb-3 pt-1 sm:px-4">
              {/* Le champ en pilule, l'icône de pièce jointe dedans, « Envoyer » dès qu'il y a du texte. */}
              <div className="flex items-end gap-1 rounded-3xl border border-zinc-200 bg-white py-1 pl-1 pr-2 focus-within:border-emerald-400 focus-within:ring-2 focus-within:ring-emerald-500/20">
                <input ref={fileRef} type="file" accept={ACCEPT_FICHIERS} className="hidden" onChange={onFile} />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} aria-label={d["joindre"]} title={d["joindre"]}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-zinc-600 transition-colors hover:bg-zinc-100 disabled:opacity-50">
                  {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Paperclip className="h-5 w-5" />}
                </button>
                <textarea ref={saisieRef} value={body} rows={1} placeholder={d["ecrire"]} aria-label={d["ecrire"]} maxLength={MAX_MESSAGE}
                  onChange={(e) => { setBody(e.target.value); setErreur(""); e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`; }}
                  // Entrée envoie, Maj+Entrée va à la ligne — comme dans toute messagerie.
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void doSend(); } }}
                  className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] leading-snug text-zinc-900 outline-none placeholder:text-zinc-500" />
                {peutEnvoyer && (
                  <button type="submit" disabled={sending} aria-label={d["envoyer"]}
                    className="h-9 flex-shrink-0 rounded-full px-2 text-[15px] font-semibold text-emerald-600 transition-colors hover:text-emerald-800 disabled:text-zinc-400">
                    {d["envoyer"]}
                  </button>
                )}
              </div>
              {body.length > MAX_MESSAGE - 200 && (
                <p className="mt-1 pr-2 text-right text-[11px] text-zinc-500">{body.length}/{MAX_MESSAGE}</p>
              )}
            </form>
          </>
        )}
      </section>
    </div>
  );
}
