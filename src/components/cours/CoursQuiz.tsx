"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, RotateCcw, Trophy, ArrowRight, MessageCircleQuestion, Zap, BookOpen } from "lucide-react";
import type { QuizQuestion, CoursUI } from "@/data/cours/types";
import { textesIAEnPause } from "@/lib/ai/pauseIA";

const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k) => (k in p ? String(p[k]) : m));

const shuffle = <T,>(a: T[]): T[] => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
// Mélange aussi l'ordre des réponses (en suivant l'index de la bonne).
const shuffleOptions = (q: QuizQuestion): QuizQuestion => {
  const order = shuffle([0, 1, 2]);
  return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
};

type Mode = "express" | "complet";
type Record_ = { score: number; total: number };

// Le record est gardé AVEC son total (06/12/2026) : seul le score était stocké, et un record fait sur
// 48 questions se serait affiché « 46/60 » le jour où la banque grandit. Les anciennes clés (score
// seul) sont ignorées : la banque a changé de taille, l'ancien total n'a plus de sens.
const cleRecord = (m: Mode) => `cours-quiz-record-${m}`;
const lireRecord = (m: Mode): Record_ | null => {
  try {
    const r = JSON.parse(localStorage.getItem(cleRecord(m)) ?? "null") as Record_ | null;
    return r && Number.isFinite(r.score) && Number.isFinite(r.total) ? r : null;
  } catch { return null; }
};

// Quiz du coureur — banque complète, 2 modes, record sauvegardé, badge, flashcards.
export function CoursQuiz({ bank, ui }: { bank: QuizQuestion[]; ui: CoursUI["quiz"] }) {
  const [phase, setPhase] = useState<"start" | "play" | "done">("start");
  const [mode, setMode] = useState<Mode>("express");
  const [qs, setQs] = useState<QuizQuestion[]>([]);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [wrong, setWrong] = useState<QuizQuestion[]>([]);
  const [best, setBest] = useState<Record<Mode, Record_ | null>>({ express: null, complet: null });
  const nExpress = Math.min(10, bank.length);
  const [newRecord, setNewRecord] = useState(false);
  const [badge, setBadge] = useState(false);

  useEffect(() => {
    setBest({ express: lireRecord("express"), complet: lireRecord("complet") });
  }, []);

  // Les questions ratées alimentent le deck de flashcards (révision espacée).
  const addToFlashDeck = (q: QuizQuestion) => {
    try {
      const deck = JSON.parse(localStorage.getItem("cours-flash-deck") ?? "[]") as { q: string }[];
      if (!deck.some((c) => c.q === q.q)) {
        deck.push({ q: q.q, a: q.options[q.answer], explain: q.explain, chapitre: q.chapitre, anchor: q.anchor, streak: 0 } as never);
        localStorage.setItem("cours-flash-deck", JSON.stringify(deck));
        window.dispatchEvent(new Event("cours:flash-update"));
      }
    } catch { /* ignore */ }
  };

  const start = (m: Mode) => {
    const drawn = shuffle(bank).slice(0, m === "express" ? nExpress : bank.length).map(shuffleOptions);
    setMode(m); setQs(drawn); setIdx(0); setPicked(null); setScore(0); setWrong([]); setNewRecord(false); setBadge(false);
    setPhase("play");
  };

  const q = qs[idx];
  const pick = (i: number) => {
    if (picked != null || !q) return;
    setPicked(i);
    if (i === q.answer) setScore((s) => s + 1);
    else { setWrong((w) => [...w, q]); addToFlashDeck(q); }
  };

  const next = () => {
    if (idx + 1 >= qs.length) {
      const final = score;
      // Un record se compare à un record de même total ; la toute première partie n'est pas un « record ».
      const prev = lireRecord(mode);
      const meme = prev && prev.total === qs.length ? prev : null;
      if (!meme || final > meme.score) {
        const r = { score: final, total: qs.length };
        try { localStorage.setItem(cleRecord(mode), JSON.stringify(r)); } catch { /* ignore */ }
        setBest((b) => ({ ...b, [mode]: r }));
        if (meme) setNewRecord(true);
      }
      // 🏅 Badge « Expert du cours » : mode Complet réussi à ≥ 90 %.
      if (mode === "complet" && final / qs.length >= 0.9) {
        // ⚠️ Annoncé SEULEMENT une fois enregistré (08/11/2026) : « badge débloqué » s'affichait
        // avant la réponse, et le badge n'apparaissait jamais si l'écriture échouait.
        fetch("/api/cours/badge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ score: final, total: qs.length }) })
          // Un badge déjà obtenu n'est pas réannoncé (la route répond `already: true`).
          .then(async (r) => { if (!r.ok) return; const j = await r.json().catch(() => ({})) as { already?: boolean }; if (!j.already) setBadge(true); })
          .catch(() => { /* hors ligne : pas de badge annoncé, le quiz pourra être refait */ });
      }
      setPhase("done");
      return;
    }
    setIdx(idx + 1); setPicked(null);
  };

  const askCoach = (question: QuizQuestion) => {
    document.getElementById("cours-chat")?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.dispatchEvent(new CustomEvent("cours:ask", { detail: `${question.q} → ${question.options[question.answer]}` }));
  };

  const pct = qs.length ? Math.round((score / qs.length) * 100) : 0;
  const verdict = pct >= 90 ? ui.verdicts.coach : pct >= 70 ? ui.verdicts.solid : pct >= 50 ? ui.verdicts.good : ui.verdicts.learn;
  const wrongChapters = [...new Map(wrong.map((w) => [w.anchor, w.chapitre])).entries()];

  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
      {/* Même en-tête sobre que les fiches de révision (06/12/2026) : plus de dégradé ni de trophée ambre. */}
      <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200/80 bg-white"><Trophy className="h-[18px] w-[18px] text-zinc-500" strokeWidth={1.5} /></span>
          <div>
            <h3 className="font-semibold leading-tight text-zinc-900">{ui.title}</h3>
            <p className="text-[13px] text-zinc-500">{fill(ui.sub, { n: bank.length })}</p>
          </div>
        </div>
        {phase === "play" && <span className="px-1 text-xs font-semibold tabular-nums text-zinc-500">{idx + 1} / {qs.length}</span>}
      </div>

      <div className="p-5">
        {phase === "start" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <button onClick={() => start("express")}
              className="group rounded-2xl border border-zinc-200 p-5 text-left transition hover:border-emerald-300 hover:shadow-md">
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50"><Zap className="h-4 w-4 text-emerald-600" /></span>
                {best.express != null && <span className="text-xs font-semibold text-zinc-400">{fill(ui.record, { score: best.express.score, total: best.express.total })}</span>}
              </div>
              <div className="mt-3 font-semibold text-zinc-900">{ui.express}</div>
              <p className="mt-0.5 text-xs text-zinc-500">{fill(ui.expressSub, { n: nExpress })}</p>
            </button>
            <button onClick={() => start("complet")}
              className="group rounded-2xl border border-zinc-200 p-5 text-left transition hover:border-emerald-300 hover:shadow-md">
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50"><BookOpen className="h-4 w-4 text-amber-600" /></span>
                {best.complet != null && <span className="text-xs font-semibold text-zinc-400">{fill(ui.record, { score: best.complet.score, total: best.complet.total })}</span>}
              </div>
              <div className="mt-3 font-semibold text-zinc-900">{ui.complet}</div>
              <p className="mt-0.5 text-xs text-zinc-500">{fill(ui.completSub, { n: bank.length })}</p>
            </button>
          </div>
        )}

        {phase === "play" && q && (
          <>
            <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-zinc-100">
              <div className="h-full rounded-full bg-emerald-500 transition duration-300" style={{ width: `${((idx + (picked != null ? 1 : 0)) / qs.length) * 100}%` }} />
            </div>
            <p className="font-semibold text-zinc-900">{q.q}</p>
            <div className="mt-3 space-y-2">
              {q.options.map((opt, i) => {
                const isAnswer = i === q.answer;
                const isPicked = picked === i;
                const state = picked == null ? "idle" : isAnswer ? "good" : isPicked ? "bad" : "dim";
                return (
                  <button key={i} onClick={() => pick(i)} disabled={picked != null}
                    className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                      state === "idle" ? "border-zinc-200 bg-white text-zinc-700 hover:border-emerald-300 hover:bg-emerald-50/50"
                      : state === "good" ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-800"
                      : state === "bad" ? "border-rose-300 bg-rose-50 text-rose-700"
                      : "border-zinc-100 bg-zinc-50 text-zinc-400"
                    }`}>
                    {state === "good" ? <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-600" />
                      : state === "bad" ? <XCircle className="h-4 w-4 flex-shrink-0 text-rose-500" />
                      : <span className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border border-zinc-300 text-[11px] font-semibold text-zinc-400">{String.fromCharCode(65 + i)}</span>}
                    {opt}
                  </button>
                );
              })}
            </div>
            {picked != null && (
              <div className="mt-3 rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-600">
                <b className={picked === q.answer ? "text-emerald-700" : "text-rose-600"}>{picked === q.answer ? ui.exact : ui.wrong}</b>{" "}
                {q.explain} <a href={`#${q.anchor}`} className="text-zinc-400 underline-offset-2 hover:text-emerald-700 hover:underline">({q.chapitre})</a>
              </div>
            )}
            {picked != null && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={next} className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-700">
                  {idx + 1 >= qs.length ? ui.seeScore : ui.next} <ArrowRight className="h-4 w-4" />
                </button>
                {picked !== q.answer && !textesIAEnPause() && (
                  <button onClick={() => askCoach(q)} className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-600 transition-colors hover:border-emerald-300 hover:text-emerald-700">
                    <MessageCircleQuestion className="h-4 w-4" /> {ui.askCoach}
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {phase === "done" && (
          <div className="py-2 text-center">
            <div className="text-5xl font-semibold tabular-nums text-zinc-900">{score}<span className="text-2xl text-zinc-300"> / {qs.length}</span></div>
            <p className="mt-2 font-semibold text-zinc-700">{verdict}</p>
            {newRecord && <p className="mt-1 text-sm font-semibold text-amber-600">{ui.newRecord}</p>}
            {badge && (
              <div className="mx-auto mt-3 inline-flex items-center gap-2 rounded-full bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-700 ring-1 ring-amber-200">
                {ui.badgeUnlocked} {ui.badgeName}
              </div>
            )}
            {wrongChapters.length > 0 && (
              <div className="mx-auto mt-4 max-w-md">
                <p className="text-xs font-semibold text-zinc-400 first-letter:uppercase">{ui.toReview}</p>
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  {wrongChapters.map(([anchor, title]) => (
                    <a key={anchor} href={`#${anchor}`} className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-600 transition-colors hover:border-emerald-300 hover:text-emerald-700">
                      {title}
                    </a>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button onClick={() => start(mode)} className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-700">
                <RotateCcw className="h-4 w-4" /> {ui.replay} ({mode === "express" ? ui.express : ui.complet})
              </button>
              <button onClick={() => setPhase("start")} className="rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-600 transition-colors hover:bg-zinc-50">
                {ui.changeMode}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
