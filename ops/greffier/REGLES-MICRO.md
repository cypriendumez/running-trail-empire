# Règles fiscales et administratives de la micro-entreprise (pôle H)

Source unique des agents `@Trésorier`, `@Themis`, `@Greffier`, `@TaxWizard`, `@Métronome` et `@LegalWatch`.
**Vérifié le 22/12/2026** sur les pages citées. Dépôt PUBLIC : uniquement des règles générales, jamais un montant
encaissé, un numéro de dossier ni une situation familiale (ils vivent dans `~/Desktop/Pacevo/admin/`).

Une ligne vérifiée depuis plus de 90 jours, ou avant un 1er janvier déjà passé, se relit à la source AVANT de
servir. Les barèmes ci-dessous sont ceux publiés en 2026 : **ceux de 2027 restent à relire en janvier 2027**.

## Calendrier

Immatriculation au RNE le 10/12/2026, début d'activité le **01/01/2027** (`DEBUT_ACTIVITE`, `src/lib/brand/editeur.ts`).
Tout texte qui parle encore d'un dépôt en mars 2027 ou d'un début au 1er avril 2027 est PÉRIMÉ.

| Au plus tard | Quoi | Source |
|---|---|---|
| dès maintenant | Pouvoir RECEVOIR des factures électroniques : choisir une plateforme agréée (obligation en vigueur depuis le 01/09/2026, franchise de TVA comprise) | impots.gouv.fr, « Je découvre la facturation électronique » |
| avant tout achat de services à l'étranger ou toute vente de services à un professionnel de l'UE | Demander le numéro de TVA intracommunautaire au SIE (la demande ne fait pas perdre la franchise ; le DONNER à un fournisseur de l'UE pour un achat de BIENS, si : avis du SIE d'abord) | F23570 |
| **08/02/2027** par prudence (viser début janvier) | Demande d'ACRE à l'Urssaf : 60 jours après la date d'ouverture inscrite sur le justificatif de création. Ce serait le 02/03/2027 si ce papier porte le 01/01/2027 | F11677 |
| 30/03/2027 par prudence (avant le 30/04 si l'on compte depuis le début d'activité) | Option pour le versement libératoire, SEULEMENT si le calcul le justifie et si le revenu fiscal de référence de l'avant-dernière année est sous le plafond | F23267 |
| 31/07/2027 | Première déclaration trimestrielle de chiffre d'affaires (janvier à juin), même à zéro. Vaut pour l'option trimestrielle, à contrôler dans l'espace Urssaf ; en mensuel : 30/04/2027 | F23257 |
| 01/09/2027 | ÉMETTRE des factures électroniques et transmettre les données de vente (e-reporting) | F23266 |
| 31/10/2027, puis 31/01, 30/04, 31/07, 31/10 | Déclarations trimestrielles suivantes | F23257 |
| 31/12/2027 | Déclaration initiale de CFE 1447-C-SD. **À CONFIRMER par le SIE** : l'immatriculation de décembre 2026 impose-t-elle un dépôt dès le 31/12/2026 ? | aucune source officielle trouvée le 22/12/2026 pour une création |

Fiches : `https://entreprendre.service-public.gouv.fr/vosdroits/<numéro>`.

## Barèmes publiés en 2026

| Sujet | Services commerciaux (BIC) | Libéral non réglementé (BNC) | Source |
|---|---|---|---|
| Cotisations sociales | 21,2 % | 25,6 % | F36232 |
| Avec l'ACRE (réduction de **25 %**, plus 50 %) | 15,9 % | 19,2 % (calculé : 25,6 × 0,75) | F11677 |
| Abattement pour l'impôt | 50 % | 34 % | F23267 |
| Versement libératoire | 1,7 % | 2,2 % | F23267 |
| Plafond micro (services) | 83 600 € | 83 600 € | F23267 |
| Franchise de TVA (seuil / seuil majoré) | 37 500 € / 41 250 € | 37 500 € / 41 250 € | F21746 |

L'ACRE n'est pas automatique : elle est réservée à certaines situations (dont les 18 à 25 ans) et refusée si elle a déjà été
obtenue dans les 3 ans. Elle court jusqu'à la fin du 3e trimestre civil suivant le début : le 31/12/2027 si l'Urssaf
retient le 01/01/2027, le 30/09/2027 si elle retient l'immatriculation. Le taux dépend de la nature
sous laquelle l'Urssaf range chaque recette. Tant que ce classement n'est pas confirmé par écrit, on provisionne au
taux le plus élevé des deux.

## Pièges

1. **Franchise de TVA ne veut pas dire zéro TVA.** Un service acheté à un fournisseur établi hors de France (hébergement,
   base de données, IA, envoi de mails, publicité) est imposable en France et c'est le CLIENT qui doit la TVA, sans
   seuil et sans pouvoir la récupérer (BOI-TVA-DECLA-10-10-20 § 140 ; F21746 ; impots.gouv.fr, « Prestations entre
   assujettis »). Le numéro de TVA est obligatoire pour ce client (BOI-TVA-DECLA-20-10-20 § 40).
   TVA facturée par un établissement français : rien de plus. Fournisseur non établi en France : lui donner le numéro de
   TVA, demander une facture hors taxe et déclarer la TVA. Formulaire, échéance et sort des factures déjà reçues :
   **À CONFIRMER par écrit** par le SIE.
2. **Commissions reçues d'un professionnel de l'UE** : déclaration européenne de services au plus tard le 10e jour ouvrable
   du mois suivant, formulaire papier admis en franchise ; 750 € d'amende en cas d'oubli, 1 500 € après mise en demeure
   (F39275, douane.gouv.fr). Rien à déposer pour les services ACHETÉS.
3. **Chiffre d'affaires déclaré = encaissé, brut**, sans déduire les frais. Pour les ventes passées par un store, la base
   (prix payé par le client ou somme versée par le store) est **À CONFIRMER par écrit** par l'Urssaf et le SIE.
4. Livre des recettes ET registre des achats, tenus dans l'ordre et sans modification, gardés 10 ans avec les pièces (F23266).
5. Oubli d'une déclaration de chiffre d'affaires : 60,10 € chacune (F23257).
6. Un numéro officiel se recopie depuis le document source et se contrôle (clé de Luhn pour un SIREN).
7. Facture électronique : sans plateforme de réception, 500 € trois mois après une mise en demeure, puis 1 000 € par trimestre
   (FAQ impots.gouv.fr, relevé de `@Themis` le 22/12/2026).

## Payer moins, légalement

Classé par certitude. Un levier se CHIFFRE avec les vraies données avant d'être conseillé ; aucun montage dont le but
principal est d'éluder l'impôt, aucune recette tue ou décalée artificiellement.

1. Envoyer l'ACRE dans le délai, si l'on y a droit : perdue en cas d'oubli.
2. Faire confirmer la nature de l'activité (BIC ou BNC) : elle change le taux de cotisation et l'abattement. On ne
   CHOISIT pas la case la moins chère, on demande la bonne par écrit.
3. Ne pas prendre le versement libératoire par défaut : il fait payer un impôt même à celui qui n'est pas imposable.
4. Impôt sur le revenu : comparer chaque printemps les options de déclaration ouvertes (détail hors dépôt).
5. Comparer chaque année les dépenses réelles à l'abattement : en micro, AUCUNE dépense ne se déduit. Le régime réel ne
   s'étudie que si les dépenses dépassent durablement l'abattement, cotisations et comptable compris.
6. Couper les abonnements inutilisés : en micro, un euro économisé vaut plus qu'un euro déductible.
7. CFE : rien l'année de création ; ensuite exonération si le chiffre d'affaires annualisé ne dépasse pas 5 000 € (F23547).

Au-delà (société, régime réel, litige, situation familiale complexe) : un expert-comptable ou un avocat tranche.
