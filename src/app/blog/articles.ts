/**
 * LE CORPS DES ARTICLES DU BLOG.
 *
 * Le blog affichait huit cartes avec un temps de lecture, une date et un auteur, alors
 * qu'AUCUN article n'existait et que tous les liens menaient à /signup. La page a été
 * rendue honnête le 21/08/2026 (badge « Sujet à venir ») ; ce fichier est la suite.
 * Les HUIT articles sont écrits — trois d'abord, les cinq autres dans la foulée — et
 * `SLUG_PAR_CLE` reste le seul juge : une carte n'est cliquable que si son texte existe
 * ici. Si tu ajoutes un sujet à `blogI18n` sans l'écrire ici, il portera son badge tout
 * seul, et c'est voulu.
 *
 * ⚠️ UN ARTICLE AJOUTÉ ICI A AUSSI SA LIGNE DANS `slugs.ts` (clé → adresse) ET SES CINQ
 * TITRES DANS `titres.ts` (copie exacte de ceux de `blogI18n.ts`). Ce sont ces deux
 * tables légères qui posent les liens vers l'article depuis l'accueil, les autres articles et
 * les pages de course (`maillage.ts`) : sans elle, l'article n'est lié que depuis /blog,
 * et Google ne le trouve pas (constat du 13/11/2026 : 4 articles indexés sur 17).
 * `tests/blog-maillage.test.ts` rougit tant que la ligne manque.
 *
 * ⚠️ DEUX TITRES ONT ÉTÉ RECADRÉS parce qu'ils promettaient l'impossible :
 *  · « UTMB 2026 : les 20 trails à ne pas manquer » annonçait une liste datée que
 *    personne n'avait dressée, et qui serait fausse en six mois → critères de choix ;
 *  · « Chaussures de trail : le comparatif IA selon ta foulée » annonçait que l'app
 *    analyse cadence, oscillation verticale et temps de contact au sol pour désigner
 *    une chaussure parmi « 200+ modèles ». CETTE FONCTIONNALITÉ N'EXISTE PAS →
 *    les paramètres qui décident vraiment. Écrire l'article a révélé la promesse.
 *
 * ── DEUX RÈGLES, ET ELLES NE SE NÉGOCIENT PAS ────────────────────────────────
 *
 * 1. AUCUN CHIFFRE DE RÉSULTAT QUI NE VIENNE D'UNE SOURCE CITÉE. Le blog annonçait
 *    « le plan qui a marché pour 2 300 coureurs », « une précision de 94 % », « testé
 *    6 semaines avec 80 coureurs ». Rien de tout cela n'existait : la base compte UN
 *    profil. Les chiffres qu'on lit ci-dessous viennent tous d'une publication dont le
 *    lien est en bas de l'article, et ils décrivent un CONSENSUS de littérature, jamais
 *    une performance de Pacevo.
 *
 * 2. CHAQUE RÉFÉRENCE A ÉTÉ VÉRIFIÉE UNE PAR UNE via l'API NCBI (esummary) :
 *    identifiant, année, revue et titre confirmés avant d'être écrits. Un lien qui
 *    « a l'air » d'exister n'est pas une source. Si tu en ajoutes une, fais de même :
 *      curl -s "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=<PMID>"
 *
 * ── LANGUE ───────────────────────────────────────────────────────────────────
 * Ce fichier porte la version FRANÇAISE, qui est la SOURCE : c'est elle qu'on écrit
 * d'abord, elle qui cite les publications, et elle qui sert de repli. Les traductions
 * vivent dans `articlesI18n.ts`, et elles sont PARTIELLES à dessein : un article non
 * traduit dans une langue s'affiche en français avec un bandeau qui le dit au lecteur
 * dans SA langue. On ne retient donc jamais un article français en attendant ses quatre
 * traductions, et on n'affiche jamais du français sans prévenir.
 *
 * ⚠️ Les SOURCES restent ici et NE SE TRADUISENT PAS : un titre de publication se cite
 * dans sa langue d'origine, sinon le lecteur ne le retrouve pas.
 */

export type Source = { label: string; url: string };
export type Bloc = { h?: string; p: string[] };

export type Article = {
  /** Segment d'URL. Ne jamais le changer une fois publié : un lien partagé le porte. */
  slug: string;
  /** Clé de `blogI18n` — le titre et le chapô de la carte restent traduits. */
  cle: string;
  /** Dernière révision du texte. Affichée : un article de fond se date. */
  maj: string;
  chapo: string;
  blocs: Bloc[];
  sources: Source[];
  /** Avertissement de santé, pour ce qui touche à l'alimentation ou à la blessure. */
  avertissement?: string;
};

export const ARTICLES: Article[] = [
  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "ia-coach-ce-quun-humain-ne-fait-pas",
    cle: "p1",
    maj: "21 août 2026",
    chapo:
      "On oppose souvent l'algorithme et l'entraîneur comme s'il fallait choisir. La vraie ligne de partage n'est pas l'intelligence : c'est la fréquence d'observation. Voici ce que chacun voit, et ce qu'aucun des deux ne voit.",
    blocs: [
      {
        h: "Ce qu'un entraîneur fait, et qu'aucun programme ne remplace",
        p: [
          "Un entraîneur lit un visage. Il entend dans une phrase que la séparation, le déménagement ou la nuit blanche pèsent plus que la charge d'entraînement. Il sait qu'un athlète qui dit « ça va » à la fin d'une séance de seuil ment une fois sur deux, et il sait lequel des deux.",
          "Il porte aussi une vision longue. Il décide qu'une saison sera sacrifiée pour la suivante, que tel objectif est prématuré, que celui-ci compte parce qu'il tient à cœur et qu'un athlète motivé encaisse ce qu'un athlète résigné refuse. Rien de tout cela ne se déduit d'une série de mesures.",
          "Enfin, il ajuste en direct. Une côte plus dure que prévu, un groupe qui part trop vite, une douleur au mollet au troisième kilomètre : il change la séance sur place, avec ce qu'il voit.",
        ],
      },
      {
        h: "Ce qu'un programme fait, et qu'aucun entraîneur ne peut faire",
        p: [
          "Il regarde toutes les nuits. Pas le lundi soir au téléphone : toutes les nuits, et après chaque séance. C'est la seule différence qui compte vraiment, et elle est structurelle — un entraîneur qui suit trente athlètes ne peut pas relire trente courbes de sommeil chaque matin, quel que soit son talent.",
          "Il ne se fatigue pas et n'a pas d'affect. Il ne surestime pas la séance qu'il a lui-même prescrite, ne se souvient pas mieux du dernier bon entraînement que des trois moyens, et n'a pas d'orgueil à défendre quand les données contredisent le plan.",
          "Il calcule sur des fenêtres qu'aucune mémoire ne tient. La charge chronique se construit sur des semaines, le rapport entre charge récente et charge de fond se lit sur un mois glissant. Ce sont des moyennes mobiles : elles se calculent, elles ne s'intuitionnent pas.",
        ],
      },
      {
        h: "La ligne de partage : la fréquence, pas l'intelligence",
        p: [
          "Un entraîneur observe par épisodes — une séance, un appel, un message. Un programme observe en continu, mais ne voit que ce qui est mesuré. Le premier a du contexte et peu de points de mesure ; le second a beaucoup de points de mesure et aucun contexte.",
          "C'est pour cela que l'opposition est mal posée. La question n'est pas « qui décide mieux » mais « qui voit quoi, et à quelle fréquence ». Un plan qui ne bouge qu'une fois par semaine ignore par construction ce qui s'est passé mardi soir.",
        ],
      },
      {
        h: "Ce que ça change dans une semaine réelle",
        p: [
          "Prenons une semaine ordinaire. Mardi, séance de seuil menée comme prévu. Mercredi, nuit courte et variabilité cardiaque nettement sous la normale. Jeudi, une séance de qualité était au programme.",
          "Sans relecture quotidienne, la séance de jeudi tient : elle a été écrite dimanche. Avec relecture quotidienne, elle est allégée, et la qualité est déplacée au samedi, quand les indicateurs sont revenus. Le volume de la semaine ne change presque pas ; c'est sa répartition qui change, et c'est elle qui décide de l'usure.",
          "Cette logique — piloter la progression de la charge plutôt que sa quantité brute — est au cœur des travaux de Tim Gabbett sur le paradoxe entre entraînement et blessure : ce sont souvent les hausses rapides de charge, plus que la charge élevée en elle-même, qui exposent l'athlète.",
        ],
      },
      {
        h: "La limite, et il faut la dire",
        p: [
          "Un programme décide à partir de ce qu'il mesure. Ce qu'il ne mesure pas n'existe pas pour lui : une douleur qui commence, un deuil, une charge mentale au travail, une chaussure en fin de vie. Il ne les verra jamais, et aucune version future ne les verra tant qu'ils ne passent pas par un capteur.",
          "Les indicateurs eux-mêmes demandent de la prudence. Martin Buchheit a montré que les mesures dérivées de la fréquence cardiaque ne racontent pas toutes la même histoire selon le contexte, le moment de la mesure et le type d'effort : une valeur isolée ne veut rien dire, c'est la tendance qui informe.",
          "La conclusion honnête n'est donc pas « l'algorithme remplace ». C'est : il regarde tous les jours ce qu'un humain ne peut regarder que par intermittence, et il ne comprend rien à ce qu'un humain saisit d'un coup d'œil. Le coureur qui progresse est celui qui donne à chacun ce qu'il sait faire.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Gabbett TJ. The training-injury prevention paradox. Br J Sports Med, 2016",
        url: "https://pubmed.ncbi.nlm.nih.gov/26758673/",
      },
      {
        label:
          "Buchheit M. Monitoring training status with HR measures: do all roads lead to Rome ? Front Physiol, 2014",
        url: "https://pubmed.ncbi.nlm.nih.gov/24578692/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "vfc-et-charge-voir-la-fatigue-arriver",
    cle: "p2",
    maj: "21 août 2026",
    chapo:
      "Trois courbes et une mesure du matin. Ce que chacune dit, ce qu'elle ne dit pas, et pourquoi c'est leur croisement — jamais une valeur isolée — qui permet d'alléger avant que ça casse.",
    blocs: [
      {
        h: "Les trois courbes : ce que CTL, ATL et TSB veulent dire",
        p: [
          "Le modèle utilisé par la plupart des plateformes d'entraînement descend des travaux d'Eric Banister sur la réponse à la charge. Il tient en trois nombres, tous dérivés de la même série de séances.",
          "La charge chronique, souvent notée CTL, est une moyenne mobile longue — de l'ordre de six semaines. C'est ta condition de fond : elle monte lentement, elle descend lentement, et elle représente ce que ton corps a l'habitude d'encaisser.",
          "La charge aiguë, ATL, est la même chose sur une fenêtre courte, de l'ordre de la semaine. C'est ta fatigue récente : elle monte vite après une grosse séance et redescend vite au repos.",
          "La fraîcheur, TSB, est simplement l'écart entre les deux. Négative, tu es en train d'encaisser plus que d'habitude. Positive, tu es reposé — et c'est ce qu'on cherche le jour d'une course, pas pendant la préparation.",
        ],
      },
      {
        h: "La variabilité cardiaque : ce qu'elle mesure vraiment",
        p: [
          "La variabilité de fréquence cardiaque, ou VFC, ne mesure pas la fatigue. Elle mesure l'écart entre deux battements successifs, qui reflète l'équilibre entre les deux branches du système nerveux autonome. Une VFC basse signale que ton organisme est en mode de mobilisation ; elle ne dit pas pourquoi.",
          "C'est une distinction qui change tout en pratique. Une nuit d'alcool, un début de rhume, une chambre trop chaude, un décalage horaire ou une contrariété font baisser la VFC exactement comme un entraînement trop dur. La mesure est vraie ; l'interprétation « je suis surentraîné » ne l'est pas.",
          "Deuxième précaution : une valeur isolée ne vaut rien. La VFC varie beaucoup d'un jour à l'autre chez la même personne. Ce qui informe, c'est l'écart à TA base — la moyenne de tes derniers jours — et la direction de la tendance. Buchheit insiste sur ce point : les indicateurs dérivés de la fréquence cardiaque doivent être lus dans leur contexte, pas isolément.",
        ],
      },
      {
        h: "Pourquoi il faut croiser les deux",
        p: [
          "Prises séparément, les deux familles d'indicateurs se trompent de façon prévisible.",
          "La charge seule ne sait rien de ta vie. Elle voit que tu as couru trois fois cette semaine ; elle ignore que tu as dormi cinq heures par nuit. Elle continuera donc à prescrire comme si tout allait bien.",
          "La VFC seule ne sait rien de ton entraînement. Elle voit un indicateur bas ; elle ne peut pas distinguer une grosse semaine assumée — où une fraîcheur négative est normale et souhaitée — d'une dérive vers l'épuisement.",
          "Croisées, elles se corrigent. Une fraîcheur négative avec une VFC stable, c'est une charge acceptée : le plan continue. Une fraîcheur négative avec une VFC qui décroche plusieurs jours de suite, c'est un signal d'alerte : on allège. Une VFC basse alors que la charge est faible n'a probablement rien à voir avec la course.",
        ],
      },
      {
        h: "Ce que Pacevo en fait, concrètement",
        p: [
          "Ces indicateurs remontent de ta montre via intervals.icu — sommeil, VFC, fréquence cardiaque au repos, charge de chaque séance. Avec Premium, Pacevo les relit chaque nuit et après tes entraînements, et réécrit le plan glissant des sept jours à venir quand ils changent.",
          "L'allègement ne consiste pas à supprimer la semaine. En pratique, il déplace la séance de qualité, raccourcit sa partie intense, ou remplace une sortie par un footing en endurance — le volume bouge peu, l'intensité bouge beaucoup.",
          "Et le calendrier écrit POURQUOI. C'est le point qui compte le plus à l'usage : un plan qu'on ne comprend pas, on le contourne. Un plan qui dit « ta variabilité est sous ta base depuis trois jours, la séance de seuil passe à samedi » se respecte.",
        ],
      },
      {
        h: "Ce que ça ne fait pas",
        p: [
          "Cela ne prédit pas une blessure. La progression de la charge est un facteur parmi d'autres — la biomécanique, le terrain, le matériel, l'historique de blessure et le sommeil comptent aussi, et rien de tout cela ne tient dans trois courbes.",
          "Cela ne remplace pas ton jugement. Une douleur qui s'installe, une gêne qui change ta foulée, une fatigue qui persiste malgré des indicateurs normaux : ce sont des motifs d'arrêt, quoi que dise un tableau de bord. Un modèle a toujours raison sur ce qu'il mesure et tort sur tout le reste.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Buchheit M. Monitoring training status with HR measures: do all roads lead to Rome ? Front Physiol, 2014",
        url: "https://pubmed.ncbi.nlm.nih.gov/24578692/",
      },
      {
        label:
          "Gabbett TJ. The training-injury prevention paradox. Br J Sports Med, 2016",
        url: "https://pubmed.ncbi.nlm.nih.gov/26758673/",
      },
      {
        label:
          "Helgerud J et al. Aerobic high-intensity intervals improve VO2max more than moderate training. Med Sci Sports Exerc, 2007",
        url: "https://pubmed.ncbi.nlm.nih.gov/17414804/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "ravitaillement-marathon-quoi-quand-combien",
    cle: "p7",
    maj: "21 août 2026",
    chapo:
      "Les recommandations de glucides pendant l'effort font l'objet d'un consensus assez stable dans la littérature. Voici ce qu'il dit, d'où viennent les chiffres, et pourquoi le point le plus important n'est pas la quantité mais l'entraînement de ton intestin.",
    avertissement:
      "Cet article résume des recommandations générales issues de publications scientifiques. Il ne remplace pas l'avis d'un médecin ou d'un diététicien, en particulier en cas de trouble digestif, de diabète, de grossesse ou de traitement en cours.",
    blocs: [
      {
        h: "Pourquoi le sujet existe",
        p: [
          "Le corps stocke une quantité limitée de glycogène — dans le foie et dans les muscles. Sur un effort d'endurance prolongé, cette réserve devient le facteur limitant bien avant les muscles eux-mêmes. C'est la cause physiologique de ce que les coureurs appellent le mur.",
          "Apporter des glucides pendant l'effort ne sert pas à « avoir de l'énergie » au sens vague : cela sert à épargner une réserve qu'on ne peut pas agrandir le jour J.",
        ],
      },
      {
        h: "Combien : ce que dit le consensus",
        p: [
          "La synthèse d'Asker Jeukendrup publiée dans Sports Med en 2014 propose une échelle selon la durée de l'effort plutôt qu'un chiffre unique. Autour de 30 à 60 grammes de glucides par heure pour un effort d'une à deux heures et demie ; jusqu'à environ 90 grammes par heure au-delà, mais à une condition précise, développée juste en dessous.",
          "La prise de position conjointe de l'American College of Sports Medicine sur la nutrition et la performance, publiée en 2016, va dans le même sens et resitue ces apports dans l'alimentation générale de l'athlète.",
          "Ces fourchettes sont larges à dessein. Le poids, l'allure, la chaleur et la tolérance individuelle déplacent le curseur, et l'écart entre deux coureurs de même niveau est considérable.",
        ],
      },
      {
        h: "La condition que tout le monde oublie : deux sucres, pas un",
        p: [
          "Le glucose passe la paroi intestinale par un transporteur qui sature — c'est ce qui plafonne l'absorption autour de 60 grammes par heure. Le fructose emprunte un transporteur différent, qui ne sature pas en même temps.",
          "C'est pourquoi les apports élevés reposent sur un mélange de glucose et de fructose. Chercher 90 grammes par heure avec du glucose seul ne les fera pas passer : le surplus reste dans l'intestin, et c'est là que naissent les troubles digestifs qui ruinent une fin de course.",
          "Concrètement, cela veut dire lire l'étiquette. Un produit qui annonce un ratio de deux pour un entre glucose et fructose est conçu pour cela ; un autre non.",
        ],
      },
      {
        h: "Quand : la course commence avant le départ",
        p: [
          "Les jours qui précèdent, l'objectif est de partir avec des réserves pleines, ce qui passe par une alimentation riche en glucides et un volume d'entraînement réduit — l'affûtage joue ici autant que l'assiette.",
          "Le matin, un repas digeste pris quelques heures avant le départ, composé de ce que tu as déjà testé. Ce n'est pas le jour d'essayer un nouveau pain.",
          "Pendant, la règle la plus utile est de commencer tôt et de fractionner. Attendre d'avoir faim, c'est déjà trop tard : la vidange gastrique prend du temps, et le rattrapage en une prise massive est exactement ce que l'intestin refuse.",
        ],
      },
      {
        h: "Boire : à la soif, et penser au sodium",
        p: [
          "La recommandation d'inonder l'organisme a été abandonnée. Boire à la soif reste le repère le plus sûr pour la majorité des coureurs, et boire beaucoup trop d'eau pure sur un effort long expose à un vrai danger — l'hyponatrémie, une dilution du sodium sanguin.",
          "Par forte chaleur ou quand tu transpires abondamment, l'apport de sodium compte autant que le volume de boisson. La plupart des boissons de l'effort en contiennent ; l'eau plate n'en contient pas.",
        ],
      },
      {
        h: "Le point le plus important : entraîner son intestin",
        p: [
          "L'intestin s'adapte à ce qu'on lui demande régulièrement. Un coureur qui ne s'alimente jamais à l'entraînement et qui absorbe 90 grammes par heure le jour de la course expose son estomac à une charge inédite au pire moment.",
          "La conséquence pratique est simple, et c'est celle qu'on suit le moins : les sorties longues sont l'endroit où l'on teste le ravitaillement. Mêmes produits, mêmes quantités, mêmes intervalles que le jour J. Le plan de nutrition se répète à l'entraînement, exactement comme l'allure.",
        ],
      },
      {
        h: "Après",
        p: [
          "La reconstitution du glycogène est plus rapide dans les heures qui suivent l'effort, ce qui a de l'importance quand on enchaîne, beaucoup moins quand la course suivante est dans trois semaines.",
          "Pour une course objectif, le vrai sujet d'après n'est pas la fenêtre métabolique : c'est de laisser redescendre la charge avant de repartir.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Jeukendrup A. A step towards personalized sports nutrition: carbohydrate intake during exercise. Sports Med, 2014",
        url: "https://pubmed.ncbi.nlm.nih.gov/24791914/",
      },
      {
        label:
          "American College of Sports Medicine Joint Position Statement. Nutrition and Athletic Performance. Med Sci Sports Exerc, 2016",
        url: "https://pubmed.ncbi.nlm.nih.gov/26891166/",
      },
    ],
  },
  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "semi-en-moins-de-1h45-construire-le-plan",
    cle: "p3",
    maj: "21 août 2026",
    chapo:
      "1 h 45 sur un semi-marathon, c'est tenir 4 min 59 au kilomètre pendant 21,1 km. Voici d'où sort chaque séance d'une préparation qui vise ce chrono, et pourquoi l'essentiel du travail se fait à une allure bien plus lente.",
    blocs: [
      {
        h: "Ce que le chrono demande, en arithmétique",
        p: [
          "105 minutes pour 21,0975 km : cela fait 4 min 59 au kilomètre, soit un peu plus de 12 km/h. Ce n'est pas une opinion, c'est une division — et c'est le seul chiffre de cet article qui décrive une performance.",
          "La difficulté n'est pas d'atteindre cette allure : beaucoup de coureurs la tiennent sur 5 km. Elle est de la tenir une heure quarante-cinq, ce qui est un problème d'endurance bien plus que de vitesse.",
        ],
      },
      {
        h: "Pourquoi la majorité du volume se court lentement",
        p: [
          "C'est le point le plus contre-intuitif de la préparation, et celui qu'on saute le plus souvent. Stephen Seiler a décrit ce que font réellement les athlètes d'endurance de haut niveau : la très grande majorité de leur volume se situe à basse intensité, et une petite fraction seulement à intensité élevée. Ce qu'on appelle la distribution polarisée.",
          "L'intuition dit l'inverse : si je veux courir vite, je cours vite. Le problème est que l'intensité coûte de la récupération. Courir toutes ses sorties à allure moyennement dure produit un coureur moyennement fatigué en permanence, qui ne récupère jamais assez pour faire une vraie séance de qualité.",
          "En pratique, l'endurance fondamentale doit être franchement facile : une allure où l'on peut parler par phrases entières. Si tu dois t'interrompre pour respirer, tu es trop vite.",
        ],
      },
      {
        h: "La séance de seuil, le cœur du dispositif",
        p: [
          "Le seuil est l'allure que l'on peut tenir environ une heure en course. Pour un semi visé en 1 h 45, elle est logiquement un peu plus rapide que l'allure de course elle-même.",
          "On la travaille par blocs — des fractions longues, de plusieurs minutes, avec des récupérations courtes — plutôt qu'en continu, ce qui permet d'accumuler du temps à cette intensité sans que la séance devienne ingérable.",
          "Le travail à intensité plus élevée a lui aussi sa place. Les travaux de Jan Helgerud comparant des formats d'entraînement ont montré que les intervalles à haute intensité améliorent la consommation maximale d'oxygène davantage qu'un travail continu modéré. Mais c'est un condiment, pas le plat.",
        ],
      },
      {
        h: "La sortie longue",
        p: [
          "Elle construit ce que les séances rapides ne construisent pas : la capacité à tenir. Elle se court en endurance, et sa durée compte davantage que sa distance — c'est le temps passé debout qui produit l'adaptation.",
          "Une variante utile en fin de préparation consiste à en terminer une portion à l'allure visée. Cela apprend à trouver cette allure sur des jambes déjà fatiguées, ce qui est exactement la situation du 15ᵉ kilomètre.",
        ],
      },
      {
        h: "L'affûtage",
        p: [
          "Les dernières semaines réduisent le volume tout en gardant des touches d'intensité. L'objectif est d'arriver avec une fraîcheur positive : la charge récente redescend, la condition de fond reste.",
          "L'erreur classique est de vouloir rattraper. Une grosse séance à dix jours du départ ne rattrape rien — elle ne fait que dégrader la fraîcheur qu'on vient de construire.",
        ],
      },
      {
        h: "Ce qui fait bouger le plan en cours de route",
        p: [
          "Un plan écrit huit semaines à l'avance suppose que les huit semaines se dérouleront comme prévu. Elles ne le font jamais : une semaine de travail difficile, un rhume, une nuit blanche, une chaleur inattendue.",
          "C'est là que la relecture quotidienne des indicateurs prend son sens. Dans Pacevo, la séance de qualité se déplace ou s'allège quand la fraîcheur et la variabilité cardiaque le disent, et le calendrier explique la décision. Le volume de la semaine bouge peu ; sa répartition, beaucoup.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Seiler S. What is best practice for training intensity and duration distribution in endurance athletes ? Int J Sports Physiol Perform, 2010",
        url: "https://pubmed.ncbi.nlm.nih.gov/20861519/",
      },
      {
        label:
          "Helgerud J et al. Aerobic high-intensity intervals improve VO2max more than moderate training. Med Sci Sports Exerc, 2007",
        url: "https://pubmed.ncbi.nlm.nih.gov/17414804/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "body-battery-basse-faut-il-courir",
    cle: "p4",
    maj: "21 août 2026",
    chapo:
      "Un indicateur au plus bas le matin n'est ni un feu vert ni un feu rouge : c'est une question. Voici les trois éléments qui permettent d'y répondre, et le seul cas où la réponse est non sans discussion.",
    avertissement:
      "Cet article parle d'entraînement, pas de médecine. Une fatigue qui persiste plusieurs semaines, une douleur, un essoufflement inhabituel ou une fréquence cardiaque au repos durablement élevée sont des motifs de consultation, quels que soient les chiffres affichés par une montre.",
    blocs: [
      {
        h: "Ce que l'indicateur mesure — et ce qu'il ne mesure pas",
        p: [
          "Body Battery est un indicateur propriétaire de Garmin. Ce n'est pas une mesure directe : c'est un composite, calculé à partir de la variabilité cardiaque, du niveau de stress estimé, de l'activité et du sommeil. D'autres marques proposent des équivalents sous d'autres noms, construits différemment.",
          "La conséquence est importante : un tel score ne mesure pas ta fatigue musculaire. Il reflète l'état de ton système nerveux autonome tel qu'un algorithme le déduit de capteurs au poignet. Tes jambes n'y sont pour rien.",
          "C'est pourquoi il peut être bas alors que tu te sens bien, et correct alors que tu as des courbatures. Les deux situations sont normales et aucune des deux n'est une erreur de la montre.",
        ],
      },
      {
        h: "Première question : est-ce un jour, ou une tendance ?",
        p: [
          "Une valeur isolée ne dit presque rien. Ces indicateurs varient beaucoup d'un jour à l'autre chez la même personne, et Martin Buchheit rappelle que les mesures dérivées de la fréquence cardiaque doivent se lire dans leur contexte et dans leur tendance, jamais isolément.",
          "Un matin bas après une soirée tardive ou une séance dure la veille est attendu — c'est même le signe que la mesure fonctionne. Trois ou quatre matins bas d'affilée alors que rien ne le justifie, c'est un autre message.",
        ],
      },
      {
        h: "Deuxième question : pourquoi est-il bas ?",
        p: [
          "L'algorithme ne connaît pas la cause. Un manque de sommeil, un début d'infection, l'alcool, une chambre trop chaude, un décalage horaire, une contrariété professionnelle : tout cela produit le même chiffre bas.",
          "Le sommeil mérite une place à part. La revue de Hugh Fullagar sur le sujet montre que la privation de sommeil affecte la performance à l'exercice et les fonctions cognitives — et courir fatigué dégrade aussi la vigilance, ce qui compte sur un chemin technique ou en ville.",
          "Si la cause est identifiable et ponctuelle, elle se traite : dormir. Si elle ne l'est pas, ou si elle ressemble à un début de maladie, la séance n'est pas la priorité.",
        ],
      },
      {
        h: "Troisième question : quelle séance était prévue ?",
        p: [
          "C'est la question qu'on oublie, et c'est la plus utile. « Faut-il courir ? » n'a pas de réponse générale ; « faut-il faire CETTE séance ? » en a une.",
          "Un footing facile de quarante minutes ne demande presque rien au système nerveux, et beaucoup de coureurs se sentent mieux après qu'avant. Une séance de seuil ou de VMA, elle, exige d'être en état d'encaisser — la faire sur un organisme déjà mobilisé produit une séance médiocre ET une récupération allongée.",
          "La bonne décision est donc rarement binaire. Elle consiste presque toujours à garder la sortie et à changer son intensité, ou à déplacer la qualité de deux jours.",
        ],
      },
      {
        h: "Le seul cas où c'est non",
        p: [
          "Fièvre, courbatures diffuses, gorge prise, ganglions : on ne court pas, quel que soit l'indicateur. Ce n'est pas une question de performance mais de risque — un effort intense pendant une infection n'a rien d'anodin.",
          "En dehors de cette situation, un indicateur bas est une invitation à alléger, pas un interdit. Et si le doute persiste plusieurs jours, c'est un médecin qui tranche, pas une montre.",
        ],
      },
      {
        h: "Ce que Pacevo en fait",
        p: [
          "Ces valeurs remontent via intervals.icu et entrent dans le calcul du plan glissant. Quand elles décrochent en tendance, la séance de qualité est allégée ou reportée, et le calendrier écrit pourquoi.",
          "Mais l'app n'a accès qu'à ce qui passe par un capteur. Elle ne sait pas que tu couves quelque chose, ni que la semaine a été rude au travail. Sur ce point, ton jugement passe avant le sien.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Fullagar HHK et al. Sleep and athletic performance: the effects of sleep loss on exercise performance. Sports Med, 2015",
        url: "https://pubmed.ncbi.nlm.nih.gov/25315456/",
      },
      {
        label:
          "Fullagar HHK et al. Time to wake up: individualising the approach to sleep promotion interventions. Br J Sports Med, 2016",
        url: "https://pubmed.ncbi.nlm.nih.gov/26701930/",
      },
      {
        label:
          "Buchheit M. Monitoring training status with HR measures. Front Physiol, 2014",
        url: "https://pubmed.ncbi.nlm.nih.gov/24578692/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "choisir-son-premier-ultra-ce-qui-distingue-les-epreuves",
    cle: "p5",
    maj: "21 août 2026",
    chapo:
      "Le titre de cet article annonçait « les trails français à ne pas manquer en 2026 » : une liste datée qui serait fausse dans six mois. Voici plutôt les critères qui font qu'une épreuve te conviendra ou non — ils, eux, ne périment pas.",
    blocs: [
      {
        h: "La distance est le pire des critères",
        p: [
          "Deux courses de 80 km n'ont presque rien en commun si l'une présente 1 500 m de dénivelé positif et l'autre 5 000. Le dénivelé décide du temps passé debout, de la part de marche, de la sollicitation des descentes — et c'est la descente, pas la montée, qui détruit les cuisses.",
          "Un repère plus utile que la distance seule est le rapport entre dénivelé et kilomètres. Au-delà d'une certaine pente moyenne, on ne court plus vraiment : on randonne vite en montée et on encaisse en descente. Ce n'est ni mieux ni moins bien, mais cela demande une préparation différente.",
          "Deuxième repère : le temps limite prévu par l'organisation. C'est lui qui dit à quelle population l'épreuve s'adresse, bien mieux que le nombre de kilomètres.",
        ],
      },
      {
        h: "Les barrières horaires, la contrainte qu'on découvre trop tard",
        p: [
          "La plupart des ultras imposent des heures de passage à des points intermédiaires. Être arrêté à un ravitaillement parce qu'on a dix minutes de retard est l'échec le plus fréquent — et le plus évitable.",
          "Elles se lisent avant l'inscription, pas la veille. Compare-les à ton allure réelle en montagne, pas à ton allure sur route : l'écart entre les deux est considérable, et c'est là que les projections optimistes se fracassent.",
        ],
      },
      {
        h: "La nuit change tout",
        p: [
          "Dès qu'une épreuve déborde sur la nuit, elle devient un exercice différent : vigilance dégradée, terrain moins lisible, froid, et une gestion du sommeil qui n'existe pas sur un format court.",
          "Un premier ultra qui se termine avant la nuit est une progression plus raisonnable qu'un format nocturne, même à distance égale. Si la nuit est inévitable, elle se répète à l'entraînement — une sortie longue à la frontale, au moins.",
        ],
      },
      {
        h: "Autonomie et ravitaillements",
        p: [
          "Certaines épreuves ravitaillent souvent et copieusement ; d'autres imposent une autonomie longue entre deux points, parfois en eau. Le matériel obligatoire en découle, et il pèse.",
          "Cette information figure au règlement. La lire, c'est aussi anticiper ce que tu devras transporter — et donc ce que tu dois avoir testé en sortie longue.",
        ],
      },
      {
        h: "Les systèmes de qualification",
        p: [
          "Plusieurs grandes épreuves n'acceptent pas une inscription directe. Le circuit UTMB, par exemple, utilise un indice de performance calculé sur les résultats des coureurs, et des pierres de qualification à obtenir sur des courses labellisées pour entrer au tirage au sort de certaines épreuves.",
          "Ce sont des dispositifs officiels, dont les modalités évoluent d'une année à l'autre. La seule source qui fasse foi est le site de l'organisateur : la consulter avant de bâtir un calendrier de saison évite de découvrir en janvier qu'il fallait s'y prendre l'année précédente.",
        ],
      },
      {
        h: "Comment s'en servir concrètement",
        p: [
          "Le calendrier de Pacevo recense les épreuves à venir avec leur distance, leur date et le lien vers l'inscription. Choisir une course comme objectif y cale la préparation sur sa date.",
          "Mais l'app ne lit pas les règlements à ta place. Le dénivelé, les barrières horaires, l'autonomie et les qualifications se vérifient sur le site de l'organisateur — c'est lui qui engage, pas nous.",
        ],
      },
    ],
    sources: [
      { label: "UTMB — l'indice UTMB (site officiel)", url: "https://utmb.world/utmb-index" },
      { label: "UTMB Mont-Blanc — règlements et modalités d'inscription (site officiel)", url: "https://montblanc.utmb.world/" },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "coach-vocal-en-course-ce-que-ca-change",
    cle: "p6",
    maj: "25 décembre 2026",
    chapo:
      "Le vrai problème d'une course n'est pas la vitesse : c'est la gestion de l'allure. Ce que change une voix dans l'oreille, ce qu'elle ne peut pas savoir, et pourquoi elle sert surtout quand on est fatigué.",
    blocs: [
      {
        h: "Le problème que ça adresse",
        p: [
          "Chester Abbiss et Paul Laursen ont décrit les stratégies d'allure adoptées en compétition et la façon dont elles pèsent sur le résultat. La conclusion générale de cette littérature est constante : la répartition de l'effort compte, et partir trop vite est l'erreur la plus coûteuse.",
          "Le problème est qu'un coureur perçoit mal son allure, et de plus en plus mal à mesure qu'il fatigue. La sensation d'effort augmente pendant que la vitesse baisse — donc au moment précis où l'on ralentit, on a l'impression d'accélérer.",
        ],
      },
      {
        h: "Ce qu'un écran ne règle pas",
        p: [
          "Une montre affiche déjà l'allure. Mais la lire demande de baisser les yeux, de faire la mise au point, et surtout de comparer mentalement ce chiffre à un objectif qu'on garde en tête — trois opérations qui deviennent coûteuses au 30ᵉ kilomètre.",
          "Il y a pire : l'allure instantanée oscille beaucoup, surtout en ville ou sous couvert d'arbres où le signal satellite se dégrade. Un coureur qui corrige à chaque oscillation produit une course en accordéon, plus fatigante qu'une allure régulière.",
        ],
      },
      {
        h: "Ce qu'annonce le Ghost Runner",
        p: [
          "Au départ, une voix rappelle le temps que tu vises et l'allure à tenir. Ensuite, à chaque kilomètre, elle te dit si tu es dans l'objectif, en avance ou en retard, et de combien de secondes.",
          "C'est cet écart qui aide à décider. « 5 min 12 » demande encore un calcul ; « vingt secondes de retard » se comprend tout de suite, même fatigué. Le temps d'arrivée estimé, lui, s'affiche sur l'écran du téléphone : la voix ne le dit pas.",
          "Et parce que c'est audio, cela ne demande ni de regarder ailleurs ni de casser sa foulée.",
        ],
      },
      {
        h: "Ses limites, et elles sont réelles",
        p: [
          "Il ne connaît pas le terrain. Une portion en côte ralentit légitimement l'allure ; l'annonce d'un écart n'y est pas un signal d'accélérer, sauf à griller ses jambes dans une bosse.",
          "Il ne connaît pas non plus tes jambes. Il compare une vitesse à un objectif ; il ne sait pas si ta cuisse tire depuis dix minutes. L'objectif que tu as fixé au départ peut devenir le mauvais objectif au milieu de la course, et c'est à toi de le décider.",
          "Enfin, courir avec un écouteur suppose d'entendre ce qui t'entoure. Sur route ouverte, une seule oreille — et sur certaines épreuves, les écouteurs sont interdits par le règlement.",
        ],
      },
      {
        h: "Quand ça sert le plus",
        p: [
          "Sur les efforts longs à allure cible, où la dérive est lente et donc invisible de l'intérieur. Sur une première tentative à un chrono donné, quand on n'a pas encore la sensation calibrée. Et à l'entraînement, pour apprendre à quoi ressemble vraiment l'allure visée.",
          "Sur un fractionné court, en revanche, il n'apporte rien : les efforts sont trop brefs pour qu'une annonce au kilomètre ait le temps d'exister.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Abbiss CR, Laursen PB. Describing and understanding pacing strategies during athletic competition. Sports Med, 2008",
        url: "https://pubmed.ncbi.nlm.nih.gov/18278984/",
      },
      {
        label: "The Manipulation of Pace within Endurance Sport. Front Physiol, 2017",
        url: "https://pubmed.ncbi.nlm.nih.gov/28289392/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "chaussure-de-trail-ce-qui-compte-avant-la-marque",
    cle: "p8",
    maj: "21 août 2026",
    chapo:
      "Le titre de cet article annonçait un « comparatif selon ta foulée » : il aurait fallu noter des modèles précis, sur des critères que nous ne mesurons pas, et le classement serait périmé à la sortie de la collection suivante. Voici plutôt les quatre paramètres qui décident vraiment, et ce que la littérature en dit.",
    blocs: [
      {
        h: "La masse, le seul paramètre au lien clairement établi",
        p: [
          "C'est le point sur lequel les données sont les plus nettes. Les travaux de Wouter Hoogkamer et de son équipe ont montré qu'une modification de l'économie de course se traduit directement en performance sur distance — et la masse aux pieds est l'un des leviers les plus simples de cette économie.",
          "En pratique : une chaussure plus lourde protège davantage mais coûte à chaque foulée, et le coût se paie d'autant plus longtemps que la course est longue. C'est un arbitrage, pas une règle — sur un terrain cassant, la protection peut valoir son poids.",
        ],
      },
      {
        h: "Le drop : beaucoup de discours, peu de preuves",
        p: [
          "Le drop est la différence de hauteur entre talon et avant-pied. C'est l'argument marketing le plus répandu, et l'un des plus faibles.",
          "L'essai de Laurent Malisoux publié dans l'American Journal of Sports Medicine a comparé des chaussures de drops différents chez des coureurs de loisir : il n'a pas mis en évidence d'effet du drop sur le risque de blessure dans l'ensemble du groupe. Autrement dit, il n'existe pas de drop « correct » applicable à tout le monde.",
          "La conséquence pratique est libératrice : choisis le drop auquel tu es habitué, et si tu veux en changer, fais-le progressivement — c'est la transition brutale qui pose problème, pas la valeur elle-même.",
        ],
      },
      {
        h: "Les crampons : c'est le terrain qui décide",
        p: [
          "Des crampons profonds et espacés mordent la boue et évacuent la terre ; ils sont inconfortables et s'usent vite sur du sec et du caillou. Des crampons bas accrochent la roche et roulent bien sur les portions courantes ; ils patinent dès que ça glisse.",
          "Il n'existe donc pas de meilleure semelle, seulement une meilleure semelle pour TON terrain habituel. Un coureur de forêt argileuse et un coureur de calcaire sec n'ont pas le même besoin, et aucun test générique ne le dira à leur place.",
        ],
      },
      {
        h: "L'amorti et la protection : une question de durée",
        p: [
          "Plus l'effort est long, plus les impacts s'accumulent et plus l'amorti compte. Sur un format court et rapide, une chaussure basse et précise donne un meilleur retour de terrain.",
          "La plaque de protection, elle, ne se juge pas au confort mais aux cailloux : sur un terrain pierreux, son absence se paie en fin de course, quand la plante du pied ne pardonne plus.",
        ],
      },
      {
        h: "Ce qui compte plus que tout le reste : le chaussant",
        p: [
          "La meilleure chaussure sur le papier est inutile si elle ne va pas à ton pied. La largeur d'avant-pied, le maintien du talon et le volume varient énormément d'une marque à l'autre — davantage, souvent, que les paramètres techniques dont on parle.",
          "Le pied gonfle sur un effort long : essayer en fin de journée, avec les chaussettes de course, et prévoir de la marge devant. Une chaussure parfaitement ajustée en magasin est une chaussure trop petite au 40ᵉ kilomètre.",
        ],
      },
      {
        h: "La conclusion honnête",
        p: [
          "Aucun classement ne peut te dire quel modèle prendre, parce que les deux paramètres décisifs — ton terrain et ton pied — ne figurent dans aucun test.",
          "Ce que l'on peut faire, en revanche, c'est suivre l'usure. Pacevo permet de déclarer le kilométrage de chaque paire : ce n'est pas une mesure automatique — aucune montre ne transmet quelle paire a été portée à quelle sortie — mais un chiffre que l'athlète renseigne lui-même, et qui vaut mieux qu'une intuition pour décider quand une paire est en fin de vie.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Hoogkamer W et al. Altered Running Economy Directly Translates to Altered Distance-Running Performance. Med Sci Sports Exerc, 2016",
        url: "https://pubmed.ncbi.nlm.nih.gov/27327023/",
      },
      {
        label:
          "Malisoux L et al. Influence of the Heel-to-Toe Drop of Standard Cushioned Running Shoes on Injury Risk. Am J Sports Med, 2016",
        url: "https://pubmed.ncbi.nlm.nih.gov/27501833/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "deficit-energetique-relatif-reds-coureur",
    cle: "p9",
    maj: "21 août 2026",
    chapo:
      "Le sujet le plus important de ce blog, et le moins raconté. Quand ce qu'on mange ne couvre plus ce qu'on dépense, ce n'est pas la performance qui décroche en premier — c'est l'os, l'hormone et l'immunité.",
    avertissement:
      "Cet article décrit un syndrome médical reconnu. Il n'est ni un outil de diagnostic ni un substitut à une consultation. Si tu te reconnais dans plusieurs des signes décrits, parle-en à un médecin ou à un diététicien du sport — et si le rapport à l'alimentation est source de souffrance, à un professionnel de santé mentale.",
    blocs: [
      {
        h: "De quoi on parle",
        p: [
          "Le Comité international olympique publie depuis 2014 un consensus sur ce qu'il appelle aujourd'hui les REDs — Relative Energy Deficiency in Sport. Sa version 2023 est la référence actuelle, et elle est explicite : le problème n'est pas le poids, c'est la DISPONIBILITÉ ÉNERGÉTIQUE.",
          "La disponibilité énergétique, c'est ce qu'il reste à l'organisme pour vivre une fois l'entraînement payé. Un coureur peut manger beaucoup et être en déficit s'il s'entraîne davantage ; un autre peut manger peu et aller bien s'il court peu. Le chiffre sur la balance ne dit rien de tout cela.",
          "C'est pourquoi le syndrome touche aussi des hommes, et des athlètes de poids parfaitement ordinaire. L'image du coureur maigre est une image, pas un critère.",
        ],
      },
      {
        h: "Ce que ça abîme, dans l'ordre",
        p: [
          "Le corps ne s'arrête pas d'un coup : il coupe des fonctions par ordre de priorité, et la performance n'est pas la première sacrifiée. Le consensus du CIO décrit une atteinte de multiples systèmes.",
          "L'os d'abord, et c'est le plus coûteux : la densité minérale se dégrade, et les fractures de fatigue arrivent. Une fracture de fatigue à répétition chez un coureur par ailleurs sérieux doit faire poser la question de l'apport, pas seulement celle du volume.",
          "Les hormones ensuite. Chez la femme, l'aménorrhée — l'arrêt des règles — est le signe le plus visible, et il n'est jamais normal chez une sportive. Chez l'homme, la baisse de testostérone est plus silencieuse mais pas moins réelle.",
          "Puis l'immunité, le sommeil, l'humeur, la capacité à récupérer. À ce stade, l'athlète s'entraîne toujours autant et progresse de moins en moins — et sa conclusion habituelle est qu'il n'en fait pas assez.",
        ],
      },
      {
        h: "Les signes qui doivent alerter",
        p: [
          "Une stagnation ou une régression malgré un entraînement maintenu. Des blessures osseuses répétées. Une frilosité inhabituelle. Un sommeil qui se dégrade sans cause. Une libido en berne. Chez la femme, des règles irrégulières ou absentes.",
          "Aucun de ces signes ne prouve quoi que ce soit isolément — ils ont tous d'autres causes possibles. C'est leur ACCUMULATION chez quelqu'un qui s'entraîne beaucoup et mange peu qui doit conduire à consulter.",
          "Un piège fréquent : la variabilité cardiaque et la fréquence cardiaque au repos peuvent rester longtemps correctes. Une montre ne détecte pas ce syndrome, et l'absence d'alerte sur un tableau de bord ne vaut pas un feu vert.",
        ],
      },
      {
        h: "Le cas particulier de la perte de poids voulue",
        p: [
          "Vouloir perdre du poids en courant est légitime, et beaucoup le font sans problème. Le risque n'apparaît pas avec l'intention mais avec le RYTHME : c'est un déficit trop grand, tenu trop longtemps, en même temps qu'une charge d'entraînement qui monte, qui bascule dans les REDs.",
          "D'où deux règles simples. Un déficit se creuse lentement, et jamais pendant un bloc d'entraînement dur ou juste avant une course. Et il existe un plancher en dessous duquel perdre encore n'apporte rien à la performance et coûte à la santé.",
        ],
      },
      {
        h: "Ce que Pacevo fait de ce sujet",
        p: [
          "Le mode perte de poids de l'app est construit sur cette logique plutôt que sur la seule vitesse de perte. Le déficit quotidien est plafonné, la perte visée est bornée en pourcentage du poids par semaine, et le calcul s'arrête à un plancher — le maintien est imposé en dessous d'un indice de masse corporelle de 21.",
          "Le suivi du poids, celui de la dépense et celui des protéines sont séparés du déficit lui-même, pour qu'un athlète puisse se peser sans que cela déclenche mécaniquement une restriction.",
          "Rien de tout cela ne remplace un professionnel. Ce que le logiciel peut faire, c'est refuser de proposer ce qui serait déraisonnable — et c'est déjà beaucoup, parce que le premier réflexe d'un coureur frustré est d'en faire plus et de manger moins.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Mountjoy M et al. 2023 International Olympic Committee's (IOC) consensus statement on Relative Energy Deficiency in Sport (REDs). Br J Sports Med, 2023",
        url: "https://pubmed.ncbi.nlm.nih.gov/37752011/",
      },
      {
        label:
          "IOC consensus statement on relative energy deficiency in sport (RED-S): 2018 update. Br J Sports Med, 2018",
        url: "https://pubmed.ncbi.nlm.nih.gov/29773536/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "renforcement-courir-plus-vite-sans-courir",
    cle: "p10",
    maj: "21 août 2026",
    chapo:
      "C'est l'un des liens les mieux établis de la littérature de l'endurance, et c'est la séance que presque tout le monde saute. Ce qu'elle améliore, ce qu'elle n'améliore pas, et à quoi elle ressemble pour un coureur.",
    blocs: [
      {
        h: "Ce que dit la revue de référence",
        p: [
          "La revue systématique de Richard Blagrove publiée dans Sports Med en 2018 a examiné l'effet de l'entraînement en force sur les déterminants physiologiques de la performance en demi-fond et fond. Sa conclusion est nette : le travail de force améliore l'économie de course, sans dégrader la consommation maximale d'oxygène.",
          "L'économie de course, c'est le coût énergétique d'une allure donnée. Deux coureurs de même VO2max ne courent pas au même chrono si l'un dépense moins pour aller à la même vitesse. C'est un levier de performance à part entière, et il est plus accessible que la VO2max une fois qu'on a quelques années d'entraînement.",
          "Deuxième effet, moins visible : le renforcement agit sur la tolérance aux contraintes répétées. Un coureur qui encaisse mieux s'entraîne plus régulièrement, et la régularité fait plus pour la progression que n'importe quelle séance isolée.",
        ],
      },
      {
        h: "Ce que ce n'est pas",
        p: [
          "Ce n'est pas de la musculation esthétique, et la crainte de « prendre du volume » n'a pas lieu d'être : les charges lourdes à faibles répétitions développent surtout la commande nerveuse.",
          "Ce n'est pas non plus un substitut à la course. Le renforcement s'ajoute à un plan de course, il ne le remplace pas — et il ne remplace pas davantage l'endurance fondamentale.",
          "Enfin, ce n'est pas une garantie contre la blessure. La progression de la charge, le sommeil, l'historique et le terrain comptent aussi. Le renforcement est un facteur parmi d'autres, simplement l'un des plus faciles à ajouter.",
        ],
      },
      {
        h: "À quoi ça ressemble concrètement",
        p: [
          "Une ou deux séances par semaine suffisent, et elles sont courtes. L'essentiel tient en quelques mouvements sur la chaîne postérieure et les appuis : squat, fente, soulevé de terre roumain, montée de marche, et du travail unilatéral — courir est un exercice sur une jambe à la fois.",
          "Deux règles de placement, et elles évitent la plupart des ennuis. On ne met pas une séance de force lourde la veille d'une séance de qualité. Et on la place plutôt APRÈS une séance de course dans la journée qu'avant, pour ne pas courir sur des jambes déjà vidées.",
          "En période de charge élevée, la séance se maintient mais s'allège. La supprimer entièrement pendant les huit semaines les plus dures, c'est perdre l'adaptation au moment où elle protège le plus.",
        ],
      },
      {
        h: "Le cas du trail",
        p: [
          "En descente, le muscle freine en s'allongeant — un mode de contraction particulièrement traumatisant, et c'est lui qui produit les cuisses en bois du lendemain.",
          "C'est un cas où le renforcement se spécifie : du travail excentrique, et surtout des descentes à l'entraînement. Aucune salle ne remplace le fait d'avoir descendu, plusieurs fois, ce que la course te demandera de descendre.",
        ],
      },
      {
        h: "Où c'est dans l'app",
        p: [
          "Pacevo intègre le renforcement au programme plutôt que de le laisser à côté : le guide de renforcement est accessible depuis l'espace entraînement, et le contexte du coach prévoit une à deux séances par semaine dans la construction du plan.",
          "La séance de force n'est pas poussée sur la montre — la montre reçoit les séances de course. C'est une limite de la chaîne de synchronisation, pas un oubli.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Blagrove RC et al. Effects of Strength Training on the Physiological Determinants of Middle- and Long-Distance Running Performance. Sports Med, 2018",
        url: "https://pubmed.ncbi.nlm.nih.gov/29249083/",
      },
      {
        label:
          "Hoogkamer W et al. Altered Running Economy Directly Translates to Altered Distance-Running Performance. Med Sci Sports Exerc, 2016",
        url: "https://pubmed.ncbi.nlm.nih.gov/27327023/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "cycle-menstruel-et-entrainement-ce-que-dit-la-meta-analyse",
    cle: "p11",
    maj: "21 août 2026",
    chapo:
      "Beaucoup d'applications vendent une périodisation calée sur le cycle. La méta-analyse de référence est nettement plus prudente que ce discours, et cette prudence est en soi l'information la plus utile.",
    avertissement:
      "Cet article résume de la littérature scientifique générale. Des règles absentes, très douloureuses ou très abondantes ne relèvent pas de l'entraînement mais d'un avis médical.",
    blocs: [
      {
        h: "Ce que la méta-analyse a trouvé",
        p: [
          "Kelly McNulty et son équipe ont publié en 2020 dans Sports Med une revue systématique avec méta-analyse sur l'effet de la phase du cycle menstruel sur la performance à l'exercice chez des femmes eumenorrhéiques — c'est-à-dire au cycle régulier et sans contraception hormonale.",
          "Leur conclusion tient en deux points, et le second compte autant que le premier. Il existe un effet de la phase du cycle sur la performance, mais il est de FAIBLE AMPLITUDE. Et la qualité des études disponibles est globalement basse, ce qui impose de la prudence dans l'interprétation.",
          "Surtout, la variabilité entre individus est considérable. Ce que le cycle fait à une athlète ne prédit pas ce qu'il fait à une autre, et c'est la raison pour laquelle une règle générale du type « pousser en phase folliculaire, lever le pied en lutéale » se trompe souvent.",
        ],
      },
      {
        h: "Pourquoi une périodisation rigide passe à côté",
        p: [
          "Une périodisation calée sur un calendrier suppose deux choses : que ton cycle est régulier, et que ta réponse ressemble à la moyenne. Les deux hypothèses sont fragiles, et la seconde est contredite par la variabilité observée.",
          "Elle a aussi un coût : renoncer par principe à une séance de qualité pendant une partie du mois, mois après mois, retire une part non négligeable du travail intense de l'année. Sur la base d'un effet que la littérature qualifie de faible, c'est un mauvais échange.",
          "Ajoutons que beaucoup de femmes utilisent une contraception hormonale, ce qui change la donne — la méta-analyse citée porte spécifiquement sur des femmes sans contraception hormonale, et une revue distincte s'est intéressée aux contraceptifs oraux.",
        ],
      },
      {
        h: "Ce qui marche mieux : observer plutôt que présumer",
        p: [
          "L'approche défendable est individuelle. Noter, cycle après cycle, où tombent les séances qui se passent mal, les sensations de jambes lourdes, le sommeil et l'appétit. Au bout de quelques mois, un motif apparaît — ou n'apparaît pas, et c'est aussi une réponse.",
          "S'il apparaît, l'ajustement se fait sur TON motif, pas sur une moyenne de population. Et il porte souvent moins sur l'annulation d'une séance que sur son déplacement de quarante-huit heures.",
          "Deux points pratiques sortent du débat sur la performance et méritent d'être traités pour eux-mêmes : le fer, dont les besoins sont accrus par les pertes menstruelles, et les symptômes douloureux, qui relèvent d'un avis médical et non d'un plan d'entraînement.",
        ],
      },
      {
        h: "Le lien avec les REDs",
        p: [
          "Un point n'est pas une nuance mais une alerte : l'absence de règles chez une sportive n'est jamais normale. C'est l'un des signes les plus visibles du déficit énergétique relatif décrit par le consensus du CIO.",
          "Le raccourci « je m'entraîne beaucoup, c'est pour ça » est répandu et faux. Un cycle qui disparaît est un signal à porter à un médecin, pas une adaptation à l'entraînement.",
        ],
      },
      {
        h: "Ce que Pacevo propose, et ce qu'il ne fait pas",
        p: [
          "L'app permet d'activer un suivi du cycle : la phase entre alors dans le contexte du coach au même titre que le sommeil, la variabilité cardiaque ou la charge, et pèse sur la répartition de l'intensité.",
          "Il est désactivé par défaut, et c'est délibéré. C'est une donnée de santé intime, et rien ne justifie de la collecter chez quelqu'un qui n'en a pas fait la demande explicite.",
          "Ce que l'app ne fait pas : décider à ta place qu'une phase est mauvaise. Elle croise l'information avec le reste, et le calendrier explique sa décision — ce qui te laisse la possibilité de la contredire, et c'est bien le but.",
        ],
      },
    ],
    sources: [
      {
        label:
          "McNulty KL et al. The Effects of Menstrual Cycle Phase on Exercise Performance in Eumenorrheic Women: A Systematic Review and Meta-Analysis. Sports Med, 2020",
        url: "https://pubmed.ncbi.nlm.nih.gov/32661839/",
      },
      {
        label:
          "Elliott-Sale KJ et al. The Effects of Oral Contraceptives on Exercise Performance in Women: A Systematic Review and Meta-analysis. Sports Med, 2020",
        url: "https://pubmed.ncbi.nlm.nih.gov/32666247/",
      },
      {
        label:
          "Mountjoy M et al. 2023 IOC consensus statement on Relative Energy Deficiency in Sport (REDs). Br J Sports Med, 2023",
        url: "https://pubmed.ncbi.nlm.nih.gov/37752011/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "courir-par-forte-chaleur-acclimatation-hydratation-allure",
    cle: "p12",
    maj: "21 septembre 2026",
    chapo:
      "La chaleur est le seul facteur d'environnement qui dégrade la performance et met la vie en jeu le même jour. Voici ce que la littérature mesure vraiment sur l'acclimatation, la boisson et l'allure — et les endroits où elle ne tranche pas.",
    avertissement:
      "Le coup de chaleur d'effort est une urgence médicale, pas un coup de fatigue. Cet article n'est ni un outil de diagnostic ni un substitut à un avis médical. Si tu prends un traitement, si tu relèves d'une maladie récente ou si tu as déjà fait un malaise à la chaleur, parles-en à un médecin avant de t'entraîner par forte température.",
    blocs: [
      {
        h: "Ce que la chaleur coûte, chiffres en main",
        p: [
          "Le marathon féminin des championnats du monde de Doha 2019 est le cas d'école : des athlètes de très haut niveau, des conditions extrêmes, et une analyse publiée. L'étude de Beal et ses collègues (2022) décrit une course à 32 °C et 74 % d'humidité relative, et un taux d'abandon de 41 %.",
          "L'allure moyenne y tombe à 14,82 km/h, contre 15,74 km/h au marathon de Londres 2017 pris comme témoin tempéré (19 °C, 59 % d'humidité). Même niveau, même distance, près d'un kilomètre-heure en moins : par forte chaleur, l'allure que tu tiens n'est plus celle que ton entraînement annonce, et ce n'est pas une question de volonté.",
        ],
      },
      {
        h: "S'acclimater : ce qui déplace vraiment la ligne",
        p: [
          "S'acclimater, c'est s'entraîner délibérément dans la chaleur pour que le corps s'y adapte. C'est la seule stratégie dont l'effet sur la performance soit mesuré de façon répétée, et la méta-analyse de Benjamin et ses collègues (2019), qui rassemble 35 études, en donne les magnitudes.",
          "Le gain est le plus net sur le temps limite — tenir un effort jusqu'à épuisement — avec une taille d'effet de 0,86 (IC 95 % : 0,71 à 1,01). Sur un contre-la-montre, donc sur ce qui ressemble à une course, il descend à 0,49 (0,26 à 0,71) ; sur la VO2max, à 0,30 (0,07 à 0,53).",
          "L'acclimatation améliore donc franchement ta tolérance, et plus modestement ton chrono. Confondre les deux mène à surestimer ce qu'on gagnera le jour J.",
        ],
      },
      {
        h: "La dose, et ce qu'elle change dans le corps",
        p: [
          "La revue systématique de Kelly et ses collègues (2023), qui a le mérite rare de porter sur des femmes, chiffre la dose : les adaptations s'observent le plus régulièrement pour 451 à 900 minutes cumulées et/ou 8 à 14 jours, en séances consécutives plutôt qu'espacées.",
          "Ce qui bouge : la température centrale à l'effort baisse (taille d'effet -0,81), la fréquence cardiaque aussi (-0,60), la température de peau (-0,64), et la sudation augmente (+0,53). Les performances testées dans la chaleur s'améliorent avec une taille d'effet de 1,00 (0,56 à 1,45).",
          "En clair : deux semaines de sorties dans la chaleur, tous les jours ou presque, avant une échéance chaude. Pas trois sorties étalées sur un mois — la régularité fait partie de la dose.",
        ],
      },
      {
        h: "Boire : ni au hasard, ni plus que nécessaire",
        p: [
          "La prise de position de l'American College of Sports Medicine rédigée par Sawka et ses collègues (2007) pose l'objectif : éviter une déshydratation excessive, qu'elle définit au-delà de 2 % du poids corporel perdu, et éviter les variations excessives d'électrolytes.",
          "Elle insiste sur un point qu'on oublie : la sudation et sa teneur en sel varient énormément d'une personne à l'autre, donc un plan de boisson se personnalise. Sa méthode est artisanale et fiable — se peser avant et après une sortie pour estimer son propre débit de sudation.",
          "Arriver au départ correctement hydraté se joue la veille et dans les heures qui précèdent, pas sur le dernier bidon. Et boire au-delà de la soif n'est pas une sécurité de plus : le même texte met en garde contre les variations excessives d'électrolytes.",
        ],
      },
      {
        h: "Ce que les études ne montrent pas",
        p: [
          "Le seuil de 2 % est plus discuté qu'il n'y paraît. La méta-analyse de Deshayes et ses collègues (2022), qui rassemble 16 études et 147 personnes, mesure l'effet de la déshydratation sur la perception de l'effort : environ 0,21 point d'échelle de Borg par pour-cent de poids perdu (IC 95 % : 0,12 à 0,31), et un écart maximal de 0,81 point (0,36 à 1,27).",
          "Ses auteurs en concluent que l'effet n'est probablement pas significatif en pratique avant 3 % de perte de masse — et que ni l'humidité, ni la température ambiante, ni la capacité aérobie ne modifient cette relation. La littérature ne parle donc pas d'une seule voix sur le point où la déshydratation commence à coûter.",
          "Deux autres angles morts. La réponse à l'acclimatation est très variable : la méta-régression de Benjamin montre que la méthode d'induction, le niveau de forme initial et l'indice de chaleur en modifient significativement l'ampleur. Et l'essentiel de cette littérature a été bâti sur des hommes : c'est la raison d'être du travail de Kelly, qui relève que le volume plasmatique n'y évolue pas significativement chez les femmes.",
        ],
      },
      {
        h: "L'allure : partir moins vite n'est pas une concession",
        p: [
          "À Doha, l'étude de Beal relève que les athlètes classées de la 1re à la 10e place sont parties à 93,7 % de l'allure de leur record personnel, quand les groupes plus lents partaient à 96,6 %. Les meilleures ont été les plus prudentes, et elles ont fini devant.",
          "La même étude apporte une nuance qu'il faut citer honnêtement : jusqu'au 10e kilomètre, celles qui ont terminé et celles qui ont abandonné couraient à la même allure. L'allure de départ n'explique pas à elle seule les abandons.",
          "Pour toi : décide l'allure avant de partir, en l'abaissant, et juge la sortie à l'effort ressenti plutôt qu'au chrono.",
        ],
      },
      {
        h: "Le risque qu'aucune performance ne justifie",
        p: [
          "La prise de position de l'ACSM rédigée par Armstrong et ses collègues (2007) définit le coup de chaleur d'effort par une température rectale supérieure à 40 °C accompagnée de signes de défaillance d'organe, le plus souvent une atteinte du système nerveux central : confusion, propos incohérents, comportement inhabituel.",
          "Deux choses de ce texte méritent d'être connues de tout coureur. Il peut frapper des athlètes apparemment sains, y compris par temps relativement frais. Et c'est la reconnaissance précoce associée à un refroidissement rapide qui réduit la gravité et la mortalité.",
          "Il liste aussi les profils plus exposés : non acclimaté, déshydraté, sous certains traitements, ou sortant d'une maladie récente. Cocher l'une de ces cases un jour de canicule, c'est n'avoir rien à prouver ce jour-là.",
        ],
      },
      {
        h: "Ce que Pacevo fait de la chaleur",
        p: [
          "L'application lit la météo prévue et convertit la température, aggravée au-delà de 70 % d'humidité, en une pénalité d'allure en secondes par kilomètre appliquée à l'allure cible de la séance.",
          "Elle compte les jours d'entraînement réellement passés dans la chaleur — pas les jours de canicule au calendrier — et réduit cette pénalité à partir de quatre, huit puis douze jours : appliquer le même handicap au premier et au quinzième jour ferait courir trop lentement quelqu'un qui s'est déjà adapté.",
          "Enfin, plutôt que de seulement ralentir une séance de qualité, le plan peut la déplacer jusqu'à deux jours si un autre jour éligible coûte nettement moins cher. Un fractionné dont l'allure cible est détruite par la chaleur n'est plus le même entraînement.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Beal H et al. Marathon Performance and Pacing in the Doha 2019 Women's IAAF World Championships: Extreme Heat, Suboptimal Pacing, and High Failure Rates. Int J Sports Physiol Perform, 2022",
        url: "https://pubmed.ncbi.nlm.nih.gov/35580843/",
      },
      {
        label:
          "Benjamin CL et al. Performance Changes Following Heat Acclimation and the Factors That Influence These Changes: Meta-Analysis and Meta-Regression. Front Physiol, 2019",
        url: "https://pubmed.ncbi.nlm.nih.gov/31827444/",
      },
      {
        label:
          "Kelly MK et al. Heat Adaptation for Females: A Systematic Review and Meta-Analysis of Physiological Adaptations and Exercise Performance in the Heat. Sports Med, 2023",
        url: "https://pubmed.ncbi.nlm.nih.gov/37222863/",
      },
      {
        label:
          "Sawka MN et al. American College of Sports Medicine position stand. Exercise and fluid replacement. Med Sci Sports Exerc, 2007",
        url: "https://pubmed.ncbi.nlm.nih.gov/17277604/",
      },
      {
        label:
          "Deshayes TA et al. Impact of dehydration on perceived exertion during endurance exercise: A systematic review with meta-analysis. J Exerc Sci Fit, 2022",
        url: "https://pubmed.ncbi.nlm.nih.gov/35601980/",
      },
      {
        label:
          "Armstrong LE et al. American College of Sports Medicine position stand. Exertional heat illness during training and competition. Med Sci Sports Exerc, 2007",
        url: "https://pubmed.ncbi.nlm.nih.gov/17473783/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "reprendre-apres-une-blessure-progression",
    cle: "p13",
    maj: "8 novembre 2026",
    chapo:
      "Le facteur de risque le mieux établi chez le coureur, c'est la blessure précédente : la reprise est donc le moment où se joue la suivante. Voici ce que la littérature documente sur la progression — et les règles chiffrées qu'elle ne confirme pas.",
    avertissement:
      "Une blessure se diagnostique, et cet article ne diagnostique rien. Les principes décrits ici viennent d'études menées sur des populations, pas de ton cas : une douleur qui persiste, qui réveille la nuit ou qui modifie ta foulée relève d'un médecin ou d'un kinésithérapeute, et une fracture de fatigue suspectée se confirme à l'imagerie avant toute reprise.",
    blocs: [
      {
        h: "La blessure d'avant prédit la suivante",
        p: [
          "La revue systématique de Saragiotto et ses collègues (2014) a rassemblé onze cohortes prospectives, soit 4 671 participants, et passé en revue 60 facteurs prédictifs. Un seul en sort nettement : la blessure survenue dans les douze mois précédents, rapportée par cinq des huit études qui l'ont examinée. Aucun autre n'atteint cette régularité, pas même le sexe : la majorité des études incluses n'y trouve aucune association.",
          "La reprise n'est donc pas une formalité entre deux blocs : c'est là que se décide, statistiquement, ta blessure d'après.",
        ],
      },
      {
        h: "La règle des 10 % a été testée. Elle n'a rien prévenu.",
        p: [
          "Tu l'as forcément entendue : ne pas augmenter son volume hebdomadaire de plus de 10 %. Simple, et évaluée.",
          "L'essai randomisé de Buist et ses collègues (2008) a réparti 532 coureurs débutants préparant une course de 6,7 km entre un programme progressif de 13 semaines bâti sur cette règle et un programme standard de 8 semaines. L'incidence des blessures liées à la course : 20,8 % dans le groupe progressif, 20,3 % dans le groupe standard (P = 0,90).",
          "La revue systématique de Damsted et ses collègues (2018) n'a trouvé que quatre articles éligibles, et ne relève aucune différence entre une hausse hebdomadaire moyenne de 10 % et une de 24 % (rapport de risque 0,8 ; IC 95 % : 0,6 à 1,3). Sa conclusion : les preuves d'un lien entre changement brutal de charge et blessure sont très limitées.",
        ],
      },
      {
        h: "Ce qui ressort malgré tout : les grands sauts",
        p: [
          "L'étude prospective de Nielsen et ses collègues (2014) a suivi un an durant 874 coureurs débutants équipés d'une montre GPS ; 202 se sont blessés. Chaque semaine était classée selon la progression de distance : moins de 10 % ou une baisse, 10 à 30 %, plus de 30 %. Aucune différence significative entre les trois groupes sur l'ensemble des blessures.",
          "Le signal n'apparaît qu'en isolant sept diagnostics dits liés à la distance, dont le syndrome fémoro-patellaire, la bandelette ilio-tibiale et la périostite tibiale : rapport de risque 1,59 (IC 95 % : 0,96 à 2,66 ; P = 0,07) au-delà de 30 % sur deux semaines, comparé à moins de 10 %. Les auteurs qualifient eux-mêmes leur travail d'exploratoire.",
          "Dès le départ, l'étude rangeait à part les blessures qu'elle supposait liées à l'allure plutôt qu'au volume : tendinopathie d'Achille, aponévrosite plantaire, fracture de fatigue du tibia, blessures des ischio-jambiers, du psoas et du mollet. Chez les 58 coureurs concernés, aucun lien avec la progression de distance n'apparaît. C'est le sens de son titre : l'association, si elle existe, dépend du type de blessure.",
          "Damsted rapporte une étude où les blessés avaient augmenté leur distance totale de 86 % de plus (IC 95 % : 12 % à 159 % ; P = 0,026) la semaine précédant la blessure. Ce n'est pas la pente douce qui est documentée : c'est le saut brutal.",
        ],
      },
      {
        h: "Avant le premier footing : cinq cases à cocher",
        p: [
          "La revue de portée de George et ses collègues (2024) a rassemblé 50 études sur la reprise après une fracture de fatigue du tibia. Trente-neuf sont des revues ou des commentaires cliniques : les auteurs classent donc leurs recommandations en niveau de preuve IV.",
          "Cinq éléments sont à régler avant de réintroduire la course : plus de douleur à la palpation de l'os, une marche indolore, une consolidation visible à l'imagerie pour les localisations à haut risque, des tests de force, de fonction et de mise en charge, et l'identification des facteurs ayant contribué à la blessure. Le cinquième est celui qu'on saute : reprendre sans chercher ce qui a cédé, c'est relancer la même expérience.",
        ],
      },
      {
        h: "Puis : marche-course, et la distance avant la vitesse",
        p: [
          "La même revue décrit la suite : un programme progressif et individualisé, débutant souvent par des intervalles de marche-course, qui fait progresser la distance avant la vitesse, avec la provocation des symptômes comme critère permanent.",
          "C'est l'inverse de ce que font la plupart des coureurs, qui reprennent à leur allure habituelle sur une distance raccourcie. L'allure est ce qui coûte le plus cher aux tissus : on la rétablit en dernier.",
        ],
      },
      {
        h: "Attendre zéro douleur ? Pas toujours",
        p: [
          "L'essai randomisé de Silbernagel et ses collègues (2007) a réparti 38 patients atteints de tendinopathie d'Achille, tous suivant la même rééducation : dix-neuf ont continué à courir et à sauter en s'appuyant sur un modèle de surveillance de la douleur, dix-neuf ont dû arrêter six semaines.",
          "Aucune différence significative sur la vitesse d'amélioration. Le score VISA-A-S est passé de 57 à 85 à douze mois chez ceux qui avaient continué, de 57 à 91 chez ceux qui s'étaient reposés — les deux progressent nettement.",
          "Ne transpose pas ce résultat à tout. Un tendon et un os ne suivent pas la même règle : pour une fracture de fatigue, les critères de George exigent l'inverse — plus de douleur à la palpation, une marche indolore — avant le premier pas.",
        ],
      },
      {
        h: "Ce que les études ne montrent pas",
        p: [
          "Il n'existe pas de règle chiffrée validée. Celle des 10 % a échoué dans un essai randomisé ; le seuil de 30 % chez Nielsen ne franchit pas la significativité et vient d'une étude exploratoire ; Damsted conclut à des preuves très limitées ; George, à un niveau de preuve IV.",
          "Ce qui est documenté n'est pas un pourcentage mais une séquence : des critères avant de courir, de la marche-course, allonger avant d'accélérer, surveiller les symptômes. Moins satisfaisant qu'un nombre, et c'est tout ce que la littérature permet de dire.",
        ],
      },
      {
        h: "Ce que Pacevo fait d'une douleur déclarée",
        p: [
          "Quand tu pointes une zone sur le schéma corporel avec un niveau d'au moins 4 sur 10, l'application l'enregistre : la semaine en cours perd une séance de qualité, et le motif « douleur signalée » apparaît dans ton plan.",
          "« Ça va mieux » n'est pas « c'est résolu » : tant que tu n'as pas déclaré la gêne passée, elle continue de peser. Mais une douleur non redéclarée depuis quatorze jours cesse de brider le plan, pour qu'un signalement oublié ne t'enferme pas.",
          "Tant qu'elle est active, elle vaut signal d'alerte : elle annule le plancher qui maintient sinon une séance de qualité pendant une préparation. Le plan peut descendre à zéro intensité, même à quelques semaines d'une course.",
          "La reprise, elle, est pilotée par l'observation : sous quatre séances de course observées sur 28 jours, aucune qualité n'est prescrite ; sous huit, une seule. Et parce qu'un arrêt effondre la charge de fond, le ratio aigu:chronique grimpe chez quelqu'un de parfaitement frais : une VFC nettement au-dessus de sa base, une nuit correcte et aucune douleur suffisent à ne pas sanctionner cette remontée.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Saragiotto BT et al. What are the main risk factors for running-related injuries ? Sports Med, 2014",
        url: "https://pubmed.ncbi.nlm.nih.gov/24809248/",
      },
      {
        label:
          "Buist I et al. No effect of a graded training program on the number of running-related injuries in novice runners: a randomized controlled trial. Am J Sports Med, 2008",
        url: "https://pubmed.ncbi.nlm.nih.gov/17940147/",
      },
      {
        label:
          "Damsted C et al. Is there evidence for an association between changes in training load and running-related injuries ? A systematic review. Int J Sports Phys Ther, 2018",
        url: "https://pubmed.ncbi.nlm.nih.gov/30534459/",
      },
      {
        label:
          "Nielsen RØ et al. Excessive progression in weekly running distance and risk of running-related injuries: an association which varies according to type of injury. J Orthop Sports Phys Ther, 2014",
        url: "https://pubmed.ncbi.nlm.nih.gov/25155475/",
      },
      {
        label:
          "George ERM et al. Criteria and Guidelines for Returning to Running Following a Tibial Bone Stress Injury: A Scoping Review. Sports Med, 2024",
        url: "https://pubmed.ncbi.nlm.nih.gov/39141251/",
      },
      {
        label:
          "Silbernagel KG et al. Continued sports activity, using a pain-monitoring model, during rehabilitation in patients with Achilles tendinopathy: a randomized controlled study. Am J Sports Med, 2007",
        url: "https://pubmed.ncbi.nlm.nih.gov/17307888/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "gps-en-foret-pourquoi-ta-montre-se-trompe",
    cle: "p14",
    maj: "13 novembre 2026",
    chapo:
      "Plusieurs trails se courent en forêt ces prochains week-ends, et l'un d'eux de nuit. C'est exactement le terrain où le signal satellite se dégrade. Voici ce qu'une étude de validation a mesuré, et le repère qui reste fiable quand l'allure affichée ne l'est plus.",
    blocs: [
      {
        h: "Ce qu'une montre calcule, pas ce qu'elle voit",
        p: [
          "Une montre GPS ne mesure pas ta vitesse : elle enregistre une suite de positions, à intervalles réguliers, et calcule la distance puis l'allure à partir de l'écart entre deux points. L'allure instantanée affichée au poignet est donc une dérivée — une position moins une autre, divisée par un temps très court.",
          "Cette construction est fragile par nature. Une position légèrement décalée pèse moins sur la distance totale d'une sortie d'une heure que sur l'allure instantanée, calculée sur quelques secondes, qu'elle peut faire bondir ou chuter. Sous les arbres, c'est précisément cette position ponctuelle qui se dégrade.",
        ],
      },
      {
        h: "Ce qu'une étude de validation a mesuré",
        p: [
          "Une équipe suisse menée par Rahel Gilgen-Ammann a testé huit montres GPS de sport (Apple, Coros, Garmin, Polar, Suunto) dans trois types de zones, en ville, en forêt et sur piste d'athlétisme, à la marche, en course et à vélo. L'étude a été publiée dans JMIR mHealth and uHealth en 2020.",
          "Ses résultats : toutes zones confondues, l'erreur absolue moyenne sur la distance se situe entre 3,2 % et 6,1 % selon les montres. Sur la piste, six des huit montres gardent une bonne précision ; en ville et en forêt, les distances sont moins précises et généralement sous-estimées.",
          "Autre résultat qui compte pour un coureur plutôt qu'un marcheur : la course affiche des taux d'erreur plus élevés que la marche ou le vélo pour la majorité des montres testées. Le mode de déplacement lui-même joue, pas seulement le terrain.",
        ],
      },
      {
        h: "Pourquoi l'allure affichée trompe le plus là où on la regarde le plus",
        p: [
          "Ce qui suit est notre raisonnement, pas un résultat de l'étude, qui mesure des distances et non des allures. Le réflexe, sous un sous-bois technique, est de regarder l'allure pour savoir si on accélère ou si on cale. C'est exactement le moment où ce chiffre est le moins fiable : moins de satellites visibles, signal réfléchi par les troncs et le relief, et une allure instantanée qui amplifie chaque erreur de position.",
          "Un coureur qui corrige sa foulée à chaque sursaut d'allure sous les arbres ne corrige rien de réel — il réagit à du bruit de mesure. C'est fatigant, et ça casse une régularité d'effort qui, elle, est réelle.",
        ],
      },
      {
        h: "Ce qui reste fiable sous le couvert",
        p: [
          "La fréquence cardiaque et la sensation d'effort ne dépendent d'aucun satellite. Notre conseil, qui n'est pas un résultat de l'étude : quand le terrain se complique, sous-bois dense ou portion technique en dévers, cale-toi sur elles plutôt que sur l'allure affichée.",
          "Les auteurs concluent que les distances enregistrées peuvent être sous-estimées jusqu'à 9 %. Notre lecture, qui n'engage que nous : cet écart pèse sur le total d'une sortie, mais c'est l'allure seconde par seconde qui perd le plus de sens sous les arbres.",
          "Une astuce simple, qui est la nôtre et non celle de l'étude : comparer sa montre à un parcours de distance connue, en conditions dégagées, pour savoir à quel point se fier à l'allure affichée sur SA propre montre avant de s'y fier en forêt.",
        ],
      },
      {
        h: "Ce que Pacevo en fait",
        p: [
          "L'app relit, via intervals.icu, les mêmes traces GPS que celles enregistrées par la montre — elle n'a pas accès à une source de position plus précise que l'appareil au poignet, et ne prétend corriger aucune erreur de ce type.",
          "Dans l'analyse d'une séance, Pacevo classe l'intensité (facile, modérée ou dure) d'après ta fréquence cardiaque moyenne, rapportée à ta fréquence maximale, et non d'après l'allure affichée seconde par seconde. Pour l'écart à la séance prévue, l'allure est comparée à la cible en moyenne, sur une répétition, un bloc ou la séance. Sans fréquence cardiaque enregistrée, ou sans fréquence maximale connue, l'intensité n'est pas classée.",
        ],
      },
      {
        h: "Ce que ça ne change pas",
        p: [
          "Rien de tout cela ne rend une montre inutile en forêt. Les auteurs de l'étude recommandent eux-mêmes l'usage de toutes les montres testées, en particulier pour l'enregistrement de distance en terrain dégagé — la limite concerne la lecture en temps réel sous couvert, pas le suivi d'entraînement dans son ensemble.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Gilgen-Ammann R, Schweizer T, Wyss T. Accuracy of Distance Recordings in Eight Positioning-Enabled Sport Watches: Instrument Validation Study. JMIR Mhealth Uhealth, 2020",
        url: "https://pubmed.ncbi.nlm.nih.gov/32396865/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "plaque-carbone-en-trail-ce-qui-manque-encore",
    cle: "p15",
    maj: "9 novembre 2026",
    chapo:
      "ASICS, Merrell, Nike et Brooks ont chacun sorti un modèle de trail à plaque carbone en 2026, et Adidas un modèle à cadre carbone. L'argument de vente reprend presque mot pour mot celui de la route. Le mécanisme qu'il invoque est pourtant prouvé ailleurs, sur un terrain différent.",
    blocs: [
      {
        h: "Une vague de sorties en 2026",
        p: [
          "ASICS a présenté la Metafuji Trail 2 le 10 juillet 2026, avec une plaque carbone en forme de X pensée pour la propulsion en montée tout en gardant le contrôle en descente ; la paire est disponible depuis le 1er août, à 250 dollars.",
          "Merrell a suivi avec la MTL SpeedArc Peak, présentée par la marque comme sa chaussure de trail la plus aboutie à ce jour après cinq ans de développement et 154 prototypes : une plaque carbone fourchue — la « carbon fiber FlexPlate » —, prise entre une mousse PEBA et une mousse plus ferme, pensée pour garder de la souplesse à l'avant-pied sur terrain rocheux. Selon GearJunkie, c'est la première chaussure à plaque carbone de la marque. Le modèle a reçu un European Outdoor Award aux Outdoor Business Days de Riva del Garda, avant même sa sortie en magasin le 15 juillet 2026, à 290 dollars.",
          "Adidas a dévoilé en août 2026 la Terrex Agravic Speed Ultra Evo, à 500 dollars : pas une plaque mais un cadre en carbone intégré au talon, vendue d'abord en avant-première à Chamonix pendant le salon de l'UTMB, avant une sortie plus large en décembre. Nike a élargi sa gamme trail ACG avec l'Ultrafly 2, dont la plaque carbone court sur toute la longueur de la semelle mais est fendue en son milieu pour garder de la souplesse, vendue 260 dollars. Brooks a présenté la Cascadia Elite, à environ 275 dollars : une plaque en Pebax chargé de carbone, pas une plaque carbone pleine. Côté accessible, la Kiprun Kipsummit Race de Decathlon reprend le principe à plaque carbone pour environ 200 euros.",
          "Signe que le sujet ne fait pas consensus dans l'industrie : The North Face a choisi la direction inverse avec son Offtrail Ultra, sans plaque ni grosse épaisseur de semelle — un retour assumé à un trail plus simple.",
        ],
      },
      {
        h: "Ce qu'une plaque fait, prouvé sur route",
        p: [
          "Le lien entre économie de course et performance est solide : les travaux de Wouter Hoogkamer, déjà cités sur ce blog à propos des chaussures de trail en général, montrent qu'une modification de l'économie de course se traduit directement en performance sur distance.",
          "Sur route, une étude ultérieure de la même équipe a isolé l'effet de la plaque : sur dix-huit coureurs de haut niveau, un prototype combinant mousse à haut retour d'énergie et plaque rigide a réduit le coût énergétique de la course d'environ 4 % par rapport à deux chaussures de compétition classiques, à masse de chaussure égale — la baisse a été observée chez les dix-huit coureurs testés, à trois allures différentes. Cette étude a été menée sur tapis roulant, surface plane et prévisible — c'est ce terrain-là, précisément, qu'elle a étudié.",
        ],
      },
      {
        h: "Pourquoi le trail n'est pas la route",
        p: [
          "Un sentier n'offre ni surface plane ni appui répété à l'identique. Chaque foulée tombe sur un angle différent — racine, pierre, dévers — et la cheville doit pouvoir se tordre et absorber ce que la plaque, par construction, rigidifie.",
          "En descente technique, c'est la stabilité torsionnelle et la perception du sol sous le pied qui protègent la foulée, pas la propulsion. Une plaque pensée pour pousser en ligne droite peut devenir un désavantage sur un terrain qui demande l'inverse.",
          "Aucune étude contrôlée ne mesure aujourd'hui, à notre connaissance, le gain d'économie de course d'une plaque carbone sur sentier technique comme cela a été fait sur route ou piste. C'est une absence de preuve, pas une preuve d'absence — mais elle doit se dire comme telle.",
        ],
      },
      {
        h: "Ce que les fiches produit ne disent pas",
        p: [
          "Les arguments marketing des sorties 2026 empruntent le vocabulaire de la route — propulsion, retour d'énergie, performance — pour un public qui court sur un terrain où ce vocabulaire n'a pas été vérifié de la même façon. Rien n'interdit qu'une plaque aide aussi en trail ; rien ne le démontre non plus pour l'instant au niveau où la route a été étudiée.",
          "C'est une distinction qu'aucune fiche produit n'est incitée à faire, et c'est exactement la nuance qui coûte le plus cher à ignorer à l'achat.",
        ],
      },
      {
        h: "Ce qui compte avant la plaque",
        p: [
          "L'article déjà publié sur ce blog a détaillé les quatre paramètres qui décident vraiment en trail : la masse, les crampons adaptés à TON terrain, l'amorti selon la durée de l'effort, et surtout le chaussant. Une plaque carbone s'ajoute à cette liste, elle ne la remplace pas.",
          "Sur un terrain cassant ou très technique, un modèle sans plaque, plus souple, peut rester le meilleur choix — exactement la position défendue par The North Face avec son Offtrail Ultra.",
        ],
      },
      {
        h: "Ce que Pacevo en fait",
        p: [
          "L'app permet de déclarer le kilométrage de chaque paire pour suivre son usure. Ce chiffre n'est pas mesuré automatiquement — aucune montre ne transmet quelle paire a été portée à quelle sortie — c'est l'athlète qui le renseigne lui-même, et c'est dit comme tel : un chiffre déclaré vaut mieux qu'une jauge qui semble mesurée sans l'être.",
          "Aucun test ni aucun chiffre de performance n'est associé à une marque ou un modèle dans Pacevo — la décision reste celle du coureur, en fonction de son terrain.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Hoogkamer W et al. Altered Running Economy Directly Translates to Altered Distance-Running Performance. Med Sci Sports Exerc, 2016",
        url: "https://pubmed.ncbi.nlm.nih.gov/27327023/",
      },
      {
        label:
          "Hoogkamer W et al. A Comparison of the Energetic Cost of Running in Marathon Racing Shoes. Sports Med, 2018",
        url: "https://pubmed.ncbi.nlm.nih.gov/29143929/",
      },
      {
        label: "ASICS — communiqué officiel, lancement de la Metafuji Trail 2 (10 juillet 2026)",
        url: "https://news-emea.asics.com/latest-News/the-new-asics-metafuji--trail-2-has-arrived--more-speed-for-body---mind/s/01780585-69c0-4f29-99b1-80b428e3bb06",
      },
      {
        label: "Believe in the Run — Adidas Terrex Agravic Speed Ultra Evo, aperçu (août 2026)",
        url: "https://believeintherun.com/shoe-reviews/adidas-terrex-agravic-speed-ultra-evo-preview/",
      },
      {
        label: "Galaxus — la Merrell MTL SpeedArc Peak récompensée d'un European Outdoor Award (26 mai 2026)",
        url: "https://galaxus.ch/en/page/merrells-mtl-speedarc-peak-is-designed-for-trail-running-42746",
      },
      {
        label: "Merrell — communiqué officiel de lancement de la MTL SpeedArc Peak (15 juillet 2026)",
        url: "https://www.endurancesportswire.com/merrell-debuts-the-mtl-speedarc-peak-a-new-benchmark-in-trail-running-performance/",
      },
      {
        label: "GearJunkie — test de la Merrell MTL SpeedArc Peak, première chaussure à plaque carbone de la marque",
        url: "https://gearjunkie.com/footwear/merrell-mtl-speedarc-peak-review",
      },
      {
        label: "Road Trail Run — Nike ACG Ultrafly 2, test multi-testeurs (février 2026)",
        url: "https://www.roadtrailrun.com/2026/02/worn-to-be-wild-nike-acg-ultrafly-2-and.html",
      },
      {
        label: "T3 — Brooks Cascadia Elite, lancement (mars 2026)",
        url: "https://www.t3.com/active/running/brooks-cascadia-elite-launch-0326",
      },
      {
        label: "Road Trail Run — Kiprun Kipsummit Race de Decathlon, test (février 2026)",
        url: "https://www.roadtrailrun.com/2026/02/dom-layfields-kiprun-kipsummit-race.html",
      },
      {
        label: "T3 — The North Face Offtrail Ultra, lancement sans plaque carbone (août 2026)",
        url: "https://www.t3.com/active/running/the-north-face-offtrail-ultra-launch-0826",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "courir-dans-le-froid-et-la-nuit",
    cle: "p16",
    maj: "9 novembre 2026",
    chapo:
      "Sur un marathon, la température de l'air pèse plus que tout autre paramètre climatique, et c'est au-dessus de l'optimum que les vitesses baissent et que les abandons augmentent. Le versant froid, elle ne le décrit pas. Ce qu'elle documente en hiver est ailleurs : tes voies respiratoires, et, une fois la nuit tombée, le fait d'être reconnu par un conducteur.",
    avertissement:
      "Cet article parle d'asthme d'effort et de voies respiratoires. Il n'est ni un outil de diagnostic ni un substitut à un avis médical. Une toux qui s'installe après les sorties par temps froid, un sifflement ou une gêne respiratoire à l'effort se montrent à un médecin, et un traitement se décide avec lui — pas avec un article de blog.",
    blocs: [
      {
        h: "Ce que la température fait vraiment à une course",
        p: [
          "Commençons par ce que la littérature mesure. L'étude d'El Helou et ses collègues (2012) a analysé 1 791 972 performances de finishers sur six grands marathons européens et américains entre 2001 et 2010, en relevant température, humidité, point de rosée, pression et quatre polluants.",
          "Sa conclusion : c'est la température de l'air qui pèse le plus sur la capacité de course, et la relation suit un modèle quadratique. Il existe donc une température optimale, propre à chaque niveau, au-dessus de laquelle la vitesse baisse et les abandons augmentent.",
          "Attention à ce qu'elle ne dit pas. Son résumé ne décrit la dégradation qu'AU-DESSUS de l'optimum. Un optimum suppose pourtant que la vitesse baisse aussi en dessous : ce versant froid, le résumé ne le décrit ni ne le chiffre. N'en conclus donc pas que le froid serait sans effet sur ton allure. Les deux sujets propres à l'hiver sont ailleurs : ce que tu respires, et la façon dont on te voit.",
        ],
      },
      {
        h: "Le froid, l'air sec et tes voies respiratoires",
        p: [
          "D'abord un ordre de grandeur. La revue de Rodriguez Bauza et Silveyra (2020) rassemble 60 études portant sur 7 501 athlètes adultes et rapporte une prévalence de 23 % de bronchoconstriction induite par l'exercice — près d'un sur quatre.",
          "Son résumé ne dit rien du froid ni de la course : il rapporte une prévalence chez des athlètes. Le terrain existe, rien de plus — c'est la publication suivante qui fait le lien avec l'hiver.",
          "La revue de Hanstock et ses collègues (2020) nomme le coupable. L'asthme y est décrit comme la « maladie professionnelle » des skieurs de fond, reconnue dans les années 1990 et attribuée à l'exposition répétée à un air froid ET SEC, à débit ventilatoire élevé.",
          "Deux mots de cette phrase comptent. L'air SEC, au même titre que l'air froid : les degrés ne sont pas seuls en cause. Et le DÉBIT ventilatoire, que le résumé associe au froid. L'illustration est de nous, pas de l'étude : un footing à 2 °C ne ventile pas comme un 6×1000 m à −5 °C.",
        ],
      },
      {
        h: "Ce qu'un masque change, chiffres en main",
        p: [
          "Un dispositif d'échange de chaleur et d'humidité se porte devant la bouche. Stenfors et ses collègues (2022) l'ont testé en croisé randomisé sur 23 personnes entraînées et en bonne santé, à −15 °C : 30 minutes d'échauffement, puis 4 minutes de contre-la-montre à allure libre maximale.",
          "La chute du volume expiratoire maximal en une seconde après l'effort est nettement moindre avec le dispositif : −0,5 % (écart-type 1,9) contre −2,7 % (2,7) sans, p = 0,002. La protéine des cellules Club, mesurée dans le plasma, monte de 27 % en médiane (interquartile 9 à 38) avec le masque, contre 121 % (55 à 162) sans, p < 0,001.",
          "Les symptômes respiratoires et généraux étaient eux aussi réduits, chez des sujets sains. Mesure la portée : un dispositif précis, à −15 °C, sur un effort maximal de quatre minutes. Rien sur un tour de cou, ni sur une sortie tranquille à 3 °C.",
        ],
      },
      {
        h: "La nuit : être vu ne suffit pas, il faut être reconnu",
        p: [
          "Wood, Tyrrell et Carberry (2005) ont fait conduire 10 jeunes conducteurs et 10 plus âgés sur un circuit fermé, de nuit : quatre tenues de piéton, deux réglages de phares, éblouissement ou non. Consigne : signaler dès qu'on reconnaît quelqu'un.",
          "Dans la condition la plus défavorable — feux de croisement, vêtements noirs, éblouissement — les conducteurs n'ont reconnu que 5 % des piétons ; avec des bandes rétroréfléchissantes dessinant le mouvement du corps et sans éblouissement, 100 %. Les distances moyennes de reconnaissance, en l'absence d'éblouissement, vont de 0,0 m (conducteurs âgés, feux de croisement, vêtements noirs) à 220 m (conducteurs jeunes, pleins phares, configuration dite biomotion). Zéro mètre veut dire ce qu'il dit.",
          "La revue de Wood (2023) explique pourquoi. Des bandes posées sur les ARTICULATIONS MOBILES créent une impression de mouvement biologique qui fait percevoir une PERSONNE, et à des distances bien plus grandes que les mêmes bandes posées sur le torse, comme sur un gilet de haute visibilité. Le bénéfice tient en environnement encombré, sous éblouissement, et chez des conducteurs d'âges et de vues différents.",
          "Le gilet jaune dit « quelque chose brille ». Des bandes sur ce qui plie disent « un être humain avance là » — l'image est de nous. Ces travaux portent sur des piétons et des cyclistes, pas sur des coureurs : la transposition est de nous aussi. Place ton rétroréfléchissant sur les articulations qui BOUGENT, pas sur le seul buste.",
        ],
      },
      {
        h: "Ce que les études ne montrent pas",
        p: [
          "Le masque n'est pas une prévention démontrée CHEZ LE SPORTIF SAIN. Hanstock rappelle que ces dispositifs préviennent la bronchoconstriction d'effort chez des personnes déjà atteintes ; leur intérêt préventif chez des athlètes sains reste à établir, et les auteurs de l'essai le disent eux-mêmes. Ce qui y est mesuré, c'est une réponse aiguë après un seul effort.",
          "La littérature a d'ailleurs mieux décrit ce problème qu'elle ne l'a résolu : Hanstock relève que plus de 25 ans après la reconnaissance de cette maladie professionnelle, la prévalence de l'asthme chez les skieurs scandinaves est inchangée.",
          "Enfin, les distances ci-dessus viennent d'un circuit fermé et valent pour ce protocole. La revue de 2023, elle, couvre aussi des études sur route ouverte, et des cyclistes et des travailleurs de la route autant que des piétons.",
        ],
      },
      {
        h: "Ce que Pacevo fait du froid",
        p: [
          "Sous 20 °C, le coach n'applique aucune pénalité de CHALEUR sur ton allure, et au-dessus de 5 °C il ne colle aucune consigne de température à ta séance : tu ne verras rien, et c'est normal. Entre 0 et 5 °C, une consigne apparaît — échauffement rallongé et couvert. Sous 0 °C elle change de nature : 20 minutes d'échauffement au minimum, pas de fractionné court à froid, et une mise en garde sur les voies respiratoires par temps sec et glacial.",
          "Règle de prudence, pas mesure : aucune publication citée ne chiffre l'échauffement qui protège.",
          "Ces seuils portent sur la température MAXIMALE prévue pour la journée, pas sur celle de l'heure où tu cours : une sortie de nuit à 2 °C, un jour où le thermomètre est monté à 9 °C, ne recevra aucune consigne de froid.",
          "Le froid, lui, ne déplace pas une séance. Le plan ne décale un entraînement de qualité que pour un gain d'au moins 10 s/km, au plus deux jours plus tard, et il calcule ce surcoût en ADDITIONNANT chaleur et vent. Sous 20 °C la chaleur n'y contribue pour rien ; un jour froid ET venteux peut en revanche franchir le seuil — ce sera le vent, pas le thermomètre.",
          "Il y a enfin une correction de saison sur tes zones cardiaques. Quand les prévisions de la semaine, là où tu cours, donnent une moyenne sous 8 °C et que l'app ne trouve aucun pic cardiaque à la même période l'an dernier, elle abaisse de 5 bpm la référence de FC max qui les calcule — jamais sous une fréquence réellement atteinte ces six dernières semaines.",
          "Ce 5 ne vient d'aucune des publications ci-dessus, et il faut le dire : c'est une estimation prudente, que remplace le pic cardiaque d'un hiver déjà enregistré.",
          "Ce qu'elle ne fait pas : elle ignore si tu cours de nuit. Rien de ce que remonte ta montre ne lui dit s'il faisait noir, donc aucune consigne de visibilité ne sortira du plan.",
        ],
      },
    ],
    sources: [
      {
        label:
          "El Helou N et al. Impact of environmental parameters on marathon running performance. PLoS One, 2012",
        url: "https://pubmed.ncbi.nlm.nih.gov/22649525/",
      },
      {
        label:
          "Rodriguez Bauza DE, Silveyra P. Sex Differences in Exercise-Induced Bronchoconstriction in Athletes: A Systematic Review and Meta-Analysis. Int J Environ Res Public Health, 2020",
        url: "https://pubmed.ncbi.nlm.nih.gov/33027929/",
      },
      {
        label:
          "Hanstock HG et al. Exercise in Sub-zero Temperatures and Airway Health: Implications for Athletes With Special Focus on Heat-and-Moisture-Exchanging Breathing Devices. Front Sports Act Living, 2020",
        url: "https://pubmed.ncbi.nlm.nih.gov/33345026/",
      },
      {
        label:
          "Stenfors N et al. A breathing mask attenuates acute airway responses to exercise in sub-zero environment in healthy subjects. Eur J Appl Physiol, 2022",
        url: "https://pubmed.ncbi.nlm.nih.gov/35391634/",
      },
      {
        label:
          "Wood JM, Tyrrell RA, Carberry TP. Limitations in drivers' ability to recognize pedestrians at night. Hum Factors, 2005",
        url: "https://pubmed.ncbi.nlm.nih.gov/16435703/",
      },
      {
        label:
          "Wood JM. Improving the conspicuity and safety of pedestrians and cyclists on night-time roads. Clin Exp Optom, 2023",
        url: "https://pubmed.ncbi.nlm.nih.gov/36774920/",
      },
    ],
  },

  // ══════════════════════════════════════════════════════════════════════════
  // Demandé par Cyprien le 13/11/2026 (hors carnet). ⚠️ PAS DE COMPARATIF NOMINATIF : un
  // classement des concurrents écrit par l'un des classés ne vaut rien, et aucune de leurs
  // fonctions n'a été vérifiée. L'article donne des questions, puis NOS réponses — chacune
  // relue dans le code le 13/11/2026 (montres : `SYNC` de `app/(accueil)/page.tsx` ; VMA sans
  // repli : `effectiveVma` ; douleur : `SEUIL_DOULEUR_DECLAREE` et `qualityBudget` ;
  // raisonnement du calendrier : `CalendarView` ; sous-traitants : `legalI18n`).
  // Si l'une de ces réponses change dans le produit, elle change ici le même jour.
  //
  // ⚠️ DOUBLE RELECTURE DU 13/11/2026, deux ÉCHOUE au premier tour, corrigés :
  //  · l'étude des montres GPS mesure des DISTANCES, dans trois types de zones (ville,
  //    forêt, piste) : ni « un même parcours », ni rien sur l'allure instantanée. Ce
  //    qu'on en déduit sur l'allure est signalé comme NOTRE raisonnement ;
  //  · l'essai de Buist porte sur des DÉBUTANTS préparant un 6,7 km : on ne lui fait
  //    pas dire plus ;
  //  · « l'intensité se juge d'abord à la fréquence cardiaque » n'est PAS une règle du
  //    code : retiré. Ces formulations venaient de l'article p14, déjà en ligne : une
  //    phrase déjà publiée n'est pas une phrase vérifiée.
  {
    slug: "quelle-application-coaching-running-2027-six-questions",
    cle: "p17",
    maj: "26 décembre 2026",
    chapo:
      "Un comparatif écrit par l'éditeur d'une des applications comparées ne vaut pas grand-chose. Voici plutôt six questions à poser à n'importe laquelle, la nôtre comprise, avec ce que la littérature en dit quand elle en dit quelque chose. Nos propres réponses sont à la fin, limites incluses.",
    avertissement:
      "Cet article parle de douleur et de données de santé, sans donner d'avis médical. Une application d'entraînement n'est pas un soignant : une douleur qui persiste se montre à un médecin ou à un kinésithérapeute.",
    blocs: [
      {
        h: "1. Le plan change-t-il quand ta semaine change ?",
        p: [
          "Un plan figé sur douze semaines suppose que tu feras chaque séance, dans l'ordre, reposé. Une semaine réelle contient une séance manquée, une nuit courte, un déplacement.",
          "La question à poser est simple : que devient la suite du plan après une séance sautée ? Si la réponse est « rien », tu as un document, pas un coach.",
          "Ça se vérifie pendant la période d'essai : saute une séance, et regarde ce qui bouge.",
        ],
      },
      {
        h: "2. La séance arrive-t-elle sur ta montre ?",
        p: [
          "« Compatible avec ta montre » recouvre deux choses très différentes. Soit l'application LIT tes sorties après coup. Soit elle ENVOIE la séance du jour au poignet, avec ses paliers et ses cibles.",
          "Seul le second cas t'évite de mémoriser un fractionné ou de sortir le téléphone entre deux répétitions. Demande la liste des marques qui reçoivent la séance, pas celle des marques « synchronisées ».",
        ],
      },
      {
        h: "3. Sur quoi juge-t-elle ton intensité ?",
        p: [
          "Une équipe suisse menée par Rahel Gilgen-Ammann a testé huit montres GPS de sport dans trois types de zones (ville, forêt, piste d'athlétisme), à la marche, en course et à vélo (JMIR mHealth and uHealth, 2020). Toutes zones et activités confondues, l'erreur absolue moyenne sur la distance va de 3,2 % à 6,1 % selon les montres, et les distances sont moins précises en ville et en forêt que sur la piste.",
          "Ce qui suit est notre raisonnement, pas un résultat de l'étude, qui mesure des distances et non des allures : l'allure affichée au poignet est calculée sur quelques secondes, donc à partir de très peu de positions. Une application qui note ta séance à l'allure brute peut te reprocher, en sous-bois, un écart que tu n'as pas commis.",
          "Demande donc si l'intensité est aussi jugée à la fréquence cardiaque, qui ne dépend d'aucun satellite.",
        ],
      },
      {
        h: "4. Que fait-elle quand la donnée manque ?",
        p: [
          "Sans test ni historique, aucun logiciel ne connaît ta VMA ni ta fréquence cardiaque maximale. La tentation est d'afficher quand même une valeur « par défaut », parce qu'un écran vide rassure moins qu'un chiffre.",
          "Une valeur inventée produit des allures et des zones fausses, présentées avec la même assurance qu'une mesure. La bonne réponse est moins flatteuse : dire que la donnée manque, et proposer un test.",
        ],
      },
      {
        h: "5. Quelle règle de progression applique-t-elle, et que fait-elle d'une douleur ?",
        p: [
          "La règle la plus citée, ne pas augmenter son volume de plus de 10 % par semaine, a été mise à l'épreuve dans au moins un essai randomisé. Buist et ses collègues (2008) ont réparti 532 coureurs débutants, qui préparaient une course de 6,7 km, entre un programme progressif de 13 semaines bâti sur cette règle et un programme standard de 8 semaines. Blessures liées à la course : 20,8 % dans le premier groupe, 20,3 % dans le second (P = 0,90).",
          "Chez ces débutants, le programme bâti sur la règle des 10 % n'a donc pas réduit les blessures par rapport au programme standard. Une application qui présente cette règle comme une protection avance plus que ce que cet essai a trouvé. Demande plutôt comment elle évite les sauts brutaux de charge.",
          "Et demande ce qu'elle fait d'une douleur déclarée. Elle peut alléger la semaine et t'orienter vers un professionnel de santé. Elle ne doit pas poser de diagnostic.",
        ],
      },
      {
        h: "6. Que deviennent tes données de santé ?",
        p: [
          "Fréquence cardiaque, sommeil, poids, douleurs : ce sont des données de santé, que le droit européen protège plus strictement que les autres.",
          "Trois choses se lisent dans la politique de confidentialité avant de créer un compte : où la base est hébergée, quels sous-traitants reçoivent quoi (en particulier les fournisseurs d'intelligence artificielle), et comment faire supprimer tes données. Une politique qui ne nomme pas ses sous-traitants ne répond pas à la question.",
        ],
      },
      {
        h: "Nos réponses, limites comprises",
        p: [
          "Pacevo est édité par l'auteur de cet article : lis ce qui suit comme la réponse d'une partie intéressée.",
          "Le plan couvre sept jours glissants et se recalcule à partir de tes séances réelles, par des règles fixes et non par un modèle de langage. Le calendrier affiche le raisonnement qui mène au plan : objectif visé, dernière séance, motifs d'allègement.",
          "Avec Premium et pendant l'essai, la séance part sur ta montre : Garmin, COROS, Suunto, Wahoo, Amazfit ou Huawei. L'Apple Watch la reçoit par une application iPhone tierce, Intervals Companion. Polar ne reçoit pas la séance : tes sorties arrivent dans Pacevo, et tu suis ta séance dans l'application. Sur l'intensité, notre réponse est limitée : Pacevo relit, via intervals.icu, les traces GPS enregistrées par ta montre et ne corrige aucune de leurs erreurs.",
          "Aucune VMA ni fréquence cardiaque maximale par défaut n'est affichée comme une mesure : quand la donnée manque, l'application le dit.",
          "Une zone douloureuse déclarée à 4 sur 10 ou plus retire une séance de qualité du budget de la semaine en cours. L'application ne pose aucun diagnostic.",
          "La base de données est hébergée dans l'Union européenne, à Francfort. Les analyses rédigées par intelligence artificielle transmettent des données d'entraînement à Google (Gemini) ; la liste complète des sous-traitants est sur notre page de confidentialité.",
          "Nos limites, maintenant. Garmin et Polar peuvent se relier directement à Pacevo ; pour les autres montres, il te faut un compte intervals.icu. Avec Garmin ou Polar en direct, tes séances d'avant la liaison n'arrivent pas, et les suivantes arrivent sans leur trace GPS. Relier Garmin en direct arrête aussi définitivement les textes rédigés par l'IA. Si tu tiens à tes traces ou à ces textes, passe par intervals.icu, avec Garmin comme avec Polar. Le compteur de vélo Hammerhead se relie aussi directement, pour tes sorties à vélo seulement : celles des 30 derniers jours arrivent aussi, mais sans trace GPS non plus. La séance de renforcement n'est pas envoyée au poignet. Et Pacevo ne publie aucun chiffre de résultat, ni taux de réussite ni minutes gagnées : il n'en a pas encore de mesuré.",
        ],
      },
      {
        h: "Ce que cet article ne fait pas",
        p: [
          "Il ne classe pas les applications du marché. Un classement tenu par l'un des classés ne vaut rien, et leurs fonctions changent plus vite qu'un article.",
          "Les six questions, elles, ne se périment pas : pose-les à chacune, pendant sa période d'essai, avant de payer.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Gilgen-Ammann R, Schweizer T, Wyss T. Accuracy of Distance Recordings in Eight Positioning-Enabled Sport Watches: Instrument Validation Study. JMIR Mhealth Uhealth, 2020",
        url: "https://pubmed.ncbi.nlm.nih.gov/32396865/",
      },
      {
        label:
          "Buist I et al. No effect of a graded training program on the number of running-related injuries in novice runners: a randomized controlled trial. Am J Sports Med, 2008",
        url: "https://pubmed.ncbi.nlm.nih.gov/17940147/",
      },
    ],
  },
  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "sommeil-et-performance-du-coureur",
    cle: "p18",
    maj: "16 novembre 2026",
    chapo:
      "C'est la seule séance de la semaine que personne n'écrit sur son calendrier, et la littérature la chiffre plutôt bien quand on manque de sommeil. Elle est en revanche beaucoup plus pauvre qu'on ne le croit sur ce qui t'intéresse vraiment : dormir plus, et ce que ta montre en sait.",
    avertissement:
      "Cet article parle d'entraînement, pas de médecine. Une somnolence qui persiste malgré des nuits longues, des ronflements avec pauses respiratoires, une insomnie installée ou une fatigue qui ne cède pas au repos sont des motifs de consultation : ils relèvent d'un médecin, pas d'un tableau de bord ni d'un article de blog.",
    blocs: [
      {
        h: "Ce qu'une nuit perdue coûte, et pourquoi l'effort long paie le plus",
        p: [
          "La méta-analyse de Lopes et ses collègues (2023) rassemble 31 études et 478 participants, et produit 38 tailles d'effet sur la seule endurance. Son verdict : un effet négatif modéré, différence moyenne standardisée de -0,52 (IC 95 % : -0,67 à -0,38). Net, mais pas l'effondrement qu'on imagine.",
          "Un seul facteur s'y révèle significatif : les exercices de plus de 30 minutes sont davantage dégradés que les plus courts (p = 0,035). Le niveau d'entraînement ne change rien, et une nuit blanche ou plusieurs nuits amputées comptent pareil.",
          "La revue de Fullagar et ses collègues (2015) nuance : certains efforts maximaux et performances motrices grossières peuvent être MAINTENUS malgré le manque de sommeil, quand le cognitif devient plus lent et moins précis. Elle qualifie d'ailleurs ces résultats de contradictoires. Le seul repère chiffré reste celui de Lopes : plus l'effort dure, plus il est dégradé.",
        ],
      },
      {
        h: "Ce que la littérature ne tranche PAS — et c'est ton cas",
        p: [
          "Le scénario étudié n'est pas le tien. Le consensus d'experts de Walsh et ses collègues (2020), dans le British Journal of Sports Medicine, pose que la performance est réduite par une nuit ou plus SANS sommeil, mais que l'influence d'une restriction PARTIELLE sur une à trois nuits — « un scénario plus proche du monde réel » — reste incertaine.",
          "Lopes ajoute que l'effet chez les athlètes très entraînés et professionnels est inconnu, et rappelle la qualité de ce qu'il agrège : risque de biais faible pour 8 % des études seulement, incertain pour 74 %, élevé pour 18 %. Walsh dresse la même liste pour cette littérature : contrôle expérimental insuffisant, manque de femmes, doutes sur la validité des outils d'évaluation.",
        ],
      },
      {
        h: "Dormir plus : la piste la plus vantée, la moins étayée",
        p: [
          "La revue systématique de Silva et ses collègues (2021) a cherché ce qu'on sait de l'allongement du sommeil : sur 74 articles, 5 étaient éligibles, DEUX ont été inclus.",
          "Elles allongeaient le temps au lit ou de sommeil total de 26 à 106 minutes. Sur quinze mesures, six montrent une taille d'effet grande ; les autres vont de triviale à moyenne. La qualité de la preuve va de très faible à modérée sur dix résultats.",
          "Les auteurs concluent que l'allongement PEUT être bénéfique et qualifient eux-mêmes cette conclusion de provisoire ; Walsh le classe parmi les sujets à rechercher.",
        ],
      },
      {
        h: "La sieste : le chiffre le plus franc, et ses réserves",
        p: [
          "La méta-analyse de Zheng et ses collègues (2026) rassemble 12 essais randomisés et 179 athlètes, et mesure l'effet d'une sieste entre 13 h et 15 h 30, après une nuit supposée normale.",
          "L'effet sur l'endurance y est grand : 0,96 (IC 95 % : 0,62 à 1,29 ; p < 0,001). L'agilité progresse modérément : 0,55 (0,01 à 1,09 ; p = 0,048). La puissance et la force donnent 0,50, intervalle traversant zéro (-0,09 à 1,09) : effet non démontré. Au-delà de 60 minutes de sieste, l'endurance passe de 0,96 à 1,38.",
          "La réserve est dans le titre : ces athlètes pratiquent des sports collectifs de ballon. Le transfert à un coureur est plausible, pas mesuré.",
        ],
      },
      {
        h: "Ce que ta montre sait de tes nuits, et ce qu'elle rate",
        p: [
          "L'étude de Chinoy et ses collègues (2021) a comparé sept appareils grand public à la polysomnographie, référence en laboratoire : 34 adultes jeunes et sains (22 femmes), trois nuits consécutives dont une volontairement perturbée.",
          "Pour détecter que tu dors, ils sont excellents : la sensibilité époque par époque est d'au moins 0,93 pour tous. Pour détecter que tu es ÉVEILLÉ, la spécificité tombe entre 0,18 et 0,54 — une montre compte volontiers comme du sommeil des moments où tu ne dors pas.",
          "Les montres Garmin testées s'en sortaient moins bien que l'actimétrie classique, là où la plupart des autres faisaient aussi bien ou mieux ; l'évaluation des STADES est jugée inconstante ; et les appareils tendent à se dégrader les nuits perturbées, celles qui t'intéressent. Ce que l'étude valide, c'est la détection du sommeil, pas le détail des stades. Notre lecture, et non la sienne : une durée affichée vaut comme ordre de grandeur et comme tendance, et, vu la spécificité, plutôt surestimée.",
        ],
      },
      {
        h: "Il n'existe pas de norme de huit heures",
        p: [
          "Walsh et ses collègues sont explicites : une recommandation uniforme — 7 à 9 heures par nuit — n'est probablement pas idéale pour la santé et la performance. Ils préconisent une approche individualisée, tenant compte du besoin de sommeil PERÇU par l'athlète.",
          "Ils posent un repère de santé : dans la population générale, dormir habituellement moins de 7 h par nuit augmente la susceptibilité aux infections respiratoires. Fullagar avance, lui, qu'une baisse de la qualité et de la quantité de sommeil POURRAIT entraîner un déséquilibre du système nerveux autonome simulant les symptômes du surentraînement. Walsh range enfin les facteurs de risque en deux familles : liés au sport (entraînement, voyages, compétition) et non liés au sport — genre féminin, stress, anxiété.",
        ],
      },
      {
        h: "Ce que Pacevo fait de tes nuits",
        p: [
          "L'application lit ce que ta montre remonte via intervals.icu — durée, score de la nuit, fréquence respiratoire — et en tire deux signaux, pas un.",
          "Le premier est la nuit dernière : un score sous 60 sur 100, OU moins de 6 heures de sommeil, vaut une « nuit dégradée » — et seulement si c'est bien la nuit d'aujourd'hui, pas celle d'hier. Le second est la dette, sur les trois nuits précédentes : chaque nuit est comparée à TA durée habituelle — la médiane de tes nuits mesurées, si tu en as au moins sept — et le signal ne s'allume qu'à 2 h 30 de retard cumulé. Aucune norme de huit heures codée en dur : qui vit à 6 h 30 serait sinon en dette tous les jours, et un signal permanent ne signale plus rien.",
          "Sur le plan, une nuit dégradée ne touche que la séance dure du jour, allégée — environ un tiers du corps de séance en moins, ou un footing —, jamais les jours suivants. Plusieurs mauvaises nuits (une dette, ou deux nuits dégradées sur trois) pèsent, elles, sur le nombre de séances dures de la semaine, motif écrit en clair. Côté sommeil, deux combinaisons font passer le feu au rouge, sans intensité du jour : nuit dégradée ET variabilité cardiaque en baisse, ou chute aiguë de variabilité confirmée par la nuit ou la dette.",
          "Deux silences sont volontaires. Montre non portée : la donnée est absente, pas mauvaise, rien ne s'allume. Et les phases ne te sont pas resservies : l'API d'intervals.icu ne les fournit pas, et la colonne est écrite vide plutôt qu'à zéro, pour ne pas fabriquer un « 0 % de sommeil profond ». Au vu de ce que Chinoy mesure sur les stades, on n'y perd pas grand-chose.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Lopes TR et al. How much does sleep deprivation impair endurance performance? A systematic review and meta-analysis. Eur J Sport Sci, 2023",
        url: "https://pubmed.ncbi.nlm.nih.gov/36472094/",
      },
      {
        label:
          "Walsh NP et al. Sleep and the athlete: narrative review and 2021 expert consensus recommendations. Br J Sports Med, 2020",
        url: "https://pubmed.ncbi.nlm.nih.gov/33144349/",
      },
      {
        label:
          "Silva AC et al. Sleep extension in athletes: what we know so far - A systematic review. Sleep Med, 2021",
        url: "https://pubmed.ncbi.nlm.nih.gov/33352457/",
      },
      {
        label:
          "Chinoy ED et al. Performance of seven consumer sleep-tracking devices compared with polysomnography. Sleep, 2021",
        url: "https://pubmed.ncbi.nlm.nih.gov/33378539/",
      },
      {
        label:
          "Zheng J et al. The effect of daytime napping on the athletic performance of team ball sports athletes: systematic review and meta-analysis. Front Physiol, 2026",
        url: "https://pubmed.ncbi.nlm.nih.gov/42558951/",
      },
      {
        label:
          "Fullagar HH et al. Sleep and athletic performance: the effects of sleep loss on exercise performance, and physiological and cognitive responses to exercise. Sports Med, 2015",
        url: "https://pubmed.ncbi.nlm.nih.gov/25315456/",
      },
    ],
  },
  // ══════════════════════════════════════════════════════════════════════════
  {
    slug: "seuil-lactique-sans-jargon",
    cle: "p19",
    maj: "1er janvier 2027",
    chapo:
      "« Seuil » est le mot le plus employé et le moins défini de l'entraînement : sous ce nom unique, la littérature mesure plusieurs choses qui ne se superposent pas. Voici ce que chacune dit, pourquoi le plan s'en sert quand même, et l'endroit précis où les études refusent de trancher.",
    avertissement:
      "Un test de seuil mené jusqu'à l'épuisement, en laboratoire comme sur le terrain, est un effort maximal. Cet article n'est ni un outil de diagnostic ni un substitut à un avis médical : si tu reprends après une interruption, si tu prends un traitement, ou si un effort intense t'a déjà donné une douleur thoracique, un malaise ou un essoufflement anormal, parles-en à un médecin avant de passer un test.",
    blocs: [
      {
        h: "Le seuil, en une phrase",
        p: [
          "Quand tu cours, tes muscles produisent du lactate en permanence, et ton organisme en élimine. Tant que les deux s'équilibrent, sa concentration dans le sang reste stable et tu tiens. Au-delà d'une certaine intensité, l'équilibre se rompt : le lactate s'accumule, et le compte à rebours commence.",
          "Le « seuil » désigne cette frontière : la plus rapide des allures que tu peux tenir en régime stable — pas la plus rapide tout court. C'est l'allure d'une partie des séances de qualité de ton plan.",
          "Le problème commence quand on veut mettre un chiffre dessus.",
        ],
      },
      {
        h: "Un mot, plusieurs mesures, et elles ne se superposent pas",
        p: [
          "La méta-analyse de Galán-Rioja et ses collègues (2020), neuf études et 104 participants, a comparé la puissance critique — redéfinie comme l'étalon de cette frontière — aux autres « seuils » tenus pour ses synonymes : lactate maximal en état stable (MLSS), seuils ventilatoires (VT1 et VT2), point de compensation respiratoire (RCP).",
          "La corrélation d'ensemble est bonne : r = 0,73. Dans le détail, la puissance critique corrèle à 0,80 avec le RCP, à 0,77 avec le MLSS et à 0,76 avec le VT1 — mais à 0,39 seulement avec le VT2, sans atteindre la significativité.",
          "Or corréler n'est pas coïncider, et la même analyse chiffre l'écart : le VT1 sous-estime la puissance critique de 30 %, le MLSS de 11 %, tandis que le RCP la surestime de 6 % et le VT2 de 21 %. Ses auteurs concluent qu'aucun de ces seuils ne devrait être tenu pour synonyme de la puissance critique.",
        ],
      },
      {
        h: "Même la mesure de référence dépend du protocole",
        p: [
          "La méta-régression bayésienne de Borszcz et ses collègues (2024) a repris la question sur 36 études retenues parmi 455. Sa conclusion gêne davantage : un protocole MLSS classique et une puissance critique calculée sur des efforts de 2 à 15 minutes ne décrivent pas des intensités équivalentes.",
          "Ce qui déplace l'écart, ce sont des choix de protocole : la durée retenue pour juger de l'état stable, la variation de lactate acceptée, les pauses, le plus long effort prédictif, le modèle mathématique, la discipline sportive. Les auteurs rappellent que les deux méthodes ont leurs limites propres.",
          "Retiens-en ceci : quand un test, une montre ou une appli t'annonce « ton seuil est à 4'15 », la bonne question n'est pas « est-ce juste ? » mais « mesuré comment ? ».",
        ],
      },
      {
        h: "Pourquoi l'entraînement y revient quand même",
        p: [
          "Si la définition flotte, à quoi bon viser le seuil ? Parce que la répartition des intensités reste la question que tout plan tranche. La méta-analyse en réseau bayésienne de Li et ses collègues (2026) a comparé les grands modèles sur deux résultats : la VO2max et le contre-la-montre.",
          "Son premier enseignement est négatif : comparé au polarisé, aucun autre modèle ne montre d'avantage net, tous les intervalles de crédibilité à 95 % franchissant zéro.",
          "Son classement bayésien donne tout de même une indication : l'entraînement au seuil ressort comme le plus probablement optimal pour la VO2max (probabilité d'être premier 65,4 %, SUCRA 84,8 %), et les intervalles de haute intensité pour le contre-la-montre (53,9 %, SUCRA 81,5 %). Une indication, pas une preuve.",
        ],
      },
      {
        h: "Polarisé contre seuil : un débat plus étroit qu'il n'en a l'air",
        p: [
          "Ce débat a une histoire. La méta-analyse d'essais randomisés de Rosenblat et ses collègues (2019), qui n'a réuni dans son calcul que trois des quatre études retenues, sur des athlètes entraînés depuis plus de deux ans, mesure un effet modéré en faveur du polarisé contre le modèle au seuil sur le contre-la-montre : taille d'effet -0,66 (IC 95 % : -1,17 à -0,15).",
          "La revue plus large de Silva Oliveira et ses collègues (2024) — 17 études, 437 participants — nuance. Le polarisé sort devant sur la VO2peak (taille d'effet 0,24 ; IC 95 % : 0,01 à 0,48), mais seulement dans les protocoles de moins de 12 semaines (0,40) et chez les athlètes très entraînés (0,46).",
          "Sur tout le reste, aucune différence nette n'apparaît : contre-la-montre, taille d'effet -0,01 (-0,28 à 0,25) ; vitesse ou puissance au second seuil, 0,04 (-0,21 à 0,29). Les deux revues ne comparent d'ailleurs pas la même chose : Rosenblat oppose polarisé et seuil, Silva Oliveira oppose le polarisé à l'ensemble des autres répartitions.",
        ],
      },
      {
        h: "Ce que les études ne montrent pas",
        p: [
          "Le seuil passe souvent pour LE déterminant de l'endurance. L'étude de Johansen et ses collègues (2025), sur 292 athlètes de course, de cyclisme et de ski de fond (212 hommes, 80 femmes), complique l'idée.",
          "Le seuil lactique exprimé en pourcentage de la VO2peak ne diffère pas d'un niveau à l'autre : 78,9 % chez les 71 athlètes d'élite, 79,9 % chez les 158 de niveau national, 80,3 % chez les 63 de niveau régional. La VO2peak, elle, sépare nettement les groupes : 71,1, 65,5 et 58,1 ml/kg/min.",
          "Attention à ce que cela dit exactement : ce qui ne sépare pas les niveaux, c'est le seuil RAPPORTÉ à la VO2peak, et le résumé ne mesure aucune allure au seuil. Pour ses auteurs, ce résultat remet en question l'idée que ce pourcentage soit l'un des déterminants primaires — et confirme la VO2peak comme prédicteur majeur.",
        ],
      },
      {
        h: "Ce que Pacevo fait du seuil",
        p: [
          "Le plan n'invente pas ton seuil : pour ses allures, il applique un ordre de priorité. Un test de lactate saisi à la main passe devant tout — la date, puis pour chaque seuil une allure et, si tu l'as, une fréquence cardiaque ; le formulaire étiquette le seuil 1 « aérobie, ~2 mmol/L » et le seuil 2 « anaérobie, ~4 mmol/L ».",
          "Ce test expire : passé 180 jours il ne pilote plus rien, et le coach revient à la vitesse critique calculée par intervals.icu sur tes efforts — que le plan gratuit, lui, ne lit pas. À défaut des deux, il retombe sur 86 % de ta VMA : un pourcentage, pas une mesure — et c'est la limite du repli.",
          "Deux conséquences dans ton plan. Une partie des séances de seuil se court 8 s/km plus LENTEMENT que le seuil — les variantes sous-seuil, pensées pour être répétables ; d'autres, comme 2×10 min, se courent au seuil lui-même. Et si ta vitesse critique tombe sous 86 % de ta VMA (l'application en attend 88 à 92 %), le seuil devient candidat au rang de facteur limitant — retenu seulement si rien de plus grave ne passe devant : régularité, endurance aérobie, discipline des footings, exécution des séances.",
        ],
      },
      {
        h: "Ce que tu peux en faire dès cette semaine",
        p: [
          "Arrête de chercher ton seuil au chiffre près : les deux synthèses qui comparent des mesures, Galán-Rioja et Borszcz, montrent qu'il dépend de la méthode. Cherche plutôt une allure de travail répétable : c'est le repère qu'applique le plan à ses blocs sous-seuil, pas un résultat d'étude.",
          "Garde aussi l'ordre des choses en tête : le seuil est une frontière que tu déplaces, pas le seul chiffre qui décide de ta course.",
        ],
      },
    ],
    sources: [
      {
        label:
          "Galán-Rioja MÁ et al. Relative Proximity of Critical Power and Metabolic/Ventilatory Thresholds: Systematic Review and Meta-Analysis. Sports Med, 2020",
        url: "https://pubmed.ncbi.nlm.nih.gov/32613479/",
      },
      {
        label:
          "Borszcz FK et al. Agreement Between Maximal Lactate Steady State and Critical Power in Different Sports: A Systematic Review and Bayesian's Meta-Regression. J Strength Cond Res, 2024",
        url: "https://pubmed.ncbi.nlm.nih.gov/38781475/",
      },
      {
        label:
          "Li H et al. Effects of Different Training-Intensity Distribution Models on Maximal Oxygen Uptake and Time-Trial Performance in Endurance Athletes: A Bayesian Network Meta-Analysis. J Strength Cond Res, 2026",
        url: "https://pubmed.ncbi.nlm.nih.gov/42171506/",
      },
      {
        label:
          "Rosenblat MA et al. Polarized vs. Threshold Training Intensity Distribution on Endurance Sport Performance: A Systematic Review and Meta-Analysis of Randomized Controlled Trials. J Strength Cond Res, 2019",
        url: "https://pubmed.ncbi.nlm.nih.gov/29863593/",
      },
      {
        label:
          "Silva Oliveira P et al. Comparison of Polarized Versus Other Types of Endurance Training Intensity Distribution on Athletes' Endurance Performance: A Systematic Review with Meta-analysis. Sports Med, 2024",
        url: "https://pubmed.ncbi.nlm.nih.gov/38717713/",
      },
      {
        label:
          "Johansen JM et al. Elite Aerobic Endurance Performance: Is It Really Related to Lactate Threshold Expressed Relative to Peak Oxygen Uptake? Int J Sports Physiol Perform, 2025",
        url: "https://pubmed.ncbi.nlm.nih.gov/40239962/",
      },
    ],
  },
];

/** Clé d'article → slug, pour que l'index sache quelles cartes sont cliquables. */
export const SLUG_PAR_CLE: Record<string, string> = Object.fromEntries(
  ARTICLES.map((a) => [a.cle, a.slug]),
);

export const articleParSlug = (slug: string) =>
  ARTICLES.find((a) => a.slug === slug);
