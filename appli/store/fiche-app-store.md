# Fiche App Store de Pacevo (brouillon)

Brouillon du 02/12/2026, relu le 03/12/2026 contre les pages officielles d'Apple (règles de
validation, aide d'App Store Connect, inscription au programme, abonnements) et de RevenueCat.
**Dernière revue : 22/12/2026** (audit complet avant l'inscription, branche
`feat/appstore-ecran-verrouille`) : ce qui est daté du 22/12/2026 n'est ni fusionné ni en ligne ; le
reste l'est (production `5d54fdb3`, lue dans `pacevo.fr/version.json` le 22/12/2026).
**Saisi chez Apple au 01/01/2027** : le compte développeur, l'appli, les deux abonnements (créés,
pas soumis), la classification 18+, la déclaration « pas un dispositif médical » et les étiquettes
de confidentialité (publiées, section 7). Rien n'est envoyé en examen. Ce fichier prépare le reste
de ce qu'il faudra coller dans App Store Connect, et note ce qui reste à trancher. Chaque texte est
donné avec la limite d'Apple.

Les textes décrivent l'application telle qu'elle est (droits par formule : `src/lib/billing/access.ts`,
données collectées : politique de confidentialité, `src/app/legalI18n.ts`). Une fonction qui change
là-bas se corrige ici avant d'être corrigée chez Apple. `tests/appli-native.test.ts` recompte
chaque texte contre sa limite, vérifie que chaque mot-clé a plus de deux caractères (règle
d'App Store Connect) et compare les identifiants de produit, les prix et la durée de l'essai à
ceux du code : garder la forme des titres « #### Nom (≤ 30) » suivis de leur bloc.

## 1. À trancher avant de créer la fiche

1. **Le type de compte Apple, avant tout le reste.** Apple inscrit soit un particulier (un
   entrepreneur individuel, donc une micro-entreprise, compte comme particulier : son nom légal
   s'affiche comme vendeur sur la fiche), soit une organisation (une personne morale, avec un
   numéro D-U-N-S, un site public et une adresse e-mail à son nom de domaine). 99 USD par an
   dans les deux cas. Or la règle 5.1.1(ix) veut qu'une appli d'un domaine très réglementé (la
   santé est citée) ou qui exige des informations sensibles soit soumise par l'entité juridique
   qui fournit le service, pas par un développeur individuel ; la page d'Apple sur l'examen en
   fait un motif de refus courant. Pacevo demande des données de santé (fréquence cardiaque,
   VFC, douleurs, antécédents). Apple ne dit pas si un coach sportif entre dans ce cas : risque
   réel, issue incertaine. Trois voies :
   - un compte de particulier tout de suite, en acceptant un refus possible pour ce motif ;
   - créer d'abord une société, puis ouvrir un compte d'organisation ;
   - un compte de particulier, puis sa conversion en organisation si Apple l'exige (demande du
     fondateur de la société, numéro D-U-N-S à l'appui).

   Avant de choisir, on peut demander un rendez-vous individuel de 30 minutes avec l'équipe
   d'examen d'Apple (« Meet with Apple », les mardis et jeudis) : un avis, pas une approbation.

   **Choix du 03/12/2026 : la troisième voie.** Compte de particulier, au nom de l'éditeur de la
   micro-entreprise. Le rendez-vous « Meet with Apple » est FACULTATIF (22/12/2026) : on soumet
   directement, et il ne sert qu'en cas de refus. La question à y poser : une appli de coaching sportif qui demande la fréquence cardiaque doit-elle venir
   d'une société ? Une société ne se crée que si Apple l'exige (réponse au rendez-vous ou refus
   pour ce motif) ; le compte est alors converti en organisation, l'appli et ses abonnés restent.
   À prévoir quand même : sur la fiche, le nom légal de l'éditeur s'affiche comme vendeur, et le
   statut de commerçant (section 11) rend publics une adresse et un téléphone ; une
   domiciliation d'entreprise évite de publier une adresse privée.
2. **Le nom.** Une application « PACEVO » (coach d'endurance, catégorie Forme et santé, éditeur
   norvégien) est sur l'App Store depuis le 18/08/2026 : le revérifier à la main dans l'App
   Store juste avant de créer la fiche. Un nom de fiche ne sert qu'à une appli par langue :
   « Pacevo » seul sera sans doute refusé à la saisie, d'où les noms longs proposés plus bas. Le
   nom affiché sous l'icône (« Pacevo ») ne se saisit pas dans App Store Connect et aucune page
   d'Apple ne lui impose d'être unique ; il doit seulement ressembler au nom de la fiche (règle
   2.3.8). Rien de cela ne protège d'une réclamation : pas de nom ni de marque d'un autre
   développeur sans son accord (règles 4.1(c) et 5.2.1), et Apple prévoit qu'un titulaire de
   marque réclame un nom déjà pris. Aucune marque « PACEVO » n'a été trouvée en recherche web le
   24/09/2026 ; les bases officielles restent à interroger (TMview couvre l'INPI, l'office
   européen et la Norvège). Déposer la marque avant la sortie reste la meilleure protection.
3. **L'âge.** Les conditions du site réservent Pacevo aux majeurs. La fiche doit dire la même
   chose : classification **18+**, par l'option « Override to Higher Age Rating » du
   questionnaire d'âge, au-dessus de ce que les réponses calculent (section 8).
4. **Les pays.** France seule pour commencer, ou tous les pays des cinq langues du site. Vendre
   dans un pays, c'est y devoir sa TVA ou sa taxe de vente. Apple la collecte et la reverse dans
   les pays de l'« Exhibit B » de l'accord des apps payantes (toute l'Union européenne dont la
   France, Royaume-Uni, Suisse, États-Unis, Canada, entre autres) ; ailleurs, le Brésil par
   exemple, l'éditeur en reste seul redevable. Relire cette liste avant d'ouvrir un pays hors de
   l'Union européenne. C'est aussi être lu par des gens que les parcours du catalogue, tous en
   France, ne servent pas.
5. **Le prix annuel de Premium.** Le site le vend 99,90 € ; la grille d'Apple n'a pas forcément
   ce montant exact. À regarder au moment de créer l'abonnement (section 6).
6. **Le moment.** L'appli ne peut être soumise qu'une fois l'achat ouvert DANS L'APPLI :
   une date dans `OUVERTURE_VENTE_APPLI` (`src/lib/billing/vente.ts`), avec l'accord de Cyprien,
   puis une mise en ligne. ⚠️ Pas `OUVERTURE_VENTE` : elle ouvrirait aussi la vente sur le SITE.
   SIREN publié, médiateur nommé et début d'activité atteint restent exigés. Choisir « Manually
   release this version » : approuvée, l'appli attend que Cyprien la publie, et la publier, c'est
   vendre pour de vrai. Achat fermé, la page des formules dit que l'abonnement n'est pas
   disponible : l'examinateur ne pourrait pas l'essayer, et Apple n'approuve pas un
   abonnement qu'il n'a pas pu acheter. Les abonnements partent d'ailleurs avec la version 1.0,
   dans la même soumission (section 6). TestFlight, lui, peut commencer avant.
7. **Les marques dans la description : tranché le 22/12/2026, aucune marque
   de montre.** Seul intervals.icu est nommé : le compte est obligatoire, le taire serait trompeur (2.3). La page d'aide d'Apple
   sur la règle 4.1 (copies et usurpations) demande de ne citer, dans aucun champ de la fiche, ni
   une appli connue ni une marque déposée. Les cinq descriptions disent « ta montre de sport ».
   Les mots-clés ne nomment aucune marque.

## 2. Identité de l'app

| Champ | Valeur |
|---|---|
| Identifiant (Bundle ID) | `fr.pacevo.app`. Définitif dès le premier envoi d'une construction à App Store Connect, TestFlight compris (pas seulement à la publication) ; supprimer la fiche ne le libère pas |
| Référence interne (SKU) | `pacevo-ios` |
| Langue principale | Français (« French ») |
| Catégorie principale | Forme et santé (« Health & Fitness ») |
| Catégorie secondaire | Sports |
| Prix | Gratuite, avec achats intégrés |
| Appareils | iPhone seulement. L'appli reste installable sur iPad en mode compatibilité : Apple demande de l'y essayer avant l'envoi (section 12, règle 2.4.1) |
| Icône | Celle du projet iPhone (`AppIcon-512@2x.png`) : 1024 × 1024 pixels, carrée, sans transparence. App Store Connect la reprend du build envoyé |
| Adresse d'assistance | https://pacevo.fr/contact (Apple veut une page qui mène à de vraies coordonnées : elle donne l'e-mail et l'identité de l'éditeur) |
| Adresse marketing | https://pacevo.fr |
| Politique de confidentialité | https://pacevo.fr/confidentialite (le lien est aussi dans l'appli : réglages, page des formules, inscription) |
| Contrat de licence (« License Agreement ») | Le contrat standard d'Apple. Il n'y a pas de champ pour des conditions d'utilisation : leur lien, https://pacevo.fr/terms, est dans la description et sur l'écran d'achat de l'appli |
| Copyright | 2026 suivi du nom légal du titulaire du compte, sans taper « © » : Apple l'ajoute |

## 3. Textes en français

#### Nom (≤ 30)

```
Pacevo : plan running & trail
```

Nom accepté par App Store Connect à la création de la fiche (31/12/2026), ce qui ne préjuge pas de l'examen.

#### Sous-titre (≤ 30)

```
Plan d'entraînement sur mesure
```

#### Texte promotionnel (≤ 170)

```
Un plan de sept jours qui se refait quand ta semaine change et t'explique ses choix. Gratuit pour commencer, sur ta montre avec Premium.
```

#### Mots-clés (≤ 100 octets)

```
course à pied,marathon,semi-marathon,10 km,VMA,fractionné,allure,footing,jogging,ultra,courir
```

Séparés par des virgules, chacun de plus de deux caractères (App Store Connect l'exige). Ni
« coach », « running », « trail », « plan » ou « entraînement » (déjà dans le nom et le
sous-titre, Apple les indexe), ni nom de marque de montre : Apple interdit dans les mots-clés le
nom d'une autre appli ou d'une société.

#### Description (≤ 4000)

```
Pacevo est un coach de course à pied et de trail. Il te donne un plan de sept jours, le refait quand ta semaine change et t'explique chacun de ses choix.

GRATUIT, SANS LIMITE DE DURÉE
• Un plan de sept jours bâti sur ton objectif : ta prochaine course, un chrono ou une distance.
• Il tient compte de ce que tu déclares : tes disponibilités, ton test VMA, une douleur, ton ressenti après une séance.
• Ton historique, tes records, tes séries et tes trophées.
• La carte et des dizaines de milliers de parcours en France, pour la course, le trail et la randonnée.
• L'enregistrement de tes sorties au GPS, avec la durée, la distance et l'allure en direct sur l'écran verrouillé.

AVEC L'ABONNEMENT PREMIUM
• Le plan adaptatif : il lit tes séances réelles, ta fréquence cardiaque, ta charge et ton sommeil, et se recalcule après chaque sortie, avec une notification quand le nouveau plan est prêt.
• Tes séances envoyées sur ta montre de sport compatible (compte intervals.icu gratuit nécessaire), avec leurs cibles d'allure.
• L'analyse complète de chaque course à pied (avec ton accord pour les textes rédigés par IA) : l'écart au plan, la foulée, la dérive cardiaque.
• Le bilan de la semaine, un avis sur ton plan appliqué en un geste et le pack du jour de course (chrono réaliste, tableau de marche, ravitaillement).

À la création du compte, sept jours des fonctions Premium sont offerts, sans achat. À la fin, aucun abonnement ne démarre et rien n'est prélevé.

CE QUE PACEVO N'EST PAS
Pacevo n'est pas un dispositif médical et ne remplace pas un avis médical. En cas de douleur ou de doute, consulte un professionnel de santé. L'application est réservée aux personnes majeures.

ABONNEMENTS
Premium se souscrit au mois ou à l'année, par ton compte Apple. L'abonnement se renouvelle automatiquement, sauf résiliation au moins 24 heures avant la fin de la période en cours, dans les réglages de ton compte Apple.
Conditions d'utilisation : https://pacevo.fr/terms
Politique de confidentialité : https://pacevo.fr/confidentialite
```

⚠️ « en direct sur l'écran verrouillé » (22/12/2026, essai 17) et « une notification quand le nouveau plan est prêt » (ajoutés le
03/12/2026, dans les cinq langues) sont vrais dans le code (relu le 18/12/2026 : GPS par
`startRunTracking` et le mode d'arrière-plan `location` avec la seule autorisation « Pendant
l'utilisation » ; notification « plan prêt » par `src/lib/push/apns.ts`, envoyée seulement si
« Conseils du coach IA » est allumé dans le profil). Personne ne les a encore vus marcher sur un
iPhone : **à vérifier aux essais 15 à 17** de `appli/README.md`, et à retirer des cinq
descriptions s'ils ne marchent pas. Une description qui promet ce que l'appli ne fait pas est
refusée (règle 2.3, métadonnées exactes).

Pas de texte « Nouveautés » pour cette première version : App Store Connect n'a pas ce champ
pour la version 1.0. Il devient obligatoire à chaque mise à jour (≤ 4000 caractères), dans
chaque langue de la fiche.

## 4. Textes en anglais

Traduction fidèle du français. Dans App Store Connect, la saisir en « English (U.K.) », que les
boutiques de France et des autres pays d'Europe acceptent en plus de leur langue, et la recopier
en « English (U.S.) » si l'appli est vendue aux États-Unis. Les trois autres langues du site
suivent l'anglais : « German », « Spanish (Spain) » et « Portuguese (Portugal) » (écrites le
03/12/2026, à faire relire par quelqu'un dont c'est la langue si possible), plus « Spanish
(Mexico) » ou « Portuguese (Brazil) » selon les pays retenus. Les titres de champs restent en
anglais, comme dans App Store Connect.

#### Name (≤ 30)

```
Pacevo: Running & Trail Coach
```

#### Subtitle (≤ 30)

```
Your training plan, explained
```

#### Promotional text (≤ 170)

```
A seven-day plan that rebuilds itself when your week changes and explains its choices. Free to start, on your watch with Premium.
```

#### Keywords (≤ 100 octets)

```
marathon,half marathon,10k,5km,interval,pace,jogging,ultra,race,workout,endurance,vo2max,runner
```

#### Description (≤ 4000)

```
Pacevo is a running and trail running coach. It gives you a seven-day plan, rebuilds it when your week changes and explains every choice it makes.

FREE, WITH NO TIME LIMIT
• A seven-day plan built on your goal: your next race, a target time or a distance.
• It takes into account what you tell it: your availability, your fitness test, any pain, how a session felt.
• Your history, your personal bests, your streaks and your trophies.
• The map and tens of thousands of routes in France, for running, trail running and hiking.
• GPS recording of your runs, with time, distance and pace live on the Lock Screen.

WITH THE PREMIUM SUBSCRIPTION
• The adaptive plan: it reads your actual sessions, your heart rate, your training load and your sleep, and recalculates after every run, with a notification when the new plan is ready.
• Your sessions sent to your compatible sports watch (free intervals.icu account needed), with their pace targets.
• The full analysis of every run (with your consent to AI-written texts): the gap with the plan, your running form, cardiac drift.
• The weekly review, advice on your plan applied in one tap and the race-day pack (realistic finish time, pacing chart, fuelling).

When you create your account, you get seven days of the Premium features, with no purchase. At the end, no subscription starts and nothing is charged.

WHAT PACEVO IS NOT
Pacevo is not a medical device and does not replace medical advice. If you feel pain or have any doubt, see a health professional. The app is for adults only.

SUBSCRIPTIONS
Premium is available monthly or yearly, through your Apple account. The subscription renews automatically unless it is cancelled at least 24 hours before the end of the current period, in your Apple account settings.
Terms of use: https://pacevo.fr/terms
Privacy policy: https://pacevo.fr/confidentialite
```

### Allemand (« German »)

#### Name (≤ 30)

```
Pacevo: Lauf- & Trail-Coach
```

#### Subtitle (≤ 30)

```
Dein Trainingsplan, erklärt
```

#### Promotional text (≤ 170)

```
Ein Siebentageplan, der sich neu aufbaut, wenn sich deine Woche ändert, und seine Entscheidungen erklärt. Kostenlos zum Start, mit Abo auf deiner Uhr.
```

#### Keywords (≤ 100 octets)

```
laufen,marathon,halbmarathon,10 km,intervall,tempo,joggen,ultra,wettkampf,ausdauer,läufer
```

#### Description (≤ 4000)

```
Pacevo ist ein Coach für Laufen und Trailrunning. Er gibt dir einen Siebentageplan, baut ihn neu auf, wenn sich deine Woche ändert, und erklärt jede seiner Entscheidungen.

KOSTENLOS, OHNE ZEITLIMIT
• Ein Siebentageplan für dein Ziel: dein nächster Wettkampf, eine Zielzeit oder eine Distanz.
• Er berücksichtigt, was du angibst: deine verfügbare Zeit, deinen Leistungstest, Schmerzen, wie sich eine Einheit angefühlt hat.
• Dein Verlauf, deine Bestzeiten, deine Serien und deine Trophäen.
• Die Karte und Zehntausende Strecken in Frankreich, für Laufen, Trailrunning und Wandern.
• GPS-Aufzeichnung deiner Läufe, mit Zeit, Distanz und Tempo live auf dem Sperrbildschirm.

MIT DEM PREMIUM-ABO
• Der adaptive Plan: Er liest deine tatsächlichen Einheiten, deine Herzfrequenz, deine Belastung und deinen Schlaf und berechnet sich nach jedem Lauf neu, mit einer Mitteilung, sobald der neue Plan bereit ist.
• Deine Einheiten auf deiner kompatiblen Sportuhr (kostenloses intervals.icu-Konto nötig), mit ihren Tempovorgaben.
• Die vollständige Analyse jedes Laufs (mit deiner Zustimmung zu KI-Texten): die Abweichung vom Plan, der Laufstil, die kardiale Drift.
• Der Wochenrückblick, ein Rat zu deinem Plan, mit einem Fingertipp übernommen, und das Paket für den Wettkampftag (realistische Zielzeit, Zwischenzeitentabelle, Verpflegung).

Mit der Erstellung des Kontos bekommst du sieben Tage lang die Premium-Funktionen, ohne Kauf. Danach startet kein Abo und nichts wird abgebucht.

WAS PACEVO NICHT IST
Pacevo ist kein Medizinprodukt und ersetzt keinen ärztlichen Rat. Bei Schmerzen oder Zweifeln wende dich an eine medizinische Fachkraft. Die App ist nur für Erwachsene.

ABOS
Premium gibt es monatlich oder jährlich, über dein Apple-Konto. Das Abo verlängert sich automatisch, sofern es nicht mindestens 24 Stunden vor Ende des laufenden Zeitraums in den Einstellungen deines Apple-Kontos gekündigt wird.
Nutzungsbedingungen: https://pacevo.fr/terms
Datenschutzerklärung: https://pacevo.fr/confidentialite
```

### Espagnol (« Spanish (Spain) »)

#### Name (≤ 30)

```
Pacevo: coach running y trail
```

#### Subtitle (≤ 30)

```
Tu plan de entrenamiento
```

#### Promotional text (≤ 170)

```
Un plan de siete días que se rehace cuando cambia tu semana y te explica sus decisiones. Gratis para empezar, en tu reloj con una suscripción.
```

#### Keywords (≤ 100 octets)

```
correr,maratón,media maratón,10 km,series,ritmo,jogging,ultra,carrera,resistencia,corredor
```

#### Description (≤ 4000)

```
Pacevo es un entrenador de running y trail. Te da un plan de siete días, lo rehace cuando cambia tu semana y te explica cada una de sus decisiones.

GRATIS, SIN LÍMITE DE TIEMPO
• Un plan de siete días construido sobre tu objetivo: tu próxima carrera, una marca o una distancia.
• Tiene en cuenta lo que le indicas: tu disponibilidad, tu test de forma, un dolor, cómo te sentiste en una sesión.
• Tu historial, tus récords, tus rachas y tus trofeos.
• El mapa y decenas de miles de rutas en Francia, para correr, hacer trail y senderismo.
• La grabación de tus salidas por GPS, con el tiempo, la distancia y el ritmo en directo en la pantalla bloqueada.

CON LA SUSCRIPCIÓN PREMIUM
• El plan adaptativo: lee tus sesiones reales, tu frecuencia cardiaca, tu carga y tu sueño, y se recalcula después de cada salida, con una notificación cuando el nuevo plan está listo.
• Tus sesiones enviadas a tu reloj deportivo compatible (requiere una cuenta gratuita de intervals.icu), con sus objetivos de ritmo.
• El análisis completo de cada carrera (con tu acuerdo para los textos redactados por IA): la diferencia con el plan, la técnica de carrera, la deriva cardiaca.
• El balance de la semana, un consejo sobre tu plan aplicado con un toque y el pack del día de carrera (marca realista, tabla de tiempos de paso, avituallamiento).

Al crear tu cuenta tienes siete días de las funciones Premium, sin ninguna compra. Al terminar no empieza ninguna suscripción ni se cobra nada.

LO QUE PACEVO NO ES
Pacevo no es un producto sanitario y no sustituye el consejo médico. Si sientes dolor o tienes dudas, consulta a un profesional de la salud. La aplicación está reservada a mayores de edad.

SUSCRIPCIONES
Premium se contrata por meses o por años, con tu cuenta de Apple. La suscripción se renueva automáticamente salvo que se cancele al menos 24 horas antes del final del periodo en curso, en los ajustes de tu cuenta de Apple.
Condiciones de uso: https://pacevo.fr/terms
Política de privacidad: https://pacevo.fr/confidentialite
```

### Portugais (« Portuguese (Portugal) »)

#### Name (≤ 30)

```
Pacevo: treinador de corrida
```

#### Subtitle (≤ 30)

```
O teu plano de treino
```

#### Promotional text (≤ 170)

```
Um plano de sete dias que se refaz quando a tua semana muda e explica as suas escolhas. Grátis para começar, no teu relógio com uma subscrição.
```

#### Keywords (≤ 100 octets)

```
correr,maratona,meia maratona,10 km,intervalos,ritmo,jogging,ultra,prova,resistência,corredor
```

#### Description (≤ 4000)

```
A Pacevo é um treinador de corrida e de trail. Dá-te um plano de sete dias, refá-lo quando a tua semana muda e explica cada uma das suas escolhas.

GRÁTIS, SEM LIMITE DE TEMPO
• Um plano de sete dias construído sobre o teu objetivo: a tua próxima prova, um tempo ou uma distância.
• Tem em conta o que indicas: a tua disponibilidade, o teu teste de forma, uma dor, como te sentiste num treino.
• O teu histórico, os teus recordes, as tuas séries e os teus troféus.
• O mapa e dezenas de milhares de percursos em França, para corrida, trail e caminhada.
• O registo dos teus treinos por GPS, com o tempo, a distância e o ritmo em direto no ecrã bloqueado.

COM A SUBSCRIÇÃO PREMIUM
• O plano adaptativo: lê os teus treinos reais, a tua frequência cardíaca, a tua carga e o teu sono, e recalcula-se depois de cada treino, com uma notificação quando o novo plano está pronto.
• Os teus treinos enviados para o teu relógio desportivo compatível (é precisa uma conta gratuita do intervals.icu), com os seus objetivos de ritmo.
• A análise completa de cada corrida (com o teu acordo para os textos redigidos por IA): a diferença em relação ao plano, a técnica de corrida, a deriva cardíaca.
• O balanço da semana, um conselho sobre o teu plano aplicado com um toque e o pack do dia da prova (tempo realista, tabela de ritmos, abastecimento).

Ao criares a tua conta tens sete dias das funções Premium, sem qualquer compra. No fim, não começa nenhuma subscrição e nada é cobrado.

O QUE A PACEVO NÃO É
A Pacevo não é um dispositivo médico e não substitui o aconselhamento médico. Em caso de dor ou dúvida, consulta um profissional de saúde. A aplicação destina-se apenas a maiores de idade.

SUBSCRIÇÕES
O Premium subscreve-se ao mês ou ao ano, com a tua conta Apple. A subscrição renova-se automaticamente, salvo cancelamento pelo menos 24 horas antes do fim do período em curso, nas definições da tua conta Apple.
Termos de utilização: https://pacevo.fr/terms
Política de privacidade: https://pacevo.fr/confidentialite
```

## 5. Captures d'écran

Une à dix captures par taille d'écran, en hauteur, en PNG ou en JPEG, sans canal alpha ni
transparence. La page d'Apple sur les captures se contredit sur la taille d'iPhone obligatoire :
son paragraphe des tailles exigées ne nomme plus que l'écran moyen à Dynamic Island, son tableau
attend encore le grand écran. Préparer donc les deux jeux ; App Store Connect dira à l'envoi
lequel il exige :

- écran moyen à Dynamic Island : 1206 × 2622 pixels (ou 1179 × 2556) ;
- grand écran à Dynamic Island, le « 6,9 pouces » : 1320 × 2868 pixels (ou 1290 × 2796, ou
  1260 × 2736).

Aucune capture d'iPad : l'appli est déclarée pour iPhone seul. À partir d'avril 2027, Apple
exigera aussi des captures « iPhone Duo » pour une appli construite avec le SDK d'iOS 27.1 ou
plus récent : à prévoir à la première mise à jour qui changera d'outils.

Captures prévues, dans cet ordre, prises dans l'appli réelle, en français, sur un **compte
Premium distinct du compte de démonstration** (celui-ci reste au palier gratuit pour que
l'examinateur puisse acheter, section 10, et n'afficherait ni la séance envoyée à la montre ni
l'analyse). Ce compte de captures est relié à une montre (par intervals.icu), ne contient
**aucune donnée réelle** (nom, photo, lieux fictifs ; règle 2.3.9) et aucun écran ne montre de
prix :

1. Le plan de la semaine, avec la séance du jour.
2. « Pourquoi ce plan » : le coach explique son choix.
3. Une séance envoyée sur la montre (marquée « abonnement » sur l'image).
4. La course objectif et le chrono visé.
5. La carte et les parcours.
6. L'analyse d'une séance (marquée « abonnement » sur l'image).

Comment les prendre sans Mac : le contrôle du flux GitHub lance déjà l'appli dans un simulateur
d'iPhone et garde ses captures ; la machine macOS de GitHub a les simulateurs des deux tailles
(iPhone 17 Pro pour l'écran moyen, iPhone 17 Pro Max pour le grand). Il faudra lui apprendre à se
connecter au compte Premium des captures (section 5) et à ouvrir ces six écrans. Pas fait.

Une capture ne montre jamais un prix (règle 2.3.7 ; il varie d'ailleurs selon le pays), ni un
écran que l'abonnement seul ouvre sans le dire (règle 2.3.2), ni les données d'une personne
réelle (règle 2.3.9 : noms, photos et lieux fictifs). Captures et icône doivent convenir à tous
les âges, même avec une appli classée 18+ (règle 2.3.8).

## 6. Abonnements (achats intégrés)

Un groupe d'abonnements, deux produits. Le groupe porte un nom différent de celui de l'appli
et de chaque abonnement, comme Apple le demande : par exemple « Formules Pacevo » pour le groupe,
« Premium annuel » ou « Premium mensuel » pour les abonnements. Les identifiants sont ceux de
`src/lib/billing/stores.ts` : **à recopier à l'identique**, un identifiant différent est un achat
payé qui n'ouvre rien. **Une erreur est sans retour** : un identifiant ne se modifie plus une fois
l'abonnement enregistré et ne resservira jamais dans cette appli, même après suppression ; la
durée ne change plus après la soumission. Relire identifiant et durée avant d'enregistrer, et
créer chaque abonnement à l'intérieur du groupe.

| Identifiant | Durée | Niveau dans le groupe | Prix du site |
|---|---|---|---|
| `fr.pacevo.premium.an` | 1 an | 1 (le plus haut) | 99,90 € |
| `fr.pacevo.premium.mois` | 1 mois | 1 | 12,99 € |

- **Le premier abonnement se soumet avec une nouvelle version de l'appli**, son groupe compris,
  dans la même soumission (bouton « Add for Review ») : créer les deux produits avant
  d'envoyer la version 1.0 à l'examen.
- Les prix du site viennent de `src/lib/billing/prix.ts`. Ceux d'Apple se choisissent dans sa
  grille : prendre le même montant quand il existe, sinon le plus proche, et le noter ici.
  Dans l'appli, la page des formules affiche le prix que le store renvoie, jamais celui du site.
  Garder entre l'annuel et le mensuel le même rapport que sur le site. La mention « N mois
  offerts », calculée sur les prix du site, est masquée dans l'appli.
- Apple veut que le montant facturé soit l'élément de prix le plus visible de l'écran d'achat :
  c'est le cas, le grand chiffre de la carte est le prix du store pour la période choisie.
- **Double abonnement : gardé des deux côtés** (03/12/2026, règle 3.1.2(b)). Le paiement du site
  refuse un second abonnement à un compte qui en a déjà un, pris sur le site, dans l'appli ou
  offert (`/api/stripe/checkout`, réponse 409, avant toute écriture chez Stripe). Dans l'appli,
  un abonné du site ne voit pas de bouton d'achat mais une phrase : son abonnement vaut aussi
  ici. Dans l'appli, le groupe unique empêche déjà deux abonnements du store à la fois. Reste un
  cas que le serveur ne peut pas empêcher (un achat parti du téléphone avant que la page ait su
  l'abonnement du site) : l'accès est accordé et l'éditeur est prévenu dans le journal des
  erreurs pour régulariser. Tests : `tests/appli-native.test.ts`.
- Un abonné du site garde son accès dans l'appli : la règle 3.1.3(b) l'admet parce que les
  mêmes formules s'achètent aussi dans l'appli.
- Commission d'Apple sur un abonnement, hors Union européenne : 30 % la première année de chaque
  abonné, 15 % ensuite. Dans l'Union européenne, dont la France, le barème est l'annexe 14
  (« Attachment 14 ») du contrat de licence du programme, en vigueur depuis le 01/10/2026 : 26 %
  pour l'achat intégré, 15 % avec le Small Business Program ou pour un abonnement au-delà d'un
  an. Elle s'accepte dans le compte développeur, par le titulaire ; l'accord des apps payantes
  d'App Store Connect affiche toujours 30 %. Rester à l'achat intégré seul est permis ; le choix
  fait à la première distribution vaut 12 mois pour toutes les vitrines de l'Union.
- Small Business Program : ouvert aux développeurs dont les produits nets (ventes moins la
  commission d'Apple et certaines taxes), comptes associés compris, n'ont pas dépassé un million
  de dollars l'année civile précédente ni ne le dépassent dans l'année ; un nouveau développeur
  y a droit. S'y inscrire juste après avoir accepté l'accord des apps payantes, que le programme
  exige. Le taux réduit s'applique quinze jours après la fin du mois fiscal où l'inscription est
  approuvée : s'inscrire avant les premières ventes.
- Aucune offre de lancement d'Apple (essai gratuit attaché au produit) n'est prévue : le compte
  offre déjà sept jours d'essai sans achat. Dans l'appli, le bouton d'achat ne promet donc aucun
  jour d'essai ; le prix et la date du prélèvement sont ceux de la feuille d'achat d'Apple. Les
  règles 3.1.1 et 3.1.2(a) prévoient qu'un essai d'abonnement se déclare dans App Store
  Connect : voir section 12.
- Chaque abonnement demande un nom et une description par langue, une capture de l'écran
  d'achat pour l'examen, et sa **disponibilité par pays** (section « Availability » de sa page,
  bouton « Set Up Availability ») : sans elle, il n'atteint pas l'état « Approved », et les pages
  d'Apple se contredisent sur la valeur par défaut, donc la régler soi-même. Régler aussi le nom
  affiché du groupe dans chaque langue (celui que l'abonné voit en gérant ses abonnements).
  L'aide d'Apple semble refuser les accents dans ces noms affichés (phrase ambiguë) : le voir en
  saisissant les noms français.
- Partage familial : le laisser désactivé. Une fois activé sur un abonnement, il ne peut plus
  être retiré.
- Côté RevenueCat, **après** la création des abonnements chez Apple :
  1. créer l'app iPhone (Bundle ID `fr.pacevo.app`) avec la **clé d'achat intégré** : chez
     Apple, Users and Access → Integrations → In-App Purchase → « Generate In-App Purchase
     Key » (titulaire ou Admin), un fichier `SubscriptionKey_….p8` qui ne se télécharge qu'une
     fois, à charger dans RevenueCat avec l'Issuer ID affiché en haut de la même page. RevenueCat
     l'exige pour ce module (version 9.0.0 et plus, ici 13.7.4) : sans elle, les transactions
     StoreKit 2 ne sont pas enregistrées et l'accès peut ne pas s'ouvrir. C'est une autre clé
     que celle de l'API App Store Connect (section 11) ;
  2. importer les deux produits (ou les saisir avec leurs identifiants exacts), créer un
     droit, `premium`, et y rattacher les produits ;
  3. webhook : adresse `https://pacevo.fr/api/revenuecat/webhook`, en-tête d'autorisation égal à
     la valeur de `REVENUECAT_WEBHOOK_SECRET`, et **envoyer les événements de production ET du bac
     à sable** (RevenueCat fait choisir, sans valeur par défaut annoncée ; TestFlight et l'examen
     tournent en bac à sable) ;
  4. réglage « Restore Behavior » du projet : « Keep with original App User ID ». Par défaut,
     RevenueCat transfère un achat restauré depuis un autre compte ; le serveur ne fait que
     journaliser ce transfert (`TRANSFER`, accès à vérifier à la main), il ne déplace pas l'accès.
     Ce réglage met RevenueCat d'accord avec lui.
  Variables à poser sur Vercel : `NEXT_PUBLIC_REVENUECAT_IOS` (la clé publique de l'app iPhone
  dans RevenueCat) et `REVENUECAT_WEBHOOK_SECRET`. Une variable Vercel ne s'applique qu'au
  déploiement suivant, et une variable `NEXT_PUBLIC_` est figée dans le code du navigateur à la
  construction.
- Attendre que l'accord des apps payantes soit **actif** avant tout essai d'achat, TestFlight
  compris.
- Un achat fait en bac à sable (TestFlight, examen d'Apple) ouvre l'accès comme un vrai : le
  serveur ne distingue pas les deux. C'est ce qui permet à l'examinateur de voir l'accès
  s'ouvrir ; c'est aussi un accès gratuit pour tout testeur TestFlight.
- **Fait le 03/12/2026** : RevenueCat est déclaré (`SOUS_TRAITANTS`, `src/lib/brand/editeur.ts`)
  et nommé dans la politique de confidentialité (sections 5 et 6, cinq langues), avec l'adresse
  IP (le module natif l'appelle depuis le téléphone, dès la page des formules) et la finalité
  « statistiques » cochée en section 7. Son accord de traitement (revenuecat.com/dpa-2026-06, en
  vigueur depuis juin 2026, lu le 03/12/2026) le désigne comme sous-traitant (« Processor »),
  encadre les transferts par les clauses contractuelles types 2021/914 (module 2) et s'accepte
  avec ses conditions générales, sans signature à part. Ce qu'il ne dit pas : la liste des
  données que le module envoie depuis l'appareil (au-delà de l'adresse IP, rien n'est déclaré).
  Apple y est nommé parmi les destinataires (§5), pour l'encaissement et l'acheminement des
  notifications, hors de la liste des sous-traitants du §6 : le contrat de licence en fait
  l'agent ou le commissionnaire de l'éditeur pour la vente. Sa présence dans `SOUS_TRAITANTS`
  (`src/lib/brand/editeur.ts`) prouve seulement que le code l'appelle ; elle ne le qualifie pas
  au sens du RGPD.
  **⚠️ Garantie du transfert des notifications : NON ÉTABLIE (03/12/2026).** Pour les achats,
  Apple recueille lui-même les données de son client et applique sa propre politique
  (apple.com/legal/privacy, version du 30/07/2025 : clauses contractuelles types, responsable
  Apple Distribution International, Irlande). Pour les notifications, c'est le serveur de
  Pacevo qui envoie à Apple (`src/lib/push/apns.ts`) le jeton de l'appareil, le titre et le
  prénom : il faut la garantie de CE transfert. Or, lus le 03/12/2026 : le contrat de licence
  développeur ne prévoit ni clauses contractuelles types ni rôle de sous-traitant pour APNs
  (seulement pour iCloud/CloudKit, annexe 4) ; « Apple » n'apparaît pas sur la liste du cadre
  UE–États-Unis (dataprivacyframework.gov/list, recherche faite dans un navigateur, alors que
  « Google LLC » y est trouvé). Décision de l'éditeur attendue (voir @Trésorier) avant
  d'activer les variables `APNS_*` et de soumettre la version 1.0. Google n'y sera ajouté qu'avec l'appli
  Android, quand le code lui enverra des achats ou des notifications. Les achats de l'appli
  figurent parmi les données collectées (section 2) : seule la formule est gardée par Pacevo.
  Toute copie des garanties se demande à l'adresse de contact (section 6 de la politique).

## 7. Confidentialité de l'app (les « étiquettes » de la fiche)

**Publié dans App Store Connect le 01/01/2027** : les 17 types du tableau, tous liés au compte, sans
suivi. Toute modification ici se reporte aussi dans le formulaire, et se publie de nouveau.

Tiré de la politique de confidentialité du site (`src/app/legalI18n.ts`, §2 à §5,
relue le 18/12/2026) et du code (recontrôlé le 01/01/2027). Les réponses couvrent aussi ce que collectent
les services intégrés (RevenueCat). **Le formulaire d'App Store Connect et le manifeste de
l'appli (`appli/ios/App/App/PrivacyInfo.xcprivacy`) doivent dire la même chose** : chaque ligne du tableau ci-dessous a son
type dans le manifeste, lié au compte, sans suivi, avec les mêmes finalités
(`tests/appli-native.test.ts` le vérifie). Une ligne ajoutée ici s'ajoute au manifeste, et
inversement.

**Suivi publicitaire (« tracking ») : non.** Aucune régie, aucun traceur tiers, aucun
identifiant publicitaire. Il n'y a pas de question à part sur l'identifiant publicitaire (IDFA) :
Pacevo ne le lit pas. La ligne « Identifiants : identifiant d'appareil » ne couvre que le jeton de
notification, sans suivi. La mesure
d'audience est faite maison, sans cookie.

| Catégorie d'Apple | Ce que Pacevo collecte | Liée au compte | Finalité |
|---|---|---|---|
| Coordonnées : nom | Prénom ou pseudo du compte | oui | Fonctionnement de l'app |
| Coordonnées : adresse e-mail | Compte ; lettre et annonces de Pacevo à qui s'y inscrit | oui | Fonctionnement de l'app et Publicité ou marketing du développeur |
| Santé et forme : santé | FC de repos et max, VFC, sommeil, poids et pesées, bilan du matin (fatigue, jambes, stress), douleurs déclarées et leur évolution, consignes du kiné et note santé, questionnaire d'aptitude ; **phase du cycle menstruel** si la synchro du cycle est activée (`is_female_cycle_sync`) ; **objectifs du mode poids** s'il est activé (poids visé, calories et protéines calculées) | oui | Fonctionnement de l'app et Personnalisation du produit |
| Santé et forme : forme | Séances (distance, durée, allure, dénivelé, cadence, puissance), ressenti après une séance, tests de lactate saisis | oui | Fonctionnement de l'app et Personnalisation du produit |
| Position : position précise | Tracé GPS d'une sortie enregistrée au téléphone (y compris écran verrouillé, avec la seule autorisation « Pendant l'utilisation ») ; point de départ de la dernière sortie importée, gardé au profil pour la météo du plan et les courses « autour de moi » ; **suivi en direct** si le coureur le partage : sa position part en temps réel, par Supabase Realtime, à **toute personne qui a le lien** (le canal ne la garde pas et se ferme à l'arrêt du partage) | oui | Fonctionnement de l'app et Personnalisation du produit |
| Position : position approximative | (1) Position arrondie au centième de degré (environ 1 km) envoyée pour la météo (`/api/meteo`, puis MET Norway) et pour trier les parcours (`/api/parcours?near=`), non conservée par Pacevo ; et, par le serveur, à l'API Géo de l'État pour le nom de la commune. La mesure d'audience (et son pays déduit de l'adresse IP) ne tourne pas dans l'appli depuis le 22/12/2026 | oui | Fonctionnement de l'app et Personnalisation du produit |
| Informations sensibles | Antécédents déclarés au questionnaire d'aptitude (cardiaques, grossesse, mort subite dans la famille) | oui | Fonctionnement de l'app et Personnalisation du produit |
| Contacts | Contact d'urgence facultatif (nom, téléphone d'un tiers) ; abonnements entre coureurs et comptes bloqués (le « graphe social » d'Apple). La recherche d'amis par le carnet d'adresses n'existe pas sur iPhone : elle passe par le sélecteur de contacts du navigateur, absent de Safari (le site le dit, `AjouterAmis.tsx`) ; la fiche Google Play, elle, la déclare | oui | Fonctionnement de l'app |
| Contenu utilisateur : photos | Photo de profil, photos de séance et de publication, pièces jointes des messages | oui | Fonctionnement de l'app |
| Contenu utilisateur : assistance | Questions posées à l'assistant d'aide | oui | Fonctionnement de l'app |
| Contenu utilisateur : e-mails ou SMS (« Emails or Text Messages ») | Messages privés entre coureurs | oui | Fonctionnement de l'app |
| Contenu utilisateur : autre | Publications, commentaires, avis, parcours partagés, signalements | oui | Fonctionnement de l'app |
| Identifiants : identifiant d'utilisateur | Identifiant du compte, transmis aussi à RevenueCat pour rattacher les achats | oui | Fonctionnement de l'app et Statistiques (« Analytics ») |
| Identifiants : identifiant d'appareil | Jeton de notification de l'iPhone (APNs), gardé dans `push_natifs` | oui | Fonctionnement de l'app |
| Achats : historique d'achats | Formule d'abonnement en cours ; l'historique d'achats de l'appli est tenu par RevenueCat (et Apple), Pacevo ne garde que la formule | oui | Fonctionnement de l'app et Statistiques (« Analytics » : RevenueCat demande de cocher les deux) |
| Diagnostic : autres données de diagnostic | Journal d'erreurs du serveur (`error_logs`), rapports d'erreur du navigateur (`/api/log-error`) et de la CSP, rattachés au compte quand l'erreur le concerne | oui | Fonctionnement de l'app |
| Autres données | Âge, sexe, taille, chaussures, objectifs de course, records déclarés, PPS | oui | Fonctionnement de l'app et Personnalisation du produit |

**Jeton de notification (APNs).** Les notifications gardent un jeton d'appareil, lié au compte
(table `push_natifs`, créée en production le 03/12/2026), pour la seule finalité Fonctionnement
de l'app ; Apple le reçoit avec le texte des notifications (plan prêt, séance changée, charge). Apple ne cite pas ce jeton dans sa définition de
l'« identifiant d'appareil », mais y range tout identifiant propre à un appareil : il est
déclaré depuis le 01/01/2027, réponse la plus prudente, dans le formulaire et dans le manifeste.

**Personnalisation du produit.** Apple la définit comme l'adaptation de ce que voit l'utilisateur
(recommandations, suggestions). Le plan construit sur la santé, les séances, les antécédents,
l'âge et les objectifs en relève, comme les courses et parcours triés par position.

**Ce qui est en ligne** (vérifié le 18/12/2026, commit servi `716d8558`) : la demande de
position de la météo expliquée avant la fenêtre du système (règle 5.1.1 : « Autoriser » d'abord,
arrondi à 1 km, MET Norway et l'API Géo, rien d'enregistré) ; le lien « Signaler cette réponse »
sous chaque texte rédigé par l'IA (table `signalements_ia`, SQL 052 exécuté par Cyprien) ; la
page publique de suppression du compte, `https://pacevo.fr/suppression-compte` ; la ville de la
puce météo demandée par le serveur à l'API Découpage administratif de l'État (DINUM), sans
adresse IP ni identifiant (`src/lib/geo/commune.ts`), BigDataCloud n'étant plus appelé.

**En ligne (branche `fix/appstore-18-12`, fusionnée)** : le manifeste de confidentialité ;
la demande d'effacement du client RevenueCat à la suppression du compte ; la politique complétée
(parcours gardés dans le navigateur, suivi en direct décrit exactement).

**Données envoyées à une IA tierce** (règle 5.1.2(i) : le dire, et obtenir une permission
explicite avant). Depuis le 06/12/2026 (en ligne), deux accords distincts :
- l'**accord santé**, obligatoire pour être coaché (case de l'inscription, ou écran
  `/consentement`, jamais pré-cochée) : traitement des données de santé et des tracés GPS par
  Pacevo. Il dit lui-même que l'envoi à l'IA de Google fait l'objet d'un accord à part ;
- l'**accord « Textes rédigés par IA »** (« AI-written texts »), **séparé et facultatif**
  (`src/lib/auth/consentement.ts`, textes `src/components/auth/accordIAI18n.ts`) : il nomme
  « Google (Gemini, société américaine) », liste le dossier envoyé (prénom, âge, séances, FC,
  VFC, sommeil, phase du cycle si synchronisée, poids et mode poids, douleurs, antécédents,
  consignes du kiné…), dit que sans lui le plan et la montre marchent exactement pareil, et se
  donne ou se retire à tout moment dans Paramètres › Compte (ou par la question du tableau de
  bord). Sans cet accord, aucune donnée personnelle ne part chez Gemini et aucun texte n'est
  rédigé par IA. Cela vaut aussi pour la tâche planifiée
  `src/app/api/cron/heure-depart/route.ts`, qui cherche l'heure de départ de la course objectif :
  depuis le 18/12/2026 (branche fix/appstore-18-12), elle lit l'accord IA de chaque coureur et
  n'envoie rien à Gemini sans lui (`accordIADuCompte`, une lecture impossible valant non).

Les données de santé ne servent ni à la publicité ni à un profilage commercial, et Pacevo
n'entraîne aucun modèle avec elles (règle 5.1.3 d'Apple, et c'est déjà ce que dit la politique).

## 8. Classification d'âge et autres déclarations

Le questionnaire d'âge a changé en 2026 : questions sur le réseau social (réponse exigée depuis
septembre 2026), puis deux déclarations ajoutées le 16/11/2026, « Shared Location » et « Dating
and Relationships », à remplir pour toute appli avant le 12/01/2027.

| Question d'Apple | Réponse |
|---|---|
| Classification retenue | **18+**, par l'option « Override to Higher Age Rating » (les conditions du site l'exigent) |
| Contrôles intégrés : contrôle parental (« Parental Controls ») | Non |
| Contrôles intégrés : vérification de l'âge (« Age Assurance ») | L'appli demande l'âge et refuse les moins de 18 ans, sans le vérifier (âge déclaré) : répondre selon la définition d'Apple |
| Contenu créé par les utilisateurs | Oui : publications, commentaires, messages, avis, clubs, défis. Signalement, blocage et filtre des insultes existent (section 12, règle 1.2) |
| Réseau social (« Social Media ») | Oui : fil de publications, abonnements entre coureurs, commentaires |
| Messagerie entre utilisateurs | Oui |
| Position partagée (« Shared Location ») | Oui : le suivi en direct d'une sortie se partage par un lien |
| Rencontres (« Dating and Relationships ») | Non |
| Publicité | **Non.** Aucune régie, aucune bannière, aucun SDK publicitaire. Le comparateur de prix (offres et liens d'affiliation vers des marchands) est éteint depuis le 14/12/2026 (`COMPARATEUR_ACTIF = false`, `src/lib/shop/comparateurActif.ts`, en ligne) : l'appli n'affiche plus aucun lien d'affiliation. Réponse à revoir si on le rallume |
| Accès libre au web | Non : les liens extérieurs s'ouvrent dans Safari |
| Sujets de santé ou de bien-être (« Health or Wellness Topics ») | Oui : recommandations d'exercice, charge, récupération |
| Informations médicales ou de traitement (« Medical or Treatment Information ») | Peu fréquentes : prise en compte d'une douleur déclarée, orientation vers un professionnel |
| Concours (« Contests ») | Oui, sans gain : ligues, défis, classements. Choisir la fréquence selon leur place dans l'appli |
| Jeux d'argent, jeux d'argent simulés, coffres à butin | Non |
| Dispositif médical réglementé (« Regulated Medical Devices », déclaration obligatoire en Forme et santé) | **Non** |
| Chiffrement (export) | Aucun chiffrement propre à l'appli : déjà déclaré dans l'appli (`ITSAppUsesNonExemptEncryption`) |
| Contenus de tiers | Oui, avec les droits : cartes et parcours sous licences ouvertes, citées dans les mentions légales |
| Statut de commerçant (Union européenne, DSA) | Oui : Pacevo vend des abonnements. Apple affiche alors sur la fiche une adresse, un téléphone et un e-mail, et demande un justificatif (section 11) |

## 9. Notes pour l'examen d'Apple

En anglais, puisque les examinateurs le lisent. Apple veut un dossier complet (concept et modèle
économique, public, appareils essayés, services externes, différences entre pays) : un dossier
incomplet est refusé. Les identifiants du compte de démonstration se saisissent dans App Store
Connect, **jamais dans ce dépôt public**.

#### Notes pour l'examen (≤ 4000 octets)

```
Pacevo is a running and trail coach for adults (18+). It builds a seven-day plan and rebuilds it as the runner's week changes. It is a sports training app, not a healthcare service. The developer is the registered French sole proprietorship that provides the service, which Apple enrolls as an individual.

BUSINESS MODEL
Free tier with no time limit; one auto-renewable subscription (Premium, monthly or yearly) adds the adaptive plan, sessions sent to a watch and session analyses.

DEMO ACCOUNT
Account A (sign-in fields): free tier, trial over, to test the purchase. Account B: Premium already on, to see every paid feature: [e-mail and password of B]. Both have training history, a target race and a current plan; no watch, no expiry, no one-time code.

NATIVE FEATURES
Start a run (Record > Start) and lock the phone: a Live Activity shows time, distance and pace on the Lock Screen and in the Dynamic Island and GPS keeps recording. Also: maps and pages kept offline, in-app purchase (StoreKit/RevenueCat), share sheet. Push notifications (More > Settings > Notifications > Enable, plus "AI coach tips" in Profile): plan ready, today's session changed, training load rising too fast; for subscribers, after a new watch session, so not on the demo accounts.

BACKGROUND LOCATION
Only during a run the user starts (Record > Start), stopped with it; the blue location indicator shows. Only "While Using" permission is requested, never "Always".

SUBSCRIPTIONS
More > Profile > Subscription tab > "See the plans". "Restore purchases" and links to the terms and privacy policy are under the plans. Auto-renewal; cancel at least 24 hours before the end of the period in Apple account settings. Every new account gets 7 days of Premium features, granted by our server without any purchase; nothing is charged after. A website subscription also unlocks the app; no second purchase is offered.

ACCOUNT DELETION
More > "Delete my account" opens Settings > Account, "Danger zone": type DELETE, then "Delete permanently". Also possible from the consent and questionnaire screens. It erases the account and its data. What is kept (payment records, backups for up to 3 months, messages already sent) is listed at pacevo.fr/suppression-compte. Links to Apple's subscription settings.

USER-GENERATED CONTENT
Terms, section 12: zero tolerance for abuse. Texts are filtered before saving; photos are shown only after our review (not in private messages). "Report" is on every profile, message, post, comment, photo and review; "Block" on profiles and in messages. The publisher gets reports by e-mail, removes content and suspends authors. Contact: contact@pacevo.fr

HEALTH AND AI
Not a medical device; no diagnosis, no promise to prevent injury. The plan is computed by fixed rules, without AI. Health data processing needs a required, unticked consent. AI texts (session analysis, weekly review, advice, chat) use Google Gemini only after a separate, optional consent ("AI-written texts", Settings > Account) that names Gemini; without it no personal data is sent. They are labelled and can be reported. Health data is never used for ads or to train AI.

EXTERNAL SERVICES
Supabase, Vercel, RevenueCat, Apple (APNs), Google Gemini (with consent), intervals.icu, Garmin, Polar and Hammerhead (optional watch data), Resend (e-mail), MET Norway (weather), IGN and OpenStreetMap-based maps, Cloudflare Turnstile (anti-bot). Full list: pacevo.fr/confidentialite. No HealthKit.

FIRST LAUNCH
A new account without a measured vVO2max first gets one session: a 6-minute test. On Home, the "First step" card: enter the distance run in 6 minutes (metres), or "I already know my vVO2max", then "Unlock my plan".

E-MAIL LINKS
Confirmation and password-reset links open in Safari; then come back to the app and log in.

REGIONS
Same app in every country offered. Five languages; race and route catalogue: France.

DEVICES TESTED
[To fill in after TestFlight: iPhone model and iOS version, iPad in compatibility mode.]
```

⚠️ Avant de coller :
- **textes rédigés par IA : ne rien envoyer pendant leur pause** (décidée le 01/01/2027, `fix/pause-textes-ia`).
  Les descriptions et ces notes les présentent et nomment Google Gemini. Quand Claude les rallumera, relire ensemble ces
  passages, l'accord IA, la politique de confidentialité et les étiquettes de confidentialité ;
- remplacer les crochets de « DEVICES TESTED » par les appareils et les versions d'iOS
  réellement essayés par TestFlight : **à compléter par Cyprien après les essais**, rien n'a
  encore tourné sur un iPhone ;
- remplir le compte B entre crochets dans App Store Connect seulement, **jamais ici** : le dépôt est
  public ;
- ne garder « Cloudflare Turnstile (anti-bot) » que si `TURNSTILE_SECRET_KEY` (et la clé du site)
  sont posées sur Vercel : sans elles le contrôle est en sommeil (`src/lib/auth/turnstile.ts`) ;
- « Health data is never used … to train AI » : vrai pour Pacevo, à confirmer pour Google tant
  que Gemini est sur l'offre gratuite (section 13, liste de Cyprien, point 2) ;
- mettre d'abord en ligne la branche du 22/12/2026 (écran verrouillé, article 12 des conditions,
  suppression du compte dès l'inscription) : les notes la décrivent. Les types de
  signalement « séance », « photo » et « avis » exigent la migration
  `supabase/migrations/059_signalements_seance_photo_avis.sql` (d'ici là, ils sont rangés sous le
  profil de l'auteur, `src/lib/moderation/signaler.ts`).

Relu contre le code le 18/12/2026 (libellés anglais des menus et des boutons : menu « More »,
« Delete my account », onglet « Account », « Danger zone », « Delete permanently », « See the
plans », « Restore purchases », « Report », « Block », carte « First step » et « Unlock my
plan » ; accord « AI-written texts » ; interrupteur « AI coach tips »). La notification « plan
prêt » ne part qu'à un abonné (`planComplet` dans `src/lib/ai/autoCoach.ts`), après une séance
nouvelle venue de la montre, et seulement si « Conseils du coach IA » est allumé : l'examinateur
ne la verra pas sur le compte de démonstration gratuit sans montre, d'où sa description sans
promesse dans les notes. Personne n'a encore vu l'appli tourner : refaire les chemins d'achat et
de suppression de compte sur un iPhone avant l'envoi, et corriger ici ce qui diffère.

## 10. Le compte de démonstration

Apple n'a ni montre ni historique. Sans compte déjà rempli, l'examinateur voit une appli vide et
la refuse (règle 2.1). Il faut **deux comptes** (22/12/2026) : un compte gratuit ne montre pas les
fonctions payantes, un compte Premium n'affiche pas l'écran d'achat.

- **Compte A, gratuit, essai terminé** : celui des champs de connexion. L'examinateur y essaie
  l'achat (en bac à sable, sans argent réel) et voit l'accès s'ouvrir.
- **Compte B, Premium** : donné dans les notes, pour voir chaque fonction payante déjà remplie
  (analyses, bilan de la semaine, pack du jour de course). Accès accordé à la main : sa page des
  formules ne propose alors que « Gérer mes abonnements », vide chez Apple. L'achat s'essaie sur A.

Les deux :
- adresse dédiée, accord santé enregistré, questionnaire terminé, VMA mesurée (sinon le plan ne
  propose que le test de 6 min) ;
- plusieurs semaines de séances, une course objectif et un plan en cours ;
- **accord « Textes rédigés par IA » accepté** (Paramètres › Compte) et interrupteur **« Conseils
  du coach IA » allumé** : sans lui aucune notification du coach ne part (section 12, ligne 4.5.4) ;
- identifiants valides pendant tout l'examen, sans expiration ni code à usage unique ;
- les données de personne d'autre.

**Compte A : créé le 22/12/2026** par `scripts/compte-demo.ts` (accord de Cyprien) : coureur inventé,
compte privé, 32 séances, course objectif, plan construit par le vrai coach. À relancer juste avant
l'envoi à Apple : les dates suivent le jour du lancement. Restent à faire sur A : choisir le mot de
passe (Cyprien, par un lien), attendre la fin de l'essai, accepter les textes rédigés par IA et
allumer les conseils du coach. **Compte B : pas fait.** Ceux de A se saisissent dans App Store Connect (« Sign-in required »), ceux de B dans
les notes, **jamais dans ce fichier public**. Les captures, elles, se prennent sur un autre compte, Premium et relié
à une montre (section 5).

## 11. Ce que seul le titulaire du compte peut faire

Dans l'ordre. Restent au titulaire seul : l'ouverture du compte, l'accord des apps payantes,
l'inscription au Small Business Program, la demande d'accès à l'API et l'approbation des
coordonnées bancaires. Le reste peut être fait par un utilisateur invité dans App Store Connect,
sous son contrôle : fiscalité et saisie de la banque (rôle Admin ou Finance), statut de
commerçant (Admin), abonnements et soumission (Admin ou App Manager). Les libellés ci-dessous
sont ceux de l'aide anglaise d'Apple ; l'interface française peut les traduire.

1. **Type de compte : particulier** (choix du 03/12/2026, section 1, point 1). Le rendez-vous
   avec l'équipe d'examen d'Apple est facultatif : seulement en cas de refus.
2. **Trancher le nom et la marque** (section 1).
3. **Ouvrir le compte Apple Developer** : identifiant Apple protégé par la double
   authentification, inscription comme particulier (99 USD par an), vérification d'identité.
   Pour ne pas la retarder : le nom légal exact (ni pseudonyme ni nom commercial), une adresse
   qui n'est pas une boîte postale, et une carte bancaire à son propre nom (sinon Apple demande
   une pièce d'identité avec photo). Sans confirmation 24 heures après le paiement, contacter
   Apple. Un particulier voit son nom légal affiché comme vendeur sur la fiche. Dans le compte
   développeur, lire et trancher l'annexe 14 (barème de l'Union européenne, section 6).
4. **App Store Connect → Business** (en haut de la page), onglet **Agreements** : ligne « Paid
   Apps », « View and Agree to Terms » (on ne revient pas sur cette acceptation). Sur le même
   onglet : Bank Accounts pour le compte bancaire professionnel, Tax Forms pour les formulaires
   fiscaux. Attendre que l'accord soit actif avant tout essai d'achat.
5. **Déclarer le statut de commerçant** (Union européenne) : Business → Compliance → Digital
   Services Act → « Complete Compliance Requirements », puis, dans la fiche de l'app, App
   Compliance → Digital Services Act. Une adresse (ou une boîte postale), un téléphone et un
   e-mail, publiés sur la fiche : prévoir des coordonnées que l'on accepte de rendre publiques.
   L'e-mail puis le téléphone se valident par un code ; Apple demande ensuite un document récent
   qui prouve le nom et l'adresse de l'activité (et un justificatif de plus pour une boîte postale
   ou une autre adresse), les coordonnées de paiement et une certification de conformité au droit
   de l'Union. Depuis le 17/02/2025, Apple retire de l'App Store de l'Union une appli dont le
   statut n'est pas vérifié.
6. **S'inscrire au Small Business Program**, juste après l'accord des apps payantes : 15 % de
   commission au lieu de 26 % dans l'Union européenne et de 30 % ailleurs (section 6).
7. **Créer deux identifiants** : `fr.pacevo.app.course`, l'écran verrouillé, sans capacité à cocher
   (l'envoi peut le créer seul, à vérifier), et `fr.pacevo.app`, en cochant la capacité **Push Notifications**
   (Certificates, Identifiers & Profiles → Identifiers), puis la fiche de l'app (nom, langue
   principale, SKU, type d'accès des utilisateurs). L'identifiant devient définitif au premier
   envoi d'une construction (section 2).
8. **Demander l'accès à l'API App Store Connect**, puis créer la clé. La demande d'abord :
   Users and Access → Integrations → « Request Access » (titulaire seul), examinée au cas par
   cas par Apple, délai inconnu. Ensuite : Team Keys → « Generate API Key », rôle Admin, et la
   ranger dans GitHub : secrets `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`, variable
   `APPLE_TEAM_ID` (voir `appli/README.md`). La clé ne se télécharge qu'une fois. Sans elle,
   pas d'envoi à TestFlight par GitHub.
9. **Créer le groupe et les deux abonnements** chez Apple (section 6), avec leur disponibilité
   par pays : ils partiront avec la version 1.0.
10. **Créer la clé d'achat intégré** (Users and Access → Integrations → In-App Purchase), puis
    **ouvrir le compte RevenueCat** : app iPhone, clé, produits, droits, webhook et réglage de
    restauration, dans l'ordre de la section 6.
    Puis **les notifications** : créer la clé (Certificates, Identifiers & Profiles → Keys →
    « Apple Push Notifications service (APNs) »), qui ne se télécharge qu'une fois ; poser sur
    Vercel `APNS_KEY_ID`, `APNS_TEAM_ID` et `APNS_KEY_P8` (le contenu du fichier .p8), puis
    redéployer. La table `push_natifs` (`supabase/migrations/050_push_natifs.sql`) a été créée
    par Cyprien le 03/12/2026. Jamais la clé dans ce dépôt public.
11. **Lancer l'envoi à TestFlight** depuis GitHub (le flux doit d'abord être fusionné dans main,
    voir `appli/README.md`), et contrôler au premier envoi que la construction porte la capacité
    In-App Purchase.
12. **Essayer l'appli sur son iPhone, et sur un iPad, par TestFlight**, avec la liste d'essais de
    `appli/README.md`, achat en bac à sable compris.
13. **Soumettre** (le rendez-vous avec Apple est facultatif, section 1) : textes,
    captures, confidentialité, âge, notes, compte de démonstration, contact pour l'examen (nom,
    e-mail, téléphone au format international). La version, le groupe et les deux abonnements
    vont dans la même soumission : chaque abonnement s'y ajoute par « Add for Review » depuis sa
    page, avant « Submit for Review ».

## 12. Risques d'examen connus

| Règle d'Apple | Risque | Où on en est |
|---|---|---|
| 4.2 (site web empaqueté) | **Le plus sérieux.** Une appli doit dépasser le site réemballé, et Apple ne publie aucun seuil | Branchés dans le code le 03/12/2026, en plus de l'achat intégré, de la feuille de partage et de l'écran hors ligne : les notifications par Apple (APNs) et l'enregistrement GPS qui continue écran verrouillé. L'appli compile et se lance dans le simulateur du contrôle GitHub (au vert depuis le 03/12/2026, dernier contrôle le 17/12/2026), mais rien n'est encore essayé sur un iPhone (essais 15 et 16 de `appli/README.md`), et même ainsi rien ne garantit l'acceptation |
| 5.1.1(ix) (domaine très réglementé, informations sensibles) | La règle veut qu'une appli d'un domaine très réglementé (la santé est citée) ou qui exige des informations sensibles soit soumise par l'entité juridique qui fournit le service, pas par un développeur individuel ; la page d'Apple sur l'examen en fait un motif de refus courant. Apple ne dit pas si un coach sportif qui demande des données de santé y entre | Compte de particulier : refus possible. La seule voie prévue par Apple est le compte d'organisation (personne morale, numéro D-U-N-S) ; un compte de particulier peut être converti plus tard, à la demande du fondateur de la société. Choix du 03/12/2026 : compte de particulier ; le rendez-vous avec Apple reste facultatif, en cas de refus (section 1) |
| 2.5.19 (fonctions cachées, dormantes ou non documentées ; règle du 16/10/2026) | Une fonction masquée à l'examinateur puis allumée depuis le site après l'examen | Ne rien masquer pendant l'examen pour l'activer ensuite. Décrire dans les notes d'examen ce que l'appli sert et, à chaque nouvelle version, les nouveautés notables (règle 2.3.1(a)) |
| 4.1(c) et 5.2.1 (nom ou marque d'un tiers) | L'autre « PACEVO » peut contester le nom | Marque non déposée. Voir section 1 |
| 2.1 (app complète) | Appli vide sans compte rempli, bouton qui échoue | Compte de démonstration à préparer (section 10). Le bouton du capteur cardio Bluetooth, qui ne peut pas marcher dans la fenêtre d'une appli, y est masqué (02/12/2026) |
| 3.1.1 et 3.1.2 (achats, abonnements) | Prix web visible, écran d'achat incomplet | L'appli n'ouvre jamais la vitrine du site. Sa page des formules affiche le prix du store (le plus gros chiffre de l'écran), la durée, le renouvellement automatique, la façon de résilier, « Restaurer mes achats » et les liens vers les conditions et la confidentialité ; son bouton ne promet aucun essai ; les réglages n'y affichent plus les prix du site (corrigé le 02/12/2026). L'en-tête et le pied de page du site y sont masqués (22/12/2026) ; reste à la voir sur un iPhone |
| 3.1.1 et 3.1.2(a) (essai offert par le serveur) | Incertain. Les sept jours d'essai sont accordés à la création du compte, sans achat ; la règle 3.1.2(a) prévoit qu'un essai d'abonnement se déclare dans App Store Connect | Rien n'est acheté pendant l'essai et rien n'est prélevé à sa fin : le dire tel quel si la question est posée |
| 3.1.2(b) (deux variantes du même service) | Payer deux fois : sur le site et dans l'appli | Gardé des deux côtés le 03/12/2026 : le site refuse un second abonnement, l'appli ne propose pas d'achat à un abonné du site, et un achat parti malgré tout est signalé à l'éditeur (section 6) |
| 2.3.10 (autre plateforme nommée dans l'appli) | Un mot « Android » ou « Google Play » dans l'appli iPhone | La note d'achat et la carte « Résilier mon abonnement » ne donnent que le chemin du store du téléphone, et les badges des boutiques sont masqués dans l'appli (02/12/2026). Le 03/12/2026 : l'aide de l'agenda ne nomme Android qu'à un téléphone Android, et la boutique dit « AMOLED » au lieu d'« Android » pour deux montres. Les conditions d'utilisation, ouvertes depuis l'appli, ne nomment plus de plateforme : « l'application mobile », « le store de ton téléphone » (03/12/2026, cinq langues, `src/app/legalI18n.ts`) |
| 5.1.1(v) (suppression de compte) | Suppression introuvable, contenus publiés restants, abonné encore prélevé après | Présente dans Paramètres › Compte, « Zone sensible » ; depuis le 17/12/2026 (en ligne, le menu Plus a une entrée « Supprimer mon compte » qui y mène en deux gestes. Elle efface aussi les publications, les photos et les messages (les copies déjà reçues restent chez leurs destinataires), et demande à RevenueCat d'effacer sa fiche client (même branche ; un refus ou une clé absente est journalisé pour finir à la main). Un abonné y lit que l'abonnement pris dans l'appli ne s'arrête pas avec le compte (02/12/2026), avec, depuis le 03/12/2026, un lien direct vers la gestion des abonnements de son store (https://apps.apple.com/account/subscriptions sur iPhone), que l'aide d'Apple recommande ; le même lien est sur la carte « Résilier mon abonnement » du profil |
| 1.2 (contenu des utilisateurs) | Apple exige quatre dispositifs : un filtre qui empêche la publication des contenus répréhensibles, le signalement avec une réponse rapide, le blocage des utilisateurs abusifs, des coordonnées publiées | Signalement et blocage existent, en production aussi (tables vérifiées le 02/12/2026) ; chaque signalement arrive par e-mail à l'éditeur ; le contact est dans les notes. En ligne depuis le 18/12/2026 : « Signaler » aussi sur les séances partagées, les photos de séance, les commentaires sous une séance et les avis publiés (types `seance`, `photo`, `avis` : migration 059 à exécuter, d'ici là rangés sous le profil de l'auteur) ; « Bloquer » dans la messagerie (envoi refusé par le serveur dans les deux sens) ; dans /admin/signalements, « Retirer le contenu » et « Suspendre l'auteur » (bannissement Supabase Auth). Depuis la migration 068 (02/01/2027, à exécuter), une photo de séance, de publication ou de profil n'est visible des autres qu'après validation de l'éditeur (/admin/photos) ; les images d'un message privé ne sont pas relues, elles se signalent. Le filtre des insultes couvre les publications, les commentaires, les avis, les noms de séance et, depuis le 03/12/2026, les messages privés, les clubs, les défis et le nom saisi à l'inscription (refus par le serveur), ainsi que le nom et la présentation du profil quand ils changent. Pour le profil, la page demande le verdict au serveur (`/api/moderation`) avant d'enregistrer, mais l'écriture part du navigateur : un client modifié pourrait sauter la question. Une fonction de la base le rendrait étanche (changement de schéma, à décider). Le filtre ne refuse plus « cône » et « cônes » ; certains noms de famille restent refusés à la création (exemples relevés : Porra, Fick, Corno), sans jamais bloquer un profil déjà enregistré |
| 2.5.2 et licence 3.3.1(B) (code téléchargé) | L'appli affiche le site en ligne : chaque mise en ligne la change sans repasser par Apple. C'est admis tant que l'objet de l'appli ne change pas | Ne jamais mettre en ligne ce qui ferait réapparaître dans l'appli le paiement web ou une fonction que l'examen n'a pas vue (voir aussi 2.5.19). Les gardes de l'appli (`estAppliNativeUA`) sont couvertes par les tests |
| 5.1.2(i) (données envoyées à une IA tierce) | Partager des données avec une IA tierce sans le dire ni demander la permission avant | Fait, en ligne depuis le 06/12/2026 : un accord « Textes rédigés par IA » séparé de l'accord santé et facultatif, qui nomme Google (Gemini), dit ce qui est envoyé et se retire en un geste (Paramètres › Compte) ; sans lui, aucune donnée personnelle ne part chez Gemini et le plan marche pareil |
| 5.2.2 (service d'un tiers) | Utiliser un service tiers que ses conditions n'autorisent pas | intervals.icu (données de montre), cartes et parcours sous licences ouvertes : garder par écrit la preuve que leurs conditions autorisent cet usage commercial, Apple peut la demander |
| 4.5.4 (notifications) | Notification exigée, information sensible dans son texte, promotion sans accord | Facultatives : la permission ne se demande qu'au bouton des réglages, jamais à l'ouverture. Trois alertes du coach, aux abonnés : « plan prêt », et en Premium « séance du jour changée » et « charge qui monte trop vite » (`src/lib/coach/alertesCoach.ts`), sans promotion, et seulement avec l'accord `notif_coach` (interrupteur « Conseils du coach IA » du profil, éteint par défaut, le même que pour l'e-mail) ; sous le bouton des réglages, l'appli dit de l'allumer tant qu'il est éteint. Le compte de démonstration doit l'avoir allumé, sinon l'examinateur ne recevra rien. Toute nouvelle notification doit garder ces trois conditions |
| 2.5.4 et 5.1.5 (arrière-plan, position) | Mode d'arrière-plan sans usage visible, autorisation « Toujours » mal justifiée | Seul mode déclaré : `location`, pour la sortie en cours uniquement ; la phrase de l'autorisation le dit dans les cinq langues, les notes d'examen aussi. Depuis le 17/12/2026 (en ligne), l'appli ne demande plus que « Pendant l'utilisation », jamais « Toujours » (module GPS corrigé par `appli/scripts/gps-pendant-utilisation.cjs`) : le suivi écran verrouillé d'une sortie lancée tourne avec cet accord, pilule bleue affichée |
| 2.4.1 (iPad) | Une appli iPhone s'installe aussi sur iPad, en mode compatibilité | Jamais essayée sur iPad : Apple demande de ne pas soumettre sans l'avoir fait (essai TestFlight, section 11) |
| 4.8 (connexion par un tiers) | Connexion Google sans équivalent | Sans objet : l'appli ne propose que l'e-mail et le mot de passe |
| 1.4.1 (santé) | Promesse médicale, ou pas de rappel de consulter un médecin | Aucune promesse : ni diagnostic, ni mesure par le téléphone. La description invite à consulter un professionnel de santé en cas de douleur ou de doute |
| 5.1.1(i) (politique de confidentialité) | Lien absent de la fiche ou de l'appli | Dans les deux : champ de la fiche (section 2), et dans l'appli (réglages, page des formules, inscription) |

## 13. Ce qui manque avant de pouvoir soumettre

- [x] Type de compte Apple tranché : particulier (choix du 03/12/2026, section 1, règle 5.1.1(ix)).
- [x] Rendez-vous « Meet with Apple » : facultatif, seulement en cas de refus sur la règle 5.1.1(ix) (décidé le 22/12/2026).
- [x] Première compilation réussie du projet iPhone : le contrôle du flux GitHub (compilation et lancement dans un simulateur d'iPhone) est au vert depuis le 03/12/2026, dernier passage le 17/12/2026 (branche `fix/nuit-17-12`, fusionnée dans `main`). Les changements de la branche `fix/appstore-18-12` (manifeste de confidentialité, signature de l'archive, « Pendant l'utilisation ») n'ont pas encore eu le leur : il partira avec leur pull request.
- [ ] Compte Apple Developer (actif), accords, banque ; statut de commerçant et son justificatif : en attente chez Apple au 01/01/2027.
- [ ] Nom de la fiche accepté par Apple. Aucune marque de montre dans la description (section 1).
- [x] Notifications natives et GPS écran verrouillé branchés dans le code (03/12/2026, section 12, première ligne).
- [ ] Capacité Push Notifications cochée, clé APNs posée sur Vercel (section 11, étapes 7 et 10). La table `push_natifs` existe (créée par Cyprien le 03/12/2026).
- [ ] Compte de démonstration avec « Conseils du coach IA » allumé dans son profil et l'accord « Textes rédigés par IA » accepté : sans l'interrupteur, aucune notification ne part (sections 10 et 12, ligne 4.5.4).
- [ ] Notifications et enregistrement écran verrouillé vus sur un iPhone (essais 15 et 16 de `appli/README.md`) ; sinon, retirer leur mention des descriptions.
- [x] Filtre des insultes étendu aux messages privés, aux clubs, aux défis, au nom saisi à l'inscription et aux profils (03/12/2026 ; pour le profil, verdict du serveur mais écriture depuis la page, section 12, règle 1.2).
- [x] Lien direct vers la gestion des abonnements d'Apple sur l'écran de suppression du compte (03/12/2026, règle 5.1.1(v)).
- [ ] Demande d'accès à l'API App Store Connect acceptée, clé posée dans GitHub (section 11, étape 8).
- [ ] Abonnements chez Apple (créés le 01/01/2027, France seulement, pas soumis), clé d'achat intégré et réglages de RevenueCat (webhook production et bac à sable, restauration), clés posées sur Vercel, achat ouvert dans l'appli (`OUVERTURE_VENTE_APPLI`, section 6).
- [x] RevenueCat et Apple nommés dans la politique de confidentialité, Apple parmi les destinataires (encaissement et notifications) sans être qualifié de sous-traitant ; achats de l'appli ajoutés aux données collectées (03/12/2026, section 6). En ligne (vérifié le 18/12/2026). La demande d'effacement à RevenueCat à la suppression du compte : en ligne depuis la branche `fix/appstore-18-12`, fusionnée.
- [x] Garde contre le double abonnement, site et appli (03/12/2026, section 6).
- [x] Mentions d'Android de l'agenda et de la boutique retirées sur iPhone (03/12/2026).
- [x] Mention « iOS ou Android » retirée des conditions d'utilisation (03/12/2026, règle 2.3.10).
- [x] Appli 64 bits déclarée (`arm64`) et numéro de construction neuf à chaque relance de l'envoi (03/12/2026).
- [ ] Au premier envoi : la construction porte la capacité In-App Purchase, et l'achat marche en bac à sable.
- [ ] La page des formules regardée dans l'appli (menus du site masqués, prix du store).
- [ ] Les deux comptes de démonstration, A et B (section 10).
- [ ] La course en direct sur l'écran verrouillé et dans la Dynamic Island vue sur un iPhone (essai 17) ; sinon, retirer sa mention des descriptions et des notes.
- [ ] Dans App Store Connect, « Prix et disponibilité » : décocher Mac et Apple Vision Pro (jamais essayés).
- [ ] Captures d'écran aux deux tailles (section 5).
- [ ] Essai complet par TestFlight sur un vrai iPhone et sur un iPad, connexion (contrôle anti-robot) comprise.
- [ ] Notes d'examen : les appareils essayés (à compléter par Cyprien après TestFlight).
- [x] Manifeste de confidentialité (`PrivacyInfo.xcprivacy`) et formulaire « Confidentialité de l'app » d'App Store Connect identiques (section 7, formulaire publié le 01/01/2027).
- [ ] Une construction neuve avec ce manifeste : la 13.1, sur TestFlight, porte encore l'ancien (sans identifiant d'appareil ni personnalisation). Ne pas soumettre la 13.1.
- [x] Textes en allemand, en espagnol et en portugais (03/12/2026 ; une relecture par quelqu'un dont c'est la langue reste conseillée).

### Ce que seul Cyprien peut faire (liste du 18/12/2026)

Rien de ceci ne peut être fait par une session ou une routine : un compte, une signature, une
clé secrète ou une écriture en production.

1. **Fait : compte actif.** **Compte Apple Developer de particulier** (99 USD par an, section 11, étapes 1 à 6), et,
   seulement en cas de refus, le rendez-vous **« Meet with Apple »**, sur la règle 5.1.1(ix)
   (section 1).
2. **Facturation de Gemini** (projet Google de `GEMINI_API_KEY`) : aujourd'hui sur le quota
   gratuit, compté par projet (`src/lib/ai/gemini.ts`) ; à décider avant la soumission, pour
   que les textes rédigés par IA ne tombent pas en panne pendant l'examen ou chez les abonnés.
   Non vérifié : les conditions de l'offre gratuite de l'API Gemini peuvent laisser Google
   réutiliser les contenus envoyés ; relire la source (avec @Trésorier) avant de coller « never
   used … to train AI » dans les notes d'examen.
3. **Ouverture de l'achat dans l'appli** (`src/lib/billing/vente.ts`) : SIREN publié, médiateur de la
   consommation nommé (convention à signer début janvier, avant le 14/01/2027), début d'activité
   le 01/01/2027 (`DEBUT_ACTIVITE`), et jour choisi par Cyprien dans `OUVERTURE_VENTE_APPLI`
   (l'appli seule ; `OUVERTURE_VENTE` ouvre aussi le site), non choisi au 01/01/2027. Sans elle, pas de bouton d'achat, donc pas de soumission.
4. **Les deux abonnements chez Apple** (créés le 01/01/2027, pas soumis), la clé d'achat intégré, le compte **RevenueCat**
   (section 6), puis `NEXT_PUBLIC_REVENUECAT_IOS` et `REVENUECAT_WEBHOOK_SECRET` sur Vercel.
5. **Notifications** : la clé APNs (`APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_KEY_P8` sur Vercel) et,
   avant de les activer, la **décision sur la garantie du transfert** à Apple (section 6,
   « Garantie du transfert des notifications : non établie »).
6. **Clés secrètes sur Vercel** : `REVENUECAT_SECRET_KEY` (effacement du client RevenueCat à la
   suppression du compte ; sans elle, chaque compte est à effacer à la main, et c'est journalisé)
   et `TURNSTILE_SECRET_KEY` avec la clé du site (contrôle anti-robot, en sommeil sans elles).
   Une variable ne s'applique qu'au déploiement suivant.
7. **Exécuter `supabase/migrations/059_signalements_seance_photo_avis.sql`** dans l'éditeur SQL
   de Supabase : sans elle, les signalements de séance, de photo et d'avis sont rangés sous le
   profil de l'auteur.
8. **Le compte de démonstration** (section 10) : s'il faut poser des séances d'exemple en base,
   c'est une écriture en production, faite seulement avec son accord.
9. **TestFlight sur son iPhone et sur un iPad**, essais 1 à 17 de `appli/README.md` (achat en bac
   à sable, suppression du compte, notifications et GPS écran verrouillé compris), puis remplir
   « DEVICES TESTED » des notes d'examen.
10. **Les captures** (section 5), sur un compte Premium distinct, relié à une montre, sans
    donnée réelle ni prix.
11. **Fait le 01/01/2027.** **Le nouveau questionnaire d'âge d'Apple** (2026 : « Shared Location », « Dating and
    Relationships »), à remplir **avant le 12/01/2027** (section 8).
12. **Fait le 01/01/2027.** **Les étiquettes de confidentialité** dans App Store Connect (section 7), identiques au
    manifeste de l'appli.
