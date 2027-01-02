"use client";

import { textesIAEnPause } from "@/lib/ai/pauseIA";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, User, Settings, LogOut, ChevronLeft, Crown, ShieldCheck } from "lucide-react";
import { deconnexion } from "@/lib/auth/deconnexion";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils/cn";
import { useState } from "react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { Logo } from "@/components/brand/Logo";
import { Wordmark } from "@/components/brand/Wordmark";
import { NAV_GROUPES, estActive } from "./navigation";

// ⚠️ CET ENCART PROMETTAIT « Plans IA illimités, Ghost Runner, Trail Builder complet » :
// aucun plan IA n'existe à la demande, et le Ghost Runner est ouvert au gratuit. Il ne
// s'affiche qu'aux comptes gratuits : il doit dire ce qu'une formule DÉBLOQUE vraiment
// (réécrit le 28/09/2026, avec le coach avancé de Premium).
const PREMIUM_CARD: Record<string, { title: string; sub: string }> = {
  fr: { title: "Débloque ton coach", sub: "Avec Premium : un plan adapté à tes données, tes séances sur ta montre et le coach IA avancé." },
  en: { title: "Unlock your coach", sub: "With Premium: a plan adapted to your data, your sessions on your watch and the advanced AI coach." },
  de: { title: "Schalte deinen Coach frei", sub: "Mit Premium: ein Plan, der sich an deine Daten anpasst, deine Einheiten auf der Uhr und der erweiterte KI-Coach." },
  es: { title: "Desbloquea tu coach", sub: "Con Premium: un plan adaptado a tus datos, tus sesiones en el reloj y el coach IA avanzado." },
  pt: { title: "Desbloqueia o teu coach", sub: "Com Premium: um plano adaptado aos teus dados, os teus treinos no relógio e o coach IA avançado." },
};

/** Textes IA en pause (lib/ai/pauseIA) : l'encart ne vend pas un coach IA à l'arrêt. */
const PREMIUM_SANS_IA: Record<string, string> = {
  fr: "Avec Premium : un plan adapté à tes données et tes séances sur ta montre.",
  en: "With Premium: a plan adapted to your data and your sessions on your watch.",
  de: "Mit Premium: ein Plan, der sich an deine Daten anpasst, und deine Einheiten auf der Uhr.",
  es: "Con Premium: un plan adaptado a tus datos y tus sesiones en el reloj.",
  pt: "Com Premium: um plano adaptado aos teus dados e os teus treinos no relógio.",
};

/**
 * `estEditeur` est calculé PAR LE SERVEUR et transmis — il n'est volontairement pas
 * déduit ici. ⚠️ Ce composant s'exécute dans le navigateur, où `process.env` est vide :
 * relire la liste des administrateurs sur place aurait retombé sur le seul propriétaire
 * historique, et masqué le lien à une adresse pourtant autorisée. La propriété est
 * OBLIGATOIRE pour qu'aucun futur appel ne puisse l'oublier et faire disparaître le lien
 * en silence.
 */
export function Sidebar({ profile, unreadMessages = 0, estEditeur }: { profile: Record<string, unknown> | null; unreadMessages?: number; estEditeur: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t, lang } = useT();
  const [collapsed, setCollapsed] = useState(false);
  /**
   * ⚠️ SUR MOBILE, CETTE BARRE N'EXISTE PAS. Elle a d'abord mangé 62 % de l'écran (232 px
   * dans le flux sur 375), puis est devenue un tiroir hors-champ ouvert par un bouton ☰.
   * Depuis le 21/09/2026 la navigation téléphone est une barre d'onglets en bas d'écran
   * (`MobileTabBar`, façon Strava) : cette colonne est donc `hidden md:flex`, et ne prend
   * AUCUNE largeur au contenu sous `md`. Les deux lisent la même liste (`navigation.ts`).
   */
  const tier = String(profile?.subscription_tier ?? "free");
  // ⚠️ L'espace coach existait sans qu'aucun lien n'y mène : six pages protégées,
  // absentes de cette barre, atteignables seulement en tapant l'adresse. Masquer ce lien
  // ne protège RIEN — la vraie barrière est le `redirect()` du layout /admin, côté
  // serveur. Il évite juste d'afficher une porte qu'on ne peut pas ouvrir.
  const pc = PREMIUM_CARD[lang] ?? PREMIUM_CARD.fr;

  async function signOut() {
    await deconnexion();
    router.push("/login");
  }

  const NavItem = ({ href, icon: Icon, label }: { href: string; icon: typeof LayoutDashboard; label: React.ReactNode }) => {
    const active = estActive(pathname, href);
    // Pastille de messages non lus — masquée quand on consulte déjà la messagerie.
    const count = href === "/dashboard/messages" && pathname !== "/dashboard/messages" ? unreadMessages : 0;
    return (
      <Link
        href={href}
        title={typeof label === "string" && collapsed ? label : undefined}
        className={cn(
          // Rangée de 36 px, état actif = une marche de surface et un filet (passe « unslop »,
          // 06/11/2026) : plus d'aplat noir ni de barre verte.
          "group relative flex h-9 items-center gap-2.5 px-2.5 rounded-lg text-sm transition-colors",
          active ? "bg-zinc-100 font-medium text-zinc-900 shadow-[inset_0_0_0_1px_rgba(24,24,27,0.06)]" : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900",
        )}
      >
        <span className="relative flex-shrink-0">
          <Icon className={cn("w-[18px] h-[18px]", active ? "text-zinc-900" : "text-zinc-400 group-hover:text-zinc-600")} strokeWidth={1.5} />
          {count > 0 && collapsed && (
            <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[11px] font-medium text-white ring-2 ring-white">{count > 9 ? "9+" : count}</span>
          )}
        </span>
        {!collapsed && <span className="flex-1">{label}</span>}
        {!collapsed && count > 0 && (
          <span className="ml-auto flex h-5 min-w-[20px] items-center justify-center rounded-md bg-emerald-600 px-1.5 text-[11px] font-medium tabular-nums text-white">{count > 99 ? "99+" : count}</span>
        )}
      </Link>
    );
  };

  return (
    <aside className={cn(
      // ⚠️ `transition` ANIMAIT TOUT, sur un élément pleine hauteur : chaque image
      // recalculait la mise en page de la barre entière. On ne déclare que la seule
      // propriété qui change réellement — la largeur du repli.
      "hidden md:flex sticky top-0 h-screen shrink-0 flex-col border-r border-zinc-100 bg-white transition-[width] duration-300 ease-out",
      // ⚠️ LARGEURS PRÉFIXÉES `md:` : une largeur nue s'appliquerait aussi au téléphone.
      collapsed ? "md:w-[76px]" : "md:w-[232px]",
    )}>
      {/* Logo → retour au tableau de bord */}
      <Link
        href="/dashboard"
        title={t("nav.dashboard")}
        className="h-16 flex items-center px-4 border-b border-zinc-100 hover:bg-zinc-50 transition-colors"
      >
        <Logo size={36} className="flex-shrink-0" />
        {!collapsed && <Wordmark className="ml-3 text-lg" />}
      </Link>

      {/* Nav */}
      <nav className="flex-1 px-3 py-3 overflow-y-auto">
        {NAV_GROUPES.map((g, gi) => (
          <div key={gi} className={gi > 0 ? "mt-6" : ""}>
            {g.titleKey && !collapsed && (
              <div className="px-2.5 mb-2 text-xs font-medium text-zinc-400 first-letter:uppercase">{t(g.titleKey)}</div>
            )}
            {g.titleKey && collapsed && gi > 0 && <div className="mx-3 mb-2 border-t border-zinc-100" />}
            <div className="space-y-0.5">
              {g.items.map((it) => <NavItem key={it.href} href={it.href} icon={it.icon} label={t(it.tk)} />)}
            </div>
          </div>
        ))}
      </nav>

      {/* Encart Premium — comptes gratuits uniquement (comme la maquette) */}
      {!collapsed && tier === "free" && (
        <div className="px-3 pb-1">
          <Link href="/pricing" className="block rounded-xl border border-zinc-200/80 bg-white p-3 transition-colors hover:border-zinc-300">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 flex-shrink-0 text-zinc-400" strokeWidth={1.5} />
              <span className="text-sm font-medium text-zinc-900">{pc.title}</span>
            </div>
            <p className="mt-1 text-xs leading-snug text-zinc-500">{textesIAEnPause() ? PREMIUM_SANS_IA[lang] ?? PREMIUM_SANS_IA.fr : pc.sub}</p>
          </Link>
        </div>
      )}

      {/* Footer */}
      <div className="p-3 border-t border-zinc-100 space-y-0.5">
        {estEditeur && (
          <Link href="/admin"
            className="flex h-9 items-center gap-2.5 px-2.5 rounded-lg text-sm font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 transition-colors">
            <ShieldCheck className="w-[18px] h-[18px] flex-shrink-0" strokeWidth={1.5} />
            {!collapsed && "Espace coach"}
          </Link>
        )}
        <NavItem href="/dashboard/profile" icon={User} label={t("nav.profile")} />
        <Link href="/dashboard/settings"
          className="group flex h-9 items-center gap-2.5 px-2.5 rounded-lg text-sm text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 transition-colors">
          <Settings className="w-[18px] h-[18px] flex-shrink-0 text-zinc-400 group-hover:text-zinc-600" strokeWidth={1.5} />
          {!collapsed && t("nav.settings")}
        </Link>
        <button data-reseau onClick={signOut}
          className="group w-full flex h-9 items-center gap-2.5 px-2.5 rounded-lg text-sm text-zinc-600 hover:bg-zinc-50 hover:text-red-700 transition-colors">
          <LogOut className="w-[18px] h-[18px] flex-shrink-0 text-zinc-400 group-hover:text-red-600" strokeWidth={1.5} />
          {!collapsed && t("nav.logout")}
        </button>
        <button onClick={() => setCollapsed(!collapsed)}
          className="w-full flex h-9 items-center gap-2.5 px-2.5 rounded-lg text-xs text-zinc-400 hover:bg-zinc-50 hover:text-zinc-600 transition-colors">
          <ChevronLeft className={cn("w-4 h-4 transition-transform flex-shrink-0", collapsed && "rotate-180")} />
          {!collapsed && t("nav.collapse")}
        </button>
      </div>
    </aside>
  );
}
