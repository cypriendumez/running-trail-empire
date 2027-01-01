# Fiche Google Play de l'appli Pacevo (Android)

Commencée le 03/12/2026, sur le modèle de `fiche-app-store.md`. Dernière revue : 18/12/2026
(mentions « en ligne » vérifiées contre le commit servi par pacevo.fr, `716d8558`). Même coquille Capacitor
(`appli/`), même site servi (`server.url`), donc mêmes fonctions et mêmes données : ce qui
diffère, c'est le compte, le paiement (Google Play Billing), les notifications (Firebase Cloud
Messaging, pas encore codé) et les formulaires de la Play Console.

Les faits de Google cités ici viennent des pages d'aide de Google Play lues le 03/12/2026
(synthèse hors dépôt : `~/Desktop/Pacevo/preuves/google-play/regles-synthese.md`). Toute règle
se relit à la source le jour de la soumission : Google les change souvent.

## 1. À trancher par l'éditeur avant de créer le compte

1. **Type de compte développeur** (25 USD, une fois) :
   - *Personnel* : pièce d'identité et carte au nom légal. Pour un compte personnel créé
     aujourd'hui, Google exige un **test fermé de 12 testeurs inscrits pendant 14 jours
     consécutifs** avant de pouvoir publier en production.
   - *Organisation* : numéro D-U-N-S (gratuit, environ 30 jours), pas de test fermé obligatoire.
     Google réserve certaines catégories d'« applis de santé » aux organisations ; ses exemples
     visent le médical et la recherche, pas un coach sportif, mais le texte est ambigu. À
     trancher avec @Trésorier (le statut d'entreprise de l'éditeur compte aussi).
   - **Calendrier** (relecture de @Trésorier) : un D-U-N-S ne s'obtiendrait pas sans SIREN (à confirmer sur la page de Dun & Bradstreet
     avant de le demander), et le profil marchand
     demande le nom légal de l'entreprise. La vente ne s'ouvre que quand `src/lib/billing/vente.ts`
     le dit (SIREN publié, médiateur nommé, début d'activité `DEBUT_ACTIVITE` de
     `src/lib/brand/editeur.ts` atteint, jour choisi par Cyprien dans `OUVERTURE_VENTE`). Un compte personnel ouvert avant ce jour poserait la
     question de la déclaration de commerçant ; et le passage d'un compte personnel à un compte
     d'organisation n'est **pas vérifié** chez Google (la voie « particulier, puis conversion »
     d'Apple ne se transpose pas d'office). Poser la question au support de la Play Console
     avant de payer.
2. **Téléphone Android physique** : Google demande de vérifier le compte depuis un appareil
   Android réel (application Play Console).
3. **Profil de paiement (marchand)** : selon la synthèse, l'adresse complète de l'éditeur
   devient publique dès que le compte vend ; au 01/03/2027, téléphone et adresse s'ajoutent
   pour un compte personnel déclaré commerçant. Pas de boîte postale. Domiciliation : décision
   de l'éditeur. À relire à la source.
4. **Projet Firebase** (notifications) : à créer par l'éditeur, qui accepte lui-même les
   conditions de Firebase. Sans lui, aucune notification sur Android.

## 2. Identité de l'app

| Champ | Valeur |
|---|---|
| Nom du paquet | `fr.pacevo.app` (définitif : il ne se change jamais après le premier envoi) |
| Version minimale / cible | Android 7.0 (API 24) / API 36, comme Capacitor 8.5.3 |
| Format envoyé | AAB, signé par la clé d'importation ; Google signe l'APK final (Play App Signing) |
| Catégorie | Santé et remise en forme |
| Coordonnées | adresse de contact de `src/lib/brand/editeur.ts` ; site https://pacevo.fr |
| Politique de confidentialité | https://pacevo.fr/confidentialite |
| Suppression du compte (lien web exigé) | **`https://pacevo.fr/suppression-compte`** (créée le 03/12/2026, en ligne : répond 200 le 17/12/2026). Page publique, sans connexion, en 5 langues, liée au pied de page et au plan du site : elle nomme l'éditeur et l'appli, donne le chemin réel (Paramètres › Compte › « Zone sensible », taper le mot affiché dans le champ, SUPPRIMER en français et DELETE, LÖSCHEN ou ELIMINAR selon la langue, « Supprimer définitivement »), la voie par e-mail sans accès au compte (30 jours au plus), ce qui est supprimé et ce qui est gardé, dont les sauvegardes chiffrées (au plus 3 mois). Tenu depuis le 03/12/2026 (décision de l'éditeur, « garder 8 ») : 8 archives au plus et aucune de plus de 52 jours (`AGE_MAX_JOURS`, la plus récente exceptée), + 30 jours dans la corbeille d'iCloud ; la copie sur le disque Intenso garde les mêmes archives que le Mac (`~/Library/Scripts/sauvegarde-pacevo.sh`, `rsync --delete` limité aux archives). Suppose une sauvegarde chaque semaine et le disque branché au moins une fois par semaine. Figée par `tests/suppression-compte.test.ts`, `tests/legalite.test.ts` et `tests/sauvegarde-privee.test.ts` |

## 3. Textes

Les longueurs des deux tableaux sont recomptées par `tests/appli-native.test.ts` (section
« LE PROJET ANDROID »). Apostrophe droite partout, comme dans la fiche App Store.

#### Titre (≤ 30)

Les noms de la fiche App Store, repris tels quels.

| Langue | Texte | Caractères |
|---|---|---|
| fr | `Pacevo : coach running & trail` | 30 |
| en | `Pacevo: Running & Trail Coach` | 29 |
| de | `Pacevo: Lauf- & Trail-Coach` | 27 |
| es | `Pacevo: coach running y trail` | 29 |
| pt | `Pacevo: treinador de corrida` | 28 |

#### Description courte (≤ 80)

| Langue | Texte | Caractères |
|---|---|---|
| fr | `Ton plan d'entraînement course et trail sur 7 jours, qui s'adapte à ta semaine.` | 79 |
| en | `A 7-day running and trail plan that adapts to your week.` | 56 |
| de | `Ein 7-Tage-Plan für Laufen und Trail, der sich deiner Woche anpasst.` | 68 |
| es | `Un plan de running y trail de 7 días que se adapta a tu semana.` | 63 |
| pt | `Um plano de corrida e trail de 7 dias que se adapta à tua semana.` | 65 |

#### Description longue (≤ 4000)

Textes prêts à coller, tirés des descriptions App Store (`fiche-app-store.md`, sections 3 et 4), recomptés et contrôlés par `tests/appli-native.test.ts`. Écartés de la version App Store : les notifications (pas encore codées sur Android), « écran verrouillé » et « téléphone en poche » (non garantis tant que la coupure du GPS après 5 minutes n'est pas mesurée), la clause des 24 heures d'Apple. Langues de la Play Console : fr-FR (par défaut), en-GB et en-US (même texte), de-DE, es-ES, pt-PT (portugais européen).

##### fr

```
Pacevo est un coach de course à pied et de trail. Il te donne un plan de sept jours, le refait quand ta semaine change et t'explique chacun de ses choix.

GRATUIT, SANS LIMITE DE DURÉE
• Un plan de sept jours bâti sur ton objectif : ta prochaine course, un chrono ou une distance.
• Il tient compte de ce que tu déclares : tes disponibilités, ton test VMA, une douleur, ton ressenti après une séance.
• Ton historique, tes records, tes séries et tes trophées.
• La carte et des dizaines de milliers de parcours en France, pour la course, le trail et la randonnée.
• L'enregistrement de tes sorties au GPS.
• La lecture de tes séances dans Health Connect, si tu le choisis.

AVEC L'ABONNEMENT PREMIUM
• Le plan adaptatif : il lit tes séances réelles, ta fréquence cardiaque, ta charge et ton sommeil, et se recalcule après chaque sortie.
• Tes séances envoyées sur ta montre, avec leurs cibles d'allure. Montres reliées par intervals.icu : Garmin, Suunto, COROS.
• L'analyse complète de chaque course à pied (avec ton accord pour les textes rédigés par IA) : l'écart au plan, la foulée, la dérive cardiaque.
• Le bilan de la semaine, un avis sur ton plan appliqué en un geste et le pack du jour de course (chrono réaliste, tableau de marche, ravitaillement).

Sept jours d'essai des fonctions Premium à la création du compte, sans carte bancaire.

CE QUE PACEVO N'EST PAS
Pacevo n'est pas un dispositif médical et ne remplace pas un avis médical. En cas de douleur ou de doute, consulte un professionnel de santé. L'application est réservée aux personnes majeures. Pacevo ne diagnostique, ne traite, ne guérit ni ne prévient aucune maladie.

ABONNEMENTS
Premium se souscrit au mois ou à l'année. Paiement par ton compte Google Play, au prix affiché au moment de l'achat. L'abonnement se renouvelle automatiquement, sauf résiliation avant l'échéance : Play Store → ta photo → Paiements et abonnements → Abonnements.
Conditions d'utilisation : https://pacevo.fr/terms
Politique de confidentialité : https://pacevo.fr/confidentialite
```

##### en

```
Pacevo is a running and trail running coach. It gives you a seven-day plan, rebuilds it when your week changes and explains every choice it makes.

FREE, WITH NO TIME LIMIT
• A seven-day plan built on your goal: your next race, a target time or a distance.
• It takes into account what you tell it: your availability, your fitness test, any pain, how a session felt.
• Your history, your personal bests, your streaks and your trophies.
• The map and tens of thousands of routes in France, for running, trail running and hiking.
• GPS recording of your runs.
• Reading your workouts from Health Connect, if you choose.

WITH THE PREMIUM SUBSCRIPTION
• The adaptive plan: it reads your actual sessions, your heart rate, your training load and your sleep, and recalculates after every run.
• Your sessions sent to your watch, with their pace targets. Watches connected through intervals.icu: Garmin, Suunto, COROS.
• An analysis of every session: what was planned, what you did.
• The full analysis (heart rate variability, cardiac drift, running form), the weekly review, advice on your plan applied in one tap and the race-day pack (realistic finish time, pacing chart, fuelling).

A seven-day trial of the Premium features when you create your account, with no payment card.

WHAT PACEVO IS NOT
Pacevo is not a medical device and does not replace medical advice. If you feel pain or have any doubt, see a health professional. The app is for adults only. Pacevo does not diagnose, treat, cure or prevent any medical condition.

SUBSCRIPTIONS
Premium is available monthly or yearly. Payment through your Google Play account, at the price shown at the time of purchase. The subscription renews automatically unless you cancel before the renewal date: Play Store → your photo → Payments & subscriptions → Subscriptions.
Terms of use: https://pacevo.fr/terms
Privacy policy: https://pacevo.fr/confidentialite
```

##### de

```
Pacevo ist ein Coach für Laufen und Trailrunning. Er gibt dir einen Siebentageplan, baut ihn neu auf, wenn sich deine Woche ändert, und erklärt jede seiner Entscheidungen.

KOSTENLOS, OHNE ZEITLIMIT
• Ein Siebentageplan für dein Ziel: dein nächster Wettkampf, eine Zielzeit oder eine Distanz.
• Er berücksichtigt, was du angibst: deine verfügbare Zeit, deinen Leistungstest, Schmerzen, wie sich eine Einheit angefühlt hat.
• Dein Verlauf, deine Bestzeiten, deine Serien und deine Trophäen.
• Die Karte und Zehntausende Strecken in Frankreich, für Laufen, Trailrunning und Wandern.
• GPS-Aufzeichnung deiner Läufe.
• Das Lesen deiner Trainings aus Health Connect, wenn du möchtest.

MIT DEM PREMIUM-ABO
• Der adaptive Plan: Er liest deine tatsächlichen Einheiten, deine Herzfrequenz, deine Belastung und deinen Schlaf und berechnet sich nach jedem Lauf neu.
• Deine Einheiten auf deiner Uhr, mit ihren Tempovorgaben. Über intervals.icu verbundene Uhren: Garmin, Suunto, COROS.
• Die Analyse jeder Einheit: was geplant war und was du gemacht hast.
• Die vollständige Analyse (Herzfrequenzvariabilität, kardiale Drift, Laufstil), der Wochenrückblick, ein Rat zu deinem Plan, mit einem Fingertipp übernommen, und das Paket für den Wettkampftag (realistische Zielzeit, Zwischenzeitentabelle, Verpflegung).

Sieben Tage lang die Premium-Funktionen testen, ab der Erstellung des Kontos, ohne Kreditkarte.

WAS PACEVO NICHT IST
Pacevo ist kein Medizinprodukt und ersetzt keinen ärztlichen Rat. Bei Schmerzen oder Zweifeln wende dich an eine medizinische Fachkraft. Die App ist nur für Erwachsene. Pacevo dient nicht der Diagnose, Behandlung, Heilung oder Vorbeugung von Krankheiten.

ABOS
Premium gibt es monatlich oder jährlich. Zahlung über dein Google-Play-Konto, zum beim Kauf angezeigten Preis. Das Abo verlängert sich automatisch, sofern du nicht vor Ablauf kündigst: Play Store → dein Profilbild → Zahlungen und Abos → Abos.
Nutzungsbedingungen: https://pacevo.fr/terms
Datenschutzerklärung: https://pacevo.fr/confidentialite
```

##### es

```
Pacevo es un entrenador de running y trail. Te da un plan de siete días, lo rehace cuando cambia tu semana y te explica cada una de sus decisiones.

GRATIS, SIN LÍMITE DE TIEMPO
• Un plan de siete días construido sobre tu objetivo: tu próxima carrera, una marca o una distancia.
• Tiene en cuenta lo que le indicas: tu disponibilidad, tu test de forma, un dolor, cómo te sentiste en una sesión.
• Tu historial, tus récords, tus rachas y tus trofeos.
• El mapa y decenas de miles de rutas en Francia, para correr, hacer trail y senderismo.
• La grabación de tus salidas por GPS.
• La lectura de tus entrenamientos en Health Connect, si tú quieres.

CON LA SUSCRIPCIÓN PREMIUM
• El plan adaptativo: lee tus sesiones reales, tu frecuencia cardiaca, tu carga y tu sueño, y se recalcula después de cada salida.
• Tus sesiones enviadas a tu reloj, con sus objetivos de ritmo. Relojes conectados mediante intervals.icu: Garmin, Suunto, COROS.
• El análisis de cada sesión: lo que estaba previsto y lo que hiciste.
• El análisis completo (variabilidad de la frecuencia cardiaca, deriva cardiaca, técnica de carrera), el balance de la semana, un consejo sobre tu plan aplicado con un toque y el pack del día de carrera (marca realista, tabla de tiempos de paso, avituallamiento).

Siete días de prueba de las funciones Premium al crear tu cuenta, sin tarjeta de pago.

LO QUE PACEVO NO ES
Pacevo no es un producto sanitario y no sustituye el consejo médico. Si sientes dolor o tienes dudas, consulta a un profesional de la salud. La aplicación está reservada a mayores de edad. Pacevo no diagnostica, trata, cura ni previene ninguna enfermedad.

SUSCRIPCIONES
Premium se contrata por meses o por años. Pago con tu cuenta de Google Play, al precio mostrado en el momento de la compra. La suscripción se renueva automáticamente, salvo cancelación antes del vencimiento: Play Store → tu foto → Pagos y suscripciones → Suscripciones.
Condiciones de uso: https://pacevo.fr/terms
Política de privacidad: https://pacevo.fr/confidentialite
```

##### pt

```
A Pacevo é um treinador de corrida e de trail. Dá-te um plano de sete dias, refá-lo quando a tua semana muda e explica cada uma das suas escolhas.

GRÁTIS, SEM LIMITE DE TEMPO
• Um plano de sete dias construído sobre o teu objetivo: a tua próxima prova, um tempo ou uma distância.
• Tem em conta o que indicas: a tua disponibilidade, o teu teste de forma, uma dor, como te sentiste num treino.
• O teu histórico, os teus recordes, as tuas séries e os teus troféus.
• O mapa e dezenas de milhares de percursos em França, para corrida, trail e caminhada.
• O registo dos teus treinos por GPS.
• A leitura dos teus treinos no Health Connect, se quiseres.

COM A SUBSCRIÇÃO PREMIUM
• O plano adaptativo: lê os teus treinos reais, a tua frequência cardíaca, a tua carga e o teu sono, e recalcula-se depois de cada treino.
• Os teus treinos enviados para o teu relógio, com os seus objetivos de ritmo. Relógios ligados através do intervals.icu: Garmin, Suunto, COROS.
• A análise de cada treino: o que estava previsto e o que fizeste.
• A análise completa (variabilidade da frequência cardíaca, deriva cardíaca, técnica de corrida), o balanço da semana, um conselho sobre o teu plano aplicado com um toque e o pack do dia da prova (tempo realista, tabela de ritmos, abastecimento).

Sete dias de teste das funções Premium ao criar a tua conta, sem cartão de pagamento.

O QUE A PACEVO NÃO É
A Pacevo não é um dispositivo médico e não substitui o aconselhamento médico. Em caso de dor ou dúvida, consulta um profissional de saúde. A aplicação destina-se apenas a maiores de idade. A Pacevo não diagnostica, não trata, não cura nem previne nenhuma doença.

SUBSCRIÇÕES
O Premium subscreve-se ao mês ou ao ano. Pagamento pela tua conta Google Play, ao preço indicado no momento da compra. A subscrição renova-se automaticamente, salvo cancelamento antes do fim do período: Play Store → a tua foto → Pagamentos e subscrições → Subscrições.
Termos de utilização: https://pacevo.fr/terms
Política de privacidade: https://pacevo.fr/confidentialite
```

## 4. Graphismes

| Élément | Exigence de Google | État |
|---|---|---|
| Icône | PNG 512 × 512, 32 bits, sans transparence aux coins | à exporter de `public/icon-master-1024.png` |
| Image de présentation | JPEG ou PNG 24 bits, 1024 × 500 | à créer |
| Captures téléphone | 2 à 8 ; PNG ou JPEG 24 bits sans transparence ; côtés entre 320 et 3840 px ; rapport maximal entre les côtés : la synthèse dit 2,3, une relecture se souvient de 2 — **à relire à la source** avant de choisir l'émulateur (un Pixel récent en 20:9 fait environ 2,22) | à prendre dans l'émulateur, mêmes écrans que l'iPhone |
| Icônes de l'appli | adaptatives : fond = le dégradé de l'icône maître sans le logo (ajusté sur ses seuls pixels de fond), avant-plan = le logo seul dans un cercle de 60 dp (cercle sûr : 66 dp), la route estompée avant le bord comme ses autres extrémités, couche monochrome pour les icônes à thème ; icônes classiques et rondes ; icône de notification `ic_stat_pacevo` (silhouette simplifiée du P et de la route, filets fins retirés, bords adoucis, dessin tenu dans 20 dp au centre de 24) | faites le 03/12/2026 (`appli/android/app/src/main/res/`, script hors dépôt), corrigées après les remarques de relecture ; rendu réel à voir sur un Pixel et un Samsung |
| Écran de lancement | fond `#FAFAFA` (celui du site), icône aux coins arrondis au centre ; Android 12 et plus : même fond (`windowSplashScreenBackground`) avec l'icône de l'appli | fait le 03/12/2026 ; à voir sur Android 11 et sur Android 12 ou plus |

## 5. Abonnements (Google Play Billing, par RevenueCat)

- Règle de Google : tout contenu numérique vendu DANS l'appli passe par Google Play Billing ;
  aucun lien ni bouton vers le paiement Stripe du site dans l'appli Android. Google a des
  programmes de facturation alternative dans l'EEE ; leurs conditions n'ont pas été lues, et
  rien n'est prévu pour s'en servir.
- Le code gère déjà Android : `cleRevenueCat` lit `NEXT_PUBLIC_REVENUECAT_ANDROID`, les textes de
  gestion de l'abonnement renvoient à play.google.com (`src/lib/natif/achatI18n.ts`). **À
  vérifier sur un appareil** : que la page des formules n'affiche aucun lien vers Stripe sur
  Android (comme sur l'iPhone).
- **Avant de poser `NEXT_PUBLIC_REVENUECAT_ANDROID`** (relecture de @Trésorier, 03/12/2026) : la
  politique de confidentialité ne nomme aujourd'hui qu'Apple comme destinataire des achats faits
  dans l'appli (§ 2, 5 et 6, 5 langues). Google doit y être ajouté AVANT que l'achat sur Android
  s'ouvre. La page `/suppression-compte` ne nomme aucune boutique (« la boutique d'applications où
  tu l'as acheté »), elle n'a pas à changer.
- À créer dans la Play Console : un seul abonnement (Premium), avec une offre
  de base mensuelle et une annuelle. L'identifiant d'un produit est **définitif**. Prix : ceux de
  `src/lib/billing/prix.ts`, jamais d'autres.
- Affichage exigé : le prix de la période facturée en premier et le plus visible, la durée, le
  renouvellement automatique, un lien de résiliation dans l'appli.
- RevenueCat : un compte de service Google Cloud invité dans la Play Console (droits
  financiers et de gestion des commandes), et les notifications en temps réel (Pub/Sub) vers
  RevenueCat. Le webhook de RevenueCat vers Pacevo est déjà en place pour l'iPhone.
- Frais de Google sur les abonnements : 15 % (10 % de frais de service + 5 % de facturation),
  dès le premier euro ; le programme à taux réduit ne change rien aux abonnements. À relire à
  la source le jour de la soumission.

## 6. Sécurité des données (formulaire « Data safety »)

Le formulaire couvre TOUT ce que l'appli collecte, WebView comprise (donc tout le site), et ce
que collectent les services appelés depuis la page.

**Construit depuis le CODE (relectures de @Trésorier, 03/12/2026), puis comparé à la politique
de confidentialité et aux étiquettes Apple.** Une première version, tirée de la seule
politique, héritait de ses oublis. Les services tiers partent de la CSP (`connect-src`,
`img-src` de `next.config.ts`), pas de la mémoire. Les noms de cases suivent la synthèse ; **la
liste officielle des types de données de Google n'a pas encore été lue** : la relire (page
d'aide « Data safety ») et corriger le nom d'une case s'il diffère, avant de remplir.

**⚠️ À régler AVANT de remplir ce formulaire** (sinon une ligne serait fausse) :
1. **Politique de confidentialité : complétée le 03/12/2026, en ligne (vérifié le 18/12/2026, commit servi `716d8558`)** (5 langues,
   `src/app/legalI18n.ts`, contrôlée par `tests/legalite.test.ts`) : lieu d'entraînement (sortie
   importée de la montre), position arrondie, appariement des contacts, communauté, PPS et tests de
   lactate, recherches, journal d'erreurs (navigateur, appareil, détail technique), photo de profil,
   lettre d'information (même sans compte, gardée « désinscrite »), signalements de réponses de
   l'IA, pays tiré de l'adresse IP, tracé GPS importé des montres ; au §5 MET Norway, l'API Géo de
   l'État, tous les fonds de carte de la CSP, FOSSGIS, l'altitude de l'IGN, Overpass (par nos
   serveurs) et le service de notification du navigateur. Les images (Unsplash, Pexels) sont
   maintenant servies par Pacevo (`/img/…`) et les icônes de DuckDuckGo sont retirées (aucune
   condition d'utilisation publiée) : la page ne contacte plus ces services, ils ne sont plus cités.
   Au §6 : plus de « sans contrat » ni d'argument d'« adéquation » ; les fonds de carte chargés par
   le navigateur donnent l'adresse IP au réseau de diffusion d'une société américaine, nommé pour
   chacun (relevé des en-têtes du 03/12/2026 : Fastly pour OpenStreetMap, Cloudflare pour MapTiler,
   OpenFreeMap et l'IGN espagnol, CloudFront pour swisstopo) ; le fond USGS ne couvre que les
   États-Unis et n'est chargé que sur choix ; Apple : achats (clauses contractuelles types, selon sa
   politique) et acheminement des notifications. §7 : sauvegardes chiffrées gardées sur le matériel
   de l'éditeur, hors de tout service en ligne (sorties d'iCloud le 03/12/2026), au plus 3 mois après
   la suppression. §7 et §8 renvoient à la page de suppression du compte. §11 : le pseudonyme des
   visites dure tant que le compte existe et est effacé avec lui (plus de « sans identifiant
   permanent »). Compléments prêts, pas encore en ligne (branche `fix/appstore-18-12`) : parcours
   gardés dans ce navigateur (effacés à la suppression du compte), suivi en direct décrit
   exactement, demande d'effacement à RevenueCat (§7). Remplir le formulaire d'après la page
   publiée le jour où on le remplit.
2. ~~BigDataCloud~~ **réglé le 03/12/2026, en ligne (vérifié le 18/12/2026)** : la page l'appelait
   directement (position arrondie et adresse IP chez une société australienne) pour le nom de la
   ville. La ville vient maintenant de l'API Découpage administratif de l'État (DINUM), appelée
   par le serveur de Pacevo avec la position arrondie, sans adresse IP ni identifiant du coureur
   (`src/lib/geo/commune.ts`) ; hors de France, la puce montre la température seule.
3. ~~Page publique de suppression du compte~~ **créée le 03/12/2026, en ligne (vérifié le 18/12/2026)** (section 2).
4. **Formulaire organisateur** (`/courses/ajouter`, lié depuis le pied de page : nom, e-mail,
   téléphone d'un organisateur) : le masquer dans l'appli, ou le déclarer (ligne « numéro de
   téléphone »). Décision de l'éditeur.

Calcul qui décide la case de position : `arrondiPosition` (`src/lib/geo/arrondi.ts`) arrondit
au centième de degré, soit en France environ 1,11 km × 0,77 km ≈ 0,86 km². Le seuil de Google
pour une position « approximative » est de 3 km² (synthèse) : la position arrondie est donc
**précise** pour Google. Apple, lui, appelle « approximative » une position à moins de trois
décimales : la même donnée est « approximative » chez Apple. Les deux fiches sont justes, et
différentes.

| Type de données (Google) | Ce que Pacevo collecte, et où | Collecté | Éphémère | Partagé | Finalités | Facultatif |
|---|---|---|---|---|---|---|
| Position : précise | Tracé GPS d'une sortie enregistrée au téléphone, traces GPS importées des montres (`src/app/api/tracks/import/route.ts`), suivi en direct si le coureur le partage ; position arrondie (≈ 0,86 km²) envoyée pour la météo (`/api/meteo`, puis MET Norway, sans adresse IP ni identifiant) et pour trier les parcours (`/api/parcours?near=`)  ; la même, par le serveur, à l'API Géo de l'État pour le nom de la commune ; zone de carte affichée (centrée sur le GPS au zoom 15, `TrailBuilder`) demandée aux serveurs de fonds de carte | oui | non (le tracé est conservé) | non pour MET Norway et l'API Géo (raisonnement à confirmer, sous le tableau) ; pour les fonds de carte, voir sous le tableau | fonctionnalités | oui |
| Position : approximative | Pays déduit de l'adresse IP pour la mesure d'audience (`src/app/api/visite/route.ts`, en-tête `x-vercel-ip-country`), enregistré avec le pseudonyme du compte connecté | oui | non | non | statistiques | **non** (toujours collecté) |
| Infos personnelles : nom | Nom du compte | oui | non | non | fonctionnalités, gestion du compte | non |
| Infos personnelles : adresse e-mail | E-mail du compte, lettre d'information et e-mails du service | oui | non | non | fonctionnalités, gestion du compte, communications du développeur | non |
| Infos personnelles : identifiants utilisateur | Identifiant du compte, transmis aussi à RevenueCat pour rattacher les achats | oui | non | non | fonctionnalités, gestion du compte, statistiques, prévention des fraudes, sécurité et conformité | non |
| Infos personnelles : autres infos | Âge, sexe, taille ; chaussures, course visée, records déclarés ; PPS (date, numéro, licence) | oui | non | non | fonctionnalités | non |
| Contacts | (1) Contact d'urgence facultatif : nom et numéro d'un TIERS, gardés dans le compte ; (2) recherche d'amis : les adresses e-mail des contacts que le coureur choisit sont comparées aux comptes existants (`src/app/api/social/contacts/route.ts`), puis oubliées. Le (2) n'existe que si le sélecteur de contacts du navigateur marche dans la fenêtre de l'appli Android : à vérifier sur un téléphone, sinon seul le (1) reste. Apple n'a que le (1) : le sélecteur n'existe pas sur iPhone (le site le dit, `AjouterAmis.tsx`) | oui | (1) non, (2) oui | non | fonctionnalités | oui |
| Santé et remise en forme : infos de santé | FC de repos et max, FC moyenne et max d'une séance (dont celles lues dans Health Connect), VFC, sommeil, énergie, poids, douleurs, bilan du matin, consignes du kiné, questionnaire d'aptitude (antécédents), tests de lactate | oui | non | non | fonctionnalités | non (coaching) |
| Santé et remise en forme : infos de remise en forme | Séances (distance, durée, allure, dénivelé, cadence, puissance), dont celles lues dans Health Connect si le coureur le relie, VMA, zones | oui | non | non | fonctionnalités | non |
| Messages : autres messages dans l'appli | Messages aux amis et au coach | oui | non | non | fonctionnalités | oui |
| Photos et vidéos : photos | Photo de profil, images jointes, photos des publications | oui | non | non | fonctionnalités | oui |
| Fichiers et documents | PDF joints aux messages | oui | non | non | fonctionnalités | oui |
| Infos financières : historique d'achats | Formule achetée, achats traités par RevenueCat | oui | non | non | fonctionnalités, statistiques | **non** : RevenueCat le collecte dès qu'on achète, sans réglage pour le couper (sa page « Data safety ») |
| Activité dans l'appli : interactions | Pages consultées, langue, type d'appareil, page de provenance ; pour un compte connecté, un pseudonyme stable tiré de l'identifiant (`src/lib/visites/empreinte.ts`) ; empreinte du jour (adresse IP hachée, jamais conservée) | oui | non | non | statistiques, prévention des fraudes, sécurité et conformité | non |
| Activité dans l'appli : historique des recherches dans l'appli (nom de case à vérifier) | Texte tapé dans la recherche de parcours et de courses, envoyé au serveur (`/api/parcours?q=`), non conservé par Pacevo mais présent dans les journaux de l'hébergeur | oui | oui | non | fonctionnalités | oui |
| Activité dans l'appli : autres contenus générés par l'utilisateur | Publications, commentaires, avis publiés, clubs et défis, questions posées à l'assistant d'aide, signalements (dont le texte d'une réponse de l'IA signalée, son motif et les précisions : table `signalements_ia`, migration 052) | oui | non | non | fonctionnalités, sécurité et conformité | oui |
| Infos et performances de l'appli : diagnostics | Journal d'erreurs du serveur (`error_logs`), rapports d'erreur du navigateur (`/api/log-error`) et de la CSP, rattachés au compte quand l'erreur le concerne | oui | non | non | fonctionnalités, prévention des fraudes, sécurité et conformité | non |
| Appareil ou autres identifiants | Jeton de notification de l'appareil (`push_natifs`) | **non tant que FCM n'est pas codé** ; oui ensuite | non | non | fonctionnalités | oui |

La finalité « prévention des fraudes, sécurité et conformité » vient du §3 de la politique
(« Sécurité, prévention de la fraude ») ; elle n'est cochée que là où le code s'en sert
(empreinte du jour, `src/lib/auth/limiteur.ts`, journaux d'erreurs).

**Services tiers appelés depuis la page** (CSP de `next.config.ts`) : chacun reçoit au moins
l'adresse IP du téléphone, et ce qui suit.
- Fonds de carte (OpenFreeMap, OpenStreetMap, OpenTopoMap, MapTiler, IGN
  `data.geopf.fr`, et les fonds étrangers de la CSP) : la zone affichée, donc la région où se
  trouve le coureur quand la carte suit son GPS. Que Google compte cela comme un « partage » de
  la position n'est **pas sourcé** : à lire dans l'aide de Google avant de répondre.
- FOSSGIS (`routing.openstreetmap.de`) : les points d'un itinéraire tracé sur la carte.
- MET Norway et l'API Géo de l'État (`geo.api.gouv.fr`) : appelés par le SERVEUR de Pacevo,
  avec la position arrondie, sans adresse IP ni identifiant du coureur ; le raisonnement
  « donnée anonyme, donc pas un partage » est **à confirmer** dans l'aide de Google.
- RevenueCat (identifiant, adresse IP, achats) : sous-traitant.
- Cloudflare Turnstile (contrôle anti-robot de l'inscription) : ce qu'il collecte est **à lire**
  sur sa page « Data safety », comme pour RevenueCat.

Autres points :
- « Données issues de services connectés » (intervals.icu) : ce sont les séances et la santé
  ci-dessus ; leur source ne crée pas de type de données en plus.
- **« Partagé » : ce qui est sourcé, ce qui ne l'est pas.** La synthèse des règles de Google
  dit que les sous-traitants qui traitent pour le compte de Pacevo (Supabase, Vercel, Google
  pour Gemini, RevenueCat, Resend) ne comptent pas comme un partage. Deux points ne sont **pas
  vérifiés** à la source : que Google Gemini compte comme sous-traitant tant que le projet est en
  offre gratuite (ses conditions d'utilisation des données diffèrent de l'offre payante : les
  relire), et que les envois déclenchés par l'utilisateur lui-même (suivi en direct par lien,
  lien d'agenda, intervals.icu) échappent au « partage ». Les relire dans l'aide de Google avant
  de répondre « non ».
- Données chiffrées en transit : oui (HTTPS). Suppression sur demande : oui (Paramètres ›
  Compte › « Zone sensible », ou l'adresse de contact), avec la page publique du point 3
  (`https://pacevo.fr/suppression-compte`).

## 7. Déclarations de la Play Console

| Déclaration | Réponse prévue |
|---|---|
| Publicité | **Non** : aucune régie, aucune bannière, aucun SDK publicitaire. Le comparateur de prix (offres et liens d'affiliation vers des marchands) est éteint depuis le 14/12/2026 (`COMPARATEUR_ACTIF = false`, `src/lib/shop/comparateurActif.ts`, en ligne) : aucun lien d'affiliation affiché. Réponse à revoir si on le rallume |
| Accès à l'appli | Compte de démonstration (le même que pour Apple, section 10 de `fiche-app-store.md`), identifiants saisis dans la Play Console seulement, jamais dans le dépôt |
| Classification du contenu (IARC) | Questionnaire : contenus générés par les utilisateurs (messagerie entre amis, avis), **position partagée** avec d'autres personnes (suivi en direct par lien, facultatif), **achats numériques** (abonnements), pas de violence ni de jeu d'argent |
| Public cible | 18 ans et plus (l'appli est réservée aux majeurs), et activer le réglage « Restrict Minor Access » de la Play Console |
| Applis de santé | Activité et remise en forme (fréquence cardiaque, VFC), et aussi, selon la synthèse, « Nutrition and Weight Management » pour le mode poids et « Sleep Management » pour le sommeil. Les cases « Medical » ou « Physical Therapy » se décident d'après les fonctions réelles (douleurs déclarées, consignes recopiées du kiné), pas d'après le type de compte qu'on veut garder : **décision de l'éditeur avec @Trésorier**. L'avertissement « n'est pas un dispositif médical » est dans la description |
| Health Connect | Lecture seule, cinq permissions, toutes lues par `HealthConnect.kt` (le flux GitHub refuse une sixième). Usage déclaré : « Fitness, wellness and coaching ». `READ_EXERCISE` : les séances faites, pour comparer au plan et le refaire. `READ_DISTANCE` : le volume de la semaine. `READ_HEART_RATE` : FC moyenne et maximale de la séance, pour la charge. `READ_ELEVATION_GAINED` : le dénivelé, pour le trail. `READ_HEALTH_DATA_HISTORY` : les 90 jours avant la liaison, pour que le premier plan parte du vrai volume. Aucune écriture, aucune lecture en arrière-plan, aucune publicité ; Gemini seulement après l'accord séparé. **À faire préciser par Google avant l'envoi** : sa règle interdit les applis qui synchronisent « between incompatible devices or platforms » (aide Play, réponse 12991134) ; Pacevo affiche les séances lues sur son site aussi. La politique de confidentialité ouverte par Health Connect est `https://pacevo.fr/confidentialite`, la même que celle de la fiche. Avant de publier : migration 069 exécutée |
| Identifiant publicitaire | Non : la permission `AD_ID` est retirée du manifeste (`tools:node="remove"`), et le flux refuse un manifeste fusionné qui la contiendrait |
| Contenus générés par IA | L'assistant d'aide et les analyses de séance rédigent du texte avec Gemini, seulement après l'accord séparé et facultatif « Textes rédigés par IA » (en ligne depuis le 06/12/2026, `src/lib/auth/consentement.ts`) : la règle de Google sur les applis d'IA générative demande un moyen de signaler une réponse choquante sans quitter l'appli (synthèse de la règle, à relire à la source avant la soumission). **Fait le 03/12/2026, en ligne (vérifié le 18/12/2026)** : un lien « Signaler cette réponse » sous chaque texte rédigé par l'IA (cours, analyse de séance, avis du coach, bilan de la semaine, assistant d'aide, séance du jour), motif + précisions, sans quitter l'appli ; l'éditeur reçoit un e-mail (sans le texte) et lit la file dans /admin/signalements. Figé par `tests/signalement-ia.test.ts`. La migration 052 (table `signalements_ia`) a été exécutée par Cyprien le 04/12/2026 |
| Service de premier plan | Type « location » pour l'enregistrement d'une sortie écran éteint ; Google demande une **vidéo** qui montre la fonction et la notification permanente |
| Localisation précise | Nouvelle déclaration (« suivi en temps réel ») exigée à partir du 27/01/2027 |
| Localisation en arrière-plan | **Non demandée** : le service de premier plan suffit ; le flux GitHub refuse un manifeste qui contiendrait `ACCESS_BACKGROUND_LOCATION` |
| Contenus générés par les utilisateurs | Signalement et blocage existent sur le site (`src/lib/moderation/`) : à montrer dans les notes à l'examinateur |
| Actualités, finance, gouvernement | Non |

## 8. Ce qui est fait, ce qui reste (code)

Fait le 03/12/2026 (`appli/android/`, `.github/workflows/appli-android.yml`) :
- projet Android généré par `npx cap add android` (Capacitor 8.5.3, 4 modules), sans les tests
  d'exemple ;
- icônes, icône de notification et écran de lancement Pacevo ;
- manifeste : `launchMode="singleTop"` (consigne de RevenueCat : `singleTask` annule un achat
  quand on revient dans l'appli pendant la validation), `allowBackup="false"` (la sauvegarde
  emporterait les cookies de session), GPS non requis (sinon l'appli serait cachée aux
  appareils sans GPS), icône et couleur des notifications ;
- service GPS du module refermé aux autres applis (`exported="false"`) ;
- numéro de version passé par le flux (numéro d'exécution × 10 + tentative : une relance en
  change) ; clés, comptes de service et `google-services.json` exclus de git partout sous
  `appli/` ;
- flux GitHub (revu après @Architect) : contrôle sans secret à chaque pull request (empreinte du
  wrapper Gradle, compilation, manifeste fusionné, alignement 16 Ko), en `pipefail` ; l'AAB
  construit SANS secret est signé ensuite par `jarsigner` seul, dans une tâche qui n'exécute ni
  le dépôt ni npm ni Gradle, puis déposé en artefact pour le premier envoi manuel. Cette tâche
  tourne dans l'environnement GitHub `google-play` (limité à main, accord de l'éditeur) ; une
  dérive de `cap sync` fait échouer le contrôle ;
- adresse de l'appli SANS barre finale sur Android (troisième relecture de @Architect) : la
  barre de `capacitor.config.ts` protège l'iPhone, mais Capacitor Android la met dans les
  règles d'origine du pont, qui n'acceptent aucun chemin (doc d'AndroidX
  `addWebMessageListener`) ; refusée, Capacitor retomberait EN SILENCE sur l'ancien pont, ouvert
  aux iframes. Le crochet `appli/scripts/adresse-android.cjs` (`capacitor:copy:after`) la retire
  dans la copie Android, et le flux vérifie le format de TOUTES les règles d'origine (adresse et
  `allowNavigation`). L'autre cause du même repli, une WebView sans `WEB_MESSAGE_LISTENER`
  (Android 7 jamais mis à jour), est fermée par `MainActivity` : le pont n'est pas créé, un
  message (5 langues) demande de mettre à jour « Android System WebView ». **À prouver sur le
  premier téléphone** : dans l'appli, `typeof window.androidBridge.addEventListener` doit
  valoir `"function"` (l'ancien pont n'a que `postMessage`) ;
- `cap sync` avale l'échec d'une copie (il le journalise seulement) : une synchro locale peut
  échouer sans le dire ; le contrôle de l'adresse dans le flux est là pour ça.

Reste, dans cet ordre :
1. **Notifications Android (FCM)** : `src/lib/push/fcm.ts` (API HTTP v1, jeton OAuth2 d'un
   compte de service, portée `firebase.messaging` ; jeton inconnu = supprimé, 429/5xx =
   passager), l'envoi selon la plateforme, la route `/api/push/natif`, `natif.ts` (Android en plus
   d'iOS), un canal de notification. Il faudra un **SQL 051** (la table `push_natifs` n'accepte
   aujourd'hui que `'ios'`), exécuté par l'éditeur, et **nommer Google dans la politique** dans
   le même changement (destinataire des notifications et des achats Android). D'ici là, rien
   n'appelle `register()` sur Android (`pushNatifDisponible()` est réservé à l'iPhone, figé par
   `tests/push-natif.test.ts`) : l'appeler sans Firebase ferait planter l'appli.
2. **Écran d'explication avant la demande de localisation** (exigé par Google : dire pourquoi,
   avant la fenêtre du système) ; demander la position précise et approximative ensemble.
   **Fait le 03/12/2026 pour la météo du tableau de bord** (en ligne, vérifié le 18/12/2026) : sans autorisation déjà
   donnée, une puce « Météo près de toi » ouvre une explication (pourquoi, arrondi à 1 km, qui la
   reçoit, rien d'enregistré), et la fenêtre du système ne s'ouvre qu'après « Autoriser » ; un
   refus n'est plus redemandé. **Reste à décider** : l'écran Enregistrer demande la position dès
   son ouverture (la carte se centre sur le coureur, l'usage est évident) ; à faire relire sur un
   téléphone Android avant la soumission, avec la phrase d'explication du manifeste.
3. **`android.useLegacyBridge` : NON** (avis de @Architect, 03/12/2026, lu dans le code de
   Capacitor 8). Le module GPS le recommande (positions coupées après 5 minutes écran éteint),
   mais l'ancien pont s'expose à TOUTES les iframes de la page (Turnstile, cartes…), sans
   contrôle d'origine : une iframe pourrait rattacher les achats à un autre compte. Un test
   l'interdit. D'abord mesurer la coupure sur un vrai téléphone (30 minutes écran éteint, piste
   de test interne) : le défaut signalé date de Capacitor 3. S'il est confirmé, garder les
   positions côté natif plutôt que d'ouvrir le pont.
   Autre choix laissé à l'éditeur : `allowBackup="false"` coupe la sauvegarde dans le nuage, mais
   depuis Android 12 le transfert d'un téléphone à l'autre copie encore les données de l'appli
   (cookies de session compris), sauf à ajouter des règles `dataExtractionRules`.
4. Essais sur un vrai téléphone Android (liste dans `appli/README.md`) : pont moderne
   (`typeof window.androidBridge.addEventListener === "function"`), connexion, achat en mode
   test, enregistrement GPS de 30 minutes écran éteint, notifications, abonnement à l'agenda
   (`webcal://`, qu'Android confie à une autre appli : sans appli capable de le lire, le bouton
   ne fait rien), texte de la notification permanente du GPS (aujourd'hui en français seulement,
   `src/lib/native/geo.ts`), écran de lancement d'Android 7 à 11 (`splash.png` en fond peut
   s'étirer sur un écran 20:9 ; si l'icône paraît écrasée, passer à un `layer-list` avec un
   `<bitmap android:gravity="center">`), sélecteur de contacts (section 6).
5. Envoi automatique vers la piste de test interne, une fois le premier AAB téléversé à la main.

## 9. Ce que seul l'éditeur peut faire

1. Créer le compte Google Play Console (section 1), payer les 25 USD, vérifier son identité.
2. Créer le projet Firebase et accepter ses conditions. `google-services.json` ne va jamais dans
   le dépôt, mais Gradle en a besoin AU MOMENT DE COMPILER, donc dans la tâche de contrôle (celle
   des pull requests) : il ne peut pas être un secret réservé à la signature. Méthode à choisir
   avec @Architect avant de coder FCM, par exemple une variable GitHub non secrète, injectée
   seulement lors d'un lancement à la main, avec une clé d'API Firebase restreinte au paquet
   `fr.pacevo.app`.
3. Créer la clé d'importation sur son Mac, HORS du dépôt (chemin absolu : `keytool` écrit dans
   le dossier courant) : `keytool -genkeypair -v -keystore ~/Desktop/Pacevo/admin/upload.jks
   -keyalg RSA -keysize 2048 -validity 10000 -alias upload`, puis la sauvegarder (disque de
   sauvegarde). **D'abord** créer l'environnement GitHub `google-play` avec ses règles
   (Settings → Environments : « Deployment branches » limité à main, « Required reviewers » =
   l'éditeur) : un flux qui cite un environnement absent le crée SANS aucune protection. Puis
   y poser les quatre secrets (pour la clé : `base64 -i ~/Desktop/Pacevo/admin/upload.jks |
   pbcopy`, sans fichier intermédiaire), JAMAIS dans Settings → Secrets → Actions au niveau du
   dépôt (tout flux d'une autre branche les lirait).
4. Lancer le flux « Appli Android » avec « signer », téléverser l'AAB dans la Play Console
   (piste de test interne), remplir les sections 6 et 7, recruter les 12 testeurs si le compte
   est personnel.
5. Créer les abonnements, le compte de service de RevenueCat, poser
   `NEXT_PUBLIC_REVENUECAT_ANDROID` sur Vercel (effet au déploiement suivant). **Avant** de poser
   cette variable, nommer Google dans la politique de confidentialité comme destinataire des
   achats Android (le §2 dit aujourd'hui « le détail de l'achat reste chez RevenueCat et chez
   Apple », ce qui serait faux sur Android), avec la relecture de @Trésorier ; le test
   `tests/legalite.test.ts` qui interdit pour l'instant de nommer la boutique de l'autre
   plateforme sera alors à adapter, pas à supprimer. Aussi avant d'ouvrir la vente Android :
   - **CGV** : leur §5 parle du paiement Stripe et leur §6 promet le bouton « Renoncer » et un
     remboursement sur le moyen de paiement utilisé, ce qui n'est codé que pour Stripe
     (`src/lib/billing/retractation.ts`). Les corriger pour un achat Google Play, et écrire la
     procédure de remboursement par la Play Console (@Percepteur) ;
   - **Gemini** : décider de l'offre payante avant de déclarer Google comme sous-traitant
     (section 6) ;
   - la vente ouverte selon `src/lib/billing/vente.ts` (section 1).

## 10. Risques d'examen connus

- **Fonctionnalité minimale / « site emballé »** : Google refuse une appli qui n'est qu'un site.
  Mettre en avant ce qui est natif ET essayé sur Android : achats intégrés, enregistrement GPS
  (écran éteint seulement après la décision `useLegacyBridge` et l'essai), et une page
  d'erreur locale si le réseau manque. Les notifications seulement quand FCM sera codé et
  essayé.
- **Connexion Google dans une WebView** : Google la bloque. Elle est déjà masquée dans l'appli
  (`BoutonsOAuth`, test « connexion par Google ou Apple : masquée dans l'appli ») : le vérifier
  sur un téléphone Android.
- **Statut d'organisation** pour une appli de santé (section 1).
- **Localisation** : la vidéo du service de premier plan et l'écran d'explication sont
  vérifiés à l'examen.
- **Nom proche d'un produit existant** (règle « Impersonation ») : une appli « PACEVO »
  norvégienne existe sur l'App Store (section 1.2 de `fiche-app-store.md`). Chercher « Pacevo »
  sur Google Play avant de créer la fiche.
- **Marques citées** (Garmin, Suunto, COROS) : Google accepte de citer une compatibilité, pas
  de laisser croire à un partenariat. Repli prêt si l'examen le reproche : « Séances envoyées sur
  ta montre par intervals.icu » (sans marque).
- **Capitales dans la description** (« GRATUIT, SANS LIMITE DE DURÉE ») : Google déconseille les
  capitales ; l'interdiction explicite vise le titre, l'icône et le nom du développeur. Risque
  faible ; repasser en casse normale si l'examen le relève.
