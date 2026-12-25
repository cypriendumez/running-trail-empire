import { normLang } from "@/lib/i18n/base";

/**
 * LA LANGUE D'UN COMPTE NEUF, ÉCRITE À LA FIN DU QUESTIONNAIRE (17/12/2026).
 *
 * `profiles.preferred_language` n'était écrite ni à l'inscription ni au questionnaire : la colonne
 * garde son défaut « fr », que le layout du tableau de bord lit, et `LanguageProvider` réécrit
 * alors le cookie en français. Un examinateur anglophone remplissait le questionnaire en anglais
 * et tombait sur un tableau de bord en français.
 *
 * ⚠️ SANS ÉCRASER UNE LANGUE DÉJÀ CHOISIE : on n'écrit que si la colonne est vide ou au défaut
 * « fr » (filtre côté base, pas une lecture puis une écriture). En français, rien à écrire.
 * ⚠️ Écriture SÉPARÉE (colonne posée à la main en base : une colonne absente ferait rejeter
 * tout l'update du profil) et dont l'`error` est RENDUE à l'appelant.
 */
type ClientProfils = {
  from(t: "profiles"): {
    update(v: { preferred_language: string }): {
      eq(c: "id", v: string): {
        or(filtre: string): PromiseLike<{ error: { code?: string; message: string } | null }>;
      };
    };
  };
};

export async function ecrireLangueInscription(
  sb: ClientProfils,
  userId: string,
  lang: string,
): Promise<{ ecrite: boolean; error: { code?: string; message: string } | null }> {
  const langue = normLang(lang);
  if (langue === "fr") return { ecrite: false, error: null };
  const { error } = await sb.from("profiles")
    .update({ preferred_language: langue })
    .eq("id", userId)
    .or("preferred_language.is.null,preferred_language.eq.fr");
  return { ecrite: !error, error };
}
