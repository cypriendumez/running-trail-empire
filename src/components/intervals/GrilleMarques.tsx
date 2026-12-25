"use client";

import { Check } from "lucide-react";
import { FOCUS } from "@/app/onboarding/habillage";
import { MARQUES, type MarqueId } from "@/app/onboarding/marquesMontre";

type Tr = (k: string, v?: Record<string, string | number>) => string;

/** « Quelle montre portes-tu ? » : au questionnaire, et sur la carte « Relie ta montre » quand la marque n'est pas connue. */
export function GrilleMarques({ tr, cid, marque, onMarque, sansAucune = false, sansAide = false }: {
  tr: Tr;
  cid: string;
  marque: MarqueId | null;
  onMarque: (m: MarqueId) => void;
  /** Pacevo est déjà autorisé : « Je n'ai pas de montre » ne mènerait à rien. */
  sansAucune?: boolean;
  /** Au questionnaire, le geste est le même pour toutes les marques : « tu ne verras que les étapes de ta marque » y serait faux. */
  sansAide?: boolean;
}) {
  return (
    <>
      <h2 id={`${cid}-marque-t`} className="text-[15px] font-semibold text-zinc-900">{tr("mQ")}</h2>
      {!sansAide && <p id={`${cid}-marque-a`} className="mt-1 text-sm leading-relaxed text-zinc-500">{tr("mQAide")}</p>}
      <div role="radiogroup" aria-labelledby={`${cid}-marque-t`} aria-describedby={sansAide ? undefined : `${cid}-marque-a`}
        className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {MARQUES.filter((x) => !sansAucune || x.id !== "aucune").map((x) => {
          const oid = `${cid}-marque-${x.id}`;
          const coche = marque === x.id;
          const libelle = x.nom ?? tr(x.id === "autre" ? "mAutre" : "mAucune");
          return (
            <label key={x.id} htmlFor={oid} className={`relative cursor-pointer ${x.id === "aucune" ? "col-span-2 sm:col-span-3" : ""}`}>
              <input id={oid} type="radio" name={`${cid}-marque`} value={x.id} checked={coche}
                onChange={() => onMarque(x.id)} className="peer sr-only" />
              <span className={`flex flex-col items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-center transition-colors hover:border-zinc-300 peer-checked:border-emerald-600 peer-checked:bg-emerald-50 peer-checked:ring-1 peer-checked:ring-emerald-600 ${x.id === "aucune" ? "min-h-11 py-2" : "h-[4.5rem]"} ${FOCUS}`}>
                {x.logo
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={x.logo} alt={libelle} className="h-5 w-auto max-w-[104px] object-contain" />
                  : <span className={`text-sm ${x.id === "aucune" ? "font-medium text-zinc-600" : "font-semibold text-zinc-800"}`}>{libelle}</span>}
                {x.id === "autre" && <span className="text-xs text-zinc-500">{tr("mAutreEx")}</span>}
              </span>
              {coche && <Check aria-hidden="true" className="absolute right-2 top-2 h-4 w-4 text-emerald-700" />}
            </label>
          );
        })}
      </div>
    </>
  );
}
