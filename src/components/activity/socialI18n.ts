import type { Lang } from "@/lib/i18n/base";

/** Les textes du social des séances (onglets Moi / Amis, likes, commentaires, mentions). */
export const SOCIAL_I18N: Record<Lang, {
  moi: string; amis: string;
  aimer: string; aime: string; commenter: string;
  premier: string; aimePar1: string; aimePar2: string; aimeParN: string;
  masquer: string; masquee: string; montrer: string; masqueeAide: string;
  ecrire: string; envoyer: string; aucun: string; panne: string; mentionAide: string;
  amisVide: string; amisVideSous: string; trouver: string; amisAucuneSeance: string; amisPanne: string;
  amisSous: string; plus: string; prive: string;
  erreurPrive: string; erreurGrossier: string; supprimer: string; publiee: string; tropVite: string; seanceIntrouvable: string; seancePanne: string; retourAmis: string;
}> = {
  fr: {
    moi: "Moi", amis: "Amis",
    aimer: "J'aime", aime: "Aimé", commenter: "Commenter",
    premier: "Sois le premier à aimer", aimePar1: "Aimé par {a}", aimePar2: "Aimé par {a} et {b}", aimeParN: "Aimé par {a} et {n} autres",
    masquer: "Masquer à mes abonnés", masquee: "Masquée à tes abonnés", montrer: "Montrer", masqueeAide: "Personne d'autre que toi ne voit cette séance.",
    ecrire: "Écris un commentaire… (@ pour mentionner)", envoyer: "Envoyer", aucun: "Aucun commentaire pour l'instant.", panne: "Commentaires momentanément indisponibles.", mentionAide: "Mentionner",
    amisVide: "Tu ne suis encore personne", amisVideSous: "Suis tes amis pour voir leurs séances ici, les aimer et les commenter.", trouver: "Trouver des amis",
    amisAucuneSeance: "Tes amis n'ont encore aucune séance visible.", amisPanne: "Le fil de tes amis est momentanément indisponible. Réessaie dans un instant.",
    amisSous: "Les séances des coureurs que tu suis, la plus récente en premier.", plus: "Séances plus anciennes", prive: "Le tracé GPS n'est jamais montré aux autres.", erreurPrive: "Ce compte est privé : seuls ses amis peuvent commenter.", erreurGrossier: "Ce commentaire contient un mot qui n'a pas sa place ici.", supprimer: "Supprimer le commentaire", publiee: "Séance publiée dans le Club : change sa visibilité depuis ta publication.", tropVite: "Doucement : trop de commentaires d'affilée. Réessaie dans une minute.", seanceIntrouvable: "Cette séance n'existe plus ou ne t'est pas visible.", seancePanne: "Cette séance est momentanément indisponible. Réessaie dans un instant.", retourAmis: "Retour au fil de tes amis",
  },
  en: {
    moi: "Me", amis: "Friends",
    aimer: "Like", aime: "Liked", commenter: "Comment",
    premier: "Be the first to like", aimePar1: "Liked by {a}", aimePar2: "Liked by {a} and {b}", aimeParN: "Liked by {a} and {n} others",
    masquer: "Hide from my followers", masquee: "Hidden from your followers", montrer: "Show", masqueeAide: "Nobody but you can see this session.",
    ecrire: "Write a comment… (@ to mention)", envoyer: "Send", aucun: "No comments yet.", panne: "Comments are temporarily unavailable.", mentionAide: "Mention",
    amisVide: "You're not following anyone yet", amisVideSous: "Follow your friends to see their sessions here, like them and comment.", trouver: "Find friends",
    amisAucuneSeance: "Your friends have no visible sessions yet.", amisPanne: "Your friends' feed is temporarily unavailable. Try again in a moment.",
    amisSous: "Sessions from the runners you follow, newest first.", plus: "Older sessions", prive: "GPS tracks are never shown to others.", erreurPrive: "This account is private: only friends can comment.", erreurGrossier: "This comment contains a word that has no place here.", supprimer: "Delete comment", publiee: "This session is posted in the Club: change its visibility from your post.", tropVite: "Slow down: too many comments in a row. Try again in a minute.", seanceIntrouvable: "This session no longer exists or isn't visible to you.", seancePanne: "This session is temporarily unavailable. Try again in a moment.", retourAmis: "Back to your friends' feed",
  },
  de: {
    moi: "Ich", amis: "Freunde",
    aimer: "Gefällt mir", aime: "Gefällt dir", commenter: "Kommentieren",
    premier: "Sei der Erste, dem es gefällt", aimePar1: "Gefällt {a}", aimePar2: "Gefällt {a} und {b}", aimeParN: "Gefällt {a} und {n} weiteren",
    masquer: "Vor Followern verbergen", masquee: "Vor deinen Followern verborgen", montrer: "Zeigen", masqueeAide: "Niemand außer dir sieht diese Einheit.",
    ecrire: "Schreib einen Kommentar … (@ zum Erwähnen)", envoyer: "Senden", aucun: "Noch keine Kommentare.", panne: "Kommentare sind gerade nicht verfügbar.", mentionAide: "Erwähnen",
    amisVide: "Du folgst noch niemandem", amisVideSous: "Folge deinen Freunden, um ihre Einheiten hier zu sehen, zu liken und zu kommentieren.", trouver: "Freunde finden",
    amisAucuneSeance: "Deine Freunde haben noch keine sichtbaren Einheiten.", amisPanne: "Der Feed deiner Freunde ist gerade nicht verfügbar. Versuch es gleich noch einmal.",
    amisSous: "Einheiten der Läufer, denen du folgst, die neueste zuerst.", plus: "Ältere Einheiten", prive: "GPS-Strecken werden anderen nie gezeigt.", erreurPrive: "Dieses Konto ist privat: Nur Freunde können kommentieren.", erreurGrossier: "Dieser Kommentar enthält ein Wort, das hier nichts zu suchen hat.", supprimer: "Kommentar löschen", publiee: "Diese Einheit ist im Club veröffentlicht: Ändere die Sichtbarkeit in deinem Beitrag.", tropVite: "Langsam: zu viele Kommentare hintereinander. Versuch es in einer Minute noch einmal.", seanceIntrouvable: "Diese Einheit gibt es nicht mehr oder sie ist für dich nicht sichtbar.", seancePanne: "Diese Einheit ist gerade nicht verfügbar. Versuch es gleich noch einmal.", retourAmis: "Zurück zum Feed deiner Freunde",
  },
  es: {
    moi: "Yo", amis: "Amigos",
    aimer: "Me gusta", aime: "Te gusta", commenter: "Comentar",
    premier: "Sé el primero en dar me gusta", aimePar1: "Le gusta a {a}", aimePar2: "Les gusta a {a} y {b}", aimeParN: "Les gusta a {a} y {n} más",
    masquer: "Ocultar a mis seguidores", masquee: "Oculta a tus seguidores", montrer: "Mostrar", masqueeAide: "Nadie más que tú ve esta sesión.",
    ecrire: "Escribe un comentario… (@ para mencionar)", envoyer: "Enviar", aucun: "Aún no hay comentarios.", panne: "Comentarios no disponibles por el momento.", mentionAide: "Mencionar",
    amisVide: "Aún no sigues a nadie", amisVideSous: "Sigue a tus amigos para ver aquí sus sesiones, darles me gusta y comentarlas.", trouver: "Buscar amigos",
    amisAucuneSeance: "Tus amigos aún no tienen sesiones visibles.", amisPanne: "El feed de tus amigos no está disponible por el momento. Inténtalo de nuevo en un instante.",
    amisSous: "Las sesiones de los corredores que sigues, la más reciente primero.", plus: "Sesiones anteriores", prive: "El recorrido GPS nunca se muestra a los demás.", erreurPrive: "Esta cuenta es privada: solo sus amigos pueden comentar.", erreurGrossier: "Este comentario contiene una palabra que no tiene cabida aquí.", supprimer: "Eliminar comentario", publiee: "Esta sesión está publicada en el Club: cambia su visibilidad desde tu publicación.", tropVite: "Más despacio: demasiados comentarios seguidos. Inténtalo de nuevo en un minuto.", seanceIntrouvable: "Esta sesión ya no existe o no es visible para ti.", seancePanne: "Esta sesión no está disponible por el momento. Inténtalo de nuevo en un instante.", retourAmis: "Volver al feed de tus amigos",
  },
  pt: {
    moi: "Eu", amis: "Amigos",
    aimer: "Gosto", aime: "Gostaste", commenter: "Comentar",
    premier: "Sê o primeiro a gostar", aimePar1: "{a} gostou", aimePar2: "{a} e {b} gostaram", aimeParN: "{a} e mais {n} gostaram",
    masquer: "Ocultar aos meus seguidores", masquee: "Oculto aos teus seguidores", montrer: "Mostrar", masqueeAide: "Ninguém além de ti vê este treino.",
    ecrire: "Escreve um comentário… (@ para mencionar)", envoyer: "Enviar", aucun: "Ainda sem comentários.", panne: "Comentários temporariamente indisponíveis.", mentionAide: "Mencionar",
    amisVide: "Ainda não segues ninguém", amisVideSous: "Segue os teus amigos para veres aqui os treinos deles, gostar e comentar.", trouver: "Encontrar amigos",
    amisAucuneSeance: "Os teus amigos ainda não têm treinos visíveis.", amisPanne: "O feed dos teus amigos está temporariamente indisponível. Tenta de novo daqui a pouco.",
    amisSous: "Os treinos dos corredores que segues, o mais recente primeiro.", plus: "Treinos mais antigos", prive: "O percurso GPS nunca é mostrado aos outros.", erreurPrive: "Esta conta é privada: só os amigos podem comentar.", erreurGrossier: "Este comentário contém uma palavra que não tem lugar aqui.", supprimer: "Eliminar comentário", publiee: "Este treino está publicado no Clube: muda a visibilidade a partir da tua publicação.", tropVite: "Calma: demasiados comentários seguidos. Tenta de novo daqui a um minuto.", seanceIntrouvable: "Este treino já não existe ou não está visível para ti.", seancePanne: "Este treino está temporariamente indisponível. Tenta de novo daqui a pouco.", retourAmis: "Voltar ao feed dos teus amigos",
  },
};

export const remplir = (s: string, v: Record<string, string | number>): string =>
  s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/**
 * « Aimé par A », « A et B », « A et n autres ». `nbAimeurs` : les AUTRES qui ont aimé,
 * bloqués exclus (compté par le serveur) ; `aimeurs` : les premiers d'entre eux. Rien
 * à dire (aucun autre, ou ma propre séance sans like) : `null`.
 */
export function phraseAimes(L: (typeof SOCIAL_I18N)[Lang], o: { nbAimeurs: number; aimeurs: readonly { nom: string }[]; mien: boolean; aime: boolean }): string | null {
  const [a, b] = o.aimeurs;
  if (o.nbAimeurs <= 0 || !a) return o.mien || o.aime ? null : L.premier;
  if (o.nbAimeurs === 1) return remplir(L.aimePar1, { a: a.nom });
  if (o.nbAimeurs === 2 && b) return remplir(L.aimePar2, { a: a.nom, b: b.nom });
  return remplir(L.aimeParN, { a: a.nom, n: o.nbAimeurs - 1 });
}
