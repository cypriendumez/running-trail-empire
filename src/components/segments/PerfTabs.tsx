"use client";
// ─────────────────────────────────────────────────────────────────────────────
//  Sous-onglets « Performances ».
//
//  Activités, Vitrine et Segments occupaient autant d'entrées de la
//  barre latérale pour un même sujet : ce que l'athlète a parcouru.
//
//  Le survol 3D n'a PLUS d'onglet : on y accède par la flèche posée sur la carte d'une
//  séance, comme chez Strava. Un onglet obligeait à rechoisir la sortie qu'on venait
//  justement d'ouvrir ; la flèche, elle, survole CELLE qu'on regarde. On reprend le
//  motif déjà en place sur l'onglet Santé — une seule entrée de menu, une rangée
//  d'onglets en haut de page — plutôt que d'allonger encore le menu.
// ─────────────────────────────────────────────────────────────────────────────
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Trophy, Route } from "lucide-react";
import { useT } from "@/lib/i18n/LanguageProvider";
import { SEGMENTS_T, type TextesSegments } from "./segmentsI18n";

const ONGLETS: { href: string; cle: keyof TextesSegments; icon: typeof Activity }[] = [
  { href: "/dashboard/activites", cle: "ongletActivites", icon: Activity },
  { href: "/dashboard/trophees", cle: "ongletVitrine", icon: Trophy },
  { href: "/dashboard/segments", cle: "ongletSegments", icon: Route },
];

export function PerfTabs() {
  const pathname = usePathname();
  const { lang } = useT();
  const d = SEGMENTS_T[lang] ?? SEGMENTS_T.fr;
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-zinc-100 p-1">
      {ONGLETS.map(({ href, cle, icon: Icon }) => {
        const actif = pathname === href || pathname.startsWith(href + "/");
        return (
          <Link key={href} href={href}
            className={`flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              actif ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-700"}`}>
            <Icon className="h-4 w-4" />
            {d[cle]}
          </Link>
        );
      })}
    </div>
  );
}
