"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  LES PHOTOS D'UNE SÉANCE (07/12/2026) : les ajouter (depuis la galerie du téléphone), les
//  voir en grille, retirer les siennes. Chaque fichier passe par `/api/upload` (seau privé,
//  type lu dans les octets), puis est rattaché à la séance par `/api/seance/photos`, qui
//  vérifie que la séance est la mienne. Un échec se dit : jamais une photo « ajoutée » qui
//  ne l'est pas.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/LanguageProvider";
import { SOCIAL_I18N, remplir } from "./socialI18n";
import { AidePhotos, EtiquettePhoto } from "@/components/moderation/StatutPhoto";
import { BoutonSignaler } from "@/components/moderation/BoutonSignaler";

const MAX = 10;

/**
 * Une photo de téléphone (4 000 px, 5 à 12 Mo) est RÉDUITE avant l'envoi : au plus 2 048 px de
 * côté, en JPEG. Sans ça, les fonctions Vercel refusent tout corps de plus de 4,5 Mo (la photo
 * échouait), et le fil chargerait des images de 8 Mo sur mobile. Un GIF (animé) part tel quel ;
 * une réduction impossible (navigateur ancien) envoie l'original, le serveur tranche.
 */
async function reduire(f: File): Promise<File> {
  if (f.type === "image/gif" || typeof createImageBitmap !== "function") return f;
  try {
    const img = await createImageBitmap(f, { imageOrientation: "from-image" });
    const k = Math.min(1, 2048 / Math.max(img.width, img.height));
    if (k === 1 && f.size < 1_500_000) { img.close(); return f; }
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    return blob ? new File([blob], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f;
  } catch { return f; }
}

export function AjoutPhotos({ workoutId, deja, compact = false }: { workoutId: string; deja: number; compact?: boolean }) {
  const { lang } = useT();
  const L = SOCIAL_I18N[lang] ?? SOCIAL_I18N.fr;
  const router = useRouter();
  const champ = useRef<HTMLInputElement>(null);
  const [envoi, setEnvoi] = useState(false);

  async function envoyer(fichiers: FileList | null) {
    if (!fichiers?.length || envoi) return;
    const place = MAX - deja;
    if (place <= 0) { toast.error(L.photoMax); return; }
    const liste = [...fichiers].slice(0, place);
    if (fichiers.length > place) toast.error(L.photoMax);
    setEnvoi(true);
    let ajoutees = 0;
    for (const f of liste) {
      const fd = new FormData();
      fd.append("file", await reduire(f));
      const up = await fetch("/api/upload", { method: "POST", body: fd }).catch(() => null);
      const ju = up?.ok ? await up.json().catch(() => null) : null;
      if (!ju?.url) { toast.error(L.photoPanne); continue; }
      const r = await fetch("/api/seance/photos", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workoutId, url: ju.url }),
      }).catch(() => null);
      const j = r ? await r.json().catch(() => null) : null;
      if (r?.status === 503 && j?.motif === "migration") { toast.error(L.photoMigration); break; }
      if (r?.status === 409) { toast.error(L.photoMax); break; }
      if (!r?.ok) { toast.error(L.photoPanne); continue; }
      ajoutees++;
    }
    setEnvoi(false);
    if (champ.current) champ.current.value = "";
    if (ajoutees) router.refresh();
  }

  return (
    <>
      <input ref={champ} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden
        onChange={(e) => void envoyer(e.target.files)} />
      <button type="button" onClick={() => champ.current?.click()} disabled={envoi}
        className={compact
          ? "flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-zinc-600 transition hover:bg-zinc-50 disabled:opacity-50"
          : "inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-800 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-50"}>
        {envoi ? <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" /> : <ImagePlus className="h-[18px] w-[18px]" aria-hidden="true" />}
        <span className={compact ? "sr-only sm:not-sr-only" : ""}>{envoi ? L.photosEnvoi : L.ajouterPhotos}</span>
      </button>
    </>
  );
}

export function GrillePhotos({ photos, mien }: { photos: { id: string; url: string; statut?: "attente" | "refusee" }[]; mien: boolean }) {
  const { lang } = useT();
  const L = SOCIAL_I18N[lang] ?? SOCIAL_I18N.fr;
  const router = useRouter();
  const [retirees, setRetirees] = useState<Set<string>>(new Set());
  const [ouverte, setOuverte] = useState<number | null>(null);
  const declencheur = useRef<HTMLButtonElement | null>(null);
  const fermerBtn = useRef<HTMLButtonElement>(null);
  const boite = useRef<HTMLDivElement>(null);
  const visibles = photos.filter((p) => !retirees.has(p.id));

  // La visionneuse : focus sur « Fermer » à l'ouverture, Échap ferme, ← → changent de photo,
  // et le focus revient à la vignette d'où l'on venait.
  const estOuverte = ouverte !== null;
  const nb = visibles.length;
  useEffect(() => {
    if (!estOuverte) return;
    fermerBtn.current?.focus();
    // La page derrière ne défile pas tant que la photo est ouverte.
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const touche = (e: KeyboardEvent) => {
      // La fenêtre « Signaler » ouverte par-dessus garde son clavier (Échap, Tab, flèches).
      const cible = e.target instanceof Element ? e.target : null;
      if (cible?.closest('[role="dialog"]') && !boite.current?.contains(cible)) return;
      if (e.key === "Escape") setOuverte(null);
      if (e.key === "ArrowRight") setOuverte((k) => (k === null ? k : Math.min(nb - 1, k + 1)));
      if (e.key === "ArrowLeft") setOuverte((k) => (k === null ? k : Math.max(0, k - 1)));
      // Le focus reste dans la visionneuse : Tab ne passe jamais derrière le fond.
      if (e.key === "Tab") { e.preventDefault(); fermerBtn.current?.focus(); }
    };
    window.addEventListener("keydown", touche);
    // À la FERMETURE seulement (pas à chaque photo) : le focus revient à la vignette.
    return () => { window.removeEventListener("keydown", touche); document.body.style.overflow = avant; declencheur.current?.focus(); };
  }, [estOuverte, nb]);

  if (!visibles.length) return null;

  async function retirer(id: string) {
    // Un retrait est définitif (le fichier est supprimé) : on demande d'abord.
    if (!window.confirm(L.retirerConfirme)) return;
    const r = await fetch(`/api/seance/photos?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { toast.error(L.photoPanne); return; }
    setRetirees((s) => new Set(s).add(id));
    router.refresh();
  }

  const libelle = (k: number) => remplir(L.photoN, { n: k + 1, t: visibles.length });
  const grande = ouverte !== null ? visibles[ouverte] : null;
  return (
    <>
      <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {visibles.map((p, k) => (
          <li key={p.id} className="relative aspect-square overflow-hidden rounded-xl bg-zinc-100">
            <button type="button" aria-label={libelle(k)} onClick={(e) => { declencheur.current = e.currentTarget; setOuverte(k); }}
              className="block h-full w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="" loading="lazy" className="h-full w-full object-cover transition hover:scale-[1.03]" />
              {p.statut && <EtiquettePhoto statut={p.statut} />}
            </button>
            {mien && (
              // Cible de 44 px (le doigt), pastille de 28 px (l'œil).
              <button type="button" onClick={() => void retirer(p.id)} aria-label={`${L.retirerPhoto} (${libelle(k)})`}
                className="group/retirer absolute right-0 top-0 flex h-11 w-11 items-center justify-center">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-950/60 text-white backdrop-blur-sm transition group-hover/retirer:bg-red-600">
                  <X className="h-4 w-4" aria-hidden="true" />
                </span>
              </button>
            )}
          </li>
        ))}
      </ul>
      <AidePhotos statuts={visibles.map((p) => p.statut)} className="mt-2" />
      {grande && ouverte !== null && (
        <div ref={boite} role="dialog" aria-modal="true" aria-label={`${L.visionneuse}, ${libelle(ouverte)}`} onClick={() => setOuverte(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/90 p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={grande.url} alt="" onClick={(e) => e.stopPropagation()} className="max-h-full max-w-full rounded-lg object-contain" />
          <button ref={fermerBtn} type="button" onClick={() => setOuverte(null)} aria-label={L.fermer}
            className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          {/* Apple 1.2 (17/12/2026) : la photo d'un autre se signale. Le clic ne ferme pas la visionneuse. */}
          {!mien && (
            <span className="absolute left-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15" onClick={(e) => e.stopPropagation()}>
              <BoutonSignaler type="photo" id={grande.id} />
            </span>
          )}
          {ouverte > 0 && (
            <button type="button" onClick={(e) => { e.stopPropagation(); setOuverte(ouverte - 1); }} aria-label={L.precedent}
              className="absolute left-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25">
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
          )}
          {ouverte < visibles.length - 1 && (
            <button type="button" onClick={(e) => { e.stopPropagation(); setOuverte(ouverte + 1); }} aria-label={L.suivant}
              className="absolute right-3 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25">
              <ChevronRight className="h-6 w-6" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </>
  );
}
