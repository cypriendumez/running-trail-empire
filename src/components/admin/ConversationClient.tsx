"use client";
import { useEffect, useRef, useState } from "react";
import { Send, Loader2, MessagesSquare } from "lucide-react";
import type { Courriel } from "@/components/admin/EmailCoureur";

type Msg = { de: "coach" | "client"; objet: string; texte: string; at: string };

/** Le fil d'un coureur, ou `"panne"` : un fil illisible n'est jamais rendu comme un fil vide. */
export async function lireFil(userId: string): Promise<Msg[] | "panne"> {
  try {
    const r = await fetch(`/api/admin/conversation?user_id=${encodeURIComponent(userId)}`);
    const j = await r.json();
    return r.ok && j?.ok && Array.isArray(j.messages) ? j.messages : "panne";
  } catch { return "panne"; }
}

/** Envoie le message, et rend l'issue au coureur de CET envoi, même si un autre est ouvert quand la réponse arrive. */
export async function envoyerMessage(userId: string, c: Courriel, maj: (champs: Partial<Courriel>) => void) {
  const t = c.texte.trim();
  if (!t || c.envoi) return;
  maj({ envoi: true, erreur: null });
  try {
    const r = await fetch("/api/admin/reply-message", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId, body: t, attachments: [] }),
    });
    maj(r.ok ? { texte: "" } : { erreur: "L'envoi a échoué. Réessaie." });
  } catch { maj({ erreur: "Connexion impossible." }); }
  finally { maj({ envoi: false }); }
}

/** Ce que le fil affiche quand il n'a pas de message à montrer. */
export function EtatFil({ msgs }: { msgs: Msg[] | "panne" | null }) {
  if (msgs === null) return <p className="text-xs text-zinc-400">Chargement…</p>;
  if (msgs === "panne") return <p role="alert" className="text-sm text-amber-700">Conversation illisible pour le moment : ce coureur t&apos;a peut-être écrit. Recharge la page dans une minute.</p>;
  if (msgs.length > 0) return null;
  return (
    <p className="text-sm text-zinc-400 leading-relaxed">
      Aucun message pour l&apos;instant. Écris-lui — il le recevra dans sa messagerie et par e-mail.
    </p>
  );
}

/**
 * LE FIL DE DISCUSSION, DANS LA FICHE DE L'ATHLÈTE.
 *
 * ⚠️ Il vivait sur une page séparée. Pour répondre à quelqu'un, il fallait quitter sa
 * fiche — donc perdre de vue sa charge, ses séances et son ressenti, c'est-à-dire
 * précisément ce dont on lui parle. Répondre « ta séance de jeudi » sans l'avoir sous
 * les yeux, c'est répondre de mémoire.
 *
 * ⚠️ On ne recharge PAS le fil en boucle. Un sondage permanent sur un écran ouvert toute
 * la journée, pour une messagerie qui reçoit quelques messages par semaine, dépense sans
 * rien apporter : le fil se charge à l'ouverture de la fiche, et après chaque envoi.
 */
export function ConversationClient({ userId, nom, courriel, maj }: { userId: string; nom: string; courriel: Courriel; maj: (champs: Partial<Courriel>) => void }) {
  const [msgs, setMsgs] = useState<Msg[] | "panne" | null>(null);
  const bas = useRef<HTMLDivElement>(null);
  const envoyer = () => envoyerMessage(userId, courriel, maj);

  // Un composant par coureur (`key` chez l'appelant) : le fil tardif d'un autre ne s'affiche pas sous ce nom. Le message en
  // cours et son échec, eux, vivent au-dessus : ils survivent au changement de coureur et d'onglet.
  const lecture = useRef(0); // deux lectures peuvent se croiser : seule la dernière demandée s'affiche
  async function charger() { const n = ++lecture.current, fil = await lireFil(userId); if (n === lecture.current) setMsgs(fil); }

  // À l'ouverture, et à la fin de chaque envoi (même commencé avant d'avoir quitté la fiche).
  useEffect(() => { if (!courriel.envoi || msgs === null) charger(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [courriel.envoi]);
  useEffect(() => { bas.current?.scrollIntoView({ block: "end" }); }, [msgs]);

  return (
    <div className="bg-white rounded-2xl border border-zinc-200 overflow-hidden flex flex-col" style={{ maxHeight: 520 }}>
      <div className="px-5 py-4 border-b border-zinc-100 flex items-center gap-2">
        <MessagesSquare className="w-4 h-4 text-violet-600" />
        <h3 className="font-semibold text-zinc-900 text-sm">Conversation</h3>
        <span className="text-xs text-zinc-400">avec {nom}</span>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 min-h-[140px]">
        <EtatFil msgs={msgs} />
        {Array.isArray(msgs) && msgs.map((m, i) => (
          <div key={`${m.at}-${i}`} className={`flex ${m.de === "coach" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 ${m.de === "coach" ? "bg-violet-600 text-white" : "bg-zinc-100 text-zinc-800"}`}>
              {m.objet && <div className={`text-[11px] font-semibold mb-0.5 ${m.de === "coach" ? "text-white/70" : "text-zinc-500"}`}>{m.objet}</div>}
              <p className="text-sm leading-relaxed whitespace-pre-line">{m.texte}</p>
              <div className={`mt-1 text-[10px] ${m.de === "coach" ? "text-white/50" : "text-zinc-400"}`}>
                {m.at ? new Date(m.at).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}
              </div>
            </div>
          </div>
        ))}
        <div ref={bas} />
      </div>

      <div className="border-t border-zinc-100 p-3">
        {courriel.erreur && <p className="mb-2 text-xs font-medium text-red-600">{courriel.erreur}</p>}
        <div className="flex items-end gap-2">
          <textarea
            value={courriel.texte} disabled={courriel.envoi} onChange={(e) => maj({ texte: e.target.value.slice(0, 2000), erreur: null })}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) envoyer(); }}
            rows={2} placeholder={`Répondre à ${nom.split(" ")[0]}…`}
            className="flex-1 resize-none rounded-xl bg-zinc-50 px-3 py-2 text-sm text-zinc-800 ring-1 ring-inset ring-zinc-200 outline-none placeholder:text-zinc-400 focus:ring-2 focus:ring-violet-500"
          />
          <button onClick={envoyer} disabled={courriel.envoi || !courriel.texte.trim()}
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white transition-colors hover:bg-violet-700 disabled:opacity-40">
            {courriel.envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-zinc-400">⌘ + Entrée pour envoyer</p>
      </div>
    </div>
  );
}
