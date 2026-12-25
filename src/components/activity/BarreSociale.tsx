"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  LIKES, COMMENTAIRES ET @MENTIONS SOUS UNE SÉANCE (07/12/2026)
//
//  Cyprien : « comme sur Strava […] on peut liker la séance des gens, commenter,
//  identifier des gens […] là ça fait encore trop cheap ». Tout passe par
//  `/api/social/seance`, qui décide qui voit quoi. Ce composant n'importe AUCUN module
//  serveur (les types sont recopiés) : il part dans le bundle du navigateur.
//
//  Règles d'écran : un like s'allume à l'instant et REVIENT en arrière si le serveur
//  refuse (un cœur allumé sur un like non enregistré serait un mensonge) ; une panne des
//  commentaires se dit, ce n'est jamais « aucun commentaire ».
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Heart, MessageCircle, EyeOff, Eye, Send, Loader2, Trash2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/LanguageProvider";
import { timeAgo } from "@/lib/utils/time";
import { SOCIAL_I18N, phraseAimes } from "./socialI18n";
import { AjoutPhotos } from "./PhotosSeance";
import { BoutonSignaler } from "@/components/moderation/BoutonSignaler";

type Fiche = { id: string; nom: string; avatar: string | null };
export type SocialSeanceClient = { postId: string | null; kudos: number; commentaires: number; aime: boolean; aimeurs: Fiche[]; nbAimeurs: number; masquee: boolean };
type Commentaire = { id: string; texte: string; at: string; auteur: Fiche; mien: boolean };

const initiales = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

export function Pastille({ f, taille = 28, anneau = true }: { f: Fiche; taille?: number; anneau?: boolean }) {
  const s = { width: taille, height: taille };
  const cadre = anneau ? "ring-2 ring-white" : "";
  // eslint-disable-next-line @next/next/no-img-element
  if (f.avatar) return <img src={f.avatar} alt="" style={s} className={`shrink-0 rounded-full object-cover ${cadre}`} />;
  return (
    <span style={s} className={`flex shrink-0 items-center justify-center rounded-full bg-emerald-700 text-[10px] font-semibold text-white ${cadre}`}>
      {initiales(f.nom)}
    </span>
  );
}

/** Le texte d'un commentaire, le mot qui suit « @ » en vert. Un seul mot : deviner où
 *  s'arrête un nom (« @Paul Merci ») surlignait la suite de la phrase. */
function TexteAvecMentions({ texte }: { texte: string }) {
  const morceaux = texte.split(/((?<![\p{L}\p{N}])@[\p{L}][\p{L}\p{N}'’-]*)/u);
  return <>{morceaux.map((m, i) => (i % 2 === 1 ? <span key={i} className="font-semibold text-emerald-700">{m}</span> : <span key={i}>{m}</span>))}</>;
}

/**
 * Sous une séance : qui l'a aimée, puis la barre aimer, commenter, partager. Sur MA séance :
 * ajouter des photos et la masquer. `titre` : ce que dit le partage. `nbPhotos` : celles déjà
 * jointes (10 au plus) ; absent = photos indisponibles (migration pas encore passée, panne).
 */
export function BarreSociale({ workoutId, social, mien, ouvertAuDepart = false, titre = "", nbPhotos }: { workoutId: string; social: SocialSeanceClient; mien: boolean; ouvertAuDepart?: boolean; titre?: string; nbPhotos?: number }) {
  const { lang } = useT();
  const L = SOCIAL_I18N[lang] ?? SOCIAL_I18N.fr;
  const [aime, setAime] = useState(social.aime);
  const [kudos, setKudos] = useState(social.kudos);
  const [nbCom, setNbCom] = useState(social.commentaires);
  const [masquee, setMasquee] = useState(social.masquee);
  const [ouvert, setOuvert] = useState(ouvertAuDepart);
  const [occupe, setOccupe] = useState(false);
  const enVol = useRef(false);

  const aimeurs = social.aimeurs;
  // Bloqués exclus et compte fait par le serveur (`nbAimeurs`) : le compteur brut les comptait.
  const phrase = useMemo(() => phraseAimes(L, { nbAimeurs: social.nbAimeurs, aimeurs, mien, aime }), [L, social.nbAimeurs, aimeurs, mien, aime]);

  async function basculerLike() {
    // Une bascule à la fois : deux clics rapides envoyaient deux requêtes, et le retour
    // arrière d'une réponse en retard laissait l'écran en désaccord avec la base.
    if (enVol.current) return;
    enVol.current = true;
    const suivant = !aime;
    setAime(suivant); setKudos((k) => k + (suivant ? 1 : -1));
    const r = await fetch("/api/social/seance", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workoutId, action: "aimer" }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    enVol.current = false;
    if (!r?.ok || typeof j?.aime !== "boolean") {
      setAime(!suivant); setKudos((k) => k + (suivant ? -1 : 1));
      toast.error(L.panne);
      return;
    }
    // Le serveur fait foi (double clic, autre onglet).
    if (j.aime !== suivant) { setAime(j.aime); setKudos((k) => k + (j.aime ? 1 : -1)); }
  }

  // Le partage du téléphone (Messages, WhatsApp…) s'il existe, sinon le lien copié. L'adresse
  // ouvre la séance pour qui a le droit de la voir, et pour personne d'autre (`accesSeance`).
  async function partager() {
    const url = `${window.location.origin}/dashboard/activites?seance=${encodeURIComponent(workoutId)}`;
    if (typeof navigator.share === "function") {
      try { await navigator.share({ title: titre || undefined, url }); return; }
      catch (e) { if ((e as Error)?.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); toast.success(L.lienCopie); }
    catch { toast.error(L.partagePanne); }
  }

  async function basculerMasque() {
    setOccupe(true);
    const r = await fetch("/api/social/seance", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workoutId, action: masquee ? "montrer" : "masquer" }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setOccupe(false);
    if (r?.status === 409 && j?.motif === "publiee") { toast.error(L.publiee); return; }
    if (!r?.ok || typeof j?.masquee !== "boolean") { toast.error(L.panne); return; }
    setMasquee(j.masquee);
  }

  const bouton = "flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition active:scale-[0.97]";
  return (
    <div className="border-t border-zinc-100">
      {((phrase || aimeurs.length > 0) && !masquee) || mien ? (
        <div className="flex min-h-[44px] items-center gap-2 px-4 pt-2.5 sm:px-5">
          {!masquee && aimeurs.length > 0 && (
            <span className="flex -space-x-2">
              {aimeurs.slice(0, 3).map((f) => <Pastille key={f.id} f={f} taille={24} />)}
            </span>
          )}
          {!masquee && phrase && <span className="min-w-0 truncate text-xs text-zinc-500">{phrase}</span>}
          {masquee && (
            <span className="flex min-w-0 items-start gap-1.5 text-xs text-amber-700">
              <EyeOff className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" /> <span>{L.masquee}. {L.masqueeAide}</span>
            </span>
          )}
          {mien && (
            <span className="ml-auto flex shrink-0 items-center">
              {nbPhotos !== undefined && <AjoutPhotos workoutId={workoutId} deja={nbPhotos} compact />}
              <button type="button" onClick={basculerMasque} disabled={occupe} aria-label={masquee ? L.montrer : L.masquer} title={masquee ? L.montrer : L.masquer}
                className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-zinc-500 transition hover:bg-zinc-50 disabled:opacity-50">
                {masquee ? <Eye className="h-4 w-4" aria-hidden="true" /> : <EyeOff className="h-4 w-4" aria-hidden="true" />}
                <span className="hidden sm:inline">{masquee ? L.montrer : L.masquer}</span>
              </button>
            </span>
          )}
        </div>
      ) : null}
      <div className="flex items-center gap-1 px-2 py-1.5">
        {mien ? (
          <span className={`${bouton} text-zinc-500`} aria-label={`${kudos} ${L.aime}`}>
            <Heart className={`h-5 w-5 ${kudos > 0 ? "fill-emerald-600 text-emerald-600" : ""}`} aria-hidden="true" />
            {kudos}
          </span>
        ) : (
          <button type="button" onClick={basculerLike} aria-pressed={aime} aria-label={`${L.aimer} (${kudos})`}
            className={`${bouton} ${aime ? "text-emerald-700" : "text-zinc-700 hover:bg-zinc-50"}`}>
            <Heart className={`h-5 w-5 transition ${aime ? "scale-110 fill-emerald-600 text-emerald-600" : ""}`} aria-hidden="true" />
            {kudos > 0 ? kudos : aime ? L.aime : L.aimer}
          </button>
        )}
        <button type="button" onClick={() => setOuvert((v) => !v)} aria-expanded={ouvert} aria-label={`${L.commenter} (${nbCom})`}
          className={`${bouton} text-zinc-700 hover:bg-zinc-50`}>
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
          {nbCom > 0 ? nbCom : L.commenter}
        </button>
        {!masquee && (
          <button type="button" onClick={() => void partager()} className={`${bouton} text-zinc-700 hover:bg-zinc-50`}>
            <Share2 className="h-5 w-5" aria-hidden="true" />
            {L.partager}
          </button>
        )}
        {/* Apple 1.2 (17/12/2026) : la séance d'un autre se signale (titre, description, photos). */}
        {!mien && <BoutonSignaler type="seance" id={workoutId} className="mx-1" />}
      </div>
      {ouvert && <Commentaires workoutId={workoutId} seanceMienne={mien} onNombre={(d) => setNbCom((n) => Math.max(0, n + d))} />}
    </div>
  );
}

function Commentaires({ workoutId, seanceMienne, onNombre }: { workoutId: string; seanceMienne: boolean; onNombre: (delta: number) => void }) {
  const { lang } = useT();
  const L = SOCIAL_I18N[lang] ?? SOCIAL_I18N.fr;
  const [items, setItems] = useState<Commentaire[] | null>(null);
  const [panne, setPanne] = useState(false);
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [reseau, setReseau] = useState<Fiche[] | null>(null);
  const [requete, setRequete] = useState<string | null>(null);
  const [choix, setChoix] = useState(0);
  const champ = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let vivant = true;
    void (async () => {
      const r = await fetch(`/api/social/seance?workoutId=${encodeURIComponent(workoutId)}`).catch(() => null);
      const j = r?.ok ? await r.json().catch(() => null) : null;
      if (!vivant) return;
      if (!j) { setPanne(true); return; }
      setItems(j.commentaires ?? []);
    })();
    return () => { vivant = false; };
  }, [workoutId]);

  // Les gens qu'on peut mentionner : ceux à qui on est lié (abonnés et abonnements acceptés).
  async function chargerReseau() {
    if (reseau) return;
    const r = await fetch("/api/social/amis").catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    const liste = ((j?.reseau ?? []) as { id: string; nom: string; avatar: string | null; ami?: boolean; ilMeSuit?: boolean; jeSuis?: string | null }[])
      .filter((p) => p.ami || p.ilMeSuit || p.jeSuis === "accepted");
    setReseau(liste.map((p) => ({ id: p.id, nom: p.nom, avatar: p.avatar })));
  }

  function surSaisie(v: string) {
    setTexte(v);
    const curseur = champ.current?.selectionStart ?? v.length;
    const m = /@([\p{L}'’-]*(?: [\p{L}'’-]*)?)$/u.exec(v.slice(0, curseur));
    setRequete(m ? m[1] : null);
    setChoix(0);
    if (m) void chargerReseau();
  }

  const suggestions = useMemo(() => {
    if (requete === null || !reseau) return [];
    const plat = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const q = plat(requete);
    return reseau.filter((p) => plat(p.nom).includes(q)).slice(0, 5);
  }, [requete, reseau]);

  function choisir(p: Fiche) {
    const curseur = champ.current?.selectionStart ?? texte.length;
    const avant = texte.slice(0, curseur).replace(/@([\p{L}'’-]*(?: [\p{L}'’-]*)?)$/u, `@${p.nom} `);
    setTexte(avant + texte.slice(curseur));
    setRequete(null);
    champ.current?.focus();
  }

  async function envoyer() {
    if (!texte.trim() || envoi) return;
    setEnvoi(true);
    const r = await fetch("/api/social/seance", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workoutId, action: "commenter", texte }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setEnvoi(false);
    // Le texte ne s'efface que s'il est parti. Le message d'erreur est dans la langue du
    // coureur (le serveur répond en français).
    if (!r?.ok || !j?.commentaire) { toast.error(r?.status === 403 ? L.erreurPrive : r?.status === 422 ? L.erreurGrossier : r?.status === 429 ? L.tropVite : L.panne); return; }
    setItems((l) => [...(l ?? []), j.commentaire as Commentaire]);
    setTexte(""); setRequete(null); onNombre(1);
  }

  async function supprimer(id: string) {
    const r = await fetch("/api/social/seance", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workoutId, action: "supprimerCommentaire", commentId: id }),
    }).catch(() => null);
    if (!r?.ok) { toast.error(L.panne); return; }
    setItems((l) => (l ?? []).filter((c) => c.id !== id));
    onNombre(-1);
  }

  return (
    <div className="border-t border-zinc-100 bg-zinc-50/50 px-4 py-3">
      {items === null ? (
        panne ? <p className="mb-3 text-xs text-zinc-500">{L.panne}</p> : <div className="mb-3 h-10 animate-pulse rounded-xl bg-zinc-200/70" />
      ) : items.length === 0 ? (
        <p className="mb-3 text-xs text-zinc-500">{L.aucun}</p>
      ) : (
        <ul className="mb-3 space-y-3">
          {items.map((c) => (
            <li key={c.id} className="flex gap-2.5">
              <Link href={`/dashboard/athletes/${c.auteur.id}`} className="shrink-0"><Pastille f={c.auteur} taille={30} anneau={false} /></Link>
              <div className="min-w-0 flex-1">
                <div className="rounded-2xl rounded-tl-sm bg-white px-3 py-2 shadow-sm ring-1 ring-zinc-100">
                  <Link href={`/dashboard/athletes/${c.auteur.id}`} className="text-xs font-semibold text-zinc-900 hover:underline">{c.auteur.nom}</Link>
                  <p className="whitespace-pre-line break-words text-sm text-zinc-700"><TexteAvecMentions texte={c.texte} /></p>
                </div>
                <span className="ml-2 text-[11px] text-zinc-500">{timeAgo(c.at, lang)}</span>
                {/* Apple 1.2 (17/12/2026) : le commentaire d'un autre se signale. */}
                {!c.mien && <BoutonSignaler type="commentaire" id={c.id} className="ml-1 align-middle" />}
                {(c.mien || seanceMienne) && (
                  <button type="button" onClick={() => void supprimer(c.id)} aria-label={L.supprimer}
                    className="ml-2 inline-flex align-middle text-zinc-400 transition hover:text-red-600">
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        {suggestions.length > 0 && (
          <ul role="listbox" id={`mentions-${workoutId}`} aria-label={L.mentionAide}
            className="absolute bottom-full left-0 z-10 mb-1 w-64 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg">
            {suggestions.map((p, i) => (
              <li key={p.id} role="option" id={`mention-${workoutId}-${i}`} aria-selected={i === choix}
                onMouseDown={(e) => { e.preventDefault(); choisir(p); }}
                className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-zinc-800 ${i === choix ? "bg-emerald-50" : "hover:bg-zinc-50"}`}>
                <Pastille f={p} taille={24} anneau={false} /> {p.nom}
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-2">
          <textarea ref={champ} value={texte} rows={1} maxLength={500} aria-label={L.ecrire}
            role="combobox" aria-autocomplete="list" aria-expanded={suggestions.length > 0}
            aria-controls={`mentions-${workoutId}`} aria-activedescendant={suggestions.length ? `mention-${workoutId}-${choix}` : undefined}
            onChange={(e) => surSaisie(e.target.value)}
            onKeyDown={(e) => {
              if (suggestions.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                e.preventDefault();
                setChoix((c) => (c + (e.key === "ArrowDown" ? 1 : suggestions.length - 1)) % suggestions.length);
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (suggestions.length > 0) choisir(suggestions[Math.min(choix, suggestions.length - 1)]); else void envoyer();
              }
              if (e.key === "Escape") setRequete(null);
            }}
            placeholder={L.ecrire}
            className="max-h-32 min-h-[40px] flex-1 resize-none rounded-2xl border border-zinc-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-400" />
          <button type="button" onClick={() => void envoyer()} disabled={envoi || !texte.trim()} aria-label={L.envoyer}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:opacity-40">
            {envoi ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
