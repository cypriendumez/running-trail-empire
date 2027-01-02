"use client";

import { Mail, Send, CheckCircle2, AlertCircle, RefreshCw } from "lucide-react";

/** L'e-mail (ou le message de la conversation, sans sujet) en cours pour UN coureur : le brouillon et l'issue de son envoi. */
export type Courriel = { sujet: string; texte: string; envoi: boolean; parti: boolean; erreur: string | null };
export const COURRIEL_VIDE: Courriel = { sujet: "", texte: "", envoi: false, parti: false, erreur: null };

/**
 * Les e-mails en cours, rangés par coureur, AU-DESSUS des onglets. Un seul brouillon pour tous partait au coureur
 * ouvert ensuite ; un brouillon gardé dans la fiche se perdait au changement d'onglet, l'échec d'un envoi avec lui.
 */
export const majCourriel = (tous: Record<string, Courriel>, id: string, champs: Partial<Courriel>): Record<string, Courriel> =>
  ({ ...tous, [id]: { ...(tous[id] ?? COURRIEL_VIDE), ...champs } });

/** Envoie, et rend l'issue au coureur de CET envoi, même si un autre est ouvert quand la réponse arrive. */
export async function envoyerCourriel(email: string | null, c: Courriel, maj: (champs: Partial<Courriel>) => void) {
  if (!email || !c.sujet || !c.texte || c.envoi) return;
  maj({ envoi: true, parti: false, erreur: null });
  try {
    const res = await fetch("/api/admin/send-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: email, subject: c.sujet, body: c.texte }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Erreur envoi");
    maj({ parti: true, sujet: "", texte: "" });
    setTimeout(() => maj({ parti: false }), 4000);
  } catch (err) {
    maj({ erreur: String(err).replace("Error: ", "") });
  } finally {
    maj({ envoi: false });
  }
}

/** Un échec se voit aussi depuis un autre coureur ou un autre onglet : sans lui, l'envoi passerait pour réussi. */
export function EchecsCourriel({ quoi, courriels, users }: { quoi: "E-mail" | "Message"; courriels: Record<string, Courriel>; users: { id: string; full_name: string | null; email: string | null }[] }) {
  const noms = users.filter((u) => courriels[u.id]?.erreur).map((u) => u.full_name || u.email || "ce coureur");
  return noms.length === 0 ? null : <p role="alert" className="mx-8 mt-6 rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">{quoi} non envoyé à {noms.join(", ")}. Le texte est gardé dans sa fiche.</p>;
}

export function EmailCoureur({ email, courriel, maj }: { email: string | null; courriel: Courriel; maj: (champs: Partial<Courriel>) => void }) {
  return (
    <div className="bg-white border border-zinc-100 rounded-2xl p-6 shadow-sm">
      <div className="flex items-center gap-3 mb-5">
        <div className="w-8 h-8 bg-violet-50 rounded-xl flex items-center justify-center">
          <Mail className="w-4 h-4 text-violet-600" />
        </div>
        <div>
          <h3 className="font-semibold text-zinc-900 text-sm">Envoyer un email</h3>
          <p className="text-xs text-zinc-400">→ {email}</p>
        </div>
      </div>

      <div className="space-y-3">
        <input type="text" value={courriel.sujet} disabled={courriel.envoi} onChange={e => maj({ sujet: e.target.value, erreur: null })}
          placeholder="Sujet..."
          className="w-full border border-zinc-200 rounded-xl px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent" />
        <textarea value={courriel.texte} disabled={courriel.envoi} onChange={e => maj({ texte: e.target.value, erreur: null })}
          placeholder="Écris ton message ici..."
          rows={5}
          className="w-full border border-zinc-200 rounded-xl px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent resize-none" />

        {courriel.erreur && (
          <div className="flex items-center gap-2 text-xs text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />{courriel.erreur}
          </div>
        )}
        {courriel.parti && (
          <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-4 py-3">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />Email envoyé avec succès !
          </div>
        )}

        <button onClick={() => envoyerCourriel(email, courriel, maj)}
          disabled={courriel.envoi || !courriel.sujet || !courriel.texte}
          className="w-full flex items-center justify-center gap-2 bg-violet-600 hover:bg-violet-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-medium py-3 rounded-xl transition text-sm">
          {courriel.envoi
            ? <><RefreshCw className="w-4 h-4 animate-spin" /> Envoi en cours...</>
            : <><Send className="w-4 h-4" /> Envoyer l&apos;email</>}
        </button>
      </div>
    </div>
  );
}
