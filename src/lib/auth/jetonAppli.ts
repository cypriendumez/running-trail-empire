/**
 * CE QUE L'APPLI DES STORES ENVOIE À LA PLACE D'UN JETON CLOUDFLARE (22/12/2026).
 *
 * L'appli n'affiche plus la case « Vérifiez que vous êtes humain ». Elle envoie cette valeur, et le
 * serveur décide (`lib/auth/antiRobotAppli`). Ce n'est PAS un secret et cela ne prouve rien : un
 * robot peut l'envoyer aussi. Ce qui protège, ce sont les plafonds, puis le retour de la case.
 */
export const JETON_APPLI = "appli-pacevo";
