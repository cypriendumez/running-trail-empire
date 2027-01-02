"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  AJOUTER DES AMIS + LE FIL — le social de Pacevo.
//
//  Depuis le 22/09/2026 la page S'OUVRE SUR L'ANNUAIRE (`AjouterAmis` : suggestions,
//  contacts, QR code). Depuis le 29/11/2026, plus de bouton « Fil » : les publications
//  vivent sur le profil de chaque athlète (`ProfilAthlete`), qui réutilise les cartes
//  et le compositeur exportés d'ici.
//  Cyprien : « change le nom club, mets plutôt ajouter des amis ». L'en-tête est
//  compact : sur téléphone, titre + tabs + sous-titre + bouton + bascule mangeaient
//  la moitié de l'écran avant la première ligne utile.
//
//  Parti pris esthétique : on n'imite pas la carte-liste dense d'un fil classique.
//  Chaque séance publiée est une CARTE-PERFORMANCE — les chiffres d'abord, gros et
//  lisibles, l'auteur en second. Un fil sportif se lit en diagonale : ce qu'on veut
//  savoir d'une sortie, c'est la distance et l'allure, pas la prose.
//
//  Règle tenue partout ici : on n'affiche QUE les chiffres qui existent (voir
//  `statLine`). Une carte qui montrerait « 0,0 km » pour une séance sans distance
//  mentirait sur la sortie de quelqu'un.
// ─────────────────────────────────────────────────────────────────────────────
import { useCallback, useEffect, useState } from "react";
import { Heart, MessageCircle, UserPlus, Trash2, Send, ImagePlus, X, Loader2 } from "lucide-react";
import { AjouterAmis, type Moi } from "./AjouterAmis";
import { timeAgo, statLine, likesLabel } from "@/lib/social/feed";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { Lang } from "@/lib/i18n/translations";
import { fmtNombre } from "@/lib/i18n/nombres";
import { toast } from "sonner";
import { BoutonSignaler } from "@/components/moderation/BoutonSignaler";
import { AidePhotos, EtiquettePhoto } from "@/components/moderation/StatutPhoto";
import { erreurServeur, messageApi } from "@/lib/i18n/erreurServeur";

type Author = { id: string; full_name?: string | null; avatar_url?: string | null };
export type Workout = {
  id: string; title?: string | null; type?: string | null; sport?: string | null; date?: string | null;
  distance_km?: number | null; duration_seconds?: number | null; elevation_gain_m?: number | null;
};
export type Post = {
  id: string; user_id: string; body?: string | null; created_at: string; photo_urls?: string[] | null; photos_statut?: Record<string, "attente" | "refusee">;
  kudos_count: number; comments_count: number; kudoed: boolean; mine: boolean;
  author?: Author | null; workout?: Workout | null;
};
/** `mine` : posé par le serveur (« Signaler » ne s'affiche pas sur ses propres mots). */
type Comment = { id: string; body: string; created_at: string; author?: Author | null; mine?: boolean };

const initials = (name?: string | null) =>
  (name ?? "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

function Avatar({ author, size = 40 }: { author?: Author | null; size?: number }) {
  const s = { width: size, height: size };
  if (author?.avatar_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={author.avatar_url} alt="" style={s} className="rounded-full object-cover ring-2 ring-white" />;
  }
  return (
    <div style={s} className="flex items-center justify-center rounded-full bg-emerald-700 text-xs font-semibold text-white ring-2 ring-white">
      {initials(author?.full_name)}
    </div>
  );
}

/**
 * LA PAGE AMIS QUAND SA LECTURE ÉCHOUE. Jusqu'au 01/01/2027, TOUTE erreur affichait « Les amis
 * arrivent bientôt, cette page attend l'activation de sa base de données » : écrit pour une table
 * alors absente, faux depuis, et une panne d'un instant passait pour une fonction inachevée.
 */
export const SOCLE_T: Record<Lang, { titre: string; texte: string; reessayer: string }> = {
  fr: { titre: "Page momentanément indisponible", texte: "Tes amis n'ont pas pu être chargés. Le reste de l'appli fonctionne normalement.", reessayer: "Réessayer" },
  en: { titre: "Page temporarily unavailable", texte: "Your friends couldn't be loaded. The rest of the app works as usual.", reessayer: "Try again" },
  de: { titre: "Seite vorübergehend nicht verfügbar", texte: "Deine Freunde konnten nicht geladen werden. Der Rest der App funktioniert ganz normal.", reessayer: "Erneut versuchen" },
  es: { titre: "Página no disponible por el momento", texte: "No se han podido cargar tus amigos. El resto de la app funciona con normalidad.", reessayer: "Reintentar" },
  pt: { titre: "Página temporariamente indisponível", texte: "Não foi possível carregar os teus amigos. O resto da app funciona normalmente.", reessayer: "Tentar de novo" },
};

export function SocleIndisponible() {
  const { lang } = useT();
  const s = SOCLE_T[lang as Lang] ?? SOCLE_T.fr;
  return (
    <div role="status" className="mx-auto w-full max-w-2xl px-4 py-16 text-center">
      <p className="text-lg font-semibold text-zinc-900">{s.titre}</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-zinc-500">{s.texte}</p>
      <button type="button" onClick={() => window.location.reload()} className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-zinc-900 px-5 text-sm font-semibold text-white hover:bg-zinc-700">{s.reessayer}</button>
    </div>
  );
}

export function SocialHub({ moi }: { moi: Moi }) {
  // ⚠️ PLUS DE BOUTON « FIL » (Cyprien, 29/11/2026 : « enlève ce paramètre »). La page
  // est l'annuaire, en pleine largeur. Les publications d'un athlète se lisent sur SON
  // profil (/dashboard/athletes/<id>), et on publie une séance depuis le sien.
  return <AjouterAmis moi={moi} />;
}

export function Composer({ workouts, onPublished }: { workouts: Workout[]; onPublished: () => void }) {
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [workoutId, setWorkoutId] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<"public" | "followers" | "private">("followers");
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function publish() {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/social/post", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body, workoutId, visibility, photoUrls: photos }),
      });
      const j = await r.json();
      if (!r.ok) { setErr(erreurServeur(j.error, lang, t("club.err.publish"))); setBusy(false); return; }
      setBody(""); setWorkoutId(null); setPhotos([]); setOpen(false); onPublished();
    } catch { setErr(t("club.err.publish")); }
    setBusy(false);
  }


  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true); setErr(null);
    for (const f of Array.from(files).slice(0, 4 - photos.length)) {
      const fd = new FormData();
      fd.append("file", f);
      try {
        const r = await fetch("/api/upload", { method: "POST", body: fd });
        const j = await r.json();
        // On n'ajoute la vignette QUE si le serveur a bien renvoyé une URL : afficher
        // une image locale « en attente » ferait croire à un envoi réussi qui ne l'est pas.
        if (r.ok && j.url) setPhotos((p) => [...p, j.url].slice(0, 4));
        else setErr(messageApi(j, lang, t("club.err.photo")));
      } catch { setErr(t("club.err.upload")); }
    }
    setUploading(false);
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)}
        className="mb-5 flex w-full items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-4 text-left transition hover:border-emerald-300 hover:shadow-sm">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50">
          <UserPlus className="h-4 w-4 text-zinc-500" strokeWidth={1.5} />
        </div>
        <span className="text-sm text-zinc-500">{t("club.share")}</span>
      </button>
    );
  }

  return (
    <div className="mb-5 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} autoFocus
        placeholder={t("club.bodyPh")}
        className="w-full resize-none rounded-xl border border-zinc-200 p-3 text-sm outline-none focus:border-emerald-400" />


      {photos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {photos.map((u) => (
            <div key={u} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" className="h-20 w-20 rounded-lg object-cover" />
              <button onClick={() => setPhotos((p) => p.filter((x) => x !== u))}
                className="absolute -right-1.5 -top-1.5 rounded-full bg-zinc-900 p-1 text-white shadow">
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {workouts.length > 0 && (
        <div className="mt-3">
          <div className="mb-2 text-xs font-semibold text-zinc-400 first-letter:uppercase">{t("club.attach")}</div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {workouts.map((w) => {
              const sel = workoutId === w.id;
              return (
                <button key={w.id} onClick={() => setWorkoutId(sel ? null : w.id)}
                  className={`shrink-0 rounded-xl border px-3 py-2 text-left text-xs transition ${
                    sel ? "border-emerald-500 bg-emerald-50" : "border-zinc-200 hover:border-zinc-300"}`}>
                  <div className="font-semibold text-zinc-800">{w.title || w.type || t("club.session")}</div>
                  <div className="text-zinc-500">
                    {w.date ? new Date(w.date).toLocaleDateString(lang, { day: "numeric", month: "short" }) : ""}
                    {w.distance_km ? ` · ${fmtNombre(w.distance_km, lang, 1)} km` : ""}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {/* Le défaut est « Mes abonnés » et non « Public » : une séance porte une trace
            qui part du domicile. Le réglage par défaut ne doit jamais exposer ça. */}
        <label className={`flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-600 transition hover:border-emerald-300 ${photos.length >= 4 ? "pointer-events-none opacity-40" : ""}`}>
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
          {photos.length ? `${photos.length}/4` : t("club.photo")}
          <input type="file" accept="image/*" multiple className="hidden"
            onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
        </label>
        <select value={visibility} onChange={(e) => setVisibility(e.target.value as typeof visibility)}
          className="rounded-lg border border-zinc-200 px-2 py-1.5 text-xs text-zinc-600 outline-none">
          <option value="followers">{t("club.vis.followers")}</option>
          <option value="public">{t("club.vis.public")}</option>
          <option value="private">{t("club.vis.private")}</option>
        </select>
        <div className="flex items-center gap-2">
          <button onClick={() => { setOpen(false); setErr(null); }} className="rounded-lg px-3 py-1.5 text-xs text-zinc-500 hover:text-zinc-700">{t("club.cancel")}</button>
          <button onClick={publish} disabled={busy || uploading || (!body.trim() && !workoutId && photos.length === 0)}
            className="rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40">
            {busy ? t("club.publishing") : t("club.publish")}
          </button>
        </div>
      </div>
      {/* L'espace de stockage est privé depuis le 01/10/2026 ; une photo n'est vue des autres
          qu'après validation (02/01/2027) : on le dit avant de publier. */}
      {photos.length > 0 && visibility !== "private" && <AidePhotos statuts={["attente"]} className="mt-2" />}
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
    </div>
  );
}

export function PostCard({ post, onChange }: { post: Post; onChange: () => void }) {
  const { t, lang } = useT();
  const [kudoed, setKudoed] = useState(post.kudoed);
  const [count, setCount] = useState(post.kudos_count);
  const [showComments, setShowComments] = useState(false);
  const stats = post.workout ? statLine(post.workout, lang) : [];

  async function toggleKudos() {
    // Bascule optimiste : le « j'aime » doit répondre à l'instant. En cas d'échec
    // réseau on REVIENT en arrière — laisser un cœur allumé sur un encouragement qui
    // n'a pas été enregistré serait un mensonge à l'écran.
    const next = !kudoed;
    setKudoed(next); setCount((c) => c + (next ? 1 : -1));
    try {
      const r = await fetch("/api/social/interact", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: post.id, action: "kudos" }),
      });
      if (!r.ok) throw new Error();
    } catch {
      setKudoed(!next); setCount((c) => c + (next ? -1 : 1));
    }
  }

  async function remove() {
    await fetch(`/api/social/post?id=${post.id}`, { method: "DELETE" });
    onChange();
  }

  return (
    <article className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm transition hover:shadow-md">
      <div className="flex items-center gap-3 p-4 pb-3">
        <Avatar author={post.author} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-zinc-900">{post.author?.full_name || t("club.athlete")}</div>
          <div className="text-xs text-zinc-400">{timeAgo(post.created_at, lang)}</div>
        </div>
        {post.mine ? (
          <button onClick={remove} title={t("club.delete")} className="rounded-lg p-2 text-zinc-300 transition hover:bg-red-50 hover:text-red-500">
            <Trash2 className="h-4 w-4" />
          </button>
        ) : (
          // Audit des stores (30/11/2026, B1) : la publication d'un autre se signale.
          <BoutonSignaler type="post" id={post.id} />
        )}
      </div>

      {post.body && <p className="px-4 pb-3 text-sm leading-relaxed text-zinc-700">{post.body}</p>}

      {!!post.photo_urls?.length && (
        <div className={`mb-3 grid gap-1 px-4 ${post.photo_urls.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
          {post.photo_urls.map((u) => (
            <div key={u} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" loading="lazy"
                className={`w-full rounded-xl object-cover ${post.photo_urls!.length > 1 ? "h-40" : "max-h-96"}`} />
              {post.photos_statut?.[u] && <EtiquettePhoto statut={post.photos_statut[u]} />}
            </div>
          ))}
        </div>
      )}
      {post.photos_statut && <AidePhotos statuts={Object.values(post.photos_statut)} className="mb-3 px-4" />}

      {post.workout && (
        <div className="mx-4 mb-3 rounded-xl bg-gradient-to-br from-zinc-900 to-zinc-800 p-4 text-white">
          <div className="mb-3 text-xs font-semibold text-emerald-400 first-letter:uppercase">
            {post.workout.title || post.workout.type || t("club.session")}
          </div>
          {stats.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {stats.map((s) => (
                <div key={s.label}>
                  <div className="text-xl font-semibold leading-tight">{s.value}</div>
                  <div className="text-[11px] text-zinc-400 first-letter:uppercase">{s.label}</div>
                </div>
              ))}
            </div>
          ) : (
            // Aucune mesure exploitable : on le DIT au lieu d'aligner des tirets.
            <p className="text-xs text-zinc-400">{t("club.noMetrics")}</p>
          )}
        </div>
      )}

      <div className="flex items-center gap-1 border-t border-zinc-100 px-2 py-2">
        <button onClick={toggleKudos}
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            kudoed ? "text-emerald-600" : "text-zinc-500 hover:bg-zinc-50"}`}>
          <Heart className={`h-4 w-4 ${kudoed ? "fill-emerald-600" : ""}`} />
          {likesLabel(count, lang)}
        </button>
        <button onClick={() => setShowComments((v) => !v)}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-zinc-500 transition hover:bg-zinc-50">
          <MessageCircle className="h-4 w-4" />
          {post.comments_count > 0 ? post.comments_count : t("club.comment")}
        </button>
      </div>

      {showComments && <Comments postId={post.id} />}
    </article>
  );
}

function Comments({ postId }: { postId: string }) {
  const { t, lang } = useT();
  const [items, setItems] = useState<Comment[] | null>(null);
  const [panne, setPanne] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/social/interact?postId=${postId}`).catch(() => null);
    // ⚠️ Une panne n'est pas « aucun commentaire — sois le premier » (08/11/2026) : la liste
    // déjà affichée reste, et sans liste on dit la panne à sa place.
    if (!r?.ok) { setPanne(true); toast.error(t("club.commentIndispo")); return; }
    const j = await r.json();
    setPanne(false);
    setItems(j.comments ?? []);
  }, [postId, t]);
  useEffect(() => { void load(); }, [load]);

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    const r = await fetch("/api/social/interact", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postId, action: "comment", body: text }),
    }).catch(() => null);
    setBusy(false);
    // Le texte n'est effacé que s'il est parti : un refus le laissait disparaître sans un mot.
    if (!r?.ok) { const j = await r?.json().catch(() => null); toast.error(erreurServeur(j?.error, lang, t("club.commentIndispo"))); return; }
    setText(""); void load();
  }

  return (
    <div className="border-t border-zinc-100 bg-zinc-50/60 px-4 py-3">
      {items === null ? (
        panne ? <p className="mb-3 text-xs text-zinc-500">{t("club.commentIndispo")}</p> : <div className="h-8 animate-pulse rounded bg-zinc-200" />
      ) : items.length === 0 ? (
        <p className="mb-3 text-xs text-zinc-400">{t("club.noComment")}</p>
      ) : (
        <div className="mb-3 space-y-3">
          {items.map((c) => (
            <div key={c.id} className="flex gap-2">
              <Avatar author={c.author} size={28} />
              <div className="min-w-0 flex-1 rounded-xl bg-white px-3 py-2">
                <div className="text-xs font-semibold text-zinc-800">{c.author?.full_name || t("club.athlete")}</div>
                <p className="text-xs text-zinc-600">{c.body}</p>
              </div>
              {!c.mine && <BoutonSignaler type="commentaire" id={c.id} className="self-center" />}
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
          placeholder={t("club.commentPh")}
          className="flex-1 rounded-full border border-zinc-200 px-4 py-2 text-xs outline-none focus:border-emerald-400" />
        <button onClick={send} disabled={busy || !text.trim()}
          className="rounded-full bg-emerald-600 p-2 text-white transition hover:bg-emerald-700 disabled:opacity-40">
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
