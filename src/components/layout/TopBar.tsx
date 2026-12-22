"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Search, User, Settings, LogOut, CheckCheck, Flag, Route as RouteIcon, Loader2, X, MessageSquare, CalendarCheck, Activity, LifeBuoy, Heart } from "lucide-react";
import { EVENEMENT_AIDE } from "@/components/support/evenement";
import { colorOf } from "@/lib/avatarColors";
// « Date à venir » existe déjà, traduit, dans le dictionnaire de l'onglet Courses : le
// redéclarer ici créerait deux libellés pour une même notion, qui divergeraient un jour.
import { RX } from "@/components/races/racesI18n";
import { timeAgo } from "@/lib/utils/time";
import { useT } from "@/lib/i18n/LanguageProvider";
import { mentionIa, mentionPlanIa, mentionPlanIaPartiel } from "@/lib/ai/mentionIa";
import { CLE_NIVEAU, type NiveauCoureur } from "@/lib/running/niveau";
import { deconnexion } from "@/lib/auth/deconnexion";
import { formatDateCivile } from "@/lib/time/fuseau";
import { fmtKm } from "@/lib/i18n/nombres";
import { construirePanneau, sansMasquees, ajouterMasquee, type LigneNotification } from "@/lib/notifications/panneau";

type Notif = LigneNotification;
type RaceHit = { name: string; city: string; distanceKm: number | null; date: string };
type ParcoursHit = { id: number; nom: string; distance_km: number; localisation: { departement: string } };

export function TopBar({ profile, avatarColor, notifsMasquees: masqueesInitiales = [], niveau = null }: { profile: Record<string, unknown> | null; avatarColor?: string; /** Clés des notifications écartées d'une croix (réglages, lues côté serveur). */ notifsMasquees?: string[]; /** Niveau d'après la VMA effective (calculé côté serveur), `null` si elle est inconnue. */ niveau?: NiveauCoureur | null }) {
  const { t, lang } = useT();
  // ⚠️ PLUS `profiles.mode` : figé à l'inscription, il affichait « Élite » ou « Intermédiaire »
  // sans rien mesurer. Le niveau vient de la VMA effective (lib/running/niveau).
  const levelLabel = t(CLE_NIVEAU[niveau ?? "inconnu"]);
  const router = useRouter();
  const name = String(profile?.full_name ?? "").trim();
  const initial = (name || "U")[0].toUpperCase();
  const avatarSrc = String(profile?.avatar_url ?? "");
  const email = String(profile?.email ?? "");
  const ac = colorOf(avatarColor);

  const [openNotif, setOpenNotif] = useState(false);
  const [openMenu, setOpenMenu] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [loadingNotif, setLoadingNotif] = useState(true);
  const [masquees, setMasquees] = useState<string[]>(masqueesInitiales);
  const chargees = useRef(false);

  // ── Recherche globale : courses + parcours, résultats live ──────────────────
  const [q, setQ] = useState("");
  const [openSearch, setOpenSearch] = useState(false);
  const [searching, setSearching] = useState(false);
  const [raceHits, setRaceHits] = useState<RaceHit[]>([]);
  const [parcoursHits, setParcoursHits] = useState<ParcoursHit[]>([]);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchSeq = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setRaceHits([]); setParcoursHits([]); setOpenSearch(false); setSearching(false); return; }
    const seq = ++searchSeq.current;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const [r, p] = await Promise.all([
          fetch(`/api/races/search?q=${encodeURIComponent(query)}`).then((x) => x.json()).catch(() => ({ races: [] })),
          fetch(`/api/parcours?q=${encodeURIComponent(query)}&pageSize=4`).then((x) => x.json()).catch(() => ({ items: [] })),
        ]);
        if (seq !== searchSeq.current) return;
        setRaceHits((r.races ?? []).slice(0, 5));
        setParcoursHits((p.items ?? []).slice(0, 4));
        setOpenSearch(true);
      } finally {
        if (seq === searchSeq.current) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  // Clic (ou toucher) hors du menu du profil ou des notifications → il se ferme ; Échap aussi.
  // ⚠️ Avant (jusqu'au 09/11/2026) : un voile `fixed inset-0` sous le menu. Mais l'en-tête porte
  // `md:backdrop-blur-sm`, et un `backdrop-filter` fait de l'élément le cadre de ses enfants
  // `fixed` : le voile ne couvrait que les 64 px de l'en-tête. Sur ordinateur, seul un clic
  // dans la bande blanche du haut fermait le menu (Cyprien, 09/11/2026). Un écouteur sur le
  // document ne dépend d'aucun cadre.
  useEffect(() => {
    if (!openNotif && !openMenu) return;
    const dehors = (e: PointerEvent) => {
      const cible = e.target as Node;
      if (openNotif && notifRef.current && !notifRef.current.contains(cible)) setOpenNotif(false);
      if (openMenu && menuRef.current && !menuRef.current.contains(cible)) setOpenMenu(false);
    };
    const echap = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpenNotif(false); setOpenMenu(false); } };
    document.addEventListener("pointerdown", dehors);
    document.addEventListener("keydown", echap);
    return () => {
      document.removeEventListener("pointerdown", dehors);
      document.removeEventListener("keydown", echap);
    };
  }, [openNotif, openMenu]);

  // Clic hors de la zone de recherche → ferme le panneau.
  useEffect(() => {
    if (!openSearch) return;
    const onDoc = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setOpenSearch(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [openSearch]);

  const goRace = (name?: string) => {
    setOpenSearch(false); setQ("");
    router.push(`/dashboard/races?q=${encodeURIComponent(name ?? q.trim())}`);
  };
  const goParcours = (nom?: string) => {
    setOpenSearch(false); setQ("");
    router.push(`/dashboard/trail?q=${encodeURIComponent(nom ?? q.trim())}`);
  };

  // Par une route, pas par supabase-js : voir /api/notifications (≈ 220 kB de JS
  // économisés sur chaque page du tableau de bord). La liste blanche vit côté serveur.
  useEffect(() => {
    let vivant = true;
    (async () => {
      try {
        const r = await fetch("/api/notifications");
        const j = await r.json().catch(() => ({}));
        if (vivant && r.ok) { setNotifs((j.notifications ?? []) as Notif[]); chargees.current = true; }
      } catch { /* l'entête reste sans notifications ; la pastille ne ment pas, elle est vide */ }
      if (vivant) setLoadingNotif(false);
    })();
    return () => { vivant = false; };
  }, []);

  const entrees = sansMasquees(
    construirePanneau(notifs, {
      planMaj: t("topbar.planMaj"),
      seances: (n) => (n === 1 ? t("topbar.seance1") : t("topbar.seanceN")).replace("{n}", String(n)),
    }),
    masquees,
  );
  const unread = entrees.filter((e) => !e.lue).length;

  /** La croix d'une entrée : mémorisée dans les réglages (elle ne revient pas au
   *  rechargement), l'erreur est lue — un choix « enregistré » qui ne l'est pas ferait
   *  réapparaître la notification, et l'athlète croirait au bogue. */
  async function ecarter(cle: string) {
    const avant = masquees;
    const apres = ajouterMasquee(masquees, cle);
    setMasquees(apres);
    try {
      const r = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notifsMasquees: apres }) });
      if (!r.ok) setMasquees(avant);
    } catch { setMasquees(avant); }
  }

  async function markAllRead() {
    if (!chargees.current || unread === 0) return;
    // L'écran est mis à jour d'abord, pour que le clic réponde tout de suite — mais si
    // l'écriture est refusée, on REMET la pastille. Sans cela elle disparaissait, puis
    // revenait au rechargement suivant : l'athlète croit avoir tout lu et rate un
    // message.
    const avant = notifs;
    setNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      const r = await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ toutLu: true }) });
      if (!r.ok) setNotifs(avant);
    } catch { setNotifs(avant); }
  }

  async function signOut() {
    await deconnexion();
    router.push("/login");
    router.refresh();
  }

  const IconeDe = { message: MessageSquare, plan: CalendarCheck, analyse: Activity, social: Heart } as const;

  // L'horodatage des notifications était calculé ICI, en français en dur — une TROISIÈME
  // copie de `timeAgo`, alors que `lib/utils/time` en tient déjà une version traduite.
  // On l'appelle au lieu de la réécrire : trois implémentations d'une même phrase, c'est
  // trois occasions d'en oublier une le jour où on ajoute une langue.

  return (
    <header className="h-16 border-b border-zinc-100 bg-white md:bg-white/80 md:backdrop-blur-sm flex items-center px-6 gap-4 sticky top-0 z-30">
      {/* Recherche globale — courses + parcours, résultats en direct */}
      <div ref={searchRef} className="relative min-w-0 flex-1 max-w-md">
        <div className="flex h-9 items-center gap-2 px-3 bg-zinc-50 rounded-lg border border-zinc-200/80 focus-within:bg-white focus-within:border-zinc-300 focus-within:ring-2 focus-within:ring-zinc-900/5 transition-colors">
          {searching ? <Loader2 className="w-4 h-4 shrink-0 text-zinc-400 animate-spin" /> : <Search className="w-4 h-4 shrink-0 text-zinc-400" />}
          <input
            name="recherche"
            autoComplete="off"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onFocus={() => { if (raceHits.length || parcoursHits.length) setOpenSearch(true); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && q.trim().length >= 2) goRace();
              if (e.key === "Escape") { setOpenSearch(false); setQ(""); }
            }}
            placeholder={t("topbar.search")}
            className="bg-transparent text-sm text-zinc-700 placeholder:text-zinc-400 outline-none min-w-0 flex-1"
          />
        </div>

        {openSearch && (
          <div className="absolute left-0 right-0 top-full mt-2 max-h-[26rem] overflow-y-auto rounded-xl border border-zinc-200 bg-white shadow-[0_8px_24px_rgba(0,0,0,0.08)] z-50">
            {raceHits.length === 0 && parcoursHits.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-zinc-400">{t("topbar.noResult", { q: q.trim() })}</div>
            ) : (
              <>
                {raceHits.length > 0 && (
                  <div>
                    <div className="px-4 pt-3 pb-1.5 text-xs font-medium text-zinc-400">{t("nav.races")}</div>
                    {raceHits.map((r, i) => (
                      <button key={i} onClick={() => goRace(r.name)}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-zinc-50">
                        <Flag className="h-4 w-4 flex-shrink-0 text-zinc-400" strokeWidth={1.5} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-zinc-900">{r.name}</span>
                          <span className="block truncate text-[11px] text-zinc-500">
                            {[r.city, r.distanceKm != null ? `${r.distanceKm} km` : "", r.date && !r.date.startsWith("2099") ? formatDateCivile(r.date, lang, { day: "numeric", month: "short", year: "numeric" }) : (RX[lang] ?? RX.fr).dateTBD].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {parcoursHits.length > 0 && (
                  <div className={raceHits.length > 0 ? "border-t border-zinc-100" : ""}>
                    <div className="px-4 pt-3 pb-1.5 text-xs font-medium text-zinc-400">{t("topbar.routes")}</div>
                    {parcoursHits.map((p) => (
                      <button key={p.id} onClick={() => goParcours(p.nom)}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-zinc-50">
                        <RouteIcon className="h-4 w-4 flex-shrink-0 text-zinc-400" strokeWidth={1.5} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-zinc-900">{p.nom}</span>
                          <span className="block truncate text-[11px] text-zinc-500">{[p.distance_km ? fmtKm(p.distance_km, lang, 1) : "", p.localisation?.departement].filter(Boolean).join(" · ")}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                <button onClick={() => goRace()} className="block w-full border-t border-zinc-100 px-4 py-2.5 text-center text-xs font-semibold text-emerald-600 transition-colors hover:bg-emerald-50">
                  {t("topbar.seeAll")} →
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 ml-auto">
        {/* L'assistant, à côté de la cloche (Cyprien, 06/12/2026 : la bulle flottante en bas à
            droite recouvrait le coin des pages, la bande des chiffres de la Carte comprise). */}
        <button type="button" data-reseau aria-label={t("topbar.aide")} title={t("topbar.aide")}
          onClick={() => { setOpenNotif(false); setOpenMenu(false); window.dispatchEvent(new CustomEvent(EVENEMENT_AIDE)); }}
          className="hidden h-10 w-10 items-center justify-center rounded-2xl border border-zinc-200 transition-colors hover:bg-zinc-50 md:flex">
          <LifeBuoy className="h-4 w-4 text-zinc-600" />
        </button>
        {/* Notifications */}
        <div ref={notifRef} className="relative">
          <button
            aria-label="Notifications"
            onClick={() => { const willOpen = !openNotif; setOpenNotif(willOpen); setOpenMenu(false); if (willOpen) markAllRead(); }}
            className="relative w-10 h-10 flex items-center justify-center rounded-2xl hover:bg-zinc-50 border border-zinc-200 transition-colors"
          >
            <Bell className="w-4 h-4 text-zinc-600" />
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 flex items-center justify-center text-[11px] font-medium tabular-nums text-white bg-red-600 rounded-full ring-2 ring-white">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </button>
          {openNotif && (
            <>
              {/* ⚠️ SUR TÉLÉPHONE, LE PANNEAU PREND TOUTE LA LARGEUR sous la barre (une
                  feuille), au lieu d'un menu de 320 px accroché à la cloche qui sortait
                  de l'écran ; à partir de sm, le menu d'avant. Cyprien, 21/09/2026. */}
              <div className="fixed inset-x-3 top-[4.5rem] z-50 max-h-[70vh] overflow-y-auto rounded-xl border border-zinc-200 bg-white shadow-[0_8px_24px_rgba(0,0,0,0.08)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 sm:max-h-[26rem]">
                <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-100 sticky top-0 bg-white">
                  <span className="font-semibold text-sm text-zinc-900">{t("topbar.notifs")}</span>
                  <span className="flex items-center gap-2">
                    {unread > 0 && (
                      <button onClick={markAllRead} className="text-xs text-emerald-600 hover:text-emerald-700 flex items-center gap-1">
                        <CheckCheck className="w-3.5 h-3.5" /> {t("topbar.markAll")}
                      </button>
                    )}
                    {/* La croix qui manquait : fermer sans avoir à viser le voile. */}
                    <button onClick={() => setOpenNotif(false)} aria-label={t("topbar.close")} className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
                      <X className="w-4 h-4" />
                    </button>
                  </span>
                </div>
                {loadingNotif ? (
                  <div className="p-6 text-center text-sm text-zinc-400">{t("topbar.loading")}</div>
                ) : entrees.length === 0 ? (
                  <div className="p-8 text-center text-sm text-zinc-400"><Bell className="w-8 h-8 mx-auto mb-2 text-zinc-200" />{t("topbar.noNotif")}</div>
                ) : (
                  <ul className="divide-y divide-zinc-50">
                    {entrees.map((e) => {
                      const Icone = IconeDe[e.type];
                      return (
                        <li key={e.cle} className={`flex gap-3 px-4 py-3 ${e.lue ? "" : "bg-emerald-50/40"}`}>
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600"><Icone className="h-3.5 w-3.5" /></span>
                          {/* Notification sociale : un clic ouvre la séance, commentaires dépliés. */}
                          {e.lien ? (
                            <Link href={e.lien} onClick={() => setOpenNotif(false)} className="min-w-0 flex-1 rounded-md hover:opacity-80">
                            <div className="text-sm font-medium text-zinc-900 truncate">{e.titre}</div>
                            {e.corps && <div className="text-xs text-zinc-500 line-clamp-2">{e.corps}</div>}
                            {/* Texte du modèle (analyse de séance, séance proposée par IA et publiée
                                par l'éditeur) : la mention dans la langue du coureur (règlement IA,
                                art. 50 ; audit juridique du 30/11/2026). */}
                            {e.ia && <div data-ai-generated className="text-[11px] text-zinc-500 mt-0.5">{e.type !== "plan" ? mentionIa(lang) : e.iaPartiel ? mentionPlanIaPartiel(lang) : mentionPlanIa(lang)}</div>}
                            <div className="text-[11px] text-zinc-500 mt-0.5">{timeAgo(e.at, lang)}</div>
                            </Link>
                          ) : (
                            <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium text-zinc-900 truncate">{e.titre}</div>
                            {e.corps && <div className="text-xs text-zinc-500 line-clamp-2">{e.corps}</div>}
                            {/* Texte du modèle (analyse de séance, séance proposée par IA et publiée
                                par l'éditeur) : la mention dans la langue du coureur (règlement IA,
                                art. 50 ; audit juridique du 30/11/2026). */}
                            {e.ia && <div data-ai-generated className="text-[11px] text-zinc-500 mt-0.5">{e.type !== "plan" ? mentionIa(lang) : e.iaPartiel ? mentionPlanIaPartiel(lang) : mentionPlanIa(lang)}</div>}
                            <div className="text-[11px] text-zinc-500 mt-0.5">{timeAgo(e.at, lang)}</div>
                            </div>
                          )}
                          {/* Une croix par entrée : elle disparaît, et ne revient pas. */}
                          <button onClick={() => ecarter(e.cle)} aria-label={t("topbar.dismiss")} className="-mr-1 h-6 w-6 shrink-0 self-start rounded-md text-zinc-300 hover:bg-zinc-100 hover:text-zinc-600">
                            <X className="mx-auto h-3.5 w-3.5" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>

        {/* Avatar + nom → menu */}
        <div ref={menuRef} className="relative">
          <button
            onClick={() => { setOpenMenu((v) => !v); setOpenNotif(false); }}
            className="flex items-center gap-2.5 pl-1 pr-2 py-1 rounded-2xl hover:bg-zinc-50 transition-colors"
          >
            <div className="w-9 h-9 rounded-full overflow-hidden flex items-center justify-center font-medium text-sm" style={{ background: ac.bg, color: ac.fg }}>
              {avatarSrc
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={avatarSrc} alt="" className="w-full h-full object-cover" />
                : initial}
            </div>
            {name && (
              <span className="hidden flex-col items-start pr-1 leading-tight sm:flex">
                <span className="text-sm font-semibold text-zinc-800">{name.split(" ")[0]}</span>
                <span className="text-[11px] text-zinc-500">{levelLabel}</span>
              </span>
            )}
          </button>
          {openMenu && (
            <>
              <div className="absolute right-0 mt-2 w-56 rounded-xl border border-zinc-200 bg-white shadow-[0_8px_24px_rgba(0,0,0,0.08)] z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-zinc-100">
                  <div className="text-sm font-semibold text-zinc-900 truncate">{name || t("topbar.account")}</div>
                  {email && <div className="text-xs text-zinc-400 truncate">{email}</div>}
                </div>
                <Link href="/dashboard/profile" onClick={() => setOpenMenu(false)} className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-zinc-700 hover:bg-zinc-50 transition-colors">
                  <User className="w-4 h-4 text-zinc-400" /> {t("nav.profile")}
                </Link>
                <Link href="/dashboard/settings" onClick={() => setOpenMenu(false)} className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-zinc-700 hover:bg-zinc-50 transition-colors">
                  <Settings className="w-4 h-4 text-zinc-400" /> {t("nav.settings")}
                </Link>
                <button data-reseau onClick={signOut} className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 border-t border-zinc-100 transition-colors">
                  <LogOut className="w-4 h-4" /> {t("nav.logout")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
