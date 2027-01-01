"use client";

import { useState, useRef, useEffect } from "react";
import { AccordIA } from "@/components/auth/AccordIA";
import Link from "next/link";
import { Send, Loader2, GraduationCap, Lock } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/LanguageProvider";
import { textesIAEnPause } from "@/lib/ai/pauseIA";
import { RichText } from "@/components/ui/RichText";
import { SignalerReponseIA } from "@/components/moderation/SignalerReponseIA";

type Msg = { role: "user" | "model"; text: string; ia?: boolean };

// Dictionnaire local 5 langues (UI du chat — le contenu des réponses vient de l'IA dans la langue de la question).
const D: Record<string, { title: string; sub: string; hint: string; ph: string; thinking: string; errReply: string; errConn: string; sug: string[]; verrou: string; verrouCta: string; quota: string; mention: string }> = {
  fr: {
    title: "Pose ta question au coach IA", sub: "Une réponse claire, pour tous les niveaux — même grand débutant.",
    hint: "Choisis une question ou écris la tienne", ph: "Écris ta question… (ex : comment gérer une côte ?)",
    thinking: "L'IA rédige sa réponse…", errReply: "Désolé, je n'ai pas pu répondre. Réessaie dans un instant", errConn: "Connexion impossible pour le moment.", verrou: "Poser tes questions au coach IA sur les cours fait partie de la formule Premium.", verrouCta: "Voir les formules", quota: "Tu as atteint ta limite d'échanges avec l'IA pour aujourd'hui.", mention: "Rédigé par IA (Gemini, de Google). Peut contenir des erreurs.",
    sug: ["C'est quoi la VMA, simplement ?", "Combien de fois courir par semaine pour débuter ?", "Que manger avant et pendant une course longue ?", "Comment choisir mes chaussures de running ?", "Pourquoi courir lentement me fait progresser ?", "Comment préparer mon premier trail ?"],
  },
  en: {
    title: "Ask the AI coach", sub: "A clear answer, for every level — even complete beginners.",
    hint: "Pick a question or write your own", ph: "Type your question… (e.g. how do I handle hills?)",
    thinking: "The AI is writing its answer…", errReply: "Sorry, I couldn't answer. Try again in a moment", errConn: "Connection unavailable right now.", verrou: "Asking the AI coach about the lessons is part of the Premium plan.", verrouCta: "See the plans", quota: "You've reached today's AI limit.", mention: "Written by AI (Gemini, by Google). May contain mistakes.",
    sug: ["What is MAS (VMA), simply?", "How many runs per week to get started?", "What should I eat before and during a long race?", "How do I choose my running shoes?", "Why does running slow make me faster?", "How do I prepare my first trail race?"],
  },
  de: {
    title: "Frag den KI-Coach", sub: "Eine klare Antwort, für jedes Niveau — auch für absolute Anfänger.",
    hint: "Wähle eine Frage oder schreibe deine eigene", ph: "Schreibe deine Frage… (z. B. wie laufe ich Anstiege?)",
    thinking: "Die KI schreibt ihre Antwort…", errReply: "Entschuldige, ich konnte nicht antworten. Versuch es gleich nochmal", errConn: "Verbindung derzeit nicht möglich.", verrou: "Dem KI-Coach Fragen zu den Kursen zu stellen ist Teil von Premium.", verrouCta: "Tarife ansehen", quota: "Du hast dein KI-Tageslimit erreicht.", mention: "Von KI verfasst (Gemini von Google). Kann Fehler enthalten.",
    sug: ["Was ist die vVO2max (MAS), einfach erklärt?", "Wie oft pro Woche laufen für den Einstieg?", "Was essen vor und während eines langen Laufs?", "Wie wähle ich meine Laufschuhe?", "Warum macht langsames Laufen mich schneller?", "Wie bereite ich meinen ersten Trail vor?"],
  },
  es: {
    title: "Pregunta al coach IA", sub: "Una respuesta clara, para todos los niveles — incluso principiantes.",
    hint: "Elige una pregunta o escribe la tuya", ph: "Escribe tu pregunta… (ej.: ¿cómo gestiono una cuesta?)",
    thinking: "La IA está redactando su respuesta…", errReply: "Lo siento, no pude responder. Inténtalo de nuevo en un momento", errConn: "Conexión no disponible ahora mismo.", verrou: "Hacer preguntas al coach IA sobre los cursos forma parte del plan Premium.", verrouCta: "Ver los planes", quota: "Has alcanzado tu límite diario de IA.", mention: "Redactado por IA (Gemini, de Google). Puede contener errores.",
    sug: ["¿Qué es la VAM, explicado simple?", "¿Cuántas veces correr por semana para empezar?", "¿Qué comer antes y durante una carrera larga?", "¿Cómo elegir mis zapatillas de running?", "¿Por qué correr despacio me hace progresar?", "¿Cómo preparar mi primer trail?"],
  },
  pt: {
    title: "Pergunta ao coach IA", sub: "Uma resposta clara, para todos os níveis — mesmo principiantes.",
    hint: "Escolhe uma pergunta ou escreve a tua", ph: "Escreve a tua pergunta… (ex.: como gerir uma subida?)",
    thinking: "A IA está a redigir a resposta…", errReply: "Desculpa, não consegui responder. Tenta novamente daqui a pouco", errConn: "Ligação indisponível de momento.", verrou: "Fazer perguntas ao coach IA sobre os cursos faz parte do plano Premium.", verrouCta: "Ver os planos", quota: "Atingiste o teu limite diário de IA.", mention: "Redigido por IA (Gemini, da Google). Pode conter erros.",
    sug: ["O que é a VAM, explicado de forma simples?", "Quantas vezes correr por semana para começar?", "O que comer antes e durante uma prova longa?", "Como escolher as minhas sapatilhas de corrida?", "Porque é que correr devagar me faz progredir?", "Como preparar o meu primeiro trail?"],
  },
};

export function CoursChat() {
  const { lang } = useT();
  const d = D[lang] ?? D.fr;
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  // ⚠️ UN REFUS DE FORMULE N'EST PAS UNE PANNE (30/10/2026). La route répond 402 avec un code
  // (« formule_insuffisante ») que l'écran affichait TEL QUEL dans un toast d'erreur : un compte
  // gratuit lisait un code technique au lieu d'apprendre que la fonction est dans Premium.
  const [verrou, setVerrou] = useState(false);
  // Textes IA non activés (403 « accord_ia_requis », 06/12/2026) : la question revient dans le champ.
  const [sansAccordIA, setSansAccordIA] = useState(false);
  const enAttente = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Pas à l'ouverture : sans message, défiler en bas coupait la consigne au-dessus des questions (23/12/2026).
  useEffect(() => { if (messages.length) scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [messages, loading]);

  // Les boutons « Approfondir avec le coach » (chapitres) envoient leur question ici.
  const sendRef = useRef<(t: string) => void>(() => {});
  useEffect(() => {
    const onAsk = (e: Event) => {
      const q = String((e as CustomEvent).detail ?? "").trim();
      if (q) sendRef.current(q);
    };
    window.addEventListener("cours:ask", onAsk);
    return () => window.removeEventListener("cours:ask", onAsk);
  }, []);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || loading || textesIAEnPause()) return;
    const next = [...messages, { role: "user" as const, text: q }];
    setMessages(next);
    setInput("");
    setLoading(true);
    try {
      const r = await fetch("/api/ai/cours", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: q, history: messages }),
      });
      if (r.status === 402) { setVerrou(true); return; }
      if (r.status === 403) {
        const k = await r.clone().json().catch(() => null);
        if (k?.error === "accord_ia_requis") { setMessages(messages); setInput(q); enAttente.current = q; setSansAccordIA(true); return; }
      }
      const j = await r.json();
      if (r.status === 429) setMessages((m) => [...m, { role: "model", text: d.quota }]);
      else if (j.error) { toast.error(d.errReply); setMessages((m) => [...m, { role: "model", text: d.errReply }]); }
      // `ia` vient de la route : la réponse fixe de l'avis médical attendu arrive aussi en 200,
      // mais elle n'est pas rédigée par le modèle et ne porte donc pas la mention.
      else setMessages((m) => [...m, { role: "model", text: j.reply, ia: j.ia === true }]);
    } catch {
      toast.error(d.errConn);
      setMessages((m) => [...m, { role: "model", text: d.errConn }]);
    } finally { setLoading(false); }
  };
  sendRef.current = send;

  return (
    <div id="cours-chat" className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm scroll-mt-24">
      {/* En-tête */}
      <div className="flex items-center gap-3 border-b border-zinc-100 px-5 py-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 bg-white">
          <GraduationCap className="h-[18px] w-[18px] text-zinc-500" strokeWidth={1.5} />
        </span>
        <div>
          <h3 className="font-semibold leading-tight text-zinc-900">{d.title}</h3>
          <p className="text-[13px] text-zinc-500">{d.sub}</p>
        </div>
      </div>

      {textesIAEnPause() ? <div className="p-4"><AccordIA etat="inconnu" variante="demande" /></div> : <>
      {/* Conversation */}
      <div ref={scrollRef} className="max-h-[26rem] overflow-y-auto px-4 py-4 space-y-3">
        {messages.length === 0 && (
          <div className="py-2">
            <p className="mb-2.5 text-center text-sm text-zinc-400">{d.hint}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {d.sug.map((s) => (
                <button key={s} onClick={() => send(s)}
                  className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-left text-sm text-zinc-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            {/* ⚠️ LA RÉPONSE DU MODÈLE PASSE PAR RichText (02/10/2026). Affichée brute, elle
                montrait « ### Pourquoi… » et « **Le temps :** » au coureur — la même structure
                que le kiné et le support savaient déjà mettre en forme. */}
            {m.role === "user" ? (
              <div className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-md bg-emerald-600 px-3.5 py-2.5 text-sm leading-relaxed text-white">
                {m.text}
              </div>
            ) : (
              // Une réponse du modèle porte la mention « Rédigé par IA » et `data-ai-generated`
              // (règlement IA, art. 50 ; audit juridique du 30/11/2026). Nos propres messages
              // (quota, panne) n'en portent pas : ils ne sont pas rédigés par l'IA.
              <div className="flex max-w-[85%] flex-col items-start" {...(m.ia ? { "data-ai-generated": true } : {})}>
                <RichText texte={m.text} className="rounded-2xl rounded-bl-md bg-zinc-100 px-3.5 py-2.5 text-sm leading-relaxed text-zinc-800" />
                {m.ia && <span className="mt-1 pl-1 text-[11px] text-zinc-500">{d.mention}</span>}
                {m.ia && <SignalerReponseIA fonction="cours" texte={m.text} className="mt-0.5 pl-1" />}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 rounded-2xl rounded-bl-md bg-zinc-100 px-3.5 py-2.5 text-sm text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" /> {d.thinking}
            </div>
          </div>
        )}
      </div>

      {/* Saisie */}
      {sansAccordIA && (
        <div className="border-t border-zinc-100 p-3"><AccordIA etat="inconnu" variante="demande" onReponse={(oui) => { if (!oui) return; setSansAccordIA(false); const q = enAttente.current; enAttente.current = null; if (q) sendRef.current?.(q); }} /></div>
      )}
      {verrou && (
        <p className="flex flex-wrap items-center gap-2 border-t border-zinc-100 px-4 py-3 text-sm leading-relaxed text-zinc-700">
          <Lock className="h-3.5 w-3.5 flex-shrink-0 text-zinc-500" />
          <span className="min-w-0 flex-1">{d.verrou}</span>
          <Link href="/pricing" className="text-xs font-semibold text-emerald-700 underline-offset-2 hover:underline">{d.verrouCta}</Link>
        </p>
      )}
      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex items-center gap-2 border-t border-zinc-100 p-3">
        <input
          value={input} onChange={(e) => setInput(e.target.value)}
          // Même borne que la route (/api/ai/cours, QUESTION_MAX) : au-delà, elle répond 413.
          maxLength={1500}
          placeholder={d.ph}
          className="flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-100"
        />
        <button type="submit" disabled={loading || !input.trim()}
          className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition-colors hover:bg-emerald-700 disabled:opacity-40">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
      </>}
    </div>
  );
}
