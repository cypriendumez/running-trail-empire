"use client";

import type { SansChrono } from "@/lib/health/testVmaAEviter";
import { tousLesModeles, suggererModeles, toutesLesMarques, compact } from "@/lib/gear/modelesChaussures";
import { compteARebours } from "@/lib/i18n/compteARebours";
import { useState, useRef, useEffect , useId, useMemo } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import { AidePhotos } from "@/components/moderation/StatutPhoto";
import { PHOTOS_CONTROLE_I18N } from "@/lib/moderation/photosControleI18n";
import type { ChoixSansObjectif } from "@/lib/coach/joursBloques";
import { remettreFichier } from "@/lib/natif/telecharger";
import { usePlateformeNative } from "@/lib/natif/useAppli";
import { ACHAT_NATIF, GESTION_ABONNEMENTS } from "@/lib/natif/achatI18n";
import { compteur } from "@/lib/profile/statsProfil";
import { verifierTexte } from "@/lib/social/verifierTexte";
import { REFUS_GROSSIERETE, VERIF_IMPOSSIBLE } from "@/lib/social/moderationI18n";
import { languageOptions } from "@/i18n/config";
import { causeSansValeur } from "@/lib/journal/causeSansValeur";
import { useT } from "@/lib/i18n/LanguageProvider";
import { CarteEtatEntrainement } from "./CarteEtatEntrainement";
import { AideRepliee } from "./AideRepliee";
import { ANNEE_T } from "@/lib/annee/anneeI18n";
import { anneeDuBilan } from "@/lib/annee/anneeDuBilan";
import type { SeanceCharge } from "@/lib/dashboard/charge";
import { nomDistance } from "@/lib/dashboard/records";
import { LX } from "@/components/gamification/leaguesI18n";
import { trouver, cotesPourGarage, type ModeleLeger } from "@/lib/shop/indexLeger";
import { vo2maxEstimate, vo2maxLabel, racePredictions, predictRaceSec, JOURS_TEST_VMA, type VmaSource } from "@/lib/running/fitness";
import { REMESURE_T, type ModeRemesure } from "@/lib/coach/remesureVma";
import { TestVmaALaDemande } from "@/components/profile/TestVmaALaDemande";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { HEALTH_CONDITIONS, INJURY_ZONES, healthLabel } from "@/data/healthCatalog";
import { TERRAINS, terrainLabel } from "@/data/terrainCatalog";
import type { Lang } from "@/lib/i18n/translations";
import { NotePauseIA } from "@/components/auth/NotePauseIA";
import { antecedentsQuiRelancent, pathologieMaladieConnue } from "@/lib/health/aptitude";
import { APTITUDE_UI } from "@/lib/health/aptitudeI18n";
import { fonctionsVisibles } from "@/lib/shop/fonctionsFormule";
import { PRIX_AFFICHES, euros, moisOfferts } from "@/lib/billing/prix";
import { EDITEUR } from "@/lib/brand/editeur";
import { accesDe } from "@/lib/billing/access";
import { LANDING } from "@/components/landing/landingI18n";
import { PLAFOND_JOUR } from "@/lib/billing/aiQuota";
import { PLANS_I18N } from "@/app/dashboard/plans/plansI18n";
import { messageAbo, type EtatAbonnement } from "@/lib/billing/etatAbonnement";
import { fenetreRetractation } from "@/lib/billing/retractation";
import {
  User, Activity, Footprints, CreditCard, Target, Bell,
  Flame, Trophy, Plus, Trash2,
  Shield, ChevronRight, Heart, Clock, BarChart2,
  CheckCircle, Check, X, Save, AlertCircle, Camera, Loader2, Download,
} from "lucide-react";
import { formatDateCivile } from "@/lib/time/fuseau";
import { kmSaisis, longueSaisie, nombreSaisi } from "@/lib/onboarding/reprise";
import { ageEntier, estMajeur } from "@/lib/legal/age";
import { ZONES_FC, bornesZone } from "@/lib/coach/zonesFc";
import { NoteReperesSensation } from "@/components/sante/NoteReperesSensation";
import { TestLactateCard } from "@/components/profile/TestLactateCard";
import { erreurServeur, messageApi } from "@/lib/i18n/erreurServeur";

// ── i18n local (5 langues) — la page Profil naît traduite. ──────────────────────
type Tr = (k: string, p?: Record<string, string | number>) => string;
function fill(s: string, p?: Record<string, string | number>) {
  return p ? s.replace(/\{(\w+)\}/g, (m, k) => (k in p ? String(p[k]) : m)) : s;
}
const P: Record<string, Record<string, string>> = {
  fr: {
    "tab.profile": "Profil", "tab.goals": "Objectifs", "tab.performance": "Performance", "tab.shoes": "Chaussures", "tab.subscription": "Abonnement",
    "common.save": "Enregistrer", "common.saving": "Sauvegarde…", "common.cancel": "Annuler", "common.add": "Ajouter",
    "hero.myProfile": "Mon profil", "hero.score": "Score {n}/100", "hero.streak": "{n} jour de suite", "hero.streakP": "{n} jours de suite",
    "stat.kmYear": "Km courus cette année", "stat.kmMonth": "Km courus ce mois", "stat.sessions": "Séances de course ce mois", "stat.longest": "Plus longue course",
    "split.title": "Répartition par discipline", "split.year": "cette année", "split.road": "Course route", "split.trail": "Trail", "split.bike": "Vélo", "split.hike": "Randonnée / marche",
    "split.note": "Les compteurs ci-dessus ne comptent que la course à pied — c'est aussi ce que le coach utilise pour dimensionner tes séances. Le vélo et la randonnée comptent dans ta fatigue, pas dans ton volume de course.",
    "pi.title": "Informations personnelles",
    "photo.title": "Photo de profil", "photo.hint": "JPG, PNG, WebP · max 5 Mo", "photo.uploading": "Upload…", "photo.change": "Changer la photo",
    "f.kmDep": "Km par semaine à ton inscription", "f.longDep": "Plus longue sortie du mois avant ton inscription (km)", "f.kmDepHint": "Il sert à lancer tes premières semaines. Tes vraies séances le remplacent peu à peu.",
    "f.vol": "Volume visé par semaine (km)", "f.volHint": "Le plan augmente peu à peu jusqu'à ce volume. Il part de ce que tu cours aujourd'hui, avec des semaines plus légères.", "f.fcMax": "FC Max (bpm)", "f.fcRepos": "FC Repos (bpm)", "f.fcHint": "Si tu les connais. Sinon, le coach prend la plus haute FC enregistrée par ta montre et sa FC de repos.", "t.bornes": "« {champ} » : entre {min} et {max}, ou laisse vide.",
    "f.name": "Nom complet", "f.age": "Âge", "t.ageMin": "Pacevo est réservé aux personnes majeures : l'âge doit être de 18 ans ou plus.", "f.height": "Taille (cm)", "f.weight": "Poids (kg)", "f.genre": "Genre (facultatif)", "f.genreM": "Homme", "f.genreF": "Femme", "f.genreA": "Autre", "f.genreVide": "Non renseigné", "f.lang": "Langue", "f.bio": "Bio courte", "f.bioPh": "Coureur trail passionné, objectif UTMB 2027…", "f.warmup": "⏱️ Échauffement habituel", "f.cooldown": "Retour au calme habituel", "f.wcHint": "Cale l'échauffement et le retour au calme (fréquence cardiaque douce, Z1) des séances envoyées à ta montre. Le corps de séance garde ses allures précises.", "f.longMode": "Sorties longues", "f.longRun": "En course", "f.longBike": "En vélo", "f.longHint": "À vélo, la sortie longue se fait sans l'impact de la course. Elle compte dans tes séances de la semaine.",
    "f.exp": "Ancienneté en course à pied", "f.exp0": "< 1 an", "f.exp1": "1 an", "f.exp2": "2 ans", "f.exp4": "3-5 ans", "f.exp8": "6-10 ans", "f.exp12": "10 ans +", "f.expHint": "Ton cœur progresse en semaines, tes tendons en années. Ton plan s'en sert pour plafonner la charge et limiter le risque de blessure du coureur qui va trop vite.", "f.terr": "Terrain habituel", "f.terrHint": "Sur sable ou en montagne, l'allure au km ne veut plus rien dire : le coach bascule sur la fréquence cardiaque et la durée.", "f.elev": "Rapport au dénivelé", "f.elevEvite": "Je l'évite", "f.elevModere": "Modéré", "f.elevAime": "J'aime ça", "f.elevSpec": "Mon terrain", "f.elevHint": "Détermine la place des côtes et du D+ dans tes semaines.",
    "f.q30": "Peux-tu courir 30 minutes sans t'arrêter ?", "f.q30Oui": "Oui", "f.q30Non": "Pas encore", "f.q30Hint": "« Pas encore » : ton plan suit le programme marche-course, sans test VMA, jusqu'à 30 minutes de course d'affilée.",
    "f.sansObj": "Quand tu n'as pas d'objectif", "f.sansObjCoach": "Le coach décide", "f.sansObjFootings": "Footings seulement", "f.sansObjVitesse": "Un peu de vitesse", "f.sansObjHint": "Compte seulement sans course à préparer. Un peu de vitesse : une séance rapide par semaine au plus. Avec un objectif, le coach reprend la préparation. « Footings seulement » : pas de nouveau test VMA non plus ; seul le tout premier, s'il n'est pas fait, reste demandé.",
    "f.dpw": "Séances de course par semaine", "f.dpwHint": "Un plan qu'on ne peut pas suivre ne sert à rien : le coach ne dépassera jamais ce nombre.", "f.days": "Jours disponibles", "f.daysHint": "Décoche les jours où courir est impossible.", "f.dayShort": "D,L,M,M,J,V,S",
    "h.title": "Santé & antécédents", "h.sub": "Privé. Certaines réponses changent ton plan : moins d'intensité, une progression plus lente, un renforcement sans saut, ou aucune course en attendant l'accord d'un médecin. Les autres ne le changent pas.", "h.cond": "Ton état de santé", "h.inj": "Zones de blessure récurrentes", "h.notes": "Autre chose à signaler ?", "h.notesPh": "Ancienne opération, semelles…", "h.notesAide": "Cette note ne modifie pas ton plan. Si un médecin t'a dit d'éviter ou de limiter l'effort, indique-le dans Santé, au questionnaire d'aptitude. Un traitement pour le cœur ou la tension se coche aussi dans Santé.", "h.disc": "Pacevo ne remplace pas un avis médical. En cas de doute, consulte un professionnel de santé.",
    "h.none": "Rien à signaler, je suis en bonne santé",
    "f.terrMulti": "plusieurs choix possibles",
    "notif.title": "Notifications", "notif.workout": "Rappels de séance", "notif.goal": "Objectifs atteints", "notif.league": "Classement ligue", "notif.coach": "Conseils du coach IA", "notif.save": "Sauvegarder les préférences", "notif.news": "Résumé du lundi matin", "notif.newsHint": "L'actualité running et trail de la semaine, une fois par semaine, et un message à l'ouverture des abonnements.", "notif.newsOff": "Tu ne reçois plus le résumé hebdomadaire.",
    "double.title": "Deux séances par jour", "double.checking": "Vérification de ton volume et de ta forme…", "double.checkFail": "Impossible de vérifier maintenant — le réglage est bien enregistré, le coach appliquera ses propres critères.", "double.ok": "C'est bon : le coach pourra scinder une sortie facile en deux dès que ce sera utile.", "double.blocked": "Enregistré, mais le coach ne doublera pas encore :", "double.kept": "Ton réglage est conservé : dès que ce point sera levé, le plan se scindera tout seul.", "double.noThreshold": "Le double SEUIL (méthode norvégienne) reste hors de portée pour l'instant :", "double.hint": "Le coach pourra scinder une sortie facile en deux (matin + soir) quand ton volume le justifie. Même volume, mieux absorbé — il te dira ce qui manque tant qu'il ne le fait pas.", "privacy.lien": "Contrôles de confidentialité", "privacy.lienHint": "Compte public ou privé, qui voit tes activités, comptes bloqués.", "privacy.private": "Compte privé", "privacy.privateHint": "Chaque nouvel abonné t'envoie une demande ; sans ton accord, il ne voit que ton nom et ta photo. Seuls tes amis (vous vous suivez tous les deux) peuvent commenter.", "privacy.publicHint": "N'importe qui peut commenter les publications que tu rends visibles.",
    "double.seuilTitle": "Méthode norvégienne : double seuil", "double.seuilHint": "Deux journées par semaine avec deux séances au seuil (matin et soir), toutes deux sous le seuil. Réservé aux gros volumes : le coach vérifie ton volume et ton ancienneté.", "double.seuilOk": "Le coach posera deux journées de double seuil par semaine, dès que ta fraîcheur le permet (ni affûtage ni récupération).",
    "guard.title": "Le coach allège quand tu es fatigué", "guard.desc": "Ce n'est pas une option à activer. Dès que ta VFC baisse, que tu signales une douleur, que ton ressenti monte ou que ta charge grimpe trop vite, le coach retire de l'intensité de la semaine — pour tout le monde, à chaque replanification.", "guard.voir": "Voir pourquoi dans le calendrier →",
    "gdpr.title": "Données & confidentialité", "gdpr.desc": "Conformément au RGPD, tu peux récupérer toutes tes données à tout moment.", "gdpr.export": "Exporter mes données (JSON)", "gdpr.exporting": "Export…", "gdpr.privacy": "Politique de confidentialité", "gdpr.delPre": "Pour supprimer ton compte et toutes tes données toi-même, va dans ", "gdpr.delLien": "Paramètres › Compte", "gdpr.delPost": " (effacement immédiat).",
    "goals.title": "Mes objectifs", "goals.summary": "{a} en cours · {b} atteints", "goals.new": "Nouvel objectif", "goals.type": "Type", "goals.name": "Nom", "goals.namePhRace": "Marathon de Paris 2027", "goals.namePhOther": "Objectif hebdo", "goals.targetVal": "Valeur cible ({unit})", "goals.targetValPh": "42.2", "goals.targetDate": "Date cible", "goals.create": "Créer l'objectif", "goals.emptyTitle": "Aucun objectif défini", "goals.emptyDesc": "Fixe-toi une course cible, un volume hebdo…", "goals.achieved": "Atteint ✓", "goals.past": "Passé", "goals.context": "Contexte actuel", "goals.ctxMonth": "km ce mois", "goals.ctxYear": "km cette année", "goals.ctxStreak": "jours de suite",
    "gt.race": "Course cible", "gt.weekly": "Km hebdo", "gt.monthly": "Km mensuel", "gt.pace": "Allure cible", "gt.weight": "Poids cible",
    "perf.title": "Données de performance", "perf.vma": "VMA", "perf.maxHr": "FC Max", "perf.restHr": "FC Repos", "perf.lt": "Seuil lactique",
    "perf.vmaWarn": "VMA estimée depuis tes meilleures séances (pas de test enregistré). Fais un test VMA pour des allures et prédictions exactes.",
    "perf.vmaWarnSansTest": "VMA estimée depuis tes séances, faute de mesure enregistrée.",
    "perf.testPerime.age": "Ton test VMA du {d} a plus de {n} jours : il ne règle plus tes allures.",
    "perf.testPerime.arret": "Ton test VMA du {d} date d'avant ta dernière coupure : il ne règle plus tes allures.",
    "perf.testPerime.blessure": "Ton test VMA du {d} date d'avant ta dernière douleur déclarée : il ne règle plus tes allures.",
    "perf.testPerime.sans-date": "Ton test VMA n'a pas de date : il ne règle plus tes allures.",
    "perf.refaisTest": "Refais un test VMA pour les recaler.",
    "perf.testApresDouleur": "Un nouveau test te sera proposé quand la douleur sera passée.",
    "perf.aRemesurer": "VMA à remesurer : depuis ta reprise, aucune séance n'a encore mesuré ta forme.",
    "perf.emptyDescSansTest": "Aucune séance ne permet encore d'estimer ta VMA.",
    "perf.predDescTestSansTest": "Estimées depuis ta VMA enregistrée.",
    "perf.predDescSessSansTest": "Estimées depuis ta VMA (tes séances récentes).",
    "perf.predDescCurveSansTest": "Estimées depuis tes MEILLEURS EFFORTS mesurés (courbe d'allure). Sans effort maximal récent, elles peuvent sous-estimer ton niveau.",
    "perf.vo2est": "VO2max estimé", "perf.vo2from": "D'après {sources}", "perf.emptyTitle": "Aucune donnée de performance", "perf.emptyDesc": "Fais le test VMA (à l'inscription ou dans Paramètres) pour tout calibrer",
    "perf.predTitle": "Prédictions de chrono", "perf.vo2trend": "Tendance VO2max", "perf.predGraph": "Tendance des allures prédites", "perf.predDescTest": "Estimées depuis ta VMA (test). Un test VMA récent = des prédictions plus justes.", "perf.predDescSess": "Estimées depuis ta VMA (tes séances récentes). Un test VMA récent = des prédictions plus justes.", "perf.predDescGarmin": "Calées sur ta VO2max Garmin (mesurée par ta montre) — bien plus fiable qu'une estimation.", "perf.predDescCurve": "Estimées depuis tes MEILLEURS EFFORTS mesurés (courbe d'allure). Sans effort maximal récent, elles sous-estiment : un test VMA les recalerait.",
    "perf.zonesInconnues": "Zones cardiaques indisponibles : ta FC max n'est pas encore connue. Relie une montre avec capteur cardiaque (Sync Montre) : sa FC max, ou ton pic sur une séance soutenue, la donnera.", "perf.zonesPanne": "Zones cardiaques momentanément indisponibles : ta FC max n'a pas pu être lue. Réessaie dans un instant.", "perf.zonesTitle": "Zones de fréquence cardiaque", "perf.maxHrLabel": "FC max : {n} bpm", "perf.pacesTitle": "Allures de référence",
    "perf.loadTitle": "Forme & charge", "perf.fitness": "Condition", "perf.fatigue": "Fatigue", "perf.form": "Forme", "perf.loadHint": "Condition = forme de fond · Fatigue = charge récente · Forme = fraîcheur (positif = frais).", "perf.thresholdPace": "Allure seuil",
    "zone.z1": "Récupération", "zone.z1d": "Récupération active, ultra-endurance", "zone.z2": "Aérobie", "zone.z2d": "Base aérobie, sorties longues", "zone.z3": "Tempo", "zone.z3d": "Allure marathon, tempo", "zone.z4": "Seuil", "zone.z4d": "Seuil lactique, intervalles", "zone.z5": "VO2max", "zone.z5d": "Effort maximal, VMA",
    "pace.z2": "Z2 (endurance)", "pace.tempo": "Tempo (Z3-Z4)", "pace.seuil": "Seuil (Z4)", "pace.vma": "VMA (Z5)",
    "shoes.title": "Mon Garage", "shoes.unknown": "Kilométrage inconnu", "shoes.kmSet": "Indique les km parcourus", "shoes.kmPh": "km", "shoes.dropLabel": "de drop", "shoes.stackLabel": "de semelle", "shoes.fromCatalogue": "Cotes reprises de la fiche Pacevo : {cotes}.", "shoes.count": "{n} paire active", "shoes.countP": "{n} paires actives", "shoes.new": "Nouvelle paire", "shoes.brand": "Marque", "shoes.brandPh": "Nike, Hoka, Salomon…", "shoes.model": "Modèle", "shoes.modelPh": "Vaporfly 3, Speedgoat…", "shoes.life": "Durée de vie (km)", "shoes.buyDate": "Date d'achat", "shoes.addGarage": "Ajouter au garage", "shoes.suggestHint": "Commence à taper la marque puis le modèle — on te suggère les modèles populaires.", "shoes.emptyTitle": "Aucune chaussure dans le garage", "shoes.emptyDesc": "Ajoute tes paires pour suivre leur kilométrage", "shoes.replace": "À remplacer", "shoes.watch": "Surveiller", "shoes.good": "Bon état", "shoes.km": "{cur} km parcourus · {rem} km restants",
    "sub.title": "Abonnement actuel", "sub.plan": "Plan {tier}", "sub.active": "✓ Actif", "sub.free": "Gratuit", "sub.essaiBadge": "Essai", "sub.inclus": "Ce que comprend ta formule", "sub.comparer": "Comparer les formules",
    "sub.renouvelle": "Prochain prélèvement le {d}", "sub.annule": "Résilié — ton accès reste ouvert jusqu'au {d}", "sub.essaiApple": "Essai gratuit jusqu'au {d} : pour ne pas être prélevé, résilie au moins 24 heures avant.", "sub.renouvelleApple": "Renouvellement le {d} (Apple peut prélever jusqu'à 24 heures avant).", "sub.essaiStore": "Essai gratuit jusqu'au {d}", "sub.renouvelleStore": "Renouvellement le {d}", "sub.essai": "Essai gratuit jusqu'au {d}, aucun prélèvement d'ici là", "sub.echec": "Ton dernier paiement a échoué. Mets ta carte à jour pour ne pas perdre l'accès.", "sub.manage": "Gérer mon abonnement", "sub.manageDesc": "Passer au tarif annuel ou mensuel, mettre à jour ta carte, récupérer tes factures ou résilier.", "sub.manageCta": "Ouvrir mon espace de facturation", "sub.manageOpening": "Ouverture…", "sub.manageErr": "Impossible d'ouvrir l'espace de facturation. Réessaie dans un instant.", "sub.cancelNote": "Si tu résilies, ton accès reste ouvert jusqu'à la fin de la période déjà payée — aucun prélèvement ensuite.", "sub.secure": "Paiement et facturation gérés par Stripe. Pacevo ne voit jamais ton numéro de carte.", "sub.goPro": "Passer à Premium", "sub.unlock": "Débloque le module IA", "sub.perMonth": "/mois", "sub.yearly": "{an}/an · {mois} mois offerts", "sub.trial": "Voir les formules : il te reste {n} jours d'essai", "sub.voir": "Voir les formules", "sub.venteFermee": "Les abonnements payants ne sont pas encore ouverts. Ton compte gratuit reste disponible.",
    "resil.raccourci": "Résilier", "resil.apple": "Abonnement pris sur iPhone : ouvrir mes abonnements Apple", "resil.google": "Abonnement pris sur Android : ouvrir mes abonnements Google Play", "resil.title": "Résilier mon abonnement", "resil.desc": "Tu peux mettre fin à ton abonnement à tout moment, sans frais et sans te justifier.", "resil.cta": "Résilier mon abonnement", "resil.recapTitle": "Récapitulatif avant résiliation", "resil.recapContrat": "Contrat : abonnement {f}.", "resil.recapFin": "Ton accès reste ouvert jusqu'au {d}. Aucun prélèvement après cette date.", "resil.recapFinInconnue": "Ton accès reste ouvert jusqu'à la fin de la période déjà payée. Aucun prélèvement ensuite.", "resil.recapEffets": "Ensuite, ton compte passe au palier gratuit : rien n'est effacé, tes activités continuent d'être synchronisées.", "resil.recapEmail": "Une confirmation te sera envoyée par e-mail à {email}.", "resil.confirm": "Confirmer la résiliation", "resil.sending": "Envoi…", "resil.ok": "C'est fait : ta résiliation est enregistrée.", "resil.okFin": "Ton accès reste ouvert jusqu'au {d}, sans aucun prélèvement ensuite.", "resil.okEmail": "Une confirmation part par e-mail à {email}.", "resil.err": "Ta résiliation n'a pas pu être enregistrée. Réessaie dans un instant, ou écris-nous à {email}.", "resil.retour": "Retour", "resil.store": "Abonnement souscrit dans l'application iOS ou Android ? Il se résilie dans la gestion des abonnements de ton compte : sur iPhone, Réglages → ton nom → Abonnements ; sur Android, Play Store → ta photo → Paiements et abonnements → Abonnements.",
    "retr.title": "Droit de rétractation", "retr.descEssaiStore": "Tu as commencé ton essai gratuit le {d} dans l'application. Tu peux renoncer au contrat jusqu'au {fin} inclus, sans te justifier : rien n'a été prélevé.", "retr.okEssaiApple": "Rien n'a été prélevé : il n'y a rien à rembourser. Pour ne pas être prélevé, arrête le renouvellement dans la section « Gérer les abonnements » des réglages de ton compte Apple, au moins 24 heures avant la fin de l'essai.", "retr.okEssaiStore": "Rien n'a été prélevé : il n'y a rien à rembourser. Pour ne pas être prélevé à la fin de l'essai, arrête le renouvellement dans la gestion des abonnements de ton compte.", "retr.descStore": "Tu as souscrit ton abonnement le {d} dans l'application. Tu peux y renoncer jusqu'au {fin} inclus, sans te justifier. Le paiement a été encaissé par la boutique d'applications : l'accusé de réception te dira comment être remboursé, et ce qu'il faut faire sans attendre.", "retr.okStore": "Ta demande est enregistrée. Lis l'accusé de réception dès aujourd'hui : il te dit comment être remboursé.", "retr.desc": "Tu as souscrit ton abonnement le {d}. Tu peux y renoncer jusqu'au {fin} inclus, sans te justifier : tu paies seulement la part du service déjà fournie, le reste t'est remboursé.", "retr.cta": "Renoncer au contrat ici", "retr.formTitle": "Confirmer ta rétractation", "retr.nom": "Ton nom et prénom", "retr.contrat": "Contrat concerné : abonnement {f}, souscrit le {d}.", "retr.accuse": "L'accusé de réception sera envoyé à {email}.", "retr.confirm": "Confirmer ma rétractation", "retr.sending": "Envoi…", "retr.ok": "C'est fait : ta rétractation est enregistrée. Un accusé de réception vient de partir à {email}.", "retr.okSansAccuse": "C'est fait : ta rétractation est enregistrée. L'accusé de réception n'a pas pu partir à {email} : fais une capture de cet écran, et écris-nous à {contact} pour le recevoir.", "retr.okApple": "Pour être remboursé, demande-le aussi à Apple aujourd'hui même, depuis l'historique des achats de ton compte Apple ou en écrivant à rightofwithdrawal@apple.com : envoie ta demande avant la fin des 14 jours qui suivent la réception du reçu d'Apple.", "retr.okRembourse": "Remboursement : {m}, sous 14 jours au plus tard, sur ton moyen de paiement.", "retr.okRien": "Rien n'avait été prélevé : il n'y a rien à rembourser.", "retr.okManuel": "La part non utilisée de ton paiement te sera remboursée sous 14 jours au plus tard.", "retr.err": "La demande n'a pas pu être envoyée. Réessaie dans un instant, ou écris-nous à {email}.",
    "t.saveErr": "Erreur lors de la sauvegarde", "t.saveOk": "Profil mis à jour", "t.uploadErr": "Erreur lors de l'upload", "t.netErr": "Erreur réseau", "t.goalsSql": "Les objectifs ne sont pas disponibles pour le moment. Réessaie plus tard.", "t.createErr": "Erreur lors de la création", "t.goalAdd": "Objectif ajouté", "t.goalDel": "Objectif supprimé", "t.addErr": "Erreur lors de l'ajout", "t.shoeAdd": "Chaussure ajoutée", "t.shoeDel": "Chaussure retirée du garage", "t.exportOk": "Tes données ont été exportées (JSON).", "t.exportErr": "Export impossible, réessaie.",
  },
  en: {
    "tab.profile": "Profile", "tab.goals": "Goals", "tab.performance": "Performance", "tab.shoes": "Shoes", "tab.subscription": "Subscription",
    "common.save": "Save", "common.saving": "Saving…", "common.cancel": "Cancel", "common.add": "Add",
    "hero.myProfile": "My profile", "hero.score": "Score {n}/100", "hero.streak": "{n} day in a row", "hero.streakP": "{n} days in a row",
    "stat.kmYear": "Km run this year", "stat.kmMonth": "Km run this month", "stat.sessions": "Runs this month", "stat.longest": "Longest run",
    "split.title": "By discipline", "split.year": "this year", "split.road": "Road running", "split.trail": "Trail", "split.bike": "Cycling", "split.hike": "Hiking / walking",
    "split.note": "The counters above only include running — the same figure your coach uses to size your sessions. Cycling and hiking count towards fatigue, not towards running volume.",
    "pi.title": "Personal information",
    "photo.title": "Profile photo", "photo.hint": "JPG, PNG, WebP · max 5 MB", "photo.uploading": "Uploading…", "photo.change": "Change photo",
    "f.kmDep": "Km per week when you signed up", "f.longDep": "Longest run in the month before you signed up (km)", "f.kmDepHint": "Used to start your first weeks. Your real sessions gradually replace it.",
    "f.vol": "Target weekly volume (km)", "f.volHint": "The plan builds up gradually to this volume. It starts from what you run today, with some lighter weeks.", "f.fcMax": "Max HR (bpm)", "f.fcRepos": "Resting HR (bpm)", "f.fcHint": "If you know them. Otherwise the coach uses the highest heart rate your watch has recorded and its resting value.", "t.bornes": "“{champ}”: between {min} and {max}, or leave it empty.",
    "f.name": "Full name", "f.age": "Age", "t.ageMin": "Pacevo is for adults only: age must be 18 or over.", "f.height": "Height (cm)", "f.weight": "Weight (kg)", "f.genre": "Gender (optional)", "f.genreM": "Male", "f.genreF": "Female", "f.genreA": "Other", "f.genreVide": "Not given", "f.lang": "Language", "f.bio": "Short bio", "f.bioPh": "Passionate trail runner, UTMB 2027 goal…", "f.warmup": "⏱️ Usual warm-up", "f.cooldown": "Usual cool-down", "f.wcHint": "Sets the warm-up and cool-down (easy heart rate, Z1) of the sessions sent to your watch. The main set keeps its exact paces.", "f.longMode": "Long sessions", "f.longRun": "Running", "f.longBike": "Cycling", "f.longHint": "On the bike, the long session comes without the impact of running. It counts as one of your weekly sessions.",
    "f.exp": "Running experience", "f.exp0": "< 1 year", "f.exp1": "1 year", "f.exp2": "2 years", "f.exp4": "3-5 years", "f.exp8": "6-10 years", "f.exp12": "10+ years", "f.expHint": "Your heart adapts in weeks, your tendons in years. Your plan uses this to cap training load and limit the risk of overuse injuries.", "f.terr": "Usual terrain", "f.terrHint": "On sand or in the mountains, pace per km means nothing: your coach switches to heart rate and duration.", "f.elev": "Relationship with elevation", "f.elevEvite": "I avoid it", "f.elevModere": "Moderate", "f.elevAime": "I enjoy it", "f.elevSpec": "My terrain", "f.elevHint": "Sets how much hill work and vertical gain your weeks contain.",
    "f.q30": "Can you run for 30 minutes without stopping?", "f.q30Oui": "Yes", "f.q30Non": "Not yet", "f.q30Hint": "“Not yet”: your plan follows the walk/run programme, with no VO2max test, until you run 30 minutes non-stop.",
    "f.sansObj": "When you have no goal", "f.sansObjCoach": "Coach decides", "f.sansObjFootings": "Easy runs only", "f.sansObjVitesse": "A little speed", "f.sansObjHint": "Only applies when you have no race to prepare for. A little speed: one fast session a week at most. With a goal, your coach goes back to race preparation. “Easy runs only”: no new VO2max test either; only the very first one, if not done yet, is still requested.",
    "f.dpw": "Runs per week", "f.dpwHint": "A plan you can't follow is worthless: your coach will never exceed this number.", "f.days": "Available days", "f.daysHint": "Untick the days when running is impossible.", "f.dayShort": "S,M,T,W,T,F,S",
    "h.title": "Health & history", "h.sub": "Private. Some answers change your plan: less intensity, slower progression, strength work without jumps, or no running until a doctor allows it. The others do not change it.", "h.cond": "Your health conditions", "h.inj": "Recurring injury areas", "h.notes": "Anything else we should know?", "h.notesPh": "Past surgery, insoles…", "h.notesAide": "This note does not change your plan. If a doctor has told you to avoid or limit exercise, say so in Health, in the fitness questionnaire. Medication for your heart or blood pressure is also ticked in Health.", "h.disc": "Pacevo is not a substitute for medical advice. When in doubt, consult a healthcare professional.",
    "h.none": "Nothing to report, I'm in good health",
    "f.terrMulti": "select all that apply",
    "notif.title": "Notifications", "notif.workout": "Workout reminders", "notif.goal": "Goals achieved", "notif.league": "League ranking", "notif.coach": "AI coach tips", "notif.save": "Save preferences", "notif.news": "Monday morning digest", "notif.newsHint": "The week in running and trail, once a week, and one message when subscriptions open.", "notif.newsOff": "You no longer receive the weekly digest.",
    "double.title": "Two sessions a day", "double.checking": "Checking your volume and form…", "double.checkFail": "Cannot check right now — the setting is saved, and the coach will apply its own criteria.", "double.ok": "All set: the coach may split an easy run in two as soon as it helps.", "double.blocked": "Saved, but the coach will not double yet:", "double.kept": "Your setting is kept: as soon as this is cleared, the plan will split on its own.", "double.noThreshold": "Double THRESHOLD (Norwegian method) is out of reach for now:", "double.hint": "The coach may split an easy run in two (morning + evening) when your volume justifies it. Same volume, better absorbed — it will tell you what is missing until then.", "privacy.lien": "Privacy controls", "privacy.lienHint": "Public or private account, who sees your activities, blocked accounts.", "privacy.private": "Private account", "privacy.privateHint": "Every new follower sends you a request; until you accept, they only see your name and photo. Only your friends (you follow each other) can comment.", "privacy.publicHint": "Anyone can comment on the posts you make visible.",
    "double.seuilTitle": "Norwegian method: double threshold", "double.seuilHint": "Two days a week with two threshold sessions (morning and evening), both below threshold. For high mileage only: the coach checks your volume and experience.", "double.seuilOk": "The coach will set two double-threshold days a week, whenever your freshness allows (no taper, no recovery).",
    "guard.title": "Your coach eases off when you're tired", "guard.desc": "This is not a setting to switch on. As soon as your HRV drops, you report a pain, your perceived effort climbs or your load rises too fast, the coach takes intensity out of the week — for everyone, at every replanning.", "guard.voir": "See why in your calendar →",
    "gdpr.title": "Data & privacy", "gdpr.desc": "Under GDPR, you can retrieve all your data at any time.", "gdpr.export": "Export my data (JSON)", "gdpr.exporting": "Exporting…", "gdpr.privacy": "Privacy policy", "gdpr.delPre": "To delete your account and all your data yourself, go to ", "gdpr.delLien": "Settings › Account", "gdpr.delPost": " (deleted immediately).",
    "goals.title": "My goals", "goals.summary": "{a} ongoing · {b} achieved", "goals.new": "New goal", "goals.type": "Type", "goals.name": "Name", "goals.namePhRace": "Paris Marathon 2027", "goals.namePhOther": "Weekly goal", "goals.targetVal": "Target value ({unit})", "goals.targetValPh": "42.2", "goals.targetDate": "Target date", "goals.create": "Create goal", "goals.emptyTitle": "No goal set", "goals.emptyDesc": "Set yourself a target race, a weekly volume…", "goals.achieved": "Achieved ✓", "goals.past": "Past", "goals.context": "Current context", "goals.ctxMonth": "km this month", "goals.ctxYear": "km this year", "goals.ctxStreak": "days in a row",
    "gt.race": "Target race", "gt.weekly": "Weekly km", "gt.monthly": "Monthly km", "gt.pace": "Target pace", "gt.weight": "Target weight",
    "perf.title": "Performance data", "perf.vma": "vVO2max", "perf.maxHr": "Max HR", "perf.restHr": "Resting HR", "perf.lt": "Lactate threshold",
    "perf.vmaWarn": "vVO2max estimated from your best sessions (no test on record). Take a vVO2max test for exact paces and predictions.",
    "perf.vmaWarnSansTest": "vVO2max estimated from your sessions, with no measurement on record.",
    "perf.testPerime.age": "Your MAS test of {d} is more than {n} days old: it no longer sets your paces.",
    "perf.testPerime.arret": "Your MAS test of {d} predates your last break: it no longer sets your paces.",
    "perf.testPerime.blessure": "Your MAS test of {d} predates your last reported pain: it no longer sets your paces.",
    "perf.testPerime.sans-date": "Your MAS test has no date: it no longer sets your paces.",
    "perf.refaisTest": "Take a new MAS test to reset them.",
    "perf.testApresDouleur": "A new test will be offered once the pain has gone.",
    "perf.aRemesurer": "MAS to be measured again: since your comeback, no session has measured your fitness yet.",
    "perf.emptyDescSansTest": "Your sessions can't estimate your vVO2max yet.",
    "perf.predDescTestSansTest": "Estimated from your recorded vVO2max.",
    "perf.predDescSessSansTest": "Estimated from your vVO2max (your recent sessions).",
    "perf.predDescCurveSansTest": "Estimated from your BEST MEASURED EFFORTS (pace curve). Without a recent maximal effort, they may underestimate your level.",
    "perf.vo2est": "Estimated VO2max", "perf.vo2from": "From {sources}", "perf.emptyTitle": "No performance data", "perf.emptyDesc": "Take the vVO2max test (at sign-up or in Settings) to calibrate everything",
    "perf.predTitle": "Time predictions", "perf.vo2trend": "VO2max trend", "perf.predGraph": "Predicted pace trend", "perf.predDescTest": "Estimated from your vVO2max (test). A recent test = sharper predictions.", "perf.predDescSess": "Estimated from your vVO2max (your recent sessions). A recent test = sharper predictions.", "perf.predDescGarmin": "Based on your Garmin VO2max (measured by your watch) — far more reliable than an estimate.", "perf.predDescCurve": "Estimated from your BEST MEASURED EFFORTS (pace curve). Without a recent maximal effort they underestimate: a vVO2max test would reset them.",
    "perf.zonesInconnues": "Heart rate zones unavailable: your max HR is not known yet. Connect a watch with a heart rate sensor (Watch Sync): its max HR, or your peak during a hard session, will provide it.", "perf.zonesPanne": "Heart rate zones temporarily unavailable: your max HR could not be read. Try again in a moment.", "perf.zonesTitle": "Heart rate zones", "perf.maxHrLabel": "Max HR: {n} bpm", "perf.pacesTitle": "Reference paces",
    "perf.loadTitle": "Form & load", "perf.fitness": "Fitness", "perf.fatigue": "Fatigue", "perf.form": "Form", "perf.loadHint": "Fitness = long-term form · Fatigue = recent load · Form = freshness (positive = fresh).", "perf.thresholdPace": "Threshold pace",
    "zone.z1": "Recovery", "zone.z1d": "Active recovery, ultra-endurance", "zone.z2": "Aerobic", "zone.z2d": "Aerobic base, long runs", "zone.z3": "Tempo", "zone.z3d": "Marathon pace, tempo", "zone.z4": "Threshold", "zone.z4d": "Lactate threshold, intervals", "zone.z5": "VO2max", "zone.z5d": "Maximal effort, vVO2max",
    "pace.z2": "Z2 (endurance)", "pace.tempo": "Tempo (Z3-Z4)", "pace.seuil": "Threshold (Z4)", "pace.vma": "vVO2max (Z5)",
    "shoes.title": "My Garage", "shoes.unknown": "Mileage unknown", "shoes.kmSet": "Enter the kilometres run", "shoes.kmPh": "km", "shoes.dropLabel": "drop", "shoes.stackLabel": "stack", "shoes.fromCatalogue": "Specs taken from the Pacevo entry: {cotes}.", "shoes.count": "{n} active pair", "shoes.countP": "{n} active pairs", "shoes.new": "New pair", "shoes.brand": "Brand", "shoes.brandPh": "Nike, Hoka, Salomon…", "shoes.model": "Model", "shoes.modelPh": "Vaporfly 3, Speedgoat…", "shoes.life": "Lifespan (km)", "shoes.buyDate": "Purchase date", "shoes.addGarage": "Add to garage", "shoes.suggestHint": "Start typing the brand then the model — we suggest popular models.", "shoes.emptyTitle": "No shoes in the garage", "shoes.emptyDesc": "Add your pairs to track their mileage", "shoes.replace": "Replace", "shoes.watch": "Watch", "shoes.good": "Good", "shoes.km": "{cur} km run · {rem} km left",
    "sub.title": "Current subscription", "sub.plan": "{tier} plan", "sub.active": "✓ Active", "sub.free": "Free", "sub.essaiBadge": "Trial", "sub.inclus": "What your plan includes", "sub.comparer": "Compare plans",
    "sub.renouvelle": "Next charge on {d}", "sub.annule": "Cancelled — your access stays open until {d}", "sub.essaiApple": "Free trial until {d}: to avoid being charged, cancel at least 24 hours before.", "sub.renouvelleApple": "Renews on {d} (Apple may charge up to 24 hours before).", "sub.essaiStore": "Free trial until {d}", "sub.renouvelleStore": "Renews on {d}", "sub.essai": "Free trial until {d}, nothing charged before then", "sub.echec": "Your last payment failed. Update your card to keep your access.", "sub.manage": "Manage my subscription", "sub.manageDesc": "Switch between yearly and monthly billing, update your card, download invoices or cancel.", "sub.manageCta": "Open my billing portal", "sub.manageOpening": "Opening…", "sub.manageErr": "Could not open the billing portal. Try again in a moment.", "sub.cancelNote": "If you cancel, your access stays open until the end of the period you already paid for — nothing is charged after that.", "sub.secure": "Payments and billing handled by Stripe. Pacevo never sees your card number.", "sub.goPro": "Upgrade to Premium", "sub.unlock": "Unlock the AI module", "sub.perMonth": "/mo", "sub.yearly": "{an}/yr · {mois} months free", "sub.trial": "See the plans: {n} trial days left", "sub.voir": "See the plans", "sub.venteFermee": "Paid subscriptions are not open yet. Your free account remains available.",
    "resil.raccourci": "Cancel", "resil.apple": "Subscribed on iPhone: open my Apple subscriptions", "resil.google": "Subscribed on Android: open my Google Play subscriptions", "resil.title": "Cancel my subscription", "resil.desc": "You can end your subscription at any time, free of charge and without giving a reason.", "resil.cta": "Cancel my subscription", "resil.recapTitle": "Summary before cancelling", "resil.recapContrat": "Contract: {f} subscription.", "resil.recapFin": "Your access stays open until {d}. Nothing is charged after that date.", "resil.recapFinInconnue": "Your access stays open until the end of the period already paid for. Nothing is charged after that.", "resil.recapEffets": "After that, your account moves to the free tier: nothing is deleted and your activities keep syncing.", "resil.recapEmail": "A confirmation will be emailed to {email}.", "resil.confirm": "Confirm cancellation", "resil.sending": "Sending…", "resil.ok": "Done: your cancellation is recorded.", "resil.okFin": "Your access stays open until {d}, with nothing charged after that.", "resil.okEmail": "A confirmation is on its way to {email}.", "resil.err": "Your cancellation could not be recorded. Try again in a moment, or write to us at {email}.", "resil.retour": "Back", "resil.store": "Subscribed in the iOS or Android app? You cancel it in your account's subscription settings: on iPhone, Settings → your name → Subscriptions; on Android, Play Store → your photo → Payments & subscriptions → Subscriptions.",
    "retr.title": "Right of withdrawal", "retr.descEssaiStore": "You started your free trial on {d} in the app. You can withdraw from the contract until {fin} inclusive, without giving a reason: nothing has been charged.", "retr.okEssaiApple": "Nothing has been charged: there is nothing to refund. To avoid being charged, stop the renewal in the subscription management section of your Apple account settings at least 24 hours before the trial ends.", "retr.okEssaiStore": "Nothing has been charged: there is nothing to refund. To avoid being charged when the trial ends, stop the renewal in your account's subscription settings.", "retr.descStore": "You took out your subscription on {d} in the app. You can withdraw until {fin} inclusive, without giving a reason. The payment was collected by the app store: the acknowledgement will tell you how to get your refund, and what to do without delay.", "retr.okStore": "Your request is recorded. Read the acknowledgement today: it tells you how to get your refund.", "retr.desc": "You took out your subscription on {d}. You can withdraw until {fin} inclusive, without giving a reason: you only pay for the part of the service already provided, the rest is refunded.", "retr.cta": "Withdraw from contract here", "retr.formTitle": "Confirm your withdrawal", "retr.nom": "Your full name", "retr.contrat": "Contract concerned: {f} subscription, taken out on {d}.", "retr.accuse": "The acknowledgement will be sent to {email}.", "retr.confirm": "Confirm my withdrawal", "retr.sending": "Sending…", "retr.ok": "Done: your withdrawal is recorded. An acknowledgement has just been sent to {email}.", "retr.okSansAccuse": "Done: your withdrawal is recorded. The acknowledgement could not be sent to {email}: take a screenshot of this screen, and write to us at {contact} to receive it.", "retr.okApple": "To get your refund, also ask Apple today, from the purchase history of your Apple account or by writing to rightofwithdrawal@apple.com: send your request before the end of the 14 days after you receive Apple's receipt.", "retr.okRembourse": "Refund: {m}, within 14 days at the latest, to your payment method.", "retr.okRien": "Nothing had been charged: there is nothing to refund.", "retr.okManuel": "The unused part of your payment will be refunded within 14 days at the latest.", "retr.err": "The request could not be sent. Try again in a moment, or write to us at {email}.",
    "t.saveErr": "Error while saving", "t.saveOk": "Profile updated", "t.uploadErr": "Upload error", "t.netErr": "Network error", "t.goalsSql": "Goals are not available right now. Try again later.", "t.createErr": "Error while creating", "t.goalAdd": "Goal added", "t.goalDel": "Goal deleted", "t.addErr": "Error while adding", "t.shoeAdd": "Shoe added", "t.shoeDel": "Shoe removed from garage", "t.exportOk": "Your data has been exported (JSON).", "t.exportErr": "Export failed, try again.",
  },
  de: {
    "tab.profile": "Profil", "tab.goals": "Ziele", "tab.performance": "Leistung", "tab.shoes": "Schuhe", "tab.subscription": "Abo",
    "common.save": "Speichern", "common.saving": "Speichern…", "common.cancel": "Abbrechen", "common.add": "Hinzufügen",
    "hero.myProfile": "Mein Profil", "hero.score": "Score {n}/100", "hero.streak": "{n} Tag in Folge", "hero.streakP": "{n} Tage in Folge",
    "stat.kmYear": "Gelaufene km dieses Jahr", "stat.kmMonth": "Gelaufene km diesen Monat", "stat.sessions": "Läufe diesen Monat", "stat.longest": "Längster Lauf",
    "split.title": "Nach Disziplin", "split.year": "dieses Jahr", "split.road": "Straßenlauf", "split.trail": "Trail", "split.bike": "Radfahren", "split.hike": "Wandern / Gehen",
    "split.note": "Die Zähler oben berücksichtigen nur das Laufen — genau der Wert, mit dem dein Coach deine Einheiten bemisst. Rad und Wandern zählen zur Ermüdung, nicht zum Laufumfang.",
    "pi.title": "Persönliche Daten",
    "photo.title": "Profilbild", "photo.hint": "JPG, PNG, WebP · max. 5 MB", "photo.uploading": "Hochladen…", "photo.change": "Bild ändern",
    "f.kmDep": "Km pro Woche bei der Anmeldung", "f.longDep": "Längster Lauf im Monat vor der Anmeldung (km)", "f.kmDepHint": "Dient als Start für deine ersten Wochen. Deine echten Einheiten ersetzen ihn nach und nach.",
    "f.vol": "Wochenumfang als Ziel (km)", "f.volHint": "Der Plan steigert sich nach und nach bis zu diesem Umfang. Er geht von dem aus, was du heute läufst, mit einigen leichteren Wochen.", "f.fcMax": "Max. Puls (bpm)", "f.fcRepos": "Ruhepuls (bpm)", "f.fcHint": "Falls du sie kennst. Sonst nimmt der Coach die höchste von deiner Uhr gemessene HF und ihren Ruhewert.", "t.bornes": "„{champ}“: zwischen {min} und {max}, oder leer lassen.",
    "f.name": "Vollständiger Name", "f.age": "Alter", "t.ageMin": "Pacevo ist nur für Volljährige: Das Alter muss mindestens 18 Jahre betragen.", "f.height": "Größe (cm)", "f.weight": "Gewicht (kg)", "f.genre": "Geschlecht (freiwillig)", "f.genreM": "Mann", "f.genreF": "Frau", "f.genreA": "Divers", "f.genreVide": "Keine Angabe", "f.lang": "Sprache", "f.bio": "Kurz-Bio", "f.bioPh": "Begeisterter Trailrunner, Ziel UTMB 2027…", "f.warmup": "⏱️ Übliches Aufwärmen", "f.cooldown": "Übliches Auslaufen", "f.wcHint": "Legt Aufwärmen und Auslaufen (lockere Herzfrequenz, Z1) der an deine Uhr gesendeten Einheiten fest. Der Hauptteil behält seine genauen Tempi.", "f.longMode": "Lange Einheiten", "f.longRun": "Laufen", "f.longBike": "Radfahren", "f.longHint": "Auf dem Rad kommt die lange Einheit ohne die Stoßbelastung des Laufens aus. Sie zählt zu deinen Einheiten der Woche.",
    "f.exp": "Lauferfahrung", "f.exp0": "< 1 Jahr", "f.exp1": "1 Jahr", "f.exp2": "2 Jahre", "f.exp4": "3-5 Jahre", "f.exp8": "6-10 Jahre", "f.exp12": "10+ Jahre", "f.expHint": "Dein Herz passt sich in Wochen an, deine Sehnen in Jahren. Dein Plan begrenzt damit die Belastung und senkt das Risiko von Überlastungsverletzungen.", "f.terr": "Übliches Terrain", "f.terrHint": "Auf Sand oder im Gebirge sagt das Tempo pro km nichts aus: Dein Coach steuert über Herzfrequenz und Dauer.", "f.elev": "Verhältnis zu Höhenmetern", "f.elevEvite": "Ich meide sie", "f.elevModere": "Moderat", "f.elevAime": "Mag ich", "f.elevSpec": "Mein Terrain", "f.elevHint": "Bestimmt den Anteil an Bergläufen und Höhenmetern in deinen Wochen.",
    "f.q30": "Kannst du 30 Minuten am Stück laufen?", "f.q30Oui": "Ja", "f.q30Non": "Noch nicht", "f.q30Hint": "„Noch nicht“: Dein Plan folgt dem Geh-Lauf-Programm, ohne VMA-Test, bis du 30 Minuten am Stück läufst.",
    "f.sansObj": "Wenn du kein Ziel hast", "f.sansObjCoach": "Coach entscheidet", "f.sansObjFootings": "Nur lockere Läufe", "f.sansObjVitesse": "Etwas Tempo", "f.sansObjHint": "Gilt nur, wenn kein Wettkampf ansteht. Etwas Tempo: höchstens eine schnelle Einheit pro Woche. Mit einem Ziel nimmt der Coach die Vorbereitung wieder auf. „Nur lockere Läufe“: auch kein neuer VMA-Test; nur der allererste wird noch verlangt, falls er fehlt.",
    "f.dpw": "Läufe pro Woche", "f.dpwHint": "Ein Plan, dem du nicht folgen kannst, ist wertlos: Dein Coach überschreitet diese Zahl nie.", "f.days": "Verfügbare Tage", "f.daysHint": "Hake die Tage ab, an denen Laufen unmöglich ist.", "f.dayShort": "S,M,D,M,D,F,S",
    "h.title": "Gesundheit & Vorgeschichte", "h.sub": "Privat. Manche Antworten ändern deinen Plan: weniger Intensität, ein langsamerer Aufbau, Krafttraining ohne Sprünge oder kein Laufen, bis ein Arzt es erlaubt. Die anderen ändern ihn nicht.", "h.cond": "Dein Gesundheitszustand", "h.inj": "Wiederkehrende Verletzungsbereiche", "h.notes": "Sonst noch etwas?", "h.notesPh": "Frühere Operation, Einlagen…", "h.notesAide": "Diese Notiz ändert deinen Plan nicht. Hat dir ein Arzt geraten, Belastung zu meiden oder einzuschränken, gib es unter Gesundheit im Fragebogen an. Medikamente für Herz oder Blutdruck kreuzt du ebenfalls unter Gesundheit an.", "h.disc": "Pacevo ersetzt keine ärztliche Beratung. Im Zweifel wende dich an medizinisches Fachpersonal.",
    "h.none": "Nichts zu melden, ich bin gesund",
    "f.terrMulti": "Mehrfachauswahl möglich",
    "notif.title": "Benachrichtigungen", "notif.workout": "Trainings-Erinnerungen", "notif.goal": "Erreichte Ziele", "notif.league": "Liga-Ranking", "notif.coach": "Tipps des KI-Coachs", "notif.save": "Einstellungen speichern", "notif.news": "Montagmorgen-Überblick", "notif.newsHint": "Die Laufwoche, einmal pro Woche, und eine Nachricht zum Start der Abos.", "notif.newsOff": "Du erhältst den wöchentlichen Überblick nicht mehr.",
    "double.title": "Zwei Einheiten pro Tag", "double.checking": "Umfang und Form werden geprüft…", "double.checkFail": "Prüfung derzeit nicht möglich — die Einstellung ist gespeichert, der Coach wendet seine eigenen Kriterien an.", "double.ok": "Passt: Der Coach kann einen lockeren Lauf teilen, sobald es sinnvoll ist.", "double.blocked": "Gespeichert, aber der Coach verdoppelt noch nicht:", "double.kept": "Deine Einstellung bleibt erhalten: Sobald das erfüllt ist, teilt sich der Plan von selbst.", "double.noThreshold": "Doppelte SCHWELLE (norwegische Methode) ist vorerst außer Reichweite:", "double.hint": "Der Coach kann einen lockeren Lauf teilen (morgens + abends), wenn dein Umfang es rechtfertigt. Gleicher Umfang, besser verkraftet — bis dahin sagt er dir, was fehlt.", "privacy.lien": "Privatsphäre-Einstellungen", "privacy.lienHint": "Öffentliches oder privates Konto, wer deine Aktivitäten sieht, blockierte Konten.", "privacy.private": "Privates Konto", "privacy.privateHint": "Jeder neue Follower schickt dir eine Anfrage; ohne deine Zustimmung sieht er nur Name und Foto. Nur deine Freunde (ihr folgt euch gegenseitig) können kommentieren.", "privacy.publicHint": "Jede Person kann die Beiträge kommentieren, die du sichtbar machst.",
    "double.seuilTitle": "Norwegische Methode: doppelte Schwelle", "double.seuilHint": "Zwei Tage pro Woche mit zwei Schwelleneinheiten (morgens und abends), beide unter der Schwelle. Nur für hohe Umfänge: Der Coach prüft deinen Umfang und deine Erfahrung.", "double.seuilOk": "Der Coach plant zwei Tage mit doppelter Schwelle pro Woche, sobald deine Frische es erlaubt (kein Tapering, keine Erholung).",
    "guard.title": "Dein Coach nimmt Tempo raus, wenn du müde bist", "guard.desc": "Das ist keine Option zum Einschalten. Sobald deine HRV sinkt, du Schmerzen meldest, dein Empfinden steigt oder deine Belastung zu schnell wächst, nimmt der Coach Intensität aus der Woche — bei allen, bei jeder Neuplanung.", "guard.voir": "Im Kalender nachlesen, warum →",
    "gdpr.title": "Daten & Datenschutz", "gdpr.desc": "Gemäß DSGVO kannst du jederzeit alle deine Daten abrufen.", "gdpr.export": "Meine Daten exportieren (JSON)", "gdpr.exporting": "Export…", "gdpr.privacy": "Datenschutzerklärung", "gdpr.delPre": "Um dein Konto und alle deine Daten selbst zu löschen, öffne ", "gdpr.delLien": "Einstellungen › Konto", "gdpr.delPost": " (sofortige Löschung).",
    "goals.title": "Meine Ziele", "goals.summary": "{a} laufend · {b} erreicht", "goals.new": "Neues Ziel", "goals.type": "Typ", "goals.name": "Name", "goals.namePhRace": "Marathon Paris 2027", "goals.namePhOther": "Wochenziel", "goals.targetVal": "Zielwert ({unit})", "goals.targetValPh": "42.2", "goals.targetDate": "Zieldatum", "goals.create": "Ziel erstellen", "goals.emptyTitle": "Kein Ziel festgelegt", "goals.emptyDesc": "Setze dir ein Zielrennen, ein Wochenvolumen…", "goals.achieved": "Erreicht ✓", "goals.past": "Vorbei", "goals.context": "Aktueller Kontext", "goals.ctxMonth": "km diesen Monat", "goals.ctxYear": "km dieses Jahr", "goals.ctxStreak": "Tage in Folge",
    "gt.race": "Zielrennen", "gt.weekly": "Wochen-km", "gt.monthly": "Monats-km", "gt.pace": "Zieltempo", "gt.weight": "Zielgewicht",
    "perf.title": "Leistungsdaten", "perf.vma": "vVO2max", "perf.maxHr": "Max. Puls", "perf.restHr": "Ruhepuls", "perf.lt": "Laktatschwelle",
    "perf.vmaWarn": "vVO2max aus deinen besten Einheiten geschätzt (kein Test gespeichert). Mach einen vVO2max-Test für exakte Tempi und Prognosen.",
    "perf.vmaWarnSansTest": "vVO2max aus deinen Einheiten geschätzt, ohne gespeicherte Messung.",
    "perf.testPerime.age": "Dein vVO2max-Test vom {d} ist älter als {n} Tage: er bestimmt deine Tempi nicht mehr.",
    "perf.testPerime.arret": "Dein vVO2max-Test vom {d} liegt vor deiner letzten Pause: er bestimmt deine Tempi nicht mehr.",
    "perf.testPerime.blessure": "Dein vVO2max-Test vom {d} liegt vor deinem zuletzt gemeldeten Schmerz: er bestimmt deine Tempi nicht mehr.",
    "perf.testPerime.sans-date": "Dein vVO2max-Test hat kein Datum: er bestimmt deine Tempi nicht mehr.",
    "perf.refaisTest": "Mach einen neuen vVO2max-Test, um sie neu einzustellen.",
    "perf.testApresDouleur": "Ein neuer Test wird dir vorgeschlagen, sobald der Schmerz vorbei ist.",
    "perf.aRemesurer": "vVO2max neu zu messen: seit deinem Wiedereinstieg hat noch keine Einheit deine Form gemessen.",
    "perf.emptyDescSansTest": "Deine Einheiten erlauben noch keine Schätzung deiner vVO2max.",
    "perf.predDescTestSansTest": "Geschätzt aus deiner gespeicherten vVO2max.",
    "perf.predDescSessSansTest": "Geschätzt aus deiner vVO2max (deine letzten Einheiten).",
    "perf.predDescCurveSansTest": "Geschätzt aus deinen BESTEN GEMESSENEN LEISTUNGEN (Tempokurve). Ohne aktuelle maximale Belastung können sie dein Niveau unterschätzen.",
    "perf.vo2est": "Geschätzte VO2max", "perf.vo2from": "Aus {sources}", "perf.emptyTitle": "Keine Leistungsdaten", "perf.emptyDesc": "Mach den vVO2max-Test (bei der Anmeldung oder in den Einstellungen) zum Kalibrieren",
    "perf.predTitle": "Zeitprognosen", "perf.vo2trend": "VO2max-Verlauf", "perf.predGraph": "Tempo-Prognose-Verlauf", "perf.predDescTest": "Geschätzt aus deiner vVO2max (Test). Ein aktueller Test = genauere Prognosen.", "perf.predDescSess": "Geschätzt aus deiner vVO2max (deine letzten Einheiten). Ein aktueller Test = genauere Prognosen.", "perf.predDescGarmin": "Basierend auf deiner Garmin-VO2max (von deiner Uhr gemessen) — viel zuverlässiger als eine Schätzung.", "perf.predDescCurve": "Geschätzt aus deinen BESTEN GEMESSENEN LEISTUNGEN (Tempokurve). Ohne aktuelle maximale Belastung unterschätzen sie: ein Test würde sie neu einordnen.",
    "perf.zonesInconnues": "Herzfrequenzzonen nicht verfügbar: deine maximale HF ist noch unbekannt. Verbinde eine Uhr mit Herzfrequenzsensor (Uhr-Sync): ihre maximale HF oder dein Spitzenwert bei einer harten Einheit liefert sie.", "perf.zonesPanne": "Herzfrequenzzonen vorübergehend nicht verfügbar: deine maximale HF konnte nicht gelesen werden. Versuche es gleich noch einmal.", "perf.zonesTitle": "Herzfrequenzzonen", "perf.maxHrLabel": "Max. Puls: {n} bpm", "perf.pacesTitle": "Referenz-Tempi",
    "perf.loadTitle": "Form & Belastung", "perf.fitness": "Fitness", "perf.fatigue": "Ermüdung", "perf.form": "Form", "perf.loadHint": "Fitness = langfristige Form · Ermüdung = jüngste Belastung · Form = Frische (positiv = frisch).", "perf.thresholdPace": "Schwellentempo",
    "zone.z1": "Erholung", "zone.z1d": "Aktive Erholung, Ultra-Ausdauer", "zone.z2": "Aerob", "zone.z2d": "Aerobe Basis, lange Läufe", "zone.z3": "Tempo", "zone.z3d": "Marathontempo, zügiges Tempo", "zone.z4": "Schwelle", "zone.z4d": "Laktatschwelle, Intervalle", "zone.z5": "VO2max", "zone.z5d": "Maximale Belastung, vVO2max",
    "pace.z2": "Z2 (Ausdauer)", "pace.tempo": "Tempo (Z3-Z4)", "pace.seuil": "Schwelle (Z4)", "pace.vma": "vVO2max (Z5)",
    "shoes.title": "Meine Garage", "shoes.unknown": "Kilometerstand unbekannt", "shoes.kmSet": "Gelaufene Kilometer eintragen", "shoes.kmPh": "km", "shoes.dropLabel": "Sprengung", "shoes.stackLabel": "Sohlenhöhe", "shoes.fromCatalogue": "Maße aus dem Pacevo-Datenblatt übernommen: {cotes}.", "shoes.count": "{n} aktives Paar", "shoes.countP": "{n} aktive Paare", "shoes.new": "Neues Paar", "shoes.brand": "Marke", "shoes.brandPh": "Nike, Hoka, Salomon…", "shoes.model": "Modell", "shoes.modelPh": "Vaporfly 3, Speedgoat…", "shoes.life": "Lebensdauer (km)", "shoes.buyDate": "Kaufdatum", "shoes.addGarage": "Zur Garage hinzufügen", "shoes.suggestHint": "Tippe Marke und Modell — wir schlagen beliebte Modelle vor.", "shoes.emptyTitle": "Keine Schuhe in der Garage", "shoes.emptyDesc": "Füge deine Paare hinzu, um die Kilometer zu verfolgen", "shoes.replace": "Ersetzen", "shoes.watch": "Beobachten", "shoes.good": "Guter Zustand", "shoes.km": "{cur} km gelaufen · {rem} km übrig",
    "sub.title": "Aktuelles Abo", "sub.plan": "{tier}-Plan", "sub.active": "✓ Aktiv", "sub.free": "Kostenlos", "sub.essaiBadge": "Test", "sub.inclus": "Was dein Tarif enthält", "sub.comparer": "Tarife vergleichen",
    "sub.renouvelle": "Nächste Abbuchung am {d}", "sub.annule": "Gekündigt — dein Zugang bleibt bis zum {d}", "sub.essaiApple": "Kostenlos testen bis {d}: Damit nichts abgebucht wird, kündige mindestens 24 Stunden vorher.", "sub.renouvelleApple": "Verlängerung am {d} (Apple kann bis zu 24 Stunden vorher abbuchen).", "sub.essaiStore": "Kostenlos testen bis {d}", "sub.renouvelleStore": "Verlängerung am {d}", "sub.essai": "Kostenlos testen bis {d}, vorher wird nichts abgebucht", "sub.echec": "Deine letzte Zahlung ist fehlgeschlagen. Aktualisiere deine Karte, um den Zugang zu behalten.", "sub.manage": "Abo verwalten", "sub.manageDesc": "Zwischen Jahres- und Monatszahlung wechseln, Karte aktualisieren, Rechnungen laden oder kündigen.", "sub.manageCta": "Rechnungsbereich öffnen", "sub.manageOpening": "Wird geöffnet…", "sub.manageErr": "Der Rechnungsbereich lässt sich nicht öffnen. Versuch es gleich noch einmal.", "sub.cancelNote": "Bei einer Kündigung bleibt dein Zugang bis zum Ende des bereits bezahlten Zeitraums bestehen — danach wird nichts mehr abgebucht.", "sub.secure": "Zahlung und Abrechnung über Stripe. Pacevo sieht deine Kartennummer nie.", "sub.goPro": "Zu Premium wechseln", "sub.unlock": "KI-Modul freischalten", "sub.perMonth": "/Monat", "sub.yearly": "{an}/Jahr · {mois} Monate geschenkt", "sub.trial": "Tarife ansehen: noch {n} Testtage", "sub.voir": "Tarife ansehen", "sub.venteFermee": "Kostenpflichtige Abos sind noch nicht verfügbar. Dein Gratis-Konto bleibt dir erhalten.",
    "resil.raccourci": "Kündigen", "resil.apple": "Auf dem iPhone abonniert: meine Apple-Abos öffnen", "resil.google": "Auf Android abonniert: meine Google-Play-Abos öffnen", "resil.title": "Mein Abo kündigen", "resil.desc": "Du kannst dein Abo jederzeit kündigen, kostenlos und ohne Begründung.", "resil.cta": "Mein Abo kündigen", "resil.recapTitle": "Zusammenfassung vor der Kündigung", "resil.recapContrat": "Vertrag: {f}-Abo.", "resil.recapFin": "Dein Zugang bleibt bis zum {d} offen. Danach wird nichts mehr abgebucht.", "resil.recapFinInconnue": "Dein Zugang bleibt bis zum Ende des bereits bezahlten Zeitraums offen. Danach wird nichts mehr abgebucht.", "resil.recapEffets": "Danach wechselt dein Konto auf die Gratis-Stufe: Nichts wird gelöscht, deine Aktivitäten werden weiter synchronisiert.", "resil.recapEmail": "Eine Bestätigung wird per E-Mail an {email} gesendet.", "resil.confirm": "Kündigung bestätigen", "resil.sending": "Wird gesendet…", "resil.ok": "Erledigt: Deine Kündigung ist erfasst.", "resil.okFin": "Dein Zugang bleibt bis zum {d} offen, danach wird nichts mehr abgebucht.", "resil.okEmail": "Eine Bestätigung ist unterwegs an {email}.", "resil.err": "Deine Kündigung konnte nicht erfasst werden. Versuch es gleich noch einmal oder schreib uns an {email}.", "resil.retour": "Zurück", "resil.store": "In der iOS- oder Android-App abonniert? Du kündigst in der Abo-Verwaltung deines Kontos: auf dem iPhone Einstellungen → dein Name → Abonnements; auf Android Play Store → dein Profilbild → Zahlungen und Abos → Abos.",
    "retr.title": "Widerrufsrecht", "retr.descEssaiStore": "Du hast deine kostenlose Testphase am {d} in der App begonnen. Du kannst den Vertrag bis einschließlich {fin} ohne Angabe von Gründen widerrufen: Es wurde nichts abgebucht.", "retr.okEssaiApple": "Es wurde nichts abgebucht: Es gibt nichts zu erstatten. Damit nichts abgebucht wird, stoppe die Verlängerung in der Abo-Verwaltung in den Einstellungen deines Apple-Kontos mindestens 24 Stunden vor dem Ende der Testphase.", "retr.okEssaiStore": "Es wurde nichts abgebucht: Es gibt nichts zu erstatten. Damit am Ende der Testphase nichts abgebucht wird, stoppe die Verlängerung in der Abo-Verwaltung deines Kontos.", "retr.descStore": "Du hast dein Abo am {d} in der App abgeschlossen. Du kannst es bis einschließlich {fin} ohne Angabe von Gründen widerrufen. Die Zahlung hat der App-Store eingezogen: Die Eingangsbestätigung erklärt dir, wie du deine Erstattung erhältst und was du sofort tun solltest.", "retr.okStore": "Dein Antrag ist gespeichert. Lies die Eingangsbestätigung noch heute: Sie erklärt dir, wie du deine Erstattung erhältst.", "retr.desc": "Du hast dein Abo am {d} abgeschlossen. Du kannst es bis einschließlich {fin} ohne Angabe von Gründen widerrufen: Du zahlst nur den bereits erbrachten Teil der Leistung, der Rest wird erstattet.", "retr.cta": "Vertrag hier widerrufen", "retr.formTitle": "Widerruf bestätigen", "retr.nom": "Dein vollständiger Name", "retr.contrat": "Betroffener Vertrag: {f}-Abo, abgeschlossen am {d}.", "retr.accuse": "Die Eingangsbestätigung wird an {email} gesendet.", "retr.confirm": "Widerruf bestätigen", "retr.sending": "Wird gesendet…", "retr.ok": "Erledigt: Dein Widerruf ist erfasst. Eine Eingangsbestätigung wurde gerade an {email} gesendet.", "retr.okSansAccuse": "Erledigt: Dein Widerruf ist erfasst. Die Eingangsbestätigung konnte nicht an {email} gesendet werden: Mach ein Bildschirmfoto davon und schreib uns an {contact}, um sie zu erhalten.", "retr.okApple": "Für die Erstattung wende dich noch heute auch an Apple, über den Kaufverlauf deines Apple-Kontos oder per E-Mail an rightofwithdrawal@apple.com: Sende deinen Antrag vor Ablauf von 14 Tagen nach Erhalt der Quittung von Apple ab.", "retr.okRembourse": "Erstattung: {m}, spätestens innerhalb von 14 Tagen, auf dein Zahlungsmittel.", "retr.okRien": "Es war nichts abgebucht: Es gibt nichts zu erstatten.", "retr.okManuel": "Der nicht genutzte Teil deiner Zahlung wird spätestens innerhalb von 14 Tagen erstattet.", "retr.err": "Die Anfrage konnte nicht gesendet werden. Versuche es gleich noch einmal oder schreib uns an {email}.",
    "t.saveErr": "Fehler beim Speichern", "t.saveOk": "Profil aktualisiert", "t.uploadErr": "Upload-Fehler", "t.netErr": "Netzwerkfehler", "t.goalsSql": "Ziele sind gerade nicht verfügbar. Versuch es später erneut.", "t.createErr": "Fehler beim Erstellen", "t.goalAdd": "Ziel hinzugefügt", "t.goalDel": "Ziel gelöscht", "t.addErr": "Fehler beim Hinzufügen", "t.shoeAdd": "Schuh hinzugefügt", "t.shoeDel": "Schuh aus der Garage entfernt", "t.exportOk": "Deine Daten wurden exportiert (JSON).", "t.exportErr": "Export fehlgeschlagen, versuche es erneut.",
  },
  es: {
    "tab.profile": "Perfil", "tab.goals": "Objetivos", "tab.performance": "Rendimiento", "tab.shoes": "Zapatillas", "tab.subscription": "Suscripción",
    "common.save": "Guardar", "common.saving": "Guardando…", "common.cancel": "Cancelar", "common.add": "Añadir",
    "hero.myProfile": "Mi perfil", "hero.score": "Puntuación {n}/100", "hero.streak": "{n} día seguido", "hero.streakP": "{n} días seguidos",
    "stat.kmYear": "Km corridos este año", "stat.kmMonth": "Km corridos este mes", "stat.sessions": "Carreras este mes", "stat.longest": "Carrera más larga",
    "split.title": "Por disciplina", "split.year": "este año", "split.road": "Carrera en ruta", "split.trail": "Trail", "split.bike": "Ciclismo", "split.hike": "Senderismo / marcha",
    "split.note": "Los contadores de arriba solo incluyen la carrera a pie — la misma cifra que usa tu entrenador para dimensionar tus sesiones. El ciclismo y el senderismo cuentan para la fatiga, no para el volumen de carrera.",
    "pi.title": "Información personal",
    "photo.title": "Foto de perfil", "photo.hint": "JPG, PNG, WebP · máx. 5 MB", "photo.uploading": "Subiendo…", "photo.change": "Cambiar foto",
    "f.kmDep": "Km por semana al inscribirte", "f.longDep": "Salida más larga del mes antes de inscribirte (km)", "f.kmDepHint": "Sirve para empezar tus primeras semanas. Tus sesiones reales lo sustituyen poco a poco.",
    "f.vol": "Volumen semanal objetivo (km)", "f.volHint": "El plan aumenta poco a poco hasta este volumen. Parte de lo que corres hoy, con algunas semanas más ligeras.", "f.fcMax": "FC máx (ppm)", "f.fcRepos": "FC reposo (ppm)", "f.fcHint": "Si las conoces. Si no, el coach usa la FC más alta que registró tu reloj y su FC en reposo.", "t.bornes": "«{champ}»: entre {min} y {max}, o déjalo vacío.",
    "f.name": "Nombre completo", "f.age": "Edad", "t.ageMin": "Pacevo es solo para mayores de edad: la edad debe ser de 18 años o más.", "f.height": "Altura (cm)", "f.weight": "Peso (kg)", "f.genre": "Género (opcional)", "f.genreM": "Hombre", "f.genreF": "Mujer", "f.genreA": "Otro", "f.genreVide": "Sin indicar", "f.lang": "Idioma", "f.bio": "Bio corta", "f.bioPh": "Corredor de trail apasionado, objetivo UTMB 2027…", "f.warmup": "⏱️ Calentamiento habitual", "f.cooldown": "Vuelta a la calma habitual", "f.wcHint": "Fija el calentamiento y la vuelta a la calma (frecuencia cardíaca suave, Z1) de las sesiones enviadas a tu reloj. La parte principal mantiene sus ritmos exactos.", "f.longMode": "Sesiones largas", "f.longRun": "Corriendo", "f.longBike": "En bici", "f.longHint": "En bici, la tirada larga se hace sin el impacto de la carrera. Cuenta entre tus sesiones de la semana.",
    "f.exp": "Antigüedad corriendo", "f.exp0": "< 1 año", "f.exp1": "1 año", "f.exp2": "2 años", "f.exp4": "3-5 años", "f.exp8": "6-10 años", "f.exp12": "10+ años", "f.expHint": "Tu corazón se adapta en semanas, tus tendones en años. Tu plan lo usa para limitar la carga y el riesgo de lesiones por exceso.", "f.terr": "Terreno habitual", "f.terrHint": "En arena o en montaña, el ritmo por km no significa nada: tu entrenador pasa a frecuencia cardíaca y duración.", "f.elev": "Relación con el desnivel", "f.elevEvite": "Lo evito", "f.elevModere": "Moderado", "f.elevAime": "Me gusta", "f.elevSpec": "Mi terreno", "f.elevHint": "Define cuántas cuestas y desnivel tendrán tus semanas.",
    "f.q30": "¿Puedes correr 30 minutos sin parar?", "f.q30Oui": "Sí", "f.q30Non": "Todavía no", "f.q30Hint": "«Todavía no»: tu plan sigue el programa de caminar y correr, sin test de VMA, hasta que corras 30 minutos seguidos.",
    "f.sansObj": "Cuando no tienes objetivo", "f.sansObjCoach": "Decide el entrenador", "f.sansObjFootings": "Solo rodajes suaves", "f.sansObjVitesse": "Un poco de velocidad", "f.sansObjHint": "Solo cuenta si no preparas ninguna carrera. Un poco de velocidad: una sesión rápida por semana como máximo. Con un objetivo, el entrenador retoma la preparación. «Solo rodajes suaves»: tampoco un nuevo test de VMA; solo se pide el primero, si aún no está hecho.",
    "f.dpw": "Carreras por semana", "f.dpwHint": "Un plan que no puedes seguir no sirve: tu entrenador nunca superará este número.", "f.days": "Días disponibles", "f.daysHint": "Desmarca los días en que correr es imposible.", "f.dayShort": "D,L,M,X,J,V,S",
    "h.title": "Salud y antecedentes", "h.sub": "Privado. Algunas respuestas cambian tu plan: menos intensidad, una progresión más lenta, fuerza sin saltos o nada de carrera a pie hasta que un médico lo autorice. Las demás no lo cambian.", "h.cond": "Tu estado de salud", "h.inj": "Zonas de lesión recurrentes", "h.notes": "¿Algo más que debamos saber?", "h.notesPh": "Una operación de hace años, plantillas…", "h.notesAide": "Esta nota no cambia tu plan. Si un médico te ha dicho que evites o limites el esfuerzo, indícalo en Salud, en el cuestionario de aptitud. Un tratamiento para el corazón o la tensión también se marca en Salud.", "h.disc": "Pacevo no sustituye el consejo médico. Ante la duda, consulta a un profesional sanitario.",
    "h.none": "Nada que señalar, estoy bien de salud",
    "f.terrMulti": "varias opciones posibles",
    "notif.title": "Notificaciones", "notif.workout": "Recordatorios de sesión", "notif.goal": "Objetivos logrados", "notif.league": "Clasificación de liga", "notif.coach": "Consejos del entrenador IA", "notif.save": "Guardar preferencias", "notif.news": "Resumen del lunes por la mañana", "notif.newsHint": "La semana del running y el trail, una vez por semana, y un mensaje cuando abran las suscripciones.", "notif.newsOff": "Ya no recibes el resumen semanal.",
    "double.title": "Dos sesiones al día", "double.checking": "Comprobando tu volumen y tu forma…", "double.checkFail": "No se puede comprobar ahora — el ajuste está guardado y el entrenador aplicará sus criterios.", "double.ok": "Listo: el entrenador podrá dividir una tirada suave en cuanto sea útil.", "double.blocked": "Guardado, pero el entrenador aún no doblará:", "double.kept": "Tu ajuste se conserva: en cuanto se resuelva, el plan se dividirá solo.", "double.noThreshold": "El doble UMBRAL (método noruego) queda fuera de alcance por ahora:", "double.hint": "El entrenador podrá dividir una tirada suave en dos (mañana + tarde) cuando tu volumen lo justifique. Mismo volumen, mejor asimilado — hasta entonces te dirá qué falta.", "privacy.lien": "Controles de privacidad", "privacy.lienHint": "Cuenta pública o privada, quién ve tus actividades, cuentas bloqueadas.", "privacy.private": "Cuenta privada", "privacy.privateHint": "Cada nuevo seguidor te envía una solicitud; sin tu permiso, solo ve tu nombre y tu foto. Solo tus amigos (os seguís mutuamente) pueden comentar.", "privacy.publicHint": "Cualquiera puede comentar las publicaciones que hagas visibles.",
    "double.seuilTitle": "Método noruego: doble umbral", "double.seuilHint": "Dos días por semana con dos sesiones de umbral (mañana y tarde), ambas por debajo del umbral. Solo para grandes volúmenes: el entrenador comprueba tu volumen y tu experiencia.", "double.seuilOk": "El entrenador pondrá dos días de doble umbral por semana, en cuanto tu frescura lo permita (ni puesta a punto ni recuperación).",
    "guard.title": "Tu entrenador afloja cuando estás cansado", "guard.desc": "No es una opción que haya que activar. En cuanto tu VFC baja, señalas un dolor, tu sensación sube o tu carga crece demasiado rápido, el entrenador quita intensidad de la semana: para todos, en cada replanificación.", "guard.voir": "Ver por qué en el calendario →",
    "gdpr.title": "Datos y privacidad", "gdpr.desc": "Conforme al RGPD, puedes recuperar todos tus datos en cualquier momento.", "gdpr.export": "Exportar mis datos (JSON)", "gdpr.exporting": "Exportando…", "gdpr.privacy": "Política de privacidad", "gdpr.delPre": "Para borrar tu cuenta y todos tus datos tú mismo, ve a ", "gdpr.delLien": "Ajustes › Cuenta", "gdpr.delPost": " (borrado inmediato).",
    "goals.title": "Mis objetivos", "goals.summary": "{a} en curso · {b} logrados", "goals.new": "Nuevo objetivo", "goals.type": "Tipo", "goals.name": "Nombre", "goals.namePhRace": "Maratón de París 2027", "goals.namePhOther": "Objetivo semanal", "goals.targetVal": "Valor objetivo ({unit})", "goals.targetValPh": "42.2", "goals.targetDate": "Fecha objetivo", "goals.create": "Crear objetivo", "goals.emptyTitle": "Ningún objetivo definido", "goals.emptyDesc": "Fíjate una carrera objetivo, un volumen semanal…", "goals.achieved": "Logrado ✓", "goals.past": "Pasado", "goals.context": "Contexto actual", "goals.ctxMonth": "km este mes", "goals.ctxYear": "km este año", "goals.ctxStreak": "días seguidos",
    "gt.race": "Carrera objetivo", "gt.weekly": "Km semanal", "gt.monthly": "Km mensual", "gt.pace": "Ritmo objetivo", "gt.weight": "Peso objetivo",
    "perf.title": "Datos de rendimiento", "perf.vma": "VAM", "perf.maxHr": "FC Máx", "perf.restHr": "FC Reposo", "perf.lt": "Umbral láctico",
    "perf.vmaWarn": "VAM estimada a partir de tus mejores sesiones (sin test registrado). Haz un test de VAM para ritmos y predicciones exactas.",
    "perf.vmaWarnSansTest": "VAM estimada a partir de tus sesiones, sin medición registrada.",
    "perf.testPerime.age": "Tu test de VAM del {d} tiene más de {n} días: ya no marca tus ritmos.",
    "perf.testPerime.arret": "Tu test de VAM del {d} es anterior a tu último parón: ya no marca tus ritmos.",
    "perf.testPerime.blessure": "Tu test de VAM del {d} es anterior a tu último dolor declarado: ya no marca tus ritmos.",
    "perf.testPerime.sans-date": "Tu test de VAM no tiene fecha: ya no marca tus ritmos.",
    "perf.refaisTest": "Haz un nuevo test de VAM para ajustarlos.",
    "perf.testApresDouleur": "Se te propondrá un nuevo test cuando el dolor haya pasado.",
    "perf.aRemesurer": "VAM por volver a medir: desde tu vuelta, ninguna sesión ha medido aún tu forma.",
    "perf.emptyDescSansTest": "Tus sesiones aún no permiten estimar tu VAM.",
    "perf.predDescTestSansTest": "Estimadas a partir de tu VAM registrada.",
    "perf.predDescSessSansTest": "Estimadas a partir de tu VAM (tus sesiones recientes).",
    "perf.predDescCurveSansTest": "Estimadas a partir de tus MEJORES ESFUERZOS medidos (curva de ritmos). Sin un esfuerzo máximo reciente pueden subestimar tu nivel.",
    "perf.vo2est": "VO2máx estimado", "perf.vo2from": "Según {sources}", "perf.emptyTitle": "Sin datos de rendimiento", "perf.emptyDesc": "Haz el test de VAM (al registrarte o en Ajustes) para calibrarlo todo",
    "perf.predTitle": "Predicciones de tiempo", "perf.vo2trend": "Tendencia VO2máx", "perf.predGraph": "Tendencia de ritmos previstos", "perf.predDescTest": "Estimadas a partir de tu VAM (test). Un test reciente = predicciones más exactas.", "perf.predDescSess": "Estimadas a partir de tu VAM (tus sesiones recientes). Un test reciente = predicciones más exactas.", "perf.predDescGarmin": "Basadas en tu VO2máx de Garmin (medida por tu reloj) — mucho más fiable que una estimación.", "perf.predDescCurve": "Estimadas a partir de tus MEJORES ESFUERZOS medidos (curva de ritmos). Sin un esfuerzo máximo reciente subestiman: un test las recalibraría.",
    "perf.zonesInconnues": "Zonas cardíacas no disponibles: todavía no se conoce tu FC máxima. Conecta un reloj con sensor cardíaco (Sincronizar reloj): su FC máxima, o tu pico en una sesión intensa, la dará.", "perf.zonesPanne": "Zonas cardíacas no disponibles por el momento: no se ha podido leer tu FC máxima. Vuelve a intentarlo en un momento.", "perf.zonesTitle": "Zonas de frecuencia cardíaca", "perf.maxHrLabel": "FC máx: {n} ppm", "perf.pacesTitle": "Ritmos de referencia",
    "perf.loadTitle": "Forma y carga", "perf.fitness": "Condición", "perf.fatigue": "Fatiga", "perf.form": "Forma", "perf.loadHint": "Condición = forma de fondo · Fatiga = carga reciente · Forma = frescura (positivo = fresco).", "perf.thresholdPace": "Ritmo umbral",
    "zone.z1": "Recuperación", "zone.z1d": "Recuperación activa, ultra-resistencia", "zone.z2": "Aeróbico", "zone.z2d": "Base aeróbica, tiradas largas", "zone.z3": "Tempo", "zone.z3d": "Ritmo de maratón, tempo", "zone.z4": "Umbral", "zone.z4d": "Umbral láctico, intervalos", "zone.z5": "VO2máx", "zone.z5d": "Esfuerzo máximo, VAM",
    "pace.z2": "Z2 (resistencia)", "pace.tempo": "Tempo (Z3-Z4)", "pace.seuil": "Umbral (Z4)", "pace.vma": "VAM (Z5)",
    "shoes.title": "Mi Garaje", "shoes.unknown": "Kilometraje desconocido", "shoes.kmSet": "Indica los km recorridos", "shoes.kmPh": "km", "shoes.dropLabel": "de drop", "shoes.stackLabel": "de mediasuela", "shoes.fromCatalogue": "Medidas tomadas de la ficha de Pacevo: {cotes}.", "shoes.count": "{n} par activo", "shoes.countP": "{n} pares activos", "shoes.new": "Nuevo par", "shoes.brand": "Marca", "shoes.brandPh": "Nike, Hoka, Salomon…", "shoes.model": "Modelo", "shoes.modelPh": "Vaporfly 3, Speedgoat…", "shoes.life": "Vida útil (km)", "shoes.buyDate": "Fecha de compra", "shoes.addGarage": "Añadir al garaje", "shoes.suggestHint": "Empieza a escribir la marca y el modelo — te sugerimos modelos populares.", "shoes.emptyTitle": "Ninguna zapatilla en el garaje", "shoes.emptyDesc": "Añade tus pares para seguir su kilometraje", "shoes.replace": "Reemplazar", "shoes.watch": "Vigilar", "shoes.good": "Buen estado", "shoes.km": "{cur} km recorridos · {rem} km restantes",
    "sub.title": "Suscripción actual", "sub.plan": "Plan {tier}", "sub.active": "✓ Activo", "sub.free": "Gratis", "sub.essaiBadge": "Prueba", "sub.inclus": "Lo que incluye tu plan", "sub.comparer": "Comparar los planes",
    "sub.renouvelle": "Próximo cobro el {d}", "sub.annule": "Cancelada — tu acceso sigue abierto hasta el {d}", "sub.essaiApple": "Prueba gratuita hasta el {d}: para que no se te cobre, cancela al menos 24 horas antes.", "sub.renouvelleApple": "Renovación el {d} (Apple puede cobrar hasta 24 horas antes).", "sub.essaiStore": "Prueba gratuita hasta el {d}", "sub.renouvelleStore": "Renovación el {d}", "sub.essai": "Prueba gratuita hasta el {d}, sin ningún cobro antes", "sub.echec": "Tu último pago ha fallado. Actualiza tu tarjeta para no perder el acceso.", "sub.manage": "Gestionar mi suscripción", "sub.manageDesc": "Pasar a la tarifa anual o mensual, actualizar tu tarjeta, descargar facturas o cancelar.", "sub.manageCta": "Abrir mi área de facturación", "sub.manageOpening": "Abriendo…", "sub.manageErr": "No se ha podido abrir el área de facturación. Inténtalo dentro de un momento.", "sub.cancelNote": "Si cancelas, tu acceso sigue abierto hasta el final del periodo ya pagado — después no se cobra nada.", "sub.secure": "Pagos y facturación gestionados por Stripe. Pacevo nunca ve el número de tu tarjeta.", "sub.goPro": "Pasar a Premium", "sub.unlock": "Desbloquea el módulo IA", "sub.perMonth": "/mes", "sub.yearly": "{an}/año · {mois} meses gratis", "sub.trial": "Ver los planes: te quedan {n} días de prueba", "sub.voir": "Ver los planes", "sub.venteFermee": "Las suscripciones de pago aún no están abiertas. Tu cuenta gratuita sigue disponible.",
    "resil.raccourci": "Cancelar", "resil.apple": "Suscrito en iPhone: abrir mis suscripciones de Apple", "resil.google": "Suscrito en Android: abrir mis suscripciones de Google Play", "resil.title": "Cancelar mi suscripción", "resil.desc": "Puedes poner fin a tu suscripción en cualquier momento, sin coste y sin justificarte.", "resil.cta": "Cancelar mi suscripción", "resil.recapTitle": "Resumen antes de cancelar", "resil.recapContrat": "Contrato: suscripción {f}.", "resil.recapFin": "Tu acceso sigue abierto hasta el {d}. No se cobra nada después de esa fecha.", "resil.recapFinInconnue": "Tu acceso sigue abierto hasta el final del periodo ya pagado. No se cobra nada después.", "resil.recapEffets": "Después, tu cuenta pasa al nivel gratuito: no se borra nada y tus actividades se siguen sincronizando.", "resil.recapEmail": "Recibirás una confirmación por correo en {email}.", "resil.confirm": "Confirmar la cancelación", "resil.sending": "Enviando…", "resil.ok": "Hecho: tu cancelación está registrada.", "resil.okFin": "Tu acceso sigue abierto hasta el {d}, sin ningún cobro después.", "resil.okEmail": "Te hemos enviado una confirmación a {email}.", "resil.err": "No se ha podido registrar tu cancelación. Inténtalo dentro de un momento o escríbenos a {email}.", "resil.retour": "Volver", "resil.store": "¿Te suscribiste en la app iOS o Android? Se cancela en la gestión de suscripciones de tu cuenta: en iPhone, Ajustes → tu nombre → Suscripciones; en Android, Play Store → tu foto → Pagos y suscripciones → Suscripciones.",
    "retr.title": "Derecho de desistimiento", "retr.descEssaiStore": "Empezaste tu prueba gratuita el {d} en la aplicación. Puedes desistir del contrato hasta el {fin} inclusive, sin justificarte: no se ha cobrado nada.", "retr.okEssaiApple": "No se ha cobrado nada: no hay nada que reembolsar. Para que no se te cobre, detén la renovación en la gestión de suscripciones de los ajustes de tu cuenta de Apple al menos 24 horas antes de que termine la prueba.", "retr.okEssaiStore": "No se ha cobrado nada: no hay nada que reembolsar. Para que no se te cobre al terminar la prueba, detén la renovación en la gestión de suscripciones de tu cuenta.", "retr.descStore": "Contrataste tu suscripción el {d} en la aplicación. Puedes desistir hasta el {fin} inclusive, sin justificarte. El pago lo cobró la tienda de aplicaciones: el acuse de recibo te indicará cómo obtener el reembolso y qué hacer sin esperar.", "retr.okStore": "Tu solicitud está registrada. Lee el acuse de recibo hoy mismo: te indica cómo obtener el reembolso.", "retr.desc": "Contrataste tu suscripción el {d}. Puedes desistir hasta el {fin} inclusive, sin justificarlo: solo pagas la parte del servicio ya prestada y se te reembolsa el resto.", "retr.cta": "Desistir del contrato aquí", "retr.formTitle": "Confirmar tu desistimiento", "retr.nom": "Tu nombre y apellidos", "retr.contrat": "Contrato afectado: suscripción {f}, contratada el {d}.", "retr.accuse": "El acuse de recibo se enviará a {email}.", "retr.confirm": "Confirmar mi desistimiento", "retr.sending": "Enviando…", "retr.ok": "Hecho: tu desistimiento está registrado. Acabamos de enviar un acuse de recibo a {email}.", "retr.okSansAccuse": "Hecho: tu desistimiento está registrado. No se pudo enviar el acuse de recibo a {email}: haz una captura de esta pantalla y escríbenos a {contact} para recibirlo.", "retr.okApple": "Para obtener el reembolso, solicítalo también hoy mismo a Apple, desde el historial de compras de tu cuenta de Apple o escribiendo a rightofwithdrawal@apple.com: envía tu solicitud antes de que terminen los 14 días siguientes a la recepción del recibo de Apple.", "retr.okRembourse": "Reembolso: {m}, en un plazo máximo de 14 días, en tu medio de pago.", "retr.okRien": "No se había cobrado nada: no hay nada que reembolsar.", "retr.okManuel": "La parte no utilizada de tu pago se te reembolsará en un plazo máximo de 14 días.", "retr.err": "No se pudo enviar la solicitud. Vuelve a intentarlo en un momento o escríbenos a {email}.",
    "t.saveErr": "Error al guardar", "t.saveOk": "Perfil actualizado", "t.uploadErr": "Error al subir", "t.netErr": "Error de red", "t.goalsSql": "Los objetivos no están disponibles por ahora. Inténtalo más tarde.", "t.createErr": "Error al crear", "t.goalAdd": "Objetivo añadido", "t.goalDel": "Objetivo eliminado", "t.addErr": "Error al añadir", "t.shoeAdd": "Zapatilla añadida", "t.shoeDel": "Zapatilla retirada del garaje", "t.exportOk": "Tus datos se han exportado (JSON).", "t.exportErr": "Exportación fallida, inténtalo de nuevo.",
  },
  pt: {
    "tab.profile": "Perfil", "tab.goals": "Objetivos", "tab.performance": "Desempenho", "tab.shoes": "Ténis", "tab.subscription": "Subscrição",
    "common.save": "Guardar", "common.saving": "A guardar…", "common.cancel": "Cancelar", "common.add": "Adicionar",
    "hero.myProfile": "O meu perfil", "hero.score": "Pontuação {n}/100", "hero.streak": "{n} dia seguido", "hero.streakP": "{n} dias seguidos",
    "stat.kmYear": "Km corridos este ano", "stat.kmMonth": "Km corridos este mês", "stat.sessions": "Corridas este mês", "stat.longest": "Corrida mais longa",
    "split.title": "Por modalidade", "split.year": "este ano", "split.road": "Corrida de estrada", "split.trail": "Trail", "split.bike": "Ciclismo", "split.hike": "Caminhada",
    "split.note": "Os contadores acima incluem apenas a corrida — o mesmo valor que o teu treinador usa para dimensionar as sessões. Ciclismo e caminhada contam para a fadiga, não para o volume de corrida.",
    "pi.title": "Informações pessoais",
    "photo.title": "Foto de perfil", "photo.hint": "JPG, PNG, WebP · máx. 5 MB", "photo.uploading": "A enviar…", "photo.change": "Mudar foto",
    "f.kmDep": "Km por semana na inscrição", "f.longDep": "Treino mais longo do mês antes da inscrição (km)", "f.kmDepHint": "Serve para começar as tuas primeiras semanas. Os teus treinos reais substituem-no pouco a pouco.",
    "f.vol": "Volume semanal pretendido (km)", "f.volHint": "O plano aumenta pouco a pouco até este volume. Parte do que corres hoje, com algumas semanas mais leves.", "f.fcMax": "FC máx (bpm)", "f.fcRepos": "FC repouso (bpm)", "f.fcHint": "Se as conheceres. Caso contrário, o coach usa a FC mais alta registada pelo relógio e a FC de repouso.", "t.bornes": "«{champ}»: entre {min} e {max}, ou deixa vazio.",
    "f.name": "Nome completo", "f.age": "Idade", "t.ageMin": "O Pacevo é só para maiores de idade: a idade deve ser de 18 anos ou mais.", "f.height": "Altura (cm)", "f.weight": "Peso (kg)", "f.genre": "Género (opcional)", "f.genreM": "Homem", "f.genreF": "Mulher", "f.genreA": "Outro", "f.genreVide": "Não indicado", "f.lang": "Idioma", "f.bio": "Bio curta", "f.bioPh": "Corredor de trail apaixonado, objetivo UTMB 2027…", "f.warmup": "⏱️ Aquecimento habitual", "f.cooldown": "Retorno à calma habitual", "f.wcHint": "Define o aquecimento e o retorno à calma (frequência cardíaca fácil, Z1) das sessões enviadas para o teu relógio. A parte principal mantém os ritmos exatos.", "f.longMode": "Sessões longas", "f.longRun": "A correr", "f.longBike": "De bicicleta", "f.longHint": "De bicicleta, o treino longo faz-se sem o impacto da corrida. Conta como um dos teus treinos da semana.",
    "f.exp": "Experiência a correr", "f.exp0": "< 1 ano", "f.exp1": "1 ano", "f.exp2": "2 anos", "f.exp4": "3-5 anos", "f.exp8": "6-10 anos", "f.exp12": "10+ anos", "f.expHint": "O teu coração adapta-se em semanas, os teus tendões em anos. O teu plano usa isto para limitar a carga e o risco de lesões por excesso.", "f.terr": "Terreno habitual", "f.terrHint": "Na areia ou na montanha, o ritmo por km não diz nada: o treinador passa para frequência cardíaca e duração.", "f.elev": "Relação com o desnível", "f.elevEvite": "Evito-o", "f.elevModere": "Moderado", "f.elevAime": "Gosto", "f.elevSpec": "O meu terreno", "f.elevHint": "Define o peso das subidas e do desnível nas tuas semanas.",
    "f.q30": "Consegues correr 30 minutos sem parar?", "f.q30Oui": "Sim", "f.q30Non": "Ainda não", "f.q30Hint": "«Ainda não»: o teu plano segue o programa de caminhada e corrida, sem teste de VMA, até correres 30 minutos seguidos.",
    "f.sansObj": "Quando não tens objetivo", "f.sansObjCoach": "O treinador decide", "f.sansObjFootings": "Só corridas fáceis", "f.sansObjVitesse": "Um pouco de velocidade", "f.sansObjHint": "Só conta quando não preparas nenhuma prova. Um pouco de velocidade: no máximo uma sessão rápida por semana. Com um objetivo, o treinador retoma a preparação. «Só corridas fáceis»: também nenhum novo teste de VMA; só o primeiro, se ainda não foi feito, continua a ser pedido.",
    "f.dpw": "Corridas por semana", "f.dpwHint": "Um plano que não consegues seguir não serve: o treinador nunca ultrapassa este número.", "f.days": "Dias disponíveis", "f.daysHint": "Desmarca os dias em que correr é impossível.", "f.dayShort": "D,S,T,Q,Q,S,S",
    "h.title": "Saúde e antecedentes", "h.sub": "Privado. Algumas respostas alteram o teu plano: menos intensidade, uma progressão mais lenta, reforço sem saltos ou nenhuma corrida até um médico autorizar. As outras não o alteram.", "h.cond": "O teu estado de saúde", "h.inj": "Zonas de lesão recorrentes", "h.notes": "Mais alguma coisa a assinalar?", "h.notesPh": "Uma operação de há anos, palmilhas…", "h.notesAide": "Esta nota não altera o teu plano. Se um médico te disse para evitares ou limitares o esforço, indica-o em Saúde, no questionário de aptidão. Um tratamento para o coração ou a tensão também se assinala em Saúde.", "h.disc": "A Pacevo não substitui aconselhamento médico. Na dúvida, consulta um profissional de saúde.",
    "h.none": "Nada a assinalar, estou de boa saúde",
    "f.terrMulti": "várias opções possíveis",
    "notif.title": "Notificações", "notif.workout": "Lembretes de sessão", "notif.goal": "Objetivos alcançados", "notif.league": "Classificação da liga", "notif.coach": "Conselhos do treinador IA", "notif.save": "Guardar preferências", "notif.news": "Resumo de segunda de manhã", "notif.newsHint": "A semana da corrida e do trail, uma vez por semana, e uma mensagem na abertura das subscrições.", "notif.newsOff": "Já não recebes o resumo semanal.",
    "double.title": "Duas sessões por dia", "double.checking": "A verificar o teu volume e a tua forma…", "double.checkFail": "Não é possível verificar agora — a definição está guardada e o treinador aplicará os seus critérios.", "double.ok": "Tudo certo: o treinador poderá dividir um treino leve assim que for útil.", "double.blocked": "Guardado, mas o treinador ainda não vai duplicar:", "double.kept": "A tua definição fica guardada: assim que isto for resolvido, o plano divide-se sozinho.", "double.noThreshold": "O duplo LIMIAR (método norueguês) está fora de alcance por agora:", "double.hint": "O treinador pode dividir um treino leve em dois (manhã + tarde) quando o teu volume o justificar. Mesmo volume, melhor absorvido — até lá dir-te-á o que falta.", "privacy.lien": "Controlos de privacidade", "privacy.lienHint": "Conta pública ou privada, quem vê as tuas atividades, contas bloqueadas.", "privacy.private": "Conta privada", "privacy.privateHint": "Cada novo seguidor envia-te um pedido; sem o teu acordo, só vê o teu nome e a tua foto. Só os teus amigos (seguem-se mutuamente) podem comentar.", "privacy.publicHint": "Qualquer pessoa pode comentar as publicações que tornares visíveis.",
    "double.seuilTitle": "Método norueguês: duplo limiar", "double.seuilHint": "Dois dias por semana com duas sessões de limiar (manhã e tarde), ambas abaixo do limiar. Só para grandes volumes: o treinador verifica o teu volume e a tua experiência.", "double.seuilOk": "O treinador vai marcar dois dias de duplo limiar por semana, assim que a tua frescura o permitir (sem afinamento nem recuperação).",
    "guard.title": "O teu treinador alivia quando estás cansado", "guard.desc": "Não é uma opção para ativar. Assim que a tua VFC desce, assinalas uma dor, a tua perceção sobe ou a tua carga cresce depressa demais, o treinador retira intensidade da semana — para toda a gente, em cada replaneamento.", "guard.voir": "Ver porquê no calendário →",
    "gdpr.title": "Dados e privacidade", "gdpr.desc": "Em conformidade com o RGPD, podes recuperar todos os teus dados a qualquer momento.", "gdpr.export": "Exportar os meus dados (JSON)", "gdpr.exporting": "A exportar…", "gdpr.privacy": "Política de privacidade", "gdpr.delPre": "Para apagares a tua conta e todos os teus dados, vai a ", "gdpr.delLien": "Definições › Conta", "gdpr.delPost": " (apagamento imediato).",
    "goals.title": "Os meus objetivos", "goals.summary": "{a} em curso · {b} alcançados", "goals.new": "Novo objetivo", "goals.type": "Tipo", "goals.name": "Nome", "goals.namePhRace": "Maratona de Paris 2027", "goals.namePhOther": "Objetivo semanal", "goals.targetVal": "Valor-alvo ({unit})", "goals.targetValPh": "42.2", "goals.targetDate": "Data-alvo", "goals.create": "Criar objetivo", "goals.emptyTitle": "Nenhum objetivo definido", "goals.emptyDesc": "Define uma prova-alvo, um volume semanal…", "goals.achieved": "Alcançado ✓", "goals.past": "Passado", "goals.context": "Contexto atual", "goals.ctxMonth": "km este mês", "goals.ctxYear": "km este ano", "goals.ctxStreak": "dias seguidos",
    "gt.race": "Prova-alvo", "gt.weekly": "Km semanal", "gt.monthly": "Km mensal", "gt.pace": "Ritmo-alvo", "gt.weight": "Peso-alvo",
    "perf.title": "Dados de desempenho", "perf.vma": "VAM", "perf.maxHr": "FC Máx", "perf.restHr": "FC Repouso", "perf.lt": "Limiar de lactato",
    "perf.vmaWarn": "VAM estimada a partir das tuas melhores sessões (sem teste registado). Faz um teste de VAM para ritmos e previsões exatas.",
    "perf.vmaWarnSansTest": "VAM estimada a partir das tuas sessões, sem medição registada.",
    "perf.testPerime.age": "O teu teste de VAM de {d} tem mais de {n} dias: já não define os teus ritmos.",
    "perf.testPerime.arret": "O teu teste de VAM de {d} é anterior à tua última paragem: já não define os teus ritmos.",
    "perf.testPerime.blessure": "O teu teste de VAM de {d} é anterior à tua última dor declarada: já não define os teus ritmos.",
    "perf.testPerime.sans-date": "O teu teste de VAM não tem data: já não define os teus ritmos.",
    "perf.refaisTest": "Faz um novo teste de VAM para os acertar.",
    "perf.testApresDouleur": "Um novo teste ser-te-á proposto quando a dor tiver passado.",
    "perf.aRemesurer": "VAM por voltar a medir: desde o teu regresso, nenhuma sessão mediu ainda a tua forma.",
    "perf.emptyDescSansTest": "As tuas sessões ainda não permitem estimar a tua VAM.",
    "perf.predDescTestSansTest": "Estimadas a partir da tua VAM registada.",
    "perf.predDescSessSansTest": "Estimadas a partir da tua VAM (as tuas sessões recentes).",
    "perf.predDescCurveSansTest": "Estimadas a partir dos teus MELHORES ESFORÇOS medidos (curva de ritmos). Sem um esforço máximo recente podem subestimar o teu nível.",
    "perf.vo2est": "VO2máx estimado", "perf.vo2from": "Segundo {sources}", "perf.emptyTitle": "Sem dados de desempenho", "perf.emptyDesc": "Faz o teste de VAM (no registo ou nas Definições) para calibrar tudo",
    "perf.predTitle": "Previsões de tempo", "perf.vo2trend": "Tendência VO2máx", "perf.predGraph": "Tendência dos ritmos previstos", "perf.predDescTest": "Estimadas a partir da tua VAM (teste). Um teste recente = previsões mais exatas.", "perf.predDescSess": "Estimadas a partir da tua VAM (as tuas sessões recentes). Um teste recente = previsões mais exatas.", "perf.predDescGarmin": "Baseadas na tua VO2máx Garmin (medida pelo teu relógio) — muito mais fiável que uma estimativa.", "perf.predDescCurve": "Estimadas a partir dos teus MELHORES ESFORÇOS medidos (curva de ritmos). Sem um esforço máximo recente subestimam: um teste voltaria a calibrá-las.",
    "perf.zonesInconnues": "Zonas cardíacas indisponíveis: a tua FC máxima ainda não é conhecida. Liga um relógio com sensor cardíaco (Sincronizar relógio): a FC máxima dele, ou o teu pico numa sessão intensa, vai dá-la.", "perf.zonesPanne": "Zonas cardíacas momentaneamente indisponíveis: não foi possível ler a tua FC máxima. Tenta de novo daqui a pouco.", "perf.zonesTitle": "Zonas de frequência cardíaca", "perf.maxHrLabel": "FC máx: {n} bpm", "perf.pacesTitle": "Ritmos de referência",
    "perf.loadTitle": "Forma e carga", "perf.fitness": "Condição", "perf.fatigue": "Fadiga", "perf.form": "Forma", "perf.loadHint": "Condição = forma de fundo · Fadiga = carga recente · Forma = frescura (positivo = fresco).", "perf.thresholdPace": "Ritmo limiar",
    "zone.z1": "Recuperação", "zone.z1d": "Recuperação ativa, ultra-resistência", "zone.z2": "Aeróbico", "zone.z2d": "Base aeróbica, treinos longos", "zone.z3": "Tempo", "zone.z3d": "Ritmo de maratona, tempo", "zone.z4": "Limiar", "zone.z4d": "Limiar de lactato, intervalos", "zone.z5": "VO2máx", "zone.z5d": "Esforço máximo, VAM",
    "pace.z2": "Z2 (resistência)", "pace.tempo": "Tempo (Z3-Z4)", "pace.seuil": "Limiar (Z4)", "pace.vma": "VAM (Z5)",
    "shoes.title": "A minha Garagem", "shoes.unknown": "Quilometragem desconhecida", "shoes.kmSet": "Indica os km percorridos", "shoes.kmPh": "km", "shoes.dropLabel": "de drop", "shoes.stackLabel": "de entressola", "shoes.fromCatalogue": "Medidas retiradas da ficha Pacevo: {cotes}.", "shoes.count": "{n} par ativo", "shoes.countP": "{n} pares ativos", "shoes.new": "Novo par", "shoes.brand": "Marca", "shoes.brandPh": "Nike, Hoka, Salomon…", "shoes.model": "Modelo", "shoes.modelPh": "Vaporfly 3, Speedgoat…", "shoes.life": "Vida útil (km)", "shoes.buyDate": "Data de compra", "shoes.addGarage": "Adicionar à garagem", "shoes.suggestHint": "Começa a escrever a marca e o modelo — sugerimos modelos populares.", "shoes.emptyTitle": "Nenhum ténis na garagem", "shoes.emptyDesc": "Adiciona os teus pares para seguir a quilometragem", "shoes.replace": "Substituir", "shoes.watch": "Vigiar", "shoes.good": "Bom estado", "shoes.km": "{cur} km percorridos · {rem} km restantes",
    "sub.title": "Subscrição atual", "sub.plan": "Plano {tier}", "sub.active": "✓ Ativo", "sub.free": "Gratuito", "sub.essaiBadge": "Teste", "sub.inclus": "O que inclui o teu plano", "sub.comparer": "Comparar os planos",
    "sub.renouvelle": "Próxima cobrança a {d}", "sub.annule": "Cancelada — o teu acesso fica aberto até {d}", "sub.essaiApple": "Teste grátis até {d}: para não seres cobrado, cancela pelo menos 24 horas antes.", "sub.renouvelleApple": "Renovação a {d} (a Apple pode cobrar até 24 horas antes).", "sub.essaiStore": "Teste grátis até {d}", "sub.renouvelleStore": "Renovação a {d}", "sub.essai": "Teste grátis até {d}, sem qualquer cobrança antes", "sub.echec": "O teu último pagamento falhou. Atualiza o cartão para não perderes o acesso.", "sub.manage": "Gerir a minha subscrição", "sub.manageDesc": "Passar à tarifa anual ou mensal, atualizar o cartão, obter as faturas ou cancelar.", "sub.manageCta": "Abrir a minha área de faturação", "sub.manageOpening": "A abrir…", "sub.manageErr": "Não foi possível abrir a área de faturação. Tenta daqui a pouco.", "sub.cancelNote": "Se cancelares, o acesso fica aberto até ao fim do período já pago — depois não há qualquer cobrança.", "sub.secure": "Pagamentos e faturação geridos pela Stripe. A Pacevo nunca vê o número do teu cartão.", "sub.goPro": "Passar ao Premium", "sub.unlock": "Desbloqueia o módulo IA", "sub.perMonth": "/mês", "sub.yearly": "{an}/ano · {mois} meses grátis", "sub.trial": "Ver os planos: restam-te {n} dias de teste", "sub.voir": "Ver os planos", "sub.venteFermee": "As subscrições pagas ainda não estão abertas. A tua conta gratuita continua disponível.",
    "resil.raccourci": "Cancelar", "resil.apple": "Subscrito no iPhone: abrir as minhas subscrições Apple", "resil.google": "Subscrito no Android: abrir as minhas subscrições Google Play", "resil.title": "Cancelar a minha subscrição", "resil.desc": "Podes terminar a tua subscrição a qualquer momento, sem custos e sem justificação.", "resil.cta": "Cancelar a minha subscrição", "resil.recapTitle": "Resumo antes de cancelar", "resil.recapContrat": "Contrato: subscrição {f}.", "resil.recapFin": "O teu acesso fica aberto até {d}. Nada é cobrado depois dessa data.", "resil.recapFinInconnue": "O teu acesso fica aberto até ao fim do período já pago. Nada é cobrado depois.", "resil.recapEffets": "Depois, a tua conta passa ao nível gratuito: nada é apagado e as tuas atividades continuam a sincronizar.", "resil.recapEmail": "Vais receber uma confirmação por e-mail em {email}.", "resil.confirm": "Confirmar o cancelamento", "resil.sending": "A enviar…", "resil.ok": "Feito: o teu cancelamento está registado.", "resil.okFin": "O teu acesso fica aberto até {d}, sem qualquer cobrança depois.", "resil.okEmail": "Enviámos uma confirmação para {email}.", "resil.err": "Não foi possível registar o teu cancelamento. Tenta daqui a pouco ou escreve-nos para {email}.", "resil.retour": "Voltar", "resil.store": "Subscreveste na app iOS ou Android? Cancela-se na gestão de subscrições da tua conta: no iPhone, Definições → o teu nome → Subscrições; no Android, Play Store → a tua foto → Pagamentos e subscrições → Subscrições.",
    "retr.title": "Direito de retratação", "retr.descEssaiStore": "Começaste o teu teste gratuito a {d} na aplicação. Podes retratar-te do contrato até {fin}, inclusive, sem justificação: nada foi cobrado.", "retr.okEssaiApple": "Nada foi cobrado: não há nada a reembolsar. Para não seres cobrado, para a renovação na gestão de subscrições das definições da tua conta Apple pelo menos 24 horas antes do fim do teste.", "retr.okEssaiStore": "Nada foi cobrado: não há nada a reembolsar. Para não seres cobrado no fim do teste, para a renovação na gestão de subscrições da tua conta.", "retr.descStore": "Fizeste a tua subscrição a {d} na aplicação. Podes retratar-te até {fin}, inclusive, sem justificação. O pagamento foi cobrado pela loja de aplicações: o aviso de receção indica-te como obter o reembolso e o que fazer sem esperar.", "retr.okStore": "O teu pedido está registado. Lê o aviso de receção ainda hoje: indica-te como obter o reembolso.", "retr.desc": "Fizeste a tua subscrição a {d}. Podes retratar-te até {fin}, inclusive, sem justificação: pagas apenas a parte do serviço já prestada e o resto é reembolsado.", "retr.cta": "Retratar-me do contrato aqui", "retr.formTitle": "Confirmar a tua retratação", "retr.nom": "O teu nome completo", "retr.contrat": "Contrato em causa: subscrição {f}, feita a {d}.", "retr.accuse": "O aviso de receção será enviado para {email}.", "retr.confirm": "Confirmar a minha retratação", "retr.sending": "A enviar…", "retr.ok": "Feito: a tua retratação está registada. Acabámos de enviar um aviso de receção para {email}.", "retr.okSansAccuse": "Feito: a tua retratação está registada. Não foi possível enviar o aviso de receção para {email}: faz uma captura deste ecrã e escreve-nos para {contact} para o receberes.", "retr.okApple": "Para seres reembolsado, pede-o também hoje mesmo à Apple, no histórico de compras da tua conta Apple ou escrevendo para rightofwithdrawal@apple.com: envia o teu pedido antes de terminarem os 14 dias seguintes à receção do recibo da Apple.", "retr.okRembourse": "Reembolso: {m}, no prazo máximo de 14 dias, no teu meio de pagamento.", "retr.okRien": "Não tinha sido cobrado nenhum valor: não há nada a reembolsar.", "retr.okManuel": "A parte não utilizada do teu pagamento será reembolsada no prazo máximo de 14 dias.", "retr.err": "Não foi possível enviar o pedido. Tenta novamente daqui a pouco ou escreve-nos para {email}.",
    "t.saveErr": "Erro ao guardar", "t.saveOk": "Perfil atualizado", "t.uploadErr": "Erro no envio", "t.netErr": "Erro de rede", "t.goalsSql": "Os objetivos não estão disponíveis de momento. Tenta mais tarde.", "t.createErr": "Erro ao criar", "t.goalAdd": "Objetivo adicionado", "t.goalDel": "Objetivo eliminado", "t.addErr": "Erro ao adicionar", "t.shoeAdd": "Ténis adicionado", "t.shoeDel": "Ténis removido da garagem", "t.exportOk": "Os teus dados foram exportados (JSON).", "t.exportErr": "Exportação falhou, tenta novamente.",
  },
};

// ── Types ─────────────────────────────────────────────────────────────────────
/** Kilomètres par discipline. Le trail est de la COURSE, mais séparé de la route :
 *  l'effort n'est pas comparable, et les additionner masque les deux. */
export interface SportSplit { road: number; trail: number; bike: number; hike: number }

interface Stats {
  /** Course à pied uniquement (route + trail) — le chiffre qu'utilise aussi le coach. */
  // `null` partout : les séances n'ont pas pu être lues (le bandeau de panne le dit) — un tiret,
  // jamais « 0 km » ni « 0 jour » sous le bandeau (relecture du 16/12/2026).
  kmYear: number | null;
  kmMonth: number | null;
  sessionsMonth: number | null;
  /** Plus longue COURSE : une sortie vélo de 62 km n'est pas un record de coureur. */
  longestRun: number | null;
  streak: number | null;
  bySport?: { year: SportSplit; month: SportSplit } | null;
}

interface Goal {
  id: string;
  user_id: string;
  type: "race" | "weekly_km" | "monthly_km" | "pace" | "weight";
  label: string;
  target_value: number;
  current_value: number;
  target_date?: string;
  achieved: boolean;
  created_at: string;
}

interface Shoe {
  id: string;
  brand: string;
  model: string;
  current_km: number;
  max_km: number;
  purchase_date?: string;
  notes?: string;
}

// ── HR Zone calculator ────────────────────────────────────────────────────────
function calcZones(maxHr: number, tr: Tr) {
  const teintes = [
    { color: "bg-blue-400", textColor: "text-blue-700" },
    { color: "bg-green-400", textColor: "text-green-700" },
    { color: "bg-yellow-400", textColor: "text-yellow-700" },
    { color: "bg-orange-500", textColor: "text-orange-700" },
    { color: "bg-red-500", textColor: "text-red-700" },
  ];
  // La même échelle que les Cours et Enregistrer (`lib/coach/zonesFc`).
  return ZONES_FC.map(({ z }, i) => {
    const b = bornesZone(z, maxHr);
    return { z: `Z${z}`, name: tr(`zone.z${z}`), min: b.lo, max: b.hi, ...teintes[i], desc: tr(`zone.z${z}d`) };
  });
}

// Le nom de chaque onglet dans l'adresse (`?onglet=`) : « garage » et « abonnement » sont ceux
// des liens déjà envoyés (questionnaire de ressenti, rappel avant reconduction).
const ONGLET_ADRESSE: Record<string, string> = {
  profile: "profil", goals: "objectifs", performance: "performance", shoes: "garage", subscription: "abonnement",
};

// ── Goal types config (label traduit via labelKey) ─────────────────────────────
const GOAL_TYPES = [
  { value: "race", labelKey: "gt.race", icon: "", unit: "km" },
  { value: "weekly_km", labelKey: "gt.weekly", icon: "", unit: "km" },
  { value: "monthly_km", labelKey: "gt.monthly", icon: "", unit: "km" },
  { value: "pace", labelKey: "gt.pace", icon: "", unit: "min/km" },
  { value: "weight", labelKey: "gt.weight", icon: "", unit: "kg" },
];

// ── Sub-components ─────────────────────────────────────────────────────────────
// Un chiffre du bandeau : une cellule d'un même panneau, plus une carte par chiffre.
function StatCard({ label, value, unit }: {
  label: string; value: string | number; unit?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-white px-4 py-4 sm:px-5">
      <div className="text-[13px] leading-snug text-zinc-500">{label}</div>
      <div className="text-2xl font-semibold tabular-nums text-zinc-900">
        {value}{unit && <span className="ml-1 text-sm font-medium text-zinc-500">{unit}</span>}
      </div>
    </div>
  );
}

function ProgressRing({ pct, size = 80, stroke = 8, color = "#16a34a" }: {
  pct: number; size?: number; stroke?: number; color?: string;
}) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.min(pct, 1));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e4e4e7" strokeWidth={stroke} />
      <motion.circle
        cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={circ} strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        initial={{ strokeDashoffset: circ }}
        animate={{ strokeDashoffset: offset }}
        transition={{ duration: 1, ease: "easeOut" }}
      />
    </svg>
  );
}

function Toggle({ enabled, onToggle, label }: { enabled: boolean; onToggle: () => void; label: string }) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-zinc-100 last:border-0">
      <span className="text-sm text-zinc-700">{label}</span>
      <button onClick={onToggle}
        className={`relative w-11 h-6 rounded-full transition-colors ${enabled ? "bg-emerald-500" : "bg-zinc-300"}`}>
        <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${enabled ? "translate-x-5" : ""}`} />
      </button>
    </div>
  );
}

// Autocomplétion du garage : toutes les générations de chaque gamme, prolongées par le
// catalogue du comparateur (lib/gear/modelesChaussures) — plus une liste figée à la main.

// ── Main Component ─────────────────────────────────────────────────────────────
/** La légende des prédictions de chrono. Un coureur exempté du test VMA (avis médical attendu,
 *  marche-course) lit la variante SANS invitation au test (17/11/2026). */
export function clePredictions(source: VmaSource, testVmaExclu: boolean): string {
  const cle = source === "test" ? "perf.predDescTest" : source === "vo2max" ? "perf.predDescGarmin" : source === "courbe" ? "perf.predDescCurve" : "perf.predDescSess";
  return testVmaExclu && cle !== "perf.predDescGarmin" ? `${cle}SansTest` : cle;
}

/** Les réglages facultatifs du plan, bornés comme les contraintes de la base (migrations 029 et 035). */
const FACULTATIFS = [
  { k: "km_semaine_declare", l: "f.kmDep", min: 0, max: 200 },
  { k: "longue_declaree_km", l: "f.longDep", min: 1, max: 100 },
  { k: "target_weekly_km", l: "f.vol", min: 5, max: 300 },
  { k: "max_hr", l: "f.fcMax", min: 101, max: 249 },
  { k: "resting_hr", l: "f.fcRepos", min: 26, max: 119 },
] as const;

/**
 * Le nombre tapé, ou `null` s'il ne se lit pas. ⚠️ JAMAIS UN CHAMP « NOMBRE » (relecture, 26/12/2026) : le navigateur y rend « » pour
 * « 40-45 », et la réponse s'effaçait sous un « Enregistré ».
 */
const facultatifLu = (k: string, texte: string): number | null => k === "km_semaine_declare" ? kmSaisis(texte) : k === "longue_declaree_km" ? longueSaisie(texte) : nombreSaisi(texte);
/** Ce qu'il a déclaré à l'inscription : montré à qui l'a donné ou vient de s'inscrire. */
const DU_DEPART: ReadonlySet<string> = new Set(["km_semaine_declare", "longue_declaree_km"]);

export function ProfileSettings({ profile, baseline, shoes, goals: initialGoals, stats, fitness, userId, etatAbo, sansObjectif = null, catalogue = [], charge = null, photoEnCours = null }: {
  /** Ma photo de profil déposée, pas encore visible des autres. */
  photoEnCours?: { url: string; statut: "attente" | "refusee" } | null;
  /** Les séances de la carte « État d'entraînement » (un an, comme l'accueil), la course préparée et le jour du coureur. */
  charge?: { seances: SeanceCharge[] | null; raceDate: string | null; aujourdhui: string } | null;
  /** Ce qu'il veut sans objectif (`user_settings.sansObjectif`), « illisible » en panne : la question est masquée. */
  sansObjectif?: ChoixSansObjectif | null | "illisible";
  profile: Record<string, unknown> | null;
  baseline: Record<string, unknown> | null;
  shoes: Record<string, unknown>[];
  goals: Record<string, unknown>[];
  stats: Stats;
  fitness?: { /** Ni prédiction ni allure : avis d'un médecin attendu, ou santé illisible. */ sansChrono?: SansChrono; estimatedVma: number | null; /** Demander un test (la course proche ne compte pas). */ testDemandeExclu?: boolean; vmaSource?: VmaSource; /** Test VMA à éviter (avis médical attendu, marche-course) : pas d'invitation. */ testVmaExclu?: boolean; /** Test VMA redemandé par le coureur (`lib/coach/testVmaDemande`) et le jour où le coach l'a posé. */ testDemande?: { demandeLe: string | null; prevuLe: string | null; passeLe?: string | null; jourVoulu?: string | null; aujourdhui?: string };
    /** Le test enregistré ne règle plus les allures (`testValable`, 16/12/2026), `null` s'il les règle. */ testPerime?: { date: string | null; raison: string; jours: number | null } | null;
    /** Après une coupure ou une blessure, aucune mesure depuis : la VMA est à remesurer. */ aRemesurer?: boolean;
    /** Une douleur est active (ou sa lecture en panne) : AUCUNE invitation au test à fond (16/12/2026). */ douleurActive?: boolean;
    /** Ce qui remesurera une VMA « à remesurer » (`modeRemesureDe`, même décision que le test). Absent : aucun effort décrit. */ remesure?: ModeRemesure;
    /** La FC max COMMUNE (`fcMaxDeLAthlete`), pas un simple pic. */ fcMax: number | null; /** Lecture de la FC max en panne. */ fcMaxPanne?: boolean; garminVo2max?: number | null;
    garmin?: { vo2max?: number | null; restingHR?: number | null; lthr?: number | null; thresholdPaceSecPerKm?: number | null; ctl?: number | null; atl?: number | null; vo2maxHistory?: { date: string; v: number }[] | null } | null };
  userId: string;
  /** État Stripe mémorisé par le webhook : prélèvement, résiliation, échec. */
  etatAbo?: EtatAbonnement | null;
  /**
   * Le catalogue du comparateur, réduit aux cotes.
   *
   * ⚠️ CE QUE ÇA RÉPARE. Le garage n'enregistrait que marque, modèle, durée de vie et
   * date d'achat : `drop_mm`, `stack_mm`, `weight_g` et `terrain` restaient NULS pour
   * tout le monde, alors que les colonnes existent depuis la première migration. Le
   * comparateur ne pouvait donc jamais prévenir d'une transition de drop brutale — il
   * ignorait le drop des paires déjà portées. Personne ne saisit un drop à la main.
   */
  catalogue?: ModeleLeger[];
}) {
  /**
   * ⚠️ CHAQUE LIBELLÉ EST RELIÉ À SON CHAMP. Sans `htmlFor`/`id`, un lecteur d'écran
   * annonce le `placeholder` — ou rien — à la place du libellé affiché, et cliquer le
   * texte ne place pas le curseur. `useId()` plutôt qu'un identifiant écrit à la main :
   * ce composant se rend dans plusieurs onglets, deux instances entreraient en collision.
   */
  const cid = useId();
  const { lang, setLang, t: tDico } = useT();
  // Dans l'appli des stores : « ios » ou « android », connu après le montage (voir la résiliation).
  const plateforme = usePlateformeNative();
  /**
   * OUVERTURE DU PORTAIL DE FACTURATION STRIPE.
   *
   * ⚠️ CE BOUTON N'EXISTAIT PAS, et c'est le trou le plus coûteux de la chaîne de
   * paiement. La route `/api/stripe/portal` était écrite depuis longtemps — mais AUCUN
   * écran ne l'appelait : `grep "api/stripe/portal"` ne renvoyait que le fichier de la
   * route elle-même. Un abonné ne pouvait donc ni changer de formule, ni passer à
   * l'annuel, ni mettre à jour sa carte, ni récupérer ses factures, ni RÉSILIER.
   *
   * Trois conséquences, par ordre de gravité :
   *  · la résiliation en ligne est une OBLIGATION LÉGALE quand la souscription s'est
   *    faite en ligne (art. L215-1-1 du code de la consommation) ;
   *  · une carte qui expire met fin à l'abonnement sans que le client puisse rien y
   *    faire — un revenu perdu qui ne se voit nulle part ;
   *  · l'impossibilité de résilier est le premier motif d'opposition bancaire, et les
   *    oppositions coûtent des frais ET abîment la réputation du compte Stripe.
   *
   * Le portail est hébergé par Stripe : aucune donnée bancaire ne transite par Pacevo.
   */
  const [portail, setPortail] = useState<"pret" | "ouverture" | "erreur">("pret");
  async function ouvrirPortail() {
    setPortail("ouverture");
    try {
      const r = await fetch("/api/stripe/portal", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      // On ne redirige que si l'URL vient bien de Stripe : sans ce contrôle, une réponse
      // inattendue enverrait l'athlète sur « undefined ».
      if (r.ok && typeof j?.url === "string" && j.url.startsWith("https://")) {
        window.location.href = j.url;
        return;
      }
      setPortail("erreur");
    } catch { setPortail("erreur"); }
  }

  /**
   * LA FONCTION DE RÉTRACTATION — « Renoncer au contrat ici ».
   *
   * ⚠️ OBLIGATOIRE DEPUIS LE 19/06/2026 pour un contrat conclu en ligne : un bouton libellé
   * ainsi, visible pendant les 14 jours, une étape de confirmation (nom + contrat), puis
   * un accusé de réception par e-mail (art. L221-21). La date limite vient de
   * `lib/billing/retractation`, la même fonction que la route : le bouton ne disparaît
   * jamais avant que la route cesse d'accepter.
   */
  // L'horloge n'est lue qu'APRÈS le montage : un calcul fait au rendu serveur puis refait
  // dans le navigateur peut différer autour de minuit, et React rejetterait l'hydratation.
  const [horloge, setHorloge] = useState<Date | null>(null);
  useEffect(() => { setHorloge(new Date()); }, []);
  const fenetreRetr = horloge
    ? fenetreRetractation(etatAbo?.statut === "canceled" ? null : etatAbo?.souscritLe ?? null, horloge)
    : { ouverte: false, dernierJour: null };
  const [retr, setRetr] = useState<"ferme" | "formulaire" | "envoi" | "fait" | "erreur">("ferme");
  const [retrNom, setRetrNom] = useState(typeof profile?.full_name === "string" ? profile.full_name : "");
  const [retrRes, setRetrRes] = useState<{ email: string; rembourseCentimes: number | null; store?: boolean; apple?: boolean; essai?: boolean; accuse?: boolean; message?: string }>({ email: "", rembourseCentimes: null });
  // Abonnement payé dans l'appli (04/12/2026) : chez Apple, c'est Apple qui rembourse ; ailleurs,
  // Pacevo (sous 14 jours). L'écran ne promet ni montant ni moyen : l'accusé dit lequel.
  const retrStore = etatAbo?.source === "store";
  // Essai gratuit de la boutique : rien n'a été prélevé, l'écran ne parle pas de remboursement.
  const retrEssaiStore = retrStore && etatAbo?.statut === "trialing";
  async function renoncer() {
    setRetr("envoi");
    try {
      const r = await fetch("/api/stripe/retractation", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: retrNom, confirmation: true }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j?.ok) {
        setRetrRes({ email: String(j.email ?? ""), rembourseCentimes: typeof j.rembourseCentimes === "number" ? j.rembourseCentimes : null, store: j.store === true, apple: j.magasin === "apple", essai: j.essai === true,
          // `accuse: false` = l'e-mail n'est pas parti : l'écran ne dit pas « vient de partir ».
          accuse: j.accuse !== false });
        setRetr("fait");
        return;
      }
      setRetrRes({ email: "", rembourseCentimes: null, message: typeof j?.error === "string" ? erreurServeur(j.error, lang, "") || undefined : undefined });
      setRetr("erreur");
    } catch { setRetr("erreur"); }
  }

  /**
   * « RÉSILIER MON ABONNEMENT » — la fonctionnalité de résiliation (C. conso. L215-1-1,
   * décret 2023-417). Jusqu'au 30/11/2026, résilier demandait « Ouvrir mon espace de
   * facturation » puis le portail Stripe : aucun bouton ne disait « résilier » (audit B3).
   * Trois temps, comme le décret : le bouton, le récapitulatif (formule, date de fin d'accès,
   * effets), la confirmation. L'accusé de réception part ensuite par e-mail, du webhook.
   */
  const [resil, setResil] = useState<"ferme" | "recap" | "envoi" | "fait" | "erreur">("ferme");
  const [resilRes, setResilRes] = useState<{ fin: string | null; email: string; message?: string }>({ fin: null, email: "" });
  /** La formule dont le compte profite VRAIMENT, et sa carte de /pricing. L'essai montre les
   *  fonctions Premium (`access.ts`) : c'est la carte Premium qu'on lui montre. */
  const etatFormule = accesDe({ created_at: profile?.created_at as string | null | undefined, subscription_tier: profile?.subscription_tier as string | null | undefined }).etat;
  const cartesFormules = (LANDING[lang as Lang] ?? LANDING.fr).pricing.plans;
  /** L'essai montre la carte Premium, avec SON nombre d'échanges par jour (la moitié). */
  const ligneFormule = (f: string) => etatFormule === "essai" ? f.replace(new RegExp(`\\b${PLAFOND_JOUR.premium}\\b`), String(PLAFOND_JOUR.essai)) : f;
  const cartePremium = cartesFormules.find((c) => c.cle === "premium") ?? cartesFormules[0];
  /** ⚠️ STARTER N'A PLUS DE CARTE (25/12/2026) MAIS GARDE SES DROITS. Sans ce cas, un compte qui le
   *  porte lisait « Formule Gratuit » à côté du bouton « Résilier ». On lui dit ce qu'il a vraiment :
   *  le gratuit, le plan qui s'ajuste (l'accroche) et les séances sur la montre. */
  const formuleAffichee = etatFormule === "starter"
    ? { name: "Starter", pitch: (PLANS_I18N[lang as Lang] ?? PLANS_I18N.fr).formuleEssentielle, features: [cartePremium.features[0], cartePremium.features[2]] }
    : etatFormule === "gratuit" ? cartesFormules[0]
    : cartePremium;
  /** Un abonnement web en cours (le bloc « Résilier » à bouton s'affiche). */
  const resilWeb = retr !== "fait" && Boolean(profile?.stripe_subscription_id) && etatAbo?.statut !== "canceled" && !etatAbo?.annuleALaFin;
  /** Un bloc « Résilier mon abonnement » existe sur l'onglet : abonnement web en cours, ou
   *  formule payante sans abonnement Stripe (stores). Mêmes conditions que les deux blocs. */
  const peutResilier = resil !== "fait" && (resilWeb || (Boolean(profile?.subscription_tier) && profile?.subscription_tier !== "free" && !profile?.stripe_subscription_id));
  /** Le raccourci « Résilier » et l'adresse `?onglet=resilier` : on va AU bloc, et pour un
   *  abonnement web on ouvre directement le récapitulatif (il reste une confirmation). */
  const allerAResilier = () => {
    if (resilWeb) setResil("recap");
    let essais = 0;
    const viser = () => {
      const el = document.getElementById("resilier");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      else if (++essais < 20) window.setTimeout(viser, 150);
    };
    viser();
  };
  async function resilier() {
    setResil("envoi");
    try {
      const r = await fetch("/api/stripe/resiliation", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: true }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j?.ok) {
        setResilRes({ fin: typeof j.finAcces === "string" ? j.finAcces : null, email: String(j.email ?? "") });
        setResil("fait");
        return;
      }
      setResilRes({ fin: null, email: "", message: typeof j?.error === "string" ? erreurServeur(j.error, lang, "") || undefined : undefined });
      setResil("erreur");
    } catch { setResil("erreur"); }
  }

  /**
   * L'ESSAI ET LA VENTE TELS QUE LE SERVEUR LES VOIT (`/api/billing/essai`). Le bouton de la
   * carte « Passer à Premium » annonçait « Commencer l'essai gratuit de 7 jours »
   * à tout compte gratuit, même des mois après la fin de l'essai (audit du 30/11/2026, I4) :
   * il dit maintenant les jours qui restent, ou rien, et que la vente est fermée quand elle l'est.
   */
  const [essaiVente, setEssaiVente] = useState<{ jours: number; vente: boolean } | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch("/api/billing/essai")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (vivant && j && typeof j.jours === "number") setEssaiVente({ jours: j.jours, vente: j.vente === true }); })
      .catch(() => { /* le bouton reste neutre */ });
    return () => { vivant = false; };
  }, []);

  // Abonnement au résumé hebdomadaire. Il ne vit PAS dans `form` : les champs de `form`
  // attendent le bouton « Sauvegarder », alors qu'un consentement e-mail doit prendre
  // effet au clic. On le charge donc à part, depuis la table des abonnés.
  const [newsAbonne, setNewsAbonne] = useState(false);
  useEffect(() => {
    let vivant = true;
    fetch("/api/newsletter/preference")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivant && d?.ok) setNewsAbonne(Boolean(d.abonne)); })
      .catch(() => { /* l'écran reste utilisable sans cette information */ });
    return () => { vivant = false; };
  }, []);
  const tr: Tr = (k, p) => fill(P[lang]?.[k] ?? P.fr[k] ?? k, p);
  const [tab, setTab] = useState("profile");
  const vaResilier = useRef(false);
  // Lien direct vers le Garage (« Ouvrir le Garage » du questionnaire de ressenti) : lu APRÈS
  // le montage — le rendu serveur ne connaît pas l'adresse, un état initial différent romprait
  // l'hydratation.
  // Même principe pour l'onglet Abonnement : c'est le lien du rappel légal avant
  // reconduction (`lib/billing/reconduction`) — l'abonné doit atterrir là où il résilie.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("onglet") === "garage") setTab("shoes");
    if (new URLSearchParams(window.location.search).get("onglet") === "abonnement") setTab("subscription");
    const o = new URLSearchParams(window.location.search).get("onglet");
    const depuisAdresse = Object.entries(ONGLET_ADRESSE).find(([, v]) => v === o)?.[0];
    if (depuisAdresse && depuisAdresse !== "shoes" && depuisAdresse !== "subscription") setTab(depuisAdresse);
    // `?onglet=resilier` (pied de page du tableau de bord et du site) : l'onglet Abonnement,
    // descendu jusqu'au bloc de résiliation.
    if (o === "resilier") {
      setTab("subscription");
      vaResilier.current = true;
    }
  }, []);
  // On attend le rendu de l'onglet pour que le bloc existe.
  useEffect(() => {
    if (tab !== "subscription" || !vaResilier.current) return;
    vaResilier.current = false;
    allerAResilier();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  // Sur téléphone, la ligne d'onglets défile : l'onglet ouvert par un lien (« Abonnement », le
  // dernier) restait hors de l'écran. On l'y ramène.
  const railOnglets = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const rail = railOnglets.current;
    const actif = rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if (rail && actif && rail.scrollWidth > rail.clientWidth) rail.scrollLeft = Math.max(0, actif.offsetLeft - 12);
  }, [tab]);
  // L'onglet ouvert s'inscrit dans l'adresse (15/12/2026) : un rechargement ou un retour
  // arrière rouvre le même onglet, et le lien se partage (« ?onglet=garage »).
  const ouvrirOnglet = (v: string) => {
    setTab(v);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("onglet", ONGLET_ADRESSE[v] ?? v);
      window.history.replaceState(window.history.state, "", url);
    } catch { /* adresse non modifiable : l'onglet s'ouvre quand même */ }
  };
  const [saving, setSaving] = useState(false);
  /** Verdict « peux-tu doubler ? », demandé au serveur QUAND l'athlète coche la case.
   *  Sans lui, il coche, ne voit rien changer dans son plan, et conclut que c'est cassé
   *  — alors que le coach a simplement jugé son volume insuffisant. */
  const [doubleEtat, setDoubleEtat] = useState<null | {
    autorise?: boolean; manque?: string[]; doubleSeuil?: boolean; manqueSeuil?: string[];
    volumeKm?: number; cetteSemaineKm?: number; error?: string;
  }>(null);
  const [doubleCheck, setDoubleCheck] = useState(false);
  const [choixLibre, setChoixLibre] = useState<ChoixSansObjectif | null>(sansObjectif === "illisible" ? null : sansObjectif);
  const [choixLibreEnregistre, setChoixLibreEnregistre] = useState(choixLibre);
  const [goals, setGoals] = useState<Goal[]>(initialGoals as unknown as Goal[]);
  const [addingGoal, setAddingGoal] = useState(false);
  const [addingShoe, setAddingShoe] = useState(false);
  const [shoeList, setShoeList] = useState<Shoe[]>(shoes as unknown as Shoe[]);
  const [avatarUrl, setAvatarUrl] = useState<string>(photoEnCours?.url ?? String(profile?.avatar_url ?? ""));
  const [statutPhoto, setStatutPhoto] = useState(photoEnCours?.statut);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [exporting, setExporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    full_name: String(profile?.full_name ?? ""),
    age: String(profile?.age ?? ""),
    height_cm: String(profile?.height_cm ?? ""),
    weight_kg: String(profile?.weight_kg ?? ""),
    gender: String(profile?.gender ?? ""),
    preferred_language: String(profile?.preferred_language ?? "fr"),
    bio: String(profile?.bio ?? ""),
    warmup_min: Number(profile?.warmup_min) || 15,
    cooldown_min: Number(profile?.cooldown_min) || 10,
    long_run_mode: String(profile?.long_run_mode ?? "run") === "bike" ? "bike" : "run",
    // Pas de valeur de repli : afficher « plat » comme sélectionné alors que rien n'est
    // enregistré ferait croire à l'athlète qu'il a répondu. Aucune puce active = pas de réponse.
    running_years: profile?.running_years == null ? null : Number(profile.running_years),
    // Absent (colonne pas encore créée, ou jamais répondu) : null, aucune puce active.
    peut_courir_30min: typeof profile?.peut_courir_30min === "boolean" ? profile.peut_courir_30min as boolean : null,
    main_terrains: (Array.isArray(profile?.main_terrains) ? profile.main_terrains.map(String)
      : profile?.main_terrain ? [String(profile.main_terrain)] : []) as string[],
    elevation_pref: String(profile?.elevation_pref ?? ""),
    health_conditions: (Array.isArray(profile?.health_conditions) ? profile.health_conditions.map(String) : []) as string[],
    injury_zones: (Array.isArray(profile?.injury_zones) ? profile.injury_zones.map(String) : []) as string[],
    health_notes: String(profile?.health_notes ?? ""),
    // A répondu à la question santé (y compris « rien à signaler »).
    health_declared: Boolean(profile?.health_declared),
    days_per_week: profile?.days_per_week == null ? null : Number(profile.days_per_week),
    available_days: (Array.isArray(profile?.available_days) && profile.available_days.length
      ? profile.available_days.map(Number) : [0, 1, 2, 3, 4, 5, 6]) as number[],
    notif_workout: Boolean(profile?.notif_workout ?? true),
    notif_goal: Boolean(profile?.notif_goal ?? true),
    notif_league: Boolean(profile?.notif_league ?? true),
    notif_coach: Boolean(profile?.notif_coach ?? false),
    // Compte privé : défaut FAUX, comme en base. Un profil chargé avant la migration
    // 021 n'a pas la colonne — il vaut donc « public », c'est-à-dire le comportement
    // actuel, et non un compte verrouillé par surprise.
    is_private: Boolean(profile?.is_private ?? false),
    // Deux séances par jour : OPTION, pas automatisme. Le coach ne l'applique que si le
    // volume, la fraîcheur et l'absence de douleur le permettent — et il DIT ce qui
    // manque le cas échéant (une case cochée sans effet est un mensonge silencieux).
    double_sessions: Boolean(profile?.double_sessions ?? false),
    // Colonne `double_seuil` (SQL lancé à la main) : absente → non cochée.
    double_seuil: profile?.double_seuil === true,
    // Facultatifs, demandés à l'inscription jusqu'au 22/12/2026. Vide = pas de réponse, jamais une valeur par défaut.
    km_semaine_declare: profile?.km_semaine_declare == null ? "" : String(profile.km_semaine_declare),
    longue_declaree_km: profile?.longue_declaree_km == null ? "" : String(profile.longue_declaree_km),
    target_weekly_km: profile?.target_weekly_km == null ? "" : String(profile.target_weekly_km),
    max_hr: profile?.max_hr == null ? "" : String(profile.max_hr),
    resting_hr: profile?.resting_hr == null ? "" : String(profile.resting_hr),
  });
  // Ce qui est EN BASE pour ces champs : on n'écrit que ce qui a changé.
  // Le chiffre du départ ne concerne que qui l'a donné ou vient de s'inscrire.
  const [montrerDepart] = useState(() => profile?.km_semaine_declare != null || Date.now() - Date.parse(String(profile?.created_at ?? "")) < 14 * 86400000);
  const facultatifsEnBase = useRef({ km_semaine_declare: form.km_semaine_declare, longue_declaree_km: form.longue_declaree_km, target_weekly_km: form.target_weekly_km, max_hr: form.max_hr, resting_hr: form.resting_hr });
  // Les antécédents tels qu'enregistrés : le plan n'est recalculé que si ceux d'`antecedentsQuiRelancent` changent.
  const pathologiesEnBase = useRef<string[]>(form.health_conditions);

  const [newGoal, setNewGoal] = useState({ type: "race", label: "", target_value: "", target_date: "" });
  const [newShoe, setNewShoe] = useState({ brand: "", model: "", max_km: "800", purchase_date: "" });
  const [brandFocus, setBrandFocus] = useState(false);
  const [modelFocus, setModelFocus] = useState(false);

  async function save() {
    // Pacevo est réservé aux majeurs (lib/legal/age, 09/11/2026) : l'âge ne descend pas sous 18
    // ici non plus. Un champ vide reste permis (rien n'est inventé).
    if (form.age.trim() && !estMajeur(form.age)) { toast.error(tr("t.ageMin")); return; }
    // Le nom et la bio se lisent par les autres athlètes : même filtre que les publications
    // (règle 1.2 d'Apple, 03/12/2026), demandé au serveur (la liste ne part pas dans le
    // navigateur). ⚠️ SEULS LES CHAMPS CHANGÉS sont vérifiés : ce bouton enregistre aussi la
    // santé, les disponibilités et les notifications, et un nom déjà enregistré qui fâcherait
    // le filtre ne doit jamais empêcher de couper ses e-mails.
    const aVerifier = [
      form.full_name !== String(profile?.full_name ?? "") ? form.full_name : "",
      form.bio !== String(profile?.bio ?? "") ? form.bio : "",
    ].join("\n");
    const verdict = await verifierTexte(aVerifier);
    if (verdict === "refuse") { toast.error(REFUS_GROSSIERETE[lang as Lang] ?? REFUS_GROSSIERETE.fr); return; }
    if (verdict === "injoignable") { toast.error(VERIF_IMPOSSIBLE[lang as Lang] ?? VERIF_IMPOSSIBLE.fr); return; }
    setSaving(true);
    const supabase = createClient();
    for (const c of FACULTATIFS) {
      const n = facultatifLu(c.k, form[c.k]);
      if (form[c.k].trim() && !(n != null && Number.isInteger(n) && n >= c.min && n <= c.max)) {
        toast.error(tr("t.bornes").replace("{champ}", tr(c.l)).replace("{min}", String(c.min)).replace("{max}", String(c.max)));
        setSaving(false);
        return;
      }
    }

    // Colonnes garanties (présentes en base) → cette sauvegarde réussit toujours.
    const { error } = await supabase.from("profiles").update({
      full_name: form.full_name,
      age: ageEntier(form.age), // la valeur contrôlée par `estMajeur`, pas un autre parseInt
      height_cm: parseInt(form.height_cm) || null,
      weight_kg: parseFloat(form.weight_kg) || null,
      gender: form.gender || null, // facultatif à l'inscription (01/01/2027) : il se renseigne ou se retire ici
      preferred_language: form.preferred_language,
    }).eq("id", userId);
    /**
     * ⚠️ CES ÉCRITURES ÉTAIENT MUETTES, ET LA RAISON N'EXISTE PLUS.
     *
     * Elles portaient « best-effort : prises en compte une fois ajoutées en base » —
     * les colonnes étaient alors absentes, et un échec attendu ne devait pas emporter
     * le reste. Les DIX-NEUF colonnes concernées ont été VÉRIFIÉES en base le
     * 04/09/2026 : elles existent toutes. La migration est passée, la justification est
     * caduque, et le silence qu'elle couvrait ne couvre plus qu'un défaut.
     *
     * Ce que perdait un échec, sans que rien ne le dise : la bio, les DÉCLARATIONS DE
     * SANTÉ, les disponibilités d'entraînement et les PRÉFÉRENCES DE NOTIFICATION.
     * Cette dernière est la plus fâcheuse : un athlète qui coupe ses e-mails, lit
     * « Enregistré » et continue d'en recevoir n'a aucune raison de réessayer — il se
     * désabonne, ou il signale l'expéditeur.
     *
     * On garde les écritures SÉPARÉES — c'est ce qui empêche une colonne fautive
     * d'emporter tout le profil — mais chaque échec est désormais compté et dit.
     */
    const echecs: string[] = [];
    // La valeur saisie que Postgres cite (`: "…"`) ne part pas dans le journal (santé, bio).
    const noter = (e: { message: string; code?: string } | null, quoi: string) => {
      if (e) echecs.push(`${quoi}: ${e.code ?? "?"} ${e.message.replace(/:\s*"[^"]*"/g, ': "[valeur]"').slice(0, 160)}`);
    };

    const { error: eOpt } = await supabase.from("profiles").update({
      bio: form.bio,
      warmup_min: form.warmup_min,
      cooldown_min: form.cooldown_min,
      long_run_mode: form.long_run_mode,
      running_years: form.running_years,
      elevation_pref: form.elevation_pref || null,
      health_conditions: form.health_conditions,
      injury_zones: form.injury_zones,
      health_notes: form.health_notes.trim() || null,
      health_declared: form.health_declared,
      notif_workout: form.notif_workout,
      notif_goal: form.notif_goal,
      notif_league: form.notif_league,
      notif_coach: form.notif_coach,
    }).eq("id", userId);
    noter(eOpt, "bio, santé et notifications");
    // Confidentialité : plus écrite ici (29/11/2026). Elle a son onglet dans Paramètres
    // (ControlesConfidentialite), seul écrivain de `is_private` via /api/settings.
    // Écriture ISOLÉE aussi : `double_sessions` vient de la migration 026.
    const { error: eDouble } = await supabase.from("profiles")
      .update({ double_sessions: form.double_sessions }).eq("id", userId);
    noter(eDouble, "double_sessions");

    // Marche-course — écriture ISOLÉE, et seulement si la réponse a CHANGÉ : la colonne
    // `peut_courir_30min` vient d'un SQL lancé à la main ; tant qu'elle manque, un profil
    // qui ne touche pas à la question ne doit pas échouer à l'enregistrement.
    const avant30 = typeof profile?.peut_courir_30min === "boolean" ? profile.peut_courir_30min : null;
    if (form.peut_courir_30min !== avant30) {
      const { error: e30 } = await supabase.from("profiles")
        .update({ peut_courir_30min: form.peut_courir_30min }).eq("id", userId);
      noter(e30, "marche-course");
    }

    // Double seuil — écriture ISOLÉE et seulement si la réponse a CHANGÉ : la colonne
    // `double_seuil` vient d'un SQL lancé à la main.
    if (form.double_seuil !== (profile?.double_seuil === true)) {
      const { error: eDs } = await supabase.from("profiles")
        .update({ double_seuil: form.double_seuil }).eq("id", userId);
      noter(eDs, "double seuil");
    }

    // Disponibilités — écriture ISOLÉE (colonnes de la migration 011, cf. terrains).
    const { error: eDispo } = await supabase.from("profiles").update({
      days_per_week: form.days_per_week,
      available_days: form.available_days,
    }).eq("id", userId);
    noter(eDispo, "disponibilités");

    // Terrains multiples — écriture ISOLÉE : une colonne fautive n'emporte pas le reste.
    const { error: eTer } = await supabase.from("profiles")
      .update({ main_terrains: form.main_terrains }).eq("id", userId);
    noter(eTer, "terrains");
    const { error: eTer1 } = await supabase.from("profiles")
      .update({ main_terrain: form.main_terrains[0] ?? null }).eq("id", userId);
    noter(eTer1, "terrain principal");

    // Volume visé et FC déclarées — écritures ISOLÉES, et seulement si la valeur a CHANGÉ.
    for (const c of FACULTATIFS) {
      const lu = form[c.k].trim() ? facultatifLu(c.k, form[c.k]) : null, valeur = lu == null ? "" : String(lu);
      if (valeur === facultatifsEnBase.current[c.k]) continue;
      const { error: eFac } = await supabase.from("profiles")
        // Le chiffre du départ garde sa première date, sinon celle de l'inscription : rempli un an après, il ne rouvre pas un départ (lib/coach/volumeDeclare). Champ vidé : la date reste, la prudence de santé s'y rattache.
        .update({ [c.k]: lu, ...(c.k === "km_semaine_declare" ? { km_semaine_declare_le: profile?.km_semaine_declare_le ?? (String(profile?.created_at ?? "").slice(0, 10) || null) } : {}) } as never).eq("id", userId);
      if (eFac) echecs.push(`${c.k}: ${causeSansValeur(eFac)}`);
      if (!eFac) facultatifsEnBase.current[c.k] = valeur;
    }

    // Sans objectif — dans les réglages, en DERNIER : la route rebâtit le plan avec le profil déjà enregistré.
    if (choixLibre !== choixLibreEnregistre) {
      const e = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sansObjectif: choixLibre }) })
        .then((r) => (r.ok ? null : { message: `HTTP ${r.status}` }), () => ({ message: "network" }));
      noter(e, "choix sans objectif");
      if (!e) setChoixLibreEnregistre(choixLibre);
    }

    // LE QUESTIONNAIRE D'APTITUDE RELIT LE PROFIL, APRÈS son enregistrement (23/12/2026) : « Antécédent cardiaque » ou
    // « Hypertension » y vaut une situation cochée, et le plan se recalcule si les antécédents d'`antecedentsQuiRelancent` ont changé. Appelé à
    // CHAQUE enregistrement, avec un libellé neutre : un échec journalisé ne dit rien de la santé de la personne.
    let messagePathologie = "";
    if (!eOpt) {
      const e = await fetch("/api/health/aptitude", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pathologie: true, avant: antecedentsQuiRelancent(pathologiesEnBase.current) }) })
        .then(async (rep) => {
          if (!rep.ok) return { message: `HTTP ${rep.status}` };
          const j = (await rep.json().catch(() => null)) as { ok?: boolean; change?: boolean; attente?: boolean; replanifie?: boolean } | null;
          if (!j?.ok) return { message: "ko" };
          pathologiesEnBase.current = form.health_conditions;
          if (j.change === true) setSansChrono(j.attente === true ? "attente" : null);
          const ta = APTITUDE_UI[(lang as Lang) in APTITUDE_UI ? (lang as Lang) : "fr"];
          // « Pas de course » ne se dit que si le plan a été recalculé ; sinon, il le sera (comme dans Santé).
          if (j.change === true && j.attente === true && pathologieMaladieConnue(form.health_conditions)) messagePathologie = j.replanifie === true ? ta.okPathologie : `${ta.okPathologie} ${ta.recalcul}`;
          return null;
        }, () => ({ message: "network" }));
      noter(e, "questionnaire d'aptitude");
    }

    setSaving(false);
    if (error || echecs.length) {
      noter(error, "profil");
      console.error("[profil] champs non enregistrés :", echecs);
      // ⚠️ LA CONSOLE DU NAVIGATEUR N'EST LUE PAR PERSONNE (17/12/2026) : le coureur voyait le
      // toast, /admin › Bugs rien. Même chemin que l'inscription (`/api/log-error`).
      try {
        fetch("/api/log-error", {
          method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
          body: JSON.stringify({ source: "profil", message: echecs.join(" · "), url: location.href, meta: { echecs } }),
        }).catch(() => {});
      } catch { /* le journal ne doit pas ajouter une erreur à l'erreur */ }
      toast.error(tr("t.saveErr"));
    } else if (messagePathologie) toast.success(`${tr("t.saveOk")}. ${messagePathologie}`, { duration: 10000 });
    else toast.success(tr("t.saveOk"));
  }

  async function uploadAvatar(file: File) {
    if (!file) return;
    setUploadingAvatar(true);

    const fd = new FormData();
    fd.append("avatar", file);

    try {
      const res = await fetch("/api/profile/upload-avatar", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        toast.error(messageApi(json, lang, tr("t.uploadErr")));
        return;
      }
      setAvatarUrl(json.url);
      setStatutPhoto("attente");
      toast.success((PHOTOS_CONTROLE_I18N[lang as keyof typeof PHOTOS_CONTROLE_I18N] ?? PHOTOS_CONTROLE_I18N.fr).envoyee);
    } catch {
      toast.error(tr("t.netErr"));
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function addGoal() {
    if (!newGoal.label || !newGoal.target_value) return;
    const supabase = createClient();
    const { data, error } = await supabase.from("user_goals").insert({
      user_id: userId,
      type: newGoal.type,
      label: newGoal.label,
      target_value: parseFloat(newGoal.target_value),
      current_value: 0,
      target_date: newGoal.target_date || null,
      achieved: false,
    }).select().single();
    if (error) { toast.error(error.code === "42P01" ? tr("t.goalsSql") : tr("t.createErr")); return; }
    setGoals(g => [data as unknown as Goal, ...g]);
    setNewGoal({ type: "race", label: "", target_value: "", target_date: "" });
    setAddingGoal(false);
    toast.success(tr("t.goalAdd"));
  }

  async function deleteGoal(id: string) {
    // ⚠️ MÊME ASYMÉTRIE QUE PARTOUT AILLEURS : `addGoal` vérifiait son erreur, pas la
    // suppression. L'objectif disparaissait de l'écran sous un « supprimé ✓ », et
    // réapparaissait au rechargement. On ne retire de la liste que ce qui est parti.
    const supabase = createClient();
    const { error } = await supabase.from("user_goals").delete().eq("id", id);
    if (error) { toast.error(tr("t.saveErr")); return; }
    setGoals(g => g.filter(x => x.id !== id));
    toast.success(tr("t.goalDel"));
  }

  async function toggleGoalAchieved(goal: Goal) {
    // Cocher un objectif atteint est un petit moment : le voir se décocher tout seul au
    // rechargement, sans qu'aucun message n'ait prévenu, l'est beaucoup moins.
    const supabase = createClient();
    const { error } = await supabase.from("user_goals")
      .update({ achieved: !goal.achieved }).eq("id", goal.id);
    if (error) { toast.error(tr("t.saveErr")); return; }
    setGoals(g => g.map(x => x.id === goal.id ? { ...x, achieved: !x.achieved } : x));
  }

  /**
   * ⚠️ PERSONNE N'ÉCRIVAIT `shoes.current_km`. Vérifié le 02/09/2026 : aucune route,
   * aucune synchro, aucun cron ne touche cette colonne — seul l'ajout d'une paire y met
   * 0. La barre d'usure restait donc à 0 % à vie, le badge affichait « Bon état » sur
   * une paire qui pouvait avoir 900 km, et l'avertissement d'usure du comparateur ne
   * pouvait JAMAIS se déclencher. Une jauge qui ne bouge pas n'est pas neutre : elle
   * rassure à tort, précisément sur le point où l'amorti lâche.
   *
   * Pacevo ne peut pas MESURER ce kilométrage : il faudrait savoir quelle paire a été
   * portée à chaque sortie, information qu'aucune montre ne transmet ici. On demande
   * donc à l'athlète, et on le dit — un chiffre déclaré vaut mieux qu'un zéro qui a
   * l'air mesuré.
   */
  async function majKm(id: string, km: number) {
    const valeur = Math.max(0, Math.round(km));
    const supabase = createClient();
    const { error } = await supabase.from("shoes").update({ current_km: valeur }).eq("id", id);
    if (error) { toast.error(tr("t.saveErr")); return; }
    setShoeList(l => l.map(s => (s.id === id ? { ...s, current_km: valeur } : s)));
    // E-mail d'usure (80 % puis 100 %). Le kilométrage est déjà enregistré : si cet appel échoue,
    // la prochaine séance courue avec la paire refera le contrôle.
    void fetch("/api/chaussures/usure", {
      method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
    }).catch(() => {});
  }

  async function addShoe() {
    if (!newShoe.brand || !newShoe.model) return;
    const supabase = createClient();
    // ⚠️ LES COTES VIENNENT DU CATALOGUE, PAS D'UNE SAISIE. Un athlète ne connaît pas le
    //    drop de ses chaussures, et le formulaire ne le lui demande pas. Sans ce report,
    //    `drop_mm` restait nul pour toutes les paires et l'avertissement de transition du
    //    comparateur — celui qui protège le tendon d'Achille — ne se déclenchait jamais.
    //    Un modèle absent du catalogue s'enregistre comme avant : les colonnes restent
    //    nulles, ce qui est honnête, plutôt que remplies d'une valeur plausible.
    const fiche = trouver(catalogue, newShoe.brand, newShoe.model);
    const { data, error } = await supabase.from("shoes").insert({
      user_id: userId,
      brand: newShoe.brand,
      model: newShoe.model,
      max_km: parseFloat(newShoe.max_km) || 800,
      current_km: 0,
      purchase_date: newShoe.purchase_date || null,
      is_active: true,
      ...cotesPourGarage(fiche),
      // Le terrain n'est écrit que s'il est CONNU : la colonne a déjà « road » pour
      // valeur par défaut, et forcer « road » sur un modèle inconnu inventerait un fait.
      ...(fiche?.terrain === "trail" || fiche?.terrain === "route"
        ? { terrain: fiche.terrain === "trail" ? "trail" : "road" } : {}),
    }).select().single();
    if (error) { toast.error(tr("t.addErr")); return; }
    setShoeList(s => [...s, data as unknown as Shoe]);
    setNewShoe({ brand: "", model: "", max_km: "800", purchase_date: "" });
    setAddingShoe(false);
    toast.success(tr("t.shoeAdd"));
  }

  async function deleteShoe(id: string) {
    const supabase = createClient();
    // L'ajout et le kilométrage vérifiaient leur erreur, pas la mise au rebut : la paire
    // disparaissait de la liste et revenait au rechargement.
    const { error } = await supabase.from("shoes").update({ is_active: false }).eq("id", id);
    if (error) { toast.error(tr("t.saveErr")); return; }
    setShoeList(s => s.filter(x => x.id !== id));
    toast.success(tr("t.shoeDel"));
  }

  // RGPD : l'utilisateur télécharge toutes ses données (profil, séances, baselines, objectifs) en JSON.
  async function exportData() {
    setExporting(true);
    try {
      // L'export passe par le serveur : le secret intervals.icu est retiré AVANT la réponse,
      // il n'entre jamais dans le navigateur (audit M1). Voir /api/account/export.
      const res = await fetch("/api/account/export", { cache: "no-store" });
      if (!res.ok) throw new Error(`export ${res.status}`);
      const payload = await res.json();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      // Navigateur : téléchargement ; appli des stores : feuille de partage (`remettreFichier`).
      const remise = await remettreFichier(blob, "mes-donnees-pacevo.json");
      if (remise === "impossible") throw new Error("fichier non remis");
      if (remise !== "annule") toast.success(tr("t.exportOk"));
    } catch { toast.error(tr("t.exportErr")); }
    finally { setExporting(false); }
  }

  // 12/11/2026 : la FC max COMMUNE (calculée côté serveur, `fcMaxDeLAthlete`), qui prend déjà la
  // plus haute entre le test, le profil, la montre et le pic des 6 mois. C'était « test, sinon pic ».
  const maxHr = fitness?.fcMax ?? 0;
  const zones = maxHr > 0 ? calcZones(maxHr, tr) : null;

  // VO2max = mesure Garmin (montre) ; métriques riches Garmin (FC repos, seuil, forme).
  const g = fitness?.garmin ?? null;
  const garminVo2 = Number(fitness?.garminVo2max ?? g?.vo2max ?? 0) || null;
  // VMA, par fiabilité : test > efforts réels (reflète l'allure de course → colle au prédicteur Garmin)
  // > dérivée de la VO2max (repli). NE PAS dériver la VMA de la VO2max en priorité : ça sous-estime l'allure.
  const baselineVma = Number(baseline?.vma_kmh ?? 0);
  // `estimatedVma` sort déjà de `effectiveVma` (test exclu) : la VO2max y est CROISÉE
  // avec la courbe d'allure, elle n'est plus un dernier recours qu'on n'atteignait jamais.
  // ⚠️ LE TEST PÉRIME (16/12/2026) : plus de 120 jours, ou une coupure / une blessure déclarée depuis. Le verdict
  // vient du serveur (`testValable`), pour le test qu'il a lu : un test saisi ici depuis compte aussitôt.
  const testPerime = fitness?.testPerime && String(baseline?.tested_at ?? "").slice(0, 10) === (fitness.testPerime.date ?? "") ? fitness.testPerime : null;
  const effVma = baselineVma > 0 && !testPerime ? baselineVma : (fitness?.estimatedVma ?? 0);
  const vmaSource: VmaSource = baselineVma > 0 && !testPerime ? "test" : (fitness?.vmaSource ?? null);
  const vma = effVma; // utilisé par les "allures de référence"
  const restHr = Number(baseline?.resting_hr ?? 0) || Number(g?.restingHR ?? 0) || null;
  const ltHrEff = Number(baseline?.lt_hr ?? 0) || Number(g?.lthr ?? 0) || null;
  const vo2 = garminVo2 || effVma > 0 || maxHr > 0 ? vo2maxEstimate({ vma: effVma || null, maxHr: maxHr || null, restHr, garmin: garminVo2 }) : null;
  const vo2max = vo2?.value ?? null;
  // Ni chrono ni allure tant que l'avis d'un médecin est attendu (24/12/2026) ; la VMA, une mesure, reste.
  // Un état, pas la seule valeur du serveur : une pathologie cochée ici masque les allures dès l'enregistrement.
  const [sansChrono, setSansChrono] = useState<SansChrono>(fitness?.sansChrono ?? null);
  const predictions = effVma > 0 && !sansChrono ? racePredictions(effVma) : [];

  // Autocomplétion chaussures : filtre la marque puis les modèles de cette marque selon la saisie.
  const shoeBrandQ = newShoe.brand.trim().toLowerCase();
  // ⚠️ LE CATALOGUE D'ABORD, LA LISTE HISTORIQUE ENSUITE — ET PAS À LA PLACE. Les modèles
  //    du catalogue portent leurs cotes ; les ~100 noms écrits en dur n'en ont aucune,
  //    mais ils couvrent des générations que le catalogue n'a pas encore. Les remplacer
  //    ferait disparaître des modèles que des athlètes ont réellement au pied.
  const tousModeles = useMemo(() => tousLesModeles(catalogue), [catalogue]);
  const shoeBrandOpts = toutesLesMarques(tousModeles).filter(b => compact(b).includes(compact(shoeBrandQ)) && b.toLowerCase() !== shoeBrandQ).slice(0, 8);
  const shoeModelOpts = suggererModeles(tousModeles, newShoe.brand, newShoe.model, 10);

  // ── Graphiques façon Garmin : tendance VO2max + prédicteur de course (allures) ──
  const vo2Hist = Array.isArray(g?.vo2maxHistory) ? g!.vo2maxHistory! : [];
  const fmtD = (s: string) => formatDateCivile(s, lang, { day: "numeric", month: "short" });
  const secToPace = (sec: number) => `${Math.floor(Math.round(sec) / 60)}:${String((Math.round(sec) % 60)).padStart(2, "0")}`;
  const vo2ChartData = vo2Hist.map(p => ({ d: fmtD(p.date), v: p.v }));
  const latestVo2pt = vo2Hist.length ? vo2Hist[vo2Hist.length - 1].v : (garminVo2 ?? 0);
  const PRED_LINES = [
    { km: 5, key: "p5", label: nomDistance("5k", lang), color: "#2563eb" },
    { km: 10, key: "p10", label: nomDistance("10k", lang), color: "#16a34a" },
    { km: 21.1, key: "p21", label: nomDistance("semi", lang), color: "#ea580c" },
    { km: 42.2, key: "p42", label: nomDistance("marathon", lang), color: "#dc2626" },
  ];
  // Allure prédite par distance, projetée sur l'historique VO2max (ancrée sur l'allure actuelle).
  const paceChartData = (effVma > 0 && latestVo2pt > 0)
    ? vo2Hist.map(p => {
        const factor = latestVo2pt / p.v; // VO2max plus haute dans le passé → allure plus rapide
        const row: Record<string, number | string> = { d: fmtD(p.date) };
        for (const ln of PRED_LINES) row[ln.key] = Math.round((predictRaceSec(effVma, ln.km) / ln.km) * factor);
        return row;
      })
    : [];

  const tabs = [
    { v: "profile", l: tr("tab.profile"), icon: User },
    { v: "goals", l: tr("tab.goals"), icon: Target },
    { v: "performance", l: tr("tab.performance"), icon: Activity },
    { v: "shoes", l: tr("tab.shoes"), icon: Footprints },
    { v: "subscription", l: tr("tab.subscription"), icon: CreditCard },
  ];

  const leagueColors: Record<string, string> = {
    bronze: "bg-orange-100 text-orange-700",
    silver: "bg-slate-100 text-slate-700",
    gold: "bg-yellow-100 text-yellow-700",
    platinum: "bg-cyan-100 text-cyan-700",
    diamond: "bg-violet-100 text-violet-700",
  };
  const league = String(profile?.league ?? "bronze");
  const leagueStyle = leagueColors[league] ?? "bg-zinc-100 text-zinc-600";

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">

      {/* ── Hero card ── */}
      <div className="flex items-center gap-4 px-1 sm:gap-5">
        {/* Avatar with upload */}
        <div className="relative shrink-0 group">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) uploadAvatar(f); e.target.value = ""; }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadingAvatar}
            className="relative h-16 w-16 overflow-hidden rounded-2xl ring-1 ring-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:h-20 sm:w-20"
            title={tr("photo.change")}
          >
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full bg-emerald-700 flex items-center justify-center text-white text-3xl font-semibold">
                {String(form.full_name)[0]?.toUpperCase() ?? "U"}
              </div>
            )}
            {/* Hover overlay */}
            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center rounded-2xl">
              {uploadingAvatar
                ? <Loader2 className="w-6 h-6 text-white animate-spin" />
                : <Camera className="w-6 h-6 text-white" />
              }
            </div>
          </button>
          {/* Plus de pastille verte « en ligne » : rien ne la calculait, elle était toujours
              allumée (15/12/2026). */}
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="truncate text-2xl font-semibold text-zinc-900">{form.full_name || tr("hero.myProfile")}</h1>
          {form.bio && <p className="text-sm text-zinc-500 mt-0.5 line-clamp-1">{form.bio}</p>}
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            {/* Le palier de ligue, traduit : la clé brute (« silver ») s'affichait telle quelle. */}
            <Link href="/dashboard/leagues" className={`rounded-md px-2 py-0.5 text-xs font-semibold ${leagueStyle}`}>
              {LX[lang]?.[`tier.${league}`] ?? LX.fr[`tier.${league}`] ?? league}
            </Link>
            {/* ⚠️ `discipline_score` N'EST CALCULÉ PAR RIEN (16/12/2026) : la colonne vaut 0 par défaut,
                « Score 0/100 » se lisait comme une mesure. Pas de score tant qu'aucun n'est calculé. */}
            {Number(profile?.discipline_score) > 0 && (
              <span className="text-xs tabular-nums text-zinc-500">
                {tr("hero.score", { n: Math.round(Number(profile?.discipline_score)) })}
              </span>
            )}
            {(stats.streak ?? 0) > 0 && (
              <span className="flex items-center gap-1 text-xs font-medium text-zinc-600">
                <Flame className="h-3 w-3 text-orange-500" />
                {tr((stats.streak ?? 0) > 1 ? "hero.streakP" : "hero.streak", { n: stats.streak ?? 0 })}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── Chiffres de l'année : UN panneau, quatre cellules séparées d'un filet (15/12/2026 :
          quatre cartes identiques côte à côte, plus une cinquième dessous, se lisaient comme un
          gabarit). La répartition par discipline en est la ligne du bas. ── */}
      <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <div className="grid grid-cols-2 gap-px bg-zinc-100 sm:grid-cols-4">
          <StatCard label={tr("stat.kmYear")} value={compteur(stats.kmYear)} unit="km" />
          <StatCard label={tr("stat.kmMonth")} value={compteur(stats.kmMonth)} unit="km" />
          <StatCard label={tr("stat.sessions")} value={compteur(stats.sessionsMonth)} />
          <StatCard label={tr("stat.longest")} value={compteur(stats.longestRun)} unit="km" />
        </div>

        {/* ── Répartition par discipline ──
            Les compteurs ci-dessus ne comptent que la COURSE. Le reste de l'activité
            n'est pas effacé pour autant : il est montré à part, là où il ne fausse rien. */}
        {stats.bySport && (
          <div className="border-t border-zinc-100 px-4 py-4 sm:px-5">
            <div className="mb-2.5 flex items-baseline justify-between gap-3">
              <span className="text-[13px] font-medium text-zinc-700 first-letter:uppercase">{tr("split.title")}</span>
              <span className="text-xs text-zinc-500">{tr("split.year")}</span>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
              {([
                ["split.road", stats.bySport.year.road, "bg-emerald-500"],
                ["split.trail", stats.bySport.year.trail, "bg-lime-600"],
                ["split.bike", stats.bySport.year.bike, "bg-sky-500"],
                ["split.hike", stats.bySport.year.hike, "bg-amber-500"],
              ] as const).map(([key, value, dot]) => (
                <div key={key} className="min-w-0">
                  <dt className="flex min-w-0 items-center gap-1.5 text-xs text-zinc-500">
                    <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${dot}`} />
                    <span className="truncate">{tr(key)}</span>
                  </dt>
                  <dd className="mt-0.5 pl-3 text-sm font-semibold tabular-nums text-zinc-900">
                    {Math.round(value)}<span className="ml-0.5 text-xs font-medium text-zinc-500">km</span>
                  </dd>
                </div>
              ))}
            </dl>
            <AideRepliee className="">{tr("split.note")}</AideRepliee>
          </div>
        )}
      </section>

      {/* Le récapitulatif de l'année (24/12/2026) : une carte sombre, la seule de l'écran. */}
      {charge && (
        <Link href={`/dashboard/annee?annee=${anneeDuBilan(charge.aujourdhui)}`} className="flex items-center justify-between gap-4 rounded-2xl bg-zinc-900 px-4 py-4 text-white transition-colors hover:bg-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 sm:px-5">
          <span className="min-w-0">
            <span className="block text-lg font-semibold leading-tight">{fill(ANNEE_T[lang]?.titre ?? ANNEE_T.fr.titre, { annee: anneeDuBilan(charge.aujourdhui) })}</span>
            <span className="mt-0.5 block text-sm text-zinc-400">{(ANNEE_T[lang] ?? ANNEE_T.fr).voir}</span>
          </span>
          <ChevronRight className="h-5 w-5 flex-shrink-0 text-zinc-400" strokeWidth={1.75} />
        </Link>
      )}

      {/* L'état d'entraînement en un mot, visible quel que soit l'onglet (24/12/2026). */}
      {charge && <CarteEtatEntrainement seances={charge.seances} raceDate={charge.raceDate} aujourdhui={charge.aujourdhui} />}

      {/* ── Onglets : un trait sous l'onglet ouvert, à la couleur de la marque, au lieu d'une
          piste grise de pastilles. Une ligne qui défile au doigt sur téléphone. ── */}
      <nav aria-label={tr("hero.myProfile")}
        className="-mx-3 border-b border-zinc-200 px-3 md:mx-0 md:px-0">
        <div ref={railOnglets} className="relative flex gap-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map(t => (
            <button key={t.v} type="button" onClick={() => ouvrirOnglet(t.v)} aria-current={tab === t.v ? "page" : undefined}
              className={`-mb-px flex h-11 flex-shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 text-sm font-medium transition-colors focus:outline-none focus-visible:text-zinc-900 ${
                tab === t.v ? "border-emerald-600 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800"
              }`}>
              <t.icon className={`h-4 w-4 ${tab === t.v ? "text-emerald-600" : "text-zinc-400"}`} strokeWidth={1.75} />
              {t.l}
            </button>
          ))}
        </div>
      </nav>

      <AnimatePresence mode="wait">
        {/* ── PROFIL tab ── */}
        {tab === "profile" && (
          <motion.div key="profile" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
            <div className="bento-card space-y-4">
              <h3 className="font-semibold text-zinc-900 flex items-center gap-2"><User className="w-4 h-4" /> {tr("pi.title")}</h3>
              <div className="grid grid-cols-2 gap-4">
                {/* Avatar quick-change inside form */}
                <div className="col-span-2 flex items-center gap-4 p-3 bg-zinc-50 rounded-2xl">
                  <div className="w-14 h-14 rounded-2xl overflow-hidden shrink-0 shadow">
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-emerald-700 flex items-center justify-center text-white text-xl font-semibold">
                        {String(form.full_name)[0]?.toUpperCase() ?? "U"}
                      </div>
                    )}
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-medium text-zinc-700 mb-1">{tr("photo.title")}</div>
                    <div className="text-xs text-zinc-500 mb-2">{tr("photo.hint")}</div>
                    <AidePhotos statuts={[statutPhoto]} className="mb-2" />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingAvatar}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-700 hover:border-emerald-400 hover:text-emerald-600 transition disabled:opacity-50"
                    >
                      {uploadingAvatar ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                      {uploadingAvatar ? tr("photo.uploading") : tr("photo.change")}
                    </button>
                  </div>
                </div>
              <div className="col-span-2">
                  <label htmlFor={`${cid}-c0`} className="text-xs font-medium text-zinc-500 block mb-1">{tr("f.name")}</label>
                  <input id={`${cid}-c0`} value={form.full_name} onChange={e => setForm(f => ({...f, full_name: e.target.value}))}
                    className="w-full px-4 py-3 rounded-xl border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                </div>
                {[{k:"age",l:tr("f.age")},{k:"height_cm",l:tr("f.height")},{k:"weight_kg",l:tr("f.weight")}].map(({k,l}) => (
                  <div key={k}>
                    <label htmlFor={`${cid}-${k}`} className="text-xs font-medium text-zinc-500 block mb-1">{l}</label>
                    <input id={`${cid}-${k}`} type="number" value={(form as unknown as Record<string,string>)[k]}
                      onChange={e => setForm(f => ({...f, [k]: e.target.value}))}
                      className="w-full px-4 py-3 rounded-xl border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                  </div>
                ))}
                <div>
                  <label htmlFor={`${cid}-genre`} className="text-xs font-medium text-zinc-500 block mb-1">{tr("f.genre")}</label>
                  <select id={`${cid}-genre`} value={form.gender} onChange={e => setForm(f => ({ ...f, gender: e.target.value }))}
                    className="w-full px-4 py-3 rounded-xl border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white">
                    <option value="">{tr("f.genreVide")}</option>
                    <option value="female">{tr("f.genreF")}</option>
                    <option value="male">{tr("f.genreM")}</option>
                    <option value="other">{tr("f.genreA")}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor={`${cid}-c2`} className="text-xs font-medium text-zinc-500 block mb-1">{tr("f.lang")}</label>
                  <select id={`${cid}-c2`} value={lang} onChange={e => { const l = e.target.value as Lang; setLang(l); setForm(f => ({ ...f, preferred_language: l })); }}
                    className="w-full px-4 py-3 rounded-xl border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white">
                    {languageOptions.map(o => (
                      <option key={o.value} value={o.value}>{o.flag} {o.label}</option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <label htmlFor={`${cid}-c3`} className="text-xs font-medium text-zinc-500 block mb-1">{tr("f.bio")}</label>
                  <textarea id={`${cid}-c3`} value={form.bio} onChange={e => setForm(f => ({...f, bio: e.target.value}))}
                    placeholder={tr("f.bioPh")}
                    rows={3} maxLength={200}
                    className="w-full px-4 py-3 rounded-xl border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none" />
                  <div className="text-right text-xs text-zinc-500 mt-1">{form.bio.length}/200</div>
                </div>
                <div className="col-span-2 grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-zinc-500 block mb-1.5">{tr("f.warmup")}</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[5,10,15,20,25,30].map(m => (
                        <button key={m} type="button" onClick={() => setForm(f => ({...f, warmup_min: m}))}
                          className={`py-2 rounded-xl text-sm font-medium border transition ${form.warmup_min === m ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"}`}>
                          {m} min
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-zinc-500 block mb-1.5">{tr("f.cooldown")}</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[5,10,15,20,25,30].map(m => (
                        <button key={m} type="button" onClick={() => setForm(f => ({...f, cooldown_min: m}))}
                          className={`py-2 rounded-xl text-sm font-medium border transition ${form.cooldown_min === m ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"}`}>
                          {m} min
                        </button>
                      ))}
                    </div>
                  </div>
                  <AideRepliee className="col-span-2">{tr("f.wcHint")}</AideRepliee>
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-medium text-zinc-500 block mb-1.5">{tr("f.longMode")}</label>
                  <div className="flex gap-2">
                    {([["run", "f.longRun"], ["bike", "f.longBike"]] as const).map(([v, k]) => (
                      <button key={v} type="button" onClick={() => setForm(f => ({ ...f, long_run_mode: v }))}
                        className={`flex-1 py-2.5 rounded-xl text-sm font-medium border transition ${form.long_run_mode === v ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"}`}>
                        {tr(k)}
                      </button>
                    ))}
                  </div>
                  <AideRepliee className="">{tr("f.longHint")}</AideRepliee>
                </div>
                {/* Volume visé (plafond de progression, lib/coach/volumeCible) et FC déclarées : facultatifs. */}
                <div className={`col-span-2 grid grid-cols-2 gap-3 ${montrerDepart ? "" : "sm:grid-cols-3"}`}>
                  {FACULTATIFS.filter((c) => montrerDepart || !DU_DEPART.has(c.k)).map((c) => (
                    <div key={c.k} className={DU_DEPART.has(c.k) ? "col-span-2 sm:col-span-1" : c.k === "target_weekly_km" ? `col-span-2 ${montrerDepart ? "" : "sm:col-span-1"}` : ""}>
                      <label htmlFor={`${cid}-${c.k}`} className="text-xs font-medium text-zinc-500 block mb-1">{tr(c.l)}</label>
                      <input id={`${cid}-${c.k}`} type="text" inputMode="decimal" autoComplete="off" value={form[c.k]}
                        aria-describedby={`${cid}-${DU_DEPART.has(c.k) ? "dep" : c.k === "target_weekly_km" ? "vol" : "fc"}-aide`}
                        onChange={e => setForm(f => ({ ...f, [c.k]: e.target.value }))}
                        className="w-full px-4 py-3 rounded-xl border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                      {(c.k === "km_semaine_declare" || c.k === "target_weekly_km") && (
                        <p id={`${cid}-${c.k === "km_semaine_declare" ? "dep" : "vol"}-aide`} className="mt-1.5 text-[11px] text-zinc-500">{tr(c.k === "km_semaine_declare" ? "f.kmDepHint" : "f.volHint")}</p>
                      )}
                    </div>
                  ))}
                  <AideRepliee id={`${cid}-fc-aide`} className="col-span-full">{tr("f.fcHint")}</AideRepliee>
                </div>

                {/* Ancienneté — plafonne la charge que le plan (déterministe, sans IA) se permet de prescrire. */}
                <div className="col-span-2">
                  <label className="text-xs font-medium text-zinc-500 block mb-1.5">{tr("f.exp")}</label>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                    {([[0, "f.exp0"], [1, "f.exp1"], [2, "f.exp2"], [4, "f.exp4"], [8, "f.exp8"], [12, "f.exp12"]] as const).map(([v, k]) => (
                      <button key={v} type="button" onClick={() => setForm(f => ({ ...f, running_years: v }))}
                        className={`py-2 rounded-xl text-sm font-medium border transition ${form.running_years === v ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"}`}>
                        {tr(k)}
                      </button>
                    ))}
                  </div>
                  <AideRepliee className="">{tr("f.expHint")}</AideRepliee>
                </div>

                {/* Débutant complet ? « Pas encore » = programme marche-course (lib/coach/marcheCourse). */}
                {(form.running_years === 0 || form.peut_courir_30min === false) && (
                  <div className="col-span-2">
                    <label className="text-xs font-medium text-zinc-500 block mb-1.5">{tr("f.q30")}</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([[true, "f.q30Oui"], [false, "f.q30Non"]] as const).map(([v, k]) => (
                        <button key={k} type="button" onClick={() => setForm(f => ({ ...f, peut_courir_30min: v }))}
                          className={`py-2 rounded-xl text-sm font-medium border transition ${form.peut_courir_30min === v ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"}`}>
                          {tr(k)}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-1.5">{tr("f.q30Hint")}</p>
                  </div>
                )}

                {/* Disponibilités — le plan n'a de valeur que s'il est tenable. */}
                <div className="col-span-2">
                  <label className="text-xs font-medium text-zinc-500 block mb-1.5">{tr("f.dpw")}</label>
                  <div className="grid grid-cols-6 gap-1.5">
                    {[2, 3, 4, 5, 6, 7].map(n => (
                      <button key={n} type="button" onClick={() => setForm(f => ({ ...f, days_per_week: n }))}
                        className={`py-2 rounded-xl text-sm font-medium border transition ${form.days_per_week === n ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"}`}>
                        {n}×
                      </button>
                    ))}
                  </div>
                  <AideRepliee className="">{tr("f.dpwHint")}</AideRepliee>
                </div>

                {/* DEUX SÉANCES PAR JOUR — placé ici, à côté du nombre de séances par
                    semaine, et non dans les Notifications : c'est un réglage
                    D'ENTRAÎNEMENT. Rangé au milieu des rappels et des classements, il
                    se lisait comme une préférence d'alerte. */}
                <div className="col-span-2 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-3">
                  <Toggle enabled={form.double_sessions} onToggle={async () => {
                    const actif = !form.double_sessions;
                    setForm(f => ({ ...f, double_sessions: actif }));
                    if (!actif) { setDoubleEtat(null); return; }
                    // Le verdict est demandé à l'ACTIVATION, pas à l'enregistrement :
                    // c'est au moment du geste que la question se pose.
                    setDoubleCheck(true);
                    try {
                      const r = await fetch("/api/coach/doubles");
                      setDoubleEtat(r.ok ? await r.json() : { error: "x" });
                    } catch { setDoubleEtat({ error: "x" }); }
                    finally { setDoubleCheck(false); }
                  }} label={tr("double.title")} />
                  <AideRepliee className="">{tr("double.hint")}</AideRepliee>

                  {/* LE VERDICT, EN CLAIR. C'est tout l'objet de cette fonctionnalité :
                      une case cochée qui ne produit rien doit dire pourquoi, au moment
                      où on la coche — et pas laisser l'athlète le découvrir en ne
                      voyant jamais son plan changer. */}
                  {doubleCheck && (
                    <p className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-500">
                      <Loader2 className="h-3 w-3 animate-spin" /> {tr("double.checking")}
                    </p>
                  )}
                  {!doubleCheck && doubleEtat?.error && (
                    <p className="mt-2 text-[11px] text-zinc-500">{tr("double.checkFail")}</p>
                  )}
                  {!doubleCheck && doubleEtat && !doubleEtat.error && (
                    doubleEtat.autorise ? (
                      <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] leading-relaxed text-emerald-900">
                        <p className="font-semibold">{tr("double.ok")}</p>
                        {!form.double_seuil && doubleEtat.doubleSeuil === false && (doubleEtat.manqueSeuil ?? []).length > 0 && (
                          <p className="mt-1 text-emerald-800/80">{tr("double.noThreshold")} {doubleEtat.manqueSeuil!.join(" · ")}</p>
                        )}
                      </div>
                    ) : (
                      <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-relaxed text-amber-900">
                        <p className="font-semibold">{tr("double.blocked")}</p>
                        <ul className="mt-1 space-y-0.5">
                          {(doubleEtat.manque ?? []).map((m, i) => <li key={i}>· {m}</li>)}
                        </ul>
                        <p className="mt-1.5 text-amber-800/80">{tr("double.kept")}</p>
                      </div>
                    )
                  )}

                  {/* MÉTHODE NORVÉGIENNE — une option à part : poser deux séances au seuil le
                      même jour change toute la semaine, on ne l'impose à personne. */}
                  {form.double_sessions && (
                    <div className="mt-3 border-t border-zinc-200 pt-3">
                      <Toggle enabled={form.double_seuil} onToggle={async () => {
                        const actif = !form.double_seuil;
                        setForm(f => ({ ...f, double_seuil: actif }));
                        if (!actif || doubleEtat) return;
                        setDoubleCheck(true);
                        try {
                          const r = await fetch("/api/coach/doubles");
                          setDoubleEtat(r.ok ? await r.json() : { error: "x" });
                        } catch { setDoubleEtat({ error: "x" }); }
                        finally { setDoubleCheck(false); }
                      }} label={tr("double.seuilTitle")} />
                      <p className="text-[11px] text-zinc-500 mt-1.5">{tr("double.seuilHint")}</p>
                      {form.double_seuil && !doubleCheck && doubleEtat && !doubleEtat.error && (
                        doubleEtat.doubleSeuil
                          ? <p className="mt-2 text-[12px] leading-relaxed text-emerald-800">{tr("double.seuilOk")}</p>
                          : <p className="mt-2 text-[12px] leading-relaxed text-amber-800">{tr("double.noThreshold")} {(doubleEtat.manqueSeuil ?? []).join(" · ")}</p>
                      )}
                    </div>
                  )}
                </div>

                <div className="col-span-2">
                  <label className="text-xs font-medium text-zinc-500 block mb-1.5">{tr("f.days")}</label>
                  <div className="grid grid-cols-7 gap-1.5">
                    {[1, 2, 3, 4, 5, 6, 0].map(d => {
                      const on = form.available_days.includes(d);
                      return (
                        <button key={d} type="button"
                          onClick={() => setForm(f => ({ ...f, available_days: on ? f.available_days.filter(x => x !== d) : [...f.available_days, d] }))}
                          className={`py-2 rounded-xl text-sm font-medium border transition ${on ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-400 border-zinc-200 hover:bg-zinc-50"}`}>
                          {tr("f.dayShort").split(",")[d]}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-1.5">{tr("f.daysHint")}</p>
                </div>

                {/* Sans objectif : ce que le coach pose quand il n'y a aucune course à préparer. */}
                {sansObjectif !== "illisible" && (
                  <div className="col-span-2">
                    <label className="text-xs font-medium text-zinc-500 block mb-1.5">{tr("f.sansObj")}</label>
                    <div role="radiogroup" aria-label={tr("f.sansObj")} className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                      {([[null, "f.sansObjCoach"], ["footings", "f.sansObjFootings"], ["vitesse", "f.sansObjVitesse"]] as const).map(([v, k]) => (
                        <button key={k} type="button" role="radio" aria-checked={choixLibre === v} onClick={() => setChoixLibre(v)}
                          className={`py-2 px-1.5 rounded-xl text-xs font-medium border transition ${choixLibre === v ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"}`}>
                          {tr(k)}
                        </button>
                      ))}
                    </div>
                    <AideRepliee className="">{tr("f.sansObjHint")}</AideRepliee>
                  </div>
                )}

                {/* Terrains — CHOIX MULTIPLE : décide si les séances se pilotent à l'allure ou à la FC. */}
                <div className="col-span-2">
                  <label className="text-xs font-medium text-zinc-500 block mb-1.5">{tr("f.terr")} <span className="font-normal text-zinc-500">· {tr("f.terrMulti")}</span></label>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {TERRAINS.map(t => {
                      const on = form.main_terrains.includes(t.slug);
                      return (
                        <button key={t.slug} type="button"
                          onClick={() => setForm(f => ({ ...f, main_terrains: on ? f.main_terrains.filter(s => s !== t.slug) : [...f.main_terrains, t.slug] }))}
                          className={`py-2 px-1.5 rounded-xl text-xs font-medium border transition ${on ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"}`}>
                          {terrainLabel(t, lang)}
                        </button>
                      );
                    })}
                  </div>
                  <AideRepliee className="">{tr("f.terrHint")}</AideRepliee>
                </div>

                {/* Dénivelé — dose les côtes et le D+ hebdomadaire. */}
                <div className="col-span-2">
                  <label className="text-xs font-medium text-zinc-500 block mb-1.5">{tr("f.elev")}</label>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {([["evite", "f.elevEvite"], ["modere", "f.elevModere"], ["aime", "f.elevAime"], ["specialiste", "f.elevSpec"]] as const).map(([v, k]) => (
                      <button key={v} type="button" onClick={() => setForm(f => ({ ...f, elevation_pref: v }))}
                        className={`py-2 rounded-xl text-xs font-medium border transition ${form.elevation_pref === v ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"}`}>
                        {tr(k)}
                      </button>
                    ))}
                  </div>
                  <AideRepliee className="">{tr("f.elevHint")}</AideRepliee>
                </div>

                {/* Santé — contraint la prescription du coach IA. « Rien » est une réponse valable. */}
                <div className="col-span-2 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4 space-y-4">
                  <div>
                    <div className="text-sm font-semibold text-zinc-900">{tr("h.title")}</div>
                    <p className="text-[11px] text-zinc-500 mt-0.5 leading-relaxed">{tr("h.sub")}</p>
                  </div>
                  {([["health_conditions", "h.cond", HEALTH_CONDITIONS], ["injury_zones", "h.inj", INJURY_ZONES]] as const).map(([key, titleKey, catalog]) => (
                    <div key={key}>
                      <label className="text-xs font-medium text-zinc-500 block mb-1.5">{tr(titleKey)}</label>
                      <div className="flex flex-wrap gap-1.5">
                        {catalog.map(item => {
                          const on = form[key].includes(item.slug);
                          return (
                            <button key={item.slug} type="button"
                              onClick={() => setForm(f => ({ ...f, health_declared: true, [key]: on ? f[key].filter(s => s !== item.slug) : [...f[key], item.slug] }))}
                              className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border transition ${on ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"}`}>
                              {healthLabel(item, lang)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {/* Réponse explicite « rien à signaler » : sans elle, un athlète en bonne
                      santé resterait indistinguable de quelqu'un qui n'a pas répondu. */}
                  <button type="button"
                    onClick={() => setForm(f => ({ ...f, health_declared: true, health_conditions: [], injury_zones: [] }))}
                    className={`w-full px-3 py-2.5 rounded-xl text-sm font-medium border transition ${form.health_declared && form.health_conditions.length === 0 && form.injury_zones.length === 0 ? "bg-emerald-600 text-white border-emerald-600" : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"}`}>
                    {form.health_declared && form.health_conditions.length === 0 && form.injury_zones.length === 0 ? "✓ " : ""}{tr("h.none")}
                  </button>
                  <div>
                    <label htmlFor={`${cid}-c4`} className="text-xs font-medium text-zinc-500 block mb-1.5">{tr("h.notes")}</label>
                    <textarea id={`${cid}-c4`} value={form.health_notes} onChange={e => setForm(f => ({ ...f, health_notes: e.target.value }))}
                      placeholder={tr("h.notesPh")} rows={2} maxLength={500}
                      aria-describedby={`${cid}-c4-aide`}
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none" />
                    <p id={`${cid}-c4-aide`} className="mt-1.5 text-[11px] leading-relaxed text-zinc-500">{tr("h.notesAide")}</p>
                  </div>
                  <p className="text-[11px] text-zinc-500 leading-relaxed">{tr("h.disc")}</p>
                </div>
              </div>
              <button onClick={save} disabled={saving} className="btn-brand">
                <Save className="w-4 h-4" />
                {saving ? tr("common.saving") : tr("common.save")}
              </button>
            </div>

            {/* Notifications */}
            <div className="bento-card space-y-1">
              <h3 className="font-semibold text-zinc-900 flex items-center gap-2 mb-3">
                <Bell className="w-4 h-4" /> {tr("notif.title")}
              </h3>
              {/* ⚠️ TROIS INTERRUPTEURS RETIRÉS (22/12/2026, audit App Store) : « Rappels de séance »,
                  « Objectifs atteints », « Classement ligue ». Rien n'envoyait ces notifications : les
                  allumer ne faisait rien. Un interrupteur ne revient qu'avec l'envoi qu'il commande. */}
              <Toggle enabled={form.notif_coach} onToggle={() => setForm(f => ({...f, notif_coach: !f.notif_coach}))} label={tr("notif.coach")} />
              {/* RÉSUMÉ HEBDOMADAIRE — séparé des notifications de l'app parce que ce
                  n'est PAS la même chose : les bascules ci-dessus se sauvegardent avec
                  le bouton du bas, celle-ci s'applique IMMÉDIATEMENT. Un réglage de
                  consentement e-mail qui attendrait un « Sauvegarder » laisserait
                  partir la lettre du lundi à quelqu'un qui croit s'être désabonné.
                  La désinscription vaut aussi pour une adresse abonnée AVANT la
                  création du compte : la route apparie par e-mail, pas par identifiant. */}
              <div className="mt-3 border-t border-zinc-200 pt-3">
                <Toggle
                  enabled={newsAbonne}
                  onToggle={async () => {
                    const cible = !newsAbonne;
                    setNewsAbonne(cible);
                    try {
                      const r = await fetch("/api/newsletter/preference", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ abonne: cible }),
                      });
                      if (!r.ok) setNewsAbonne(!cible);
                    } catch { setNewsAbonne(!cible); }
                  }}
                  label={tr("notif.news")}
                />
                <p className="mt-1 text-xs text-zinc-500">
                  {newsAbonne ? tr("notif.newsHint") : tr("notif.newsOff")}
                </p>
              </div>

              {/* CONFIDENTIALITÉ — elle a son onglet (Paramètres › Confidentialité, façon
                  Strava, 29/11/2026). Ici, un lien : deux interrupteurs pour le même
                  réglage se contrediraient. */}
              <Link href="/dashboard/settings?onglet=confidentialite"
                className="mt-3 flex items-center justify-between gap-3 rounded-xl border-t border-zinc-200 pt-3 text-sm font-semibold text-zinc-800 hover:text-emerald-700">
                <span>{tr("privacy.lien")}<span className="mt-0.5 block text-xs font-normal text-zinc-500">{tr("privacy.lienHint")}</span></span>
                <span aria-hidden>›</span>
              </Link>
              <div className="pt-3">
                <button onClick={save} disabled={saving} className="text-sm text-emerald-600 font-semibold hover:underline">
                  {tr("notif.save")}
                </button>
              </div>
            </div>

            {/* ══ CE QUE LE COACH FAIT DÉJÀ, DIT AU LIEU D'ÊTRE PROMIS ══════════════
                ⚠️ IL Y AVAIT ICI UN INTERRUPTEUR « MODE GUARDIAN » QUI NE COMMANDAIT RIEN.
                `guardian_mode_enabled` était écrit en base et relu UNIQUEMENT pour se
                dessiner lui-même : aucun autre fichier ne le consultait. Il annonçait
                « bloque automatiquement les séances à haute intensité en cas de
                surentraînement » et, allumé, « votre santé est protégée ».

                Deux mensonges pour le prix d'un, parce que l'allègement EXISTE et n'est
                PAS optionnel : `lib/coach/qualityBudget` retire de l'intensité dès que la
                VFC baisse, qu'une douleur est signalée, que le ressenti monte ou que la
                charge grimpe trop vite — pour tout le monde, sans réglage. L'interrupteur
                laissait donc croire, éteint, qu'on n'était pas protégé.

                Même ménage que l'onglet Sécurité (22/09/2026) : on énonce ce qui se passe,
                et on envoie là où l'athlète peut le VOIR — le calendrier motive chaque
                allègement. */}
            <div className="bento-card">
              <div className="flex items-start gap-4">
                <div className="rounded-2xl bg-emerald-50 p-3">
                  <Shield className="h-6 w-6 text-emerald-600" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold text-zinc-900">{tr("guard.title")}</h3>
                  <p className="mt-1 text-sm text-zinc-500">{tr("guard.desc")}</p>
                  <a href="/dashboard/calendrier" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:text-emerald-800">
                    {tr("guard.voir")}
                  </a>
                </div>
              </div>
            </div>

            {/* Données & confidentialité (RGPD) */}
            <div className="bento-card space-y-3">
              <h3 className="font-semibold text-zinc-900 flex items-center gap-2"><Shield className="w-4 h-4 text-zinc-500" /> {tr("gdpr.title")}</h3>
              <p className="text-sm text-zinc-500">{tr("gdpr.desc")}</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={exportData} disabled={exporting}
                  className="flex items-center gap-1.5 px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold text-zinc-700 hover:border-emerald-400 hover:text-emerald-600 transition disabled:opacity-50">
                  {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  {exporting ? tr("gdpr.exporting") : tr("gdpr.export")}
                </button>
                <a href="/confidentialite" className="flex items-center gap-1.5 px-3 py-2 bg-white border border-zinc-200 rounded-xl text-sm font-semibold text-zinc-700 hover:border-zinc-400 transition">
                  {tr("gdpr.privacy")}
                </a>
              </div>
              {/* ⚠️ L'APPLE STORE EXIGE LA SUPPRESSION DANS L'APP (règle 5.1.1(v), 17/12/2026) : ce texte
                  envoyait écrire un e-mail, alors que Réglages › Compte supprime le compte en un geste. */}
              <p className="text-xs text-zinc-500">{tr("gdpr.delPre")}<Link href="/dashboard/settings?onglet=compte" className="font-semibold text-zinc-800 underline">{tr("gdpr.delLien")}</Link>{tr("gdpr.delPost")}</p>
            </div>
          </motion.div>
        )}

        {/* ── OBJECTIFS tab ── */}
        {tab === "goals" && (
          <motion.div key="goals" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-zinc-900">{tr("goals.title")}</h3>
                <p className="text-xs text-zinc-500 mt-0.5">{tr("goals.summary", { a: goals.filter(g => !g.achieved).length, b: goals.filter(g => g.achieved).length })}</p>
              </div>
              <button onClick={() => setAddingGoal(true)}
                className="flex items-center gap-1.5 bg-zinc-900 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-zinc-700 transition">
                <Plus className="w-4 h-4" /> {tr("common.add")}
              </button>
            </div>

            {/* Add goal form */}
            <AnimatePresence>
              {addingGoal && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
                  className="bento-card border-2 border-emerald-200 bg-emerald-50 overflow-hidden">
                  <div className="flex items-center justify-between mb-4">
                    <h4 className="font-semibold text-zinc-900">{tr("goals.new")}</h4>
                    <button onClick={() => setAddingGoal(false)}><X className="w-4 h-4 text-zinc-400" /></button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2">
                      <label className="text-xs font-medium text-zinc-500 block mb-1">{tr("goals.type")}</label>
                      <div className="flex gap-2 flex-wrap">
                        {GOAL_TYPES.map(gt => (
                          <button key={gt.value} onClick={() => setNewGoal(g => ({...g, type: gt.value}))}
                            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                              newGoal.type === gt.value ? "bg-emerald-500 text-white border-emerald-500" : "bg-white text-zinc-600 border-zinc-200 hover:border-emerald-300"
                            }`}>
                            {tr(gt.labelKey)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="col-span-2">
                      <label htmlFor={`${cid}-c5`} className="text-xs font-medium text-zinc-500 block mb-1">{tr("goals.name")}</label>
                      <input id={`${cid}-c5`} value={newGoal.label} onChange={e => setNewGoal(g => ({...g, label: e.target.value}))}
                        placeholder={newGoal.type === "race" ? tr("goals.namePhRace") : tr("goals.namePhOther")}
                        className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white" />
                    </div>
                    <div>
                      <label htmlFor={`${cid}-c6`} className="text-xs font-medium text-zinc-500 block mb-1">
                        {tr("goals.targetVal", { unit: GOAL_TYPES.find(g => g.value === newGoal.type)?.unit ?? "" })}
                      </label>
                      <input id={`${cid}-c6`} type="number" value={newGoal.target_value} onChange={e => setNewGoal(g => ({...g, target_value: e.target.value}))}
                        placeholder={tr("goals.targetValPh")}
                        className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white" />
                    </div>
                    {newGoal.type === "race" && (
                      <div>
                        <label htmlFor={`${cid}-c7`} className="text-xs font-medium text-zinc-500 block mb-1">{tr("goals.targetDate")}</label>
                        <input id={`${cid}-c7`} type="date" value={newGoal.target_date} onChange={e => setNewGoal(g => ({...g, target_date: e.target.value}))}
                          className="w-full px-3 py-2.5 rounded-xl border border-zinc-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white" />
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 mt-4">
                    <button onClick={addGoal} className="flex-1 bg-emerald-500 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-emerald-600 transition">
                      {tr("goals.create")}
                    </button>
                    <button onClick={() => setAddingGoal(false)} className="px-4 py-2.5 rounded-xl text-sm font-medium bg-white text-zinc-600 border border-zinc-200">
                      {tr("common.cancel")}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Goals list */}
            {goals.length === 0 && !addingGoal ? (
              <div className="bento-card text-center py-12">
                <Target className="w-10 h-10 text-zinc-300 mx-auto mb-3" />
                <p className="text-zinc-400 text-sm">{tr("goals.emptyTitle")}</p>
                <p className="text-zinc-300 text-xs mt-1">{tr("goals.emptyDesc")}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {goals.map(goal => {
                  const pct = goal.target_value > 0 ? goal.current_value / goal.target_value : 0;
                  const daysLeft = goal.target_date
                    ? Math.ceil((new Date(goal.target_date).getTime() - Date.now()) / 86400000)
                    : null;
                  const gt = GOAL_TYPES.find(g => g.value === goal.type);
                  return (
                    <motion.div key={goal.id} layout
                      className={`bento-card flex gap-4 transition ${goal.achieved ? "opacity-60" : ""}`}>
                      <div className="shrink-0">
                        <ProgressRing pct={pct} size={64} stroke={6} color={goal.achieved ? "#16a34a" : "#3b82f6"} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-zinc-900 text-sm">{goal.label}</span>
                              {goal.achieved && <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-semibold">{tr("goals.achieved")}</span>}
                            </div>
                            <div className="text-xs text-zinc-500 mt-0.5">
                              {goal.current_value} / {goal.target_value} {gt?.unit}
                              {daysLeft !== null && (
                                <span className={`ml-2 font-medium ${daysLeft < 30 ? "text-orange-500" : "text-zinc-400"}`}>
                                  · {daysLeft > 0 ? compteARebours(daysLeft, lang) : tr("goals.past")}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex gap-1 shrink-0">
                            <button onClick={() => toggleGoalAchieved(goal)}
                              className={`p-1.5 rounded-lg transition ${goal.achieved ? "bg-emerald-100 text-emerald-600" : "bg-zinc-100 text-zinc-400 hover:text-emerald-500"}`}>
                              <CheckCircle className="w-4 h-4" />
                            </button>
                            <button onClick={() => deleteGoal(goal.id)}
                              className="p-1.5 rounded-lg bg-zinc-100 text-zinc-400 hover:text-red-500 transition">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <div className="mt-2 h-1.5 bg-zinc-100 rounded-full overflow-hidden">
                          <motion.div className={`h-full rounded-full ${goal.achieved ? "bg-emerald-500" : "bg-blue-500"}`}
                            initial={{ width: 0 }} animate={{ width: `${Math.min(pct * 100, 100)}%` }}
                            transition={{ duration: 0.8, ease: "easeOut" }} />
                        </div>
                        <div className="text-right text-xs text-zinc-500 mt-1">{Math.round(pct * 100)}%</div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}

            {/* Quick stats for goals context */}
            <div className="bento-card">
              <div className="text-[13px] font-medium mb-3 text-zinc-500">{tr("goals.context")}</div>
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <div className="text-2xl font-semibold tabular-nums text-zinc-900">{compteur(stats.kmMonth)}</div>
                  <div className="text-xs text-zinc-500 mt-1">{tr("goals.ctxMonth")}</div>
                </div>
                <div>
                  <div className="text-2xl font-semibold tabular-nums text-zinc-900">{compteur(stats.kmYear)}</div>
                  <div className="text-xs text-zinc-500 mt-1">{tr("goals.ctxYear")}</div>
                </div>
                <div>
                  <div className="text-2xl font-semibold tabular-nums text-zinc-900">{compteur(stats.streak)}</div>
                  <div className="text-xs text-zinc-500 mt-1">{tr("goals.ctxStreak")}</div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ── PERFORMANCE tab ── */}
        {tab === "performance" && (
          <motion.div key="performance" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
            {/* Coureur guidé à la sensation : prédictions, allures et zones sont des repères, pas des cibles.
                L'antécédent enregistré OU celui du formulaire en cours : la note ne disparaît pas avant l'enregistrement.
                Sans VMA ni FC max, l'onglet n'affiche aucun chiffre : pas de note. */}
            {(effVma > 0 || maxHr > 0) && <NoteReperesSensation conditions={[...(Array.isArray(profile?.health_conditions) ? profile.health_conditions : []), ...form.health_conditions]} lang={lang} />}

            {/* Key metrics */}
            <div className="bento-card space-y-4">
              <h3 className="font-semibold text-zinc-900 flex items-center gap-2"><BarChart2 className="w-4 h-4" /> {tr("perf.title")}</h3>
              {(baseline || effVma > 0) ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: tr("perf.vma"), value: effVma > 0 ? `${effVma}` : "—", unit: "km/h" },
                      { label: tr("perf.maxHr"), value: maxHr > 0 ? `${maxHr}` : "—", unit: "bpm" },
                      { label: tr("perf.restHr"), value: restHr ? `${restHr}` : "—", unit: restHr ? "bpm" : "" },
                      { label: tr("perf.lt"), value: ltHrEff ? `${ltHrEff}` : "—", unit: ltHrEff ? "bpm" : "" },
                    ].map(m => (
                      // Quatre tuiles neutres : une teinte par tuile (bleu, rouge, vert, orange) ne
                      // disait rien de plus que le libellé (15/12/2026).
                      <div key={m.label} className="rounded-xl bg-zinc-50 p-4">
                        <div className="mb-1 text-xs text-zinc-500">{m.label}</div>
                        <div className="text-xl font-semibold tabular-nums text-zinc-900">{String(m.value)}<span className="text-xs font-medium text-zinc-500 ml-1">{m.unit}</span></div>
                      </div>
                    ))}
                  </div>

                  {testPerime && (
                    <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-100 px-3 py-2 text-xs text-amber-700">
                      <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                      <span>{tr(`perf.testPerime.${testPerime.raison}`, { n: JOURS_TEST_VMA, d: testPerime.date ? formatDateCivile(testPerime.date, lang, { day: "numeric", month: "long", year: "numeric" }) : "" })}{fitness?.testVmaExclu ? "" : ` ${tr(fitness?.douleurActive ? "perf.testApresDouleur" : "perf.refaisTest")}`}</span>
                    </div>
                  )}
                  {vmaSource === "séances" && (
                    <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-100 px-3 py-2 text-xs text-amber-700">
                      <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                      <span>{tr(fitness?.testVmaExclu || fitness?.douleurActive ? "perf.vmaWarnSansTest" : "perf.vmaWarn")}</span>
                    </div>
                  )}

                  {/* VO2max — multi-sources (façon Garmin) + échelle de niveau visuelle */}
                  {vo2max && (
                    <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50 p-4">
                      <div className="flex items-center gap-4">
                        <div className="flex h-16 w-16 flex-shrink-0 flex-col items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-violet-100">
                          <div className="text-2xl font-semibold leading-none tabular-nums text-zinc-900">{vo2max}</div>
                          <div className="mt-0.5 text-[11px] font-semibold text-zinc-400 first-letter:uppercase">ml/kg/min</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-zinc-900">{tr("perf.vo2est")}</div>
                          <div className="truncate text-xs text-zinc-500">{tr("perf.vo2from", { sources: vo2?.sources.join(" + ") ?? "" })}</div>
                          <div className={`mt-0.5 text-xs font-semibold ${vo2max >= 56 ? "text-emerald-600" : vo2max >= 46 ? "text-blue-600" : vo2max >= 36 ? "text-orange-500" : "text-zinc-500"}`}>{vo2maxLabel(vo2max)}</div>
                        </div>
                      </div>
                      {/* Position sur l'échelle 30 → 72 ml/kg/min (moyen → élite) */}
                      <div className="relative mt-3.5 h-2 rounded-full" style={{ background: "linear-gradient(90deg,#e4e4e7,#059669)" }}>
                        <div className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-zinc-900 shadow-md"
                          style={{ left: `${Math.min(100, Math.max(0, ((vo2max - 30) / 42) * 100))}%` }} />
                      </div>
                      {vo2ChartData.length > 1 && (
                        <div className="mt-4">
                          <div className="text-[11px] font-semibold text-zinc-500 mb-1 first-letter:uppercase">{tr("perf.vo2trend")}</div>
                          <ResponsiveContainer width="100%" height={130}>
                            <LineChart data={vo2ChartData} margin={{ top: 6, right: 10, bottom: 0, left: -22 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                              <XAxis dataKey="d" tick={{ fontSize: 10, fill: "#a1a1aa" }} interval="preserveStartEnd" minTickGap={32} axisLine={false} tickLine={false} />
                              <YAxis domain={["dataMin - 1", "dataMax + 1"]} tick={{ fontSize: 10, fill: "#a1a1aa" }} width={30} axisLine={false} tickLine={false} />
                              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12, border: "1px solid #e4e4e7" }} formatter={(v: number | string) => [`${v} ml/kg/min`, "VO2max"]} />
                              <Line type="monotone" dataKey="v" stroke="#7c3aed" strokeWidth={2.5} dot={false} />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-center py-10">
                  <AlertCircle className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
                  {/* Après une coupure ou une blessure, sans mesure depuis : on le DIT, on ne fabrique rien (16/12/2026). */}
                  <p className="text-zinc-500 text-sm">{tr("perf.emptyTitle")}</p>
                  <p className="text-zinc-500 text-xs mt-1">{fitness?.aRemesurer ? `${tr("perf.aRemesurer")} ${REMESURE_T[lang][fitness?.remesure ?? "plus-tard"]}` : tr(fitness?.testVmaExclu || fitness?.douleurActive ? "perf.emptyDescSansTest" : "perf.emptyDesc")}</p>
                  {testPerime && <p className="text-amber-700 text-xs mt-1">{tr(`perf.testPerime.${testPerime.raison}`, { n: JOURS_TEST_VMA, d: testPerime.date ? formatDateCivile(testPerime.date, lang, { day: "numeric", month: "long", year: "numeric" }) : "" })}</p>}
                </div>
              )}
              {/* Refaire un test VMA quand on veut, à toutes les offres (20/12/2026, `TestVmaALaDemande`). */}
              <TestVmaALaDemande exclu={!!((fitness?.testDemandeExclu ?? fitness?.testVmaExclu) || fitness?.douleurActive)} demandeLe={fitness?.testDemande?.demandeLe ?? null} prevuLe={fitness?.testDemande?.prevuLe ?? null} passeLe={fitness?.testDemande?.passeLe ?? null} jourVoulu={fitness?.testDemande?.jourVoulu ?? null} aujourdhui={fitness?.testDemande?.aujourdhui ?? null} />
            </div>

            {/* « Forme & charge » lisait les chiffres de la montre et les nommait autrement que l'accueil :
                remplacé par la carte « État d'entraînement » en haut du profil (24/12/2026). */}

            {sansChrono && effVma > 0 && (
              <div className="bento-card space-y-2">
                <h3 className="font-semibold text-zinc-900 flex items-center gap-2"><Trophy className="w-4 h-4 text-zinc-400" strokeWidth={1.5} /> {tr("perf.predTitle")}</h3>
                <p className="text-sm text-zinc-600">{tDico(sansChrono === "attente" ? "obj.sansChronoAttente" : "obj.sansChronoIllisible")}.</p>
              </div>
            )}

            {/* Prédictions de chrono par distance */}
            {predictions.length > 0 && (
              <div className="bento-card space-y-3">
                <h3 className="font-semibold text-zinc-900 flex items-center gap-2"><Trophy className="w-4 h-4 text-zinc-400" strokeWidth={1.5} /> {tr("perf.predTitle")}</h3>
                <p className="text-xs text-zinc-500 -mt-1">{tr(clePredictions(vmaSource, !!(fitness?.testVmaExclu || fitness?.douleurActive)))}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {predictions.map((p, i) => (
                    <div key={p.label} className="rounded-2xl bg-zinc-50 p-4 text-center">
                      <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-zinc-500">
                        <span className="h-2 w-2 rounded-full" style={{ background: PRED_LINES[i]?.color ?? "#71717a" }} />{nomDistance(p.cle, lang)}
                      </div>
                      <div className="text-xl font-semibold text-zinc-900 mt-1">{p.time}</div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">{p.pace}</div>
                    </div>
                  ))}
                </div>
                {paceChartData.length > 1 && (
                  <div className="pt-2">
                    <div className="text-[11px] font-semibold text-zinc-500 mb-1 first-letter:uppercase">{tr("perf.predGraph")}</div>
                    <ResponsiveContainer width="100%" height={200}>
                      <LineChart data={paceChartData} margin={{ top: 6, right: 12, bottom: 0, left: -8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                        <XAxis dataKey="d" tick={{ fontSize: 10, fill: "#a1a1aa" }} interval="preserveStartEnd" minTickGap={32} axisLine={false} tickLine={false} />
                        <YAxis reversed domain={["dataMin - 8", "dataMax + 8"]} tickFormatter={(s: number) => secToPace(s)} tick={{ fontSize: 10, fill: "#a1a1aa" }} width={42} axisLine={false} tickLine={false} />
                        <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12, border: "1px solid #e4e4e7" }} formatter={(v: number | string, n) => [`${secToPace(Number(v))}/km`, n]} />
                        {PRED_LINES.map(ln => (
                          <Line key={ln.key} type="monotone" dataKey={ln.key} name={ln.label} stroke={ln.color} strokeWidth={2.2} dot={false} />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                    <div className="mt-1.5 flex flex-wrap justify-center gap-x-4 gap-y-1">
                      {PRED_LINES.map(ln => (
                        <span key={ln.key} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-500">
                          <span className="h-2 w-2 rounded-full" style={{ background: ln.color }} />{ln.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* HR Zones — sans FC max connue, on le DIT (12/11/2026) au lieu d'une carte qui disparaît. */}
            {!zones && (
              <div className="bento-card">
                <h3 className="font-semibold text-zinc-900 flex items-center gap-2"><Heart className="w-4 h-4 text-zinc-400" strokeWidth={1.5} /> {tr("perf.zonesTitle")}</h3>
                <p className="mt-2 text-sm text-zinc-600">{tr(fitness?.fcMaxPanne ? "perf.zonesPanne" : "perf.zonesInconnues")}</p>
              </div>
            )}
            {zones && (
              <div className="bento-card space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-zinc-900 flex items-center gap-2"><Heart className="w-4 h-4 text-zinc-400" strokeWidth={1.5} /> {tr("perf.zonesTitle")}</h3>
                  <span className="text-xs text-zinc-500">{tr("perf.maxHrLabel", { n: maxHr })}</span>
                </div>
                <div className="space-y-3">
                  {zones.map(zone => (
                    <div key={zone.z} className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-xl ${zone.color} flex items-center justify-center text-white text-xs font-semibold shrink-0`}>
                        {zone.z}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-sm font-semibold text-zinc-700">{zone.name}</span>
                          <span className={`text-xs font-mono font-semibold ${zone.textColor}`}>{zone.min}–{zone.max} bpm</span>
                        </div>
                        <div className="h-2 bg-zinc-100 rounded-full overflow-hidden">
                          <motion.div
                            className={`h-full rounded-full ${zone.color}`}
                            style={{ width: `${((zone.max - zone.min) / maxHr) * 100 + zone.min / maxHr * 80}%` }}
                            initial={{ width: 0 }} animate={{ width: `${((zone.max - zone.min) / maxHr) * 100 + zone.min / maxHr * 80}%` }}
                            transition={{ duration: 0.8, ease: "easeOut", delay: zones.indexOf(zone) * 0.1 }} />
                        </div>
                        <div className="text-xs text-zinc-500 mt-0.5">{zone.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Allures de référence */}
            {vma > 0 && !sansChrono && (
              <div className="bento-card space-y-3">
                <h3 className="font-semibold text-zinc-900 flex items-center gap-2"><Clock className="w-4 h-4" /> {tr("perf.pacesTitle")}</h3>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: tr("pace.z2"), pct: 0.65, color: "text-emerald-600" },
                    { label: tr("pace.tempo"), pct: 0.80, color: "text-yellow-600" },
                    { label: tr("pace.seuil"), pct: 0.88, color: "text-orange-600" },
                    { label: tr("pace.vma"), pct: 1.00, color: "text-red-600" },
                  ].map(({ label, pct, color }) => {
                    const speedKmh = vma * pct;
                    const secsPerKm = 3600 / speedKmh;
                    const mins = Math.floor(Math.round(secsPerKm) / 60);
                    const secs = Math.round(secsPerKm) % 60;
                    return (
                      <div key={label} className="bg-zinc-50 rounded-2xl p-3">
                        <div className="text-xs text-zinc-500 mb-1">{label}</div>
                        <div className={`text-lg font-semibold ${color}`}>{mins}:{String(secs).padStart(2,"0")}<span className="text-xs font-normal text-zinc-500 ml-1">min/km</span></div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Test de lactate : les seuils MESURÉS passent devant les allures estimées. */}
            {!sansChrono && <TestLactateCard />}
          </motion.div>
        )}

        {/* ── CHAUSSURES tab ── */}
        {tab === "shoes" && (
          <motion.div key="shoes" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-zinc-900">{tr("shoes.title")}</h3>
                <p className="text-xs text-zinc-500 mt-0.5">{tr(shoeList.length > 1 ? "shoes.countP" : "shoes.count", { n: shoeList.length })}</p>
              </div>
              <button onClick={() => setAddingShoe(true)}
                className="flex items-center gap-1.5 bg-zinc-900 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-zinc-700 transition">
                <Plus className="w-4 h-4" /> {tr("common.add")}
              </button>
            </div>

            {/* Add shoe form */}
            <AnimatePresence>
              {addingShoe && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden rounded-2xl border border-emerald-100 bg-white p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h4 className="flex items-center gap-2 font-semibold text-zinc-900"><Footprints className="h-4 w-4 text-emerald-600" /> {tr("shoes.new")}</h4>
                    <button onClick={() => setAddingShoe(false)} className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-600"><X className="h-4 w-4" /></button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="relative">
                      <label htmlFor={`${cid}-c8`} className="mb-1 block text-xs font-semibold text-zinc-500">{tr("shoes.brand")}</label>
                      <input id={`${cid}-c8`} value={newShoe.brand} onChange={e => setNewShoe(s => ({...s, brand: e.target.value, model: "" }))}
                        onFocus={() => setBrandFocus(true)} onBlur={() => setTimeout(() => setBrandFocus(false), 150)}
                        placeholder={tr("shoes.brandPh")} autoComplete="off"
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm transition-colors focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                      {brandFocus && shoeBrandOpts.length > 0 && (
                        <div className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-zinc-200 bg-white py-1 shadow-xl">
                          {shoeBrandOpts.map(b => (
                            <button key={b} type="button" onMouseDown={e => e.preventDefault()}
                              onClick={() => { setNewShoe(s => ({ ...s, brand: b, model: "" })); setBrandFocus(false); }}
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-zinc-700 transition-colors hover:bg-emerald-50">
                              <Footprints className="h-3.5 w-3.5 flex-shrink-0 text-zinc-300" /> {b}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="relative">
                      <label htmlFor={`${cid}-c9`} className="mb-1 block text-xs font-semibold text-zinc-500">{tr("shoes.model")}</label>
                      <input id={`${cid}-c9`} value={newShoe.model} onChange={e => setNewShoe(s => ({...s, model: e.target.value}))}
                        onFocus={() => setModelFocus(true)} onBlur={() => setTimeout(() => setModelFocus(false), 150)}
                        placeholder={tr("shoes.modelPh")} autoComplete="off"
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm transition-colors focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                      {modelFocus && shoeModelOpts.length > 0 && (
                        <div className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-zinc-200 bg-white py-1 shadow-xl">
                          {shoeModelOpts.map(m => (
                            <button key={`${m.marque}|${m.nom}`} type="button" onMouseDown={e => e.preventDefault()}
                              onClick={() => {
                                // La durée de vie annoncée par le fabricant vaut mieux que
                                // les 800 km par défaut, qui ne viennent d'aucune mesure.
                                // Et la MARQUE suit le modèle choisi : « gel nimbus 27 »
                                // tapé sans marque range bien la paire chez Asics.
                                const f = trouver(catalogue, m.marque, m.nom);
                                setNewShoe(s => ({ ...s, brand: m.marque, model: m.nom, max_km: f?.dureeVieKm ? String(f.dureeVieKm) : s.max_km }));
                                setModelFocus(false);
                              }}
                              className="flex w-full items-baseline gap-2 px-3 py-2 text-left text-sm font-medium text-zinc-700 transition-colors hover:bg-emerald-50">
                              <span>{m.nom}</span>
                              {compact(m.marque) !== compact(newShoe.brand) && <span className="text-xs font-normal text-zinc-400">{m.marque}</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div>
                      <label htmlFor={`${cid}-c10`} className="mb-1 block text-xs font-semibold text-zinc-500">{tr("shoes.life")}</label>
                      <input id={`${cid}-c10`} type="number" value={newShoe.max_km} onChange={e => setNewShoe(s => ({...s, max_km: e.target.value}))}
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm transition-colors focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                    </div>
                    <div>
                      <label htmlFor={`${cid}-c11`} className="mb-1 block text-xs font-semibold text-zinc-500">{tr("shoes.buyDate")}</label>
                      <input id={`${cid}-c11`} type="date" value={newShoe.purchase_date} onChange={e => setNewShoe(s => ({...s, purchase_date: e.target.value}))}
                        className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm transition-colors focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-100" />
                    </div>
                  </div>
                  <p className="mt-2 text-[11px] text-zinc-500">{tr("shoes.suggestHint")}</p>
                  {(() => {
                    // Ce qui sera enregistré à partir de la fiche, annoncé AVANT l'ajout :
                    // une donnée reprise ailleurs doit se voir, pas apparaître en douce.
                    const f = trouver(catalogue, newShoe.brand, newShoe.model);
                    const cotes = f && [
                      f.dropMm != null ? `${f.dropMm} mm ${tr("shoes.dropLabel")}` : null,
                      f.stackMm != null ? `${f.stackMm} mm ${tr("shoes.stackLabel")}` : null,
                      f.poidsG != null ? `${f.poidsG} g` : null,
                    ].filter(Boolean);
                    return cotes?.length
                      ? <p className="mt-1 text-[11px] text-emerald-700">✓ {tr("shoes.fromCatalogue", { cotes: cotes.join(" · ") })}</p>
                      : null;
                  })()}
                  <div className="mt-4 flex gap-2">
                    <button onClick={addShoe} disabled={!newShoe.brand.trim() || !newShoe.model.trim()}
                      className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50">
                      {tr("shoes.addGarage")}
                    </button>
                    <button onClick={() => setAddingShoe(false)} className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-50">
                      {tr("common.cancel")}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {shoeList.length === 0 && !addingShoe ? (
              <div className="bento-card text-center py-12">
                <Footprints className="w-10 h-10 text-zinc-300 mx-auto mb-3" />
                <p className="text-zinc-400 text-sm">{tr("shoes.emptyTitle")}</p>
                <p className="text-zinc-300 text-xs mt-1">{tr("shoes.emptyDesc")}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {shoeList.map(shoe => {
                  const km = Number(shoe.current_km) || 0;
                  const pct = km / Number(shoe.max_km) * 100;
                  // ⚠️ TANT QUE LE KILOMÉTRAGE N'EST PAS RENSEIGNÉ, AUCUN VERDICT. Un
                  //    badge vert « Bon état » posé sur un zéro qui n'a jamais été mesuré
                  //    est un mensonge rassurant, et c'est le pire endroit pour en faire.
                  const suivi = km > 0;
                  const status = !suivi ? { color: "bg-zinc-300", text: tr("shoes.unknown"), badge: "bg-zinc-100 text-zinc-500" }
                    : pct >= 90 ? { color: "bg-red-500", text: tr("shoes.replace"), badge: "bg-red-100 text-red-700" }
                    : pct >= 70 ? { color: "bg-orange-500", text: tr("shoes.watch"), badge: "bg-orange-100 text-orange-700" }
                    : { color: "bg-emerald-500", text: tr("shoes.good"), badge: "bg-emerald-100 text-emerald-700" };
                  const remaining = Number(shoe.max_km) - km;
                  return (
                    <motion.div key={shoe.id} layout className="bento-card">
                      <div className="flex items-start justify-between mb-3">
                        <div>
                          <div className="font-semibold text-zinc-900">{shoe.brand} {shoe.model}</div>
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
                            <input type="number" min={0} inputMode="numeric" defaultValue={suivi ? String(km) : ""}
                              placeholder={tr("shoes.kmPh")} aria-label={tr("shoes.kmSet")}
                              onBlur={e => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== km) void majKm(String(shoe.id), v); }}
                              onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                              className="w-16 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-700 focus:border-emerald-400 focus:outline-none" />
                            <span>{suivi ? tr("shoes.km", { cur: km.toFixed(0), rem: remaining.toFixed(0) }) : tr("shoes.kmSet")}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${status.badge}`}>{status.text}</span>
                          <button onClick={() => deleteShoe(shoe.id)} className="p-1.5 rounded-lg bg-zinc-100 text-zinc-400 hover:text-red-500 transition">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="h-2.5 bg-zinc-100 rounded-full overflow-hidden">
                        <motion.div
                          className={`h-full rounded-full ${status.color}`}
                          initial={{ width: 0 }} animate={{ width: `${Math.min(pct, 100)}%` }}
                          transition={{ duration: 0.8, ease: "easeOut" }} />
                      </div>
                      <div className="flex items-center justify-between mt-1.5 text-xs text-zinc-500">
                        <span>0 km</span>
                        <span className="font-semibold text-zinc-600">{Math.round(pct)}%</span>
                        <span>{Number(shoe.max_km)} km</span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}

        {/* ── ABONNEMENT tab ── */}
        {tab === "subscription" && (
          <motion.div key="subscription" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
            <div className="bento-card">
              <h3 className="font-semibold text-zinc-900 mb-4">{tr("sub.title")}</h3>
              {/* ⚠️ CE BANDEAU RÉPOND AUX TROIS QUESTIONS QU'UN ABONNÉ SE POSE, et
                  auxquelles l'écran ne répondait à AUCUNE : quand suis-je prélevé,
                  jusqu'à quand ai-je accès après avoir résilié, et mon paiement est-il
                  passé. L'ordre des cas est décidé par `messageAbo` : un échec de
                  paiement passe avant tout le reste, parce que c'est le seul cas où ne
                  rien faire coûte son abonnement à l'athlète. */}
              {(() => {
                const m = messageAbo(etatAbo);
                if (!m) return null;
                const quand = m.date
                  ? new Date(`${m.date}T00:00:00`).toLocaleDateString(lang === "fr" ? "fr-FR" : lang, { day: "numeric", month: "long", year: "numeric" })
                  : "";
                const urgent = m.cle === "echec";
                return (
                  <div className={`mb-4 rounded-2xl px-4 py-3 text-sm font-medium ${urgent ? "bg-red-50 text-red-800 ring-1 ring-inset ring-red-200" : "bg-emerald-50 text-emerald-900 ring-1 ring-inset ring-emerald-200"}`}>
                    {tr(`sub.${m.cle === "echec" ? "echec" : m.cle}`).replace("{d}", quand)}
                  </div>
                );
              })()}
              {/* ⚠️ LA FORMULE RÉELLE, PAS « PRO » (22/12/2026). La carte affichait le nom brut de
                  `subscription_tier` (« Plan Pro », un palier qui n'existe plus) et un tableau
                  « Gratuit / Pro » d'avant les formules : Journal NLP, « 3 plans max », Shopping
                  Hub n'existent pas, et Ghost Runner, sync montre ou ligues y étaient réservés au
                  payant alors qu'ils sont gratuits. Nom, accroche et contenu viennent maintenant de
                  `accesDe` (le palier « pro » historique vaut Premium) et de la carte de /pricing
                  (`LANDING[lang].pricing.plans`) : une seule liste à tenir à jour. */}
              <div className="p-4 bg-zinc-50 rounded-2xl flex items-center justify-between gap-4 mb-4">
                <div>
                  <div className="font-semibold text-zinc-900 text-lg">
                    {tr("sub.plan", { tier: formuleAffichee.name })}
                  </div>
                  <div className="text-sm text-zinc-500 mt-0.5">{formuleAffichee.pitch}</div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <span className={`px-3 py-1.5 rounded-xl text-sm font-semibold ${
                    etatFormule === "gratuit" ? "bg-zinc-200 text-zinc-600" : "bg-emerald-100 text-emerald-700"
                  }`}>
                    {etatFormule === "gratuit" ? tr("sub.free") : etatFormule === "essai" ? tr("sub.essaiBadge") : tr("sub.active")}
                  </span>
                  {/* RÉSILIER EN UN CLIC DEPUIS LA CARTE (21/12/2026) : le bloc de résiliation
                      venait après le tableau des fonctions, hors de l'écran ; on le cherchait.
                      Le lien n'apparaît que si ce bloc existe (`peutResilier`).
                      Zone à toucher de 44 px (22/12/2026) : le texte seul en faisait 16, trop peu
                      pour un doigt. Les marges négatives gardent la même place à l'écran. */}
                  {peutResilier && (
                    <button
                      type="button"
                      onClick={allerAResilier}
                      className="-my-3.5 -mr-3 inline-flex min-h-11 items-center px-3 text-xs font-semibold text-red-700 underline underline-offset-2 hover:text-red-800"
                    >
                      {tr("resil.raccourci")}
                    </button>
                  )}
                </div>
              </div>

              <p className="text-sm font-semibold text-zinc-900">{tr("sub.inclus")}</p>
              <ul className="mt-2 space-y-2">
                {fonctionsVisibles(formuleAffichee.features, (LANDING[lang as Lang] ?? LANDING.fr).features.comparateur).map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-zinc-700">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                    <span>{ligneFormule(f)}</span>
                  </li>
                ))}
              </ul>
              <NotePauseIA lang={lang as Lang} className="mt-3 text-xs leading-relaxed text-zinc-500" />
              <Link href="/pricing" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 underline-offset-2 hover:underline">
                {tr("sub.comparer")} <ChevronRight className="h-4 w-4" />
              </Link>
            </div>

            {/* ── RÉSILIATION : « Résilier mon abonnement », visible tant qu'un abonnement web
                court et n'est pas déjà résilié. Le bloc reste affiché après l'envoi pour dire
                jusqu'à quand l'accès reste ouvert et où part la confirmation. */}
            {/* ⚠️ RIEN APRÈS UNE RÉTRACTATION (14/12/2026) : elle met fin au contrat sur-le-champ.
                Le bloc restait affiché avec « ton accès reste ouvert jusqu'au … », contredisant
                l'accusé de rétractation (juste en dessous depuis le 21/12/2026). */}
            {retr !== "fait" && ((Boolean(profile?.stripe_subscription_id) && etatAbo?.statut !== "canceled" && !etatAbo?.annuleALaFin) || resil === "fait") && (() => {
              const loc = lang === "fr" ? "fr-FR" : lang;
              const longue = (jourCivil: string) => new Date(`${jourCivil}T12:00:00Z`).toLocaleDateString(loc, { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" });
              const tier = String(profile?.subscription_tier ?? "");
              const formule = tier ? tier.charAt(0).toUpperCase() + tier.slice(1) : "";
              const adresse = profile?.email;
              const emailCompte = typeof adresse === "string" ? adresse : "";
              const finPrevue = etatAbo?.periodeFin ?? null;
              return (
                <div id="resilier" className="bento-card scroll-mt-24">
                  <h3 className="font-semibold text-zinc-900">{tr("resil.title")}</h3>
                  {resil === "fait" ? (
                    <div role="status" className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 ring-1 ring-inset ring-emerald-200">
                      <p>{tr("resil.ok")}</p>
                      <p className="mt-1">{resilRes.fin ? tr("resil.okFin", { d: longue(resilRes.fin) }) : tr("resil.recapFinInconnue")}</p>
                      {(resilRes.email || emailCompte) && <p className="mt-1">{tr("resil.okEmail", { email: resilRes.email || emailCompte })}</p>}
                    </div>
                  ) : (
                    <>
                      <p className="mt-1 text-sm text-zinc-500">{tr("resil.desc")}</p>
                      {resil === "ferme" ? (
                        <button
                          onClick={() => setResil("recap")}
                          className="mt-4 inline-flex items-center gap-2 rounded-xl border border-red-200 px-5 py-3 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50"
                        >
                          {tr("resil.cta")}
                        </button>
                      ) : (
                        <div className="mt-4 space-y-2 rounded-2xl bg-zinc-50 p-4">
                          <p className="text-sm font-semibold text-zinc-900">{tr("resil.recapTitle")}</p>
                          {formule && <p className="text-sm text-zinc-700">{tr("resil.recapContrat", { f: formule })}</p>}
                          <p className="text-sm text-zinc-700">{finPrevue ? tr("resil.recapFin", { d: longue(finPrevue) }) : tr("resil.recapFinInconnue")}</p>
                          <p className="text-sm text-zinc-700">{tr("resil.recapEffets")}</p>
                          {emailCompte && <p className="text-xs text-zinc-500">{tr("resil.recapEmail", { email: emailCompte })}</p>}
                          {resil === "erreur" && (
                            <p className="text-sm font-medium text-red-600">{resilRes.message ?? tr("resil.err", { email: EDITEUR.email })}</p>
                          )}
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              onClick={resilier}
                              disabled={resil === "envoi"}
                              className="rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-40"
                            >
                              {resil === "envoi" ? tr("resil.sending") : tr("resil.confirm")}
                            </button>
                            {/* « Retour », pas « Annuler » : à côté de « résilier », « annuler »
                                se lit aussi « annuler l'abonnement ». */}
                            <button
                              onClick={() => setResil("ferme")}
                              disabled={resil === "envoi"}
                              className="rounded-xl px-5 py-3 text-sm font-semibold text-zinc-600 transition-colors hover:bg-zinc-100"
                            >
                              {tr("resil.retour")}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })()}

            {/* ── RÉSILIATION D'UN ABONNEMENT DES STORES : une formule payante sans abonnement
                Stripe vient de l'achat intégré (RevenueCat). Apple et Google gardent la main
                sur la résiliation : on dit où elle se fait, plutôt que de ne rien montrer.
                02/12/2026 : la phrase du site donne les deux chemins (« sur iPhone… ; sur
                Android… »). Dans l'appli elle est masquée dès la première peinture, et seul le
                chemin du store de CE téléphone s'affiche : Apple refuse une appli qui nomme une
                autre plateforme (règle 2.3.10). */}
            {Boolean(profile?.subscription_tier) && profile?.subscription_tier !== "free" && !profile?.stripe_subscription_id && resil !== "fait" && (
              <div id="resilier" className="bento-card scroll-mt-24">
                <h3 className="font-semibold text-zinc-900">{tr("resil.title")}</h3>
                <p data-hors-appli className="mt-1 text-sm text-zinc-600">{tr("resil.store")}</p>
                {/* Sur le SITE, les deux pages de gestion sont à un clic (21/12/2026) : recopier
                    « Réglages → ton nom → Abonnements » demandait de chercher soi-même. Masqué
                    dans l'appli (`data-hors-appli`) : Apple refuse qu'elle nomme Google (2.3.10),
                    et elle affiche déjà le lien du store du téléphone, juste dessous. */}
                <div data-hors-appli className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  <a href={GESTION_ABONNEMENTS.ios} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-800 transition-colors hover:bg-zinc-50">
                    {tr("resil.apple")}<ChevronRight className="h-4 w-4" />
                  </a>
                  <a href={GESTION_ABONNEMENTS.android} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-semibold text-zinc-800 transition-colors hover:bg-zinc-50">
                    {tr("resil.google")}<ChevronRight className="h-4 w-4" />
                  </a>
                </div>
                {plateforme && <p className="mt-1 text-sm text-zinc-600">{(ACHAT_NATIF[lang as Lang] ?? ACHAT_NATIF.fr).resilier[plateforme]}</p>}
                {plateforme && <a href={GESTION_ABONNEMENTS[plateforme]} className="mt-2 inline-block text-sm font-semibold text-emerald-700 underline underline-offset-2">{(ACHAT_NATIF[lang as Lang] ?? ACHAT_NATIF.fr).gerer}</a>}
              </div>
            )}

            {/* ── RÉTRACTATION : « Renoncer au contrat ici », visible pendant les 14 jours.
                Le bloc reste affiché après l'envoi pour dire ce qui a été reçu et ce qui
                sera remboursé : l'abonné ne doit pas se demander si son clic a compté. */}
            {(fenetreRetr.ouverte || retr === "fait") && (() => {
              const loc = lang === "fr" ? "fr-FR" : lang;
              const longue = (d: Date) => d.toLocaleDateString(loc, { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" });
              const souscrit = etatAbo?.souscritLe ? longue(new Date(etatAbo.souscritLe)) : "";
              const limite = fenetreRetr.dernierJour ? longue(new Date(`${fenetreRetr.dernierJour}T12:00:00Z`)) : "";
              const tier = String(profile?.subscription_tier ?? "");
              const formule = tier ? tier.charAt(0).toUpperCase() + tier.slice(1) : "";
              const adresse = profile?.email;
              const emailCompte = typeof adresse === "string" ? adresse : "";
              return (
                <div className="bento-card">
                  <h3 className="font-semibold text-zinc-900">{tr("retr.title")}</h3>
                  {retr === "fait" ? (
                    <div role="status" className="mt-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 ring-1 ring-inset ring-emerald-200">
                      <p>{retrRes.accuse === false
                        ? tr("retr.okSansAccuse", { email: retrRes.email || emailCompte, contact: EDITEUR.email })
                        : tr("retr.ok", { email: retrRes.email || emailCompte })}</p>
                      <p className="mt-1">
                        {retrRes.store
                          // Chez Apple, la marche à suivre est AUSSI à l'écran : son délai court
                          // et l'accusé peut ne pas arriver (preuves : sources/PREUVES.md).
                          ? retrRes.essai ? tr(retrRes.apple ? "retr.okEssaiApple" : "retr.okEssaiStore") : retrRes.apple ? tr("retr.okApple") : retrRes.accuse === false ? null : tr("retr.okStore")
                          : retrRes.rembourseCentimes === null
                          ? tr("retr.okManuel")
                          : retrRes.rembourseCentimes > 0
                            ? tr("retr.okRembourse", { m: euros(retrRes.rembourseCentimes, lang) })
                            : tr("retr.okRien")}
                      </p>
                    </div>
                  ) : (
                    <>
                      <p className="mt-1 text-sm text-zinc-500">{tr(retrEssaiStore ? "retr.descEssaiStore" : retrStore ? "retr.descStore" : "retr.desc", { d: souscrit, fin: limite })}</p>
                      {retr === "ferme" ? (
                        <button
                          onClick={() => setRetr("formulaire")}
                          className="mt-4 inline-flex items-center gap-2 rounded-xl border border-red-200 px-5 py-3 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50"
                        >
                          {tr("retr.cta")}
                        </button>
                      ) : (
                        <div className="mt-4 space-y-3 rounded-2xl bg-zinc-50 p-4">
                          <p className="text-sm font-semibold text-zinc-900">{tr("retr.formTitle")}</p>
                          <div>
                            <label htmlFor={`${cid}-retr-nom`} className="block text-xs font-medium text-zinc-600">{tr("retr.nom")}</label>
                            <input
                              id={`${cid}-retr-nom`}
                              value={retrNom}
                              onChange={(e) => setRetrNom(e.target.value)}
                              autoComplete="name"
                              className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900"
                            />
                          </div>
                          <p className="text-sm text-zinc-700">{tr("retr.contrat", { f: formule, d: souscrit })}</p>
                          {emailCompte && <p className="text-xs text-zinc-500">{tr("retr.accuse", { email: emailCompte })}</p>}
                          {retr === "erreur" && (
                            <p className="text-sm font-medium text-red-600">{retrRes.message ?? tr("retr.err", { email: EDITEUR.email })}</p>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={renoncer}
                              disabled={retr === "envoi" || retrNom.trim().length < 2}
                              className="rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-40"
                            >
                              {retr === "envoi" ? tr("retr.sending") : tr("retr.confirm")}
                            </button>
                            <button
                              onClick={() => setRetr("ferme")}
                              disabled={retr === "envoi"}
                              className="rounded-xl px-5 py-3 text-sm font-semibold text-zinc-600 transition-colors hover:bg-zinc-100"
                            >
                              {tr("common.cancel")}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })()}

            {/* ⚠️ LA CONDITION PORTE SUR `stripe_customer_id`, PAS SUR LA FORMULE.
                Quelqu'un qui a résilié garde son identifiant client Stripe : il doit
                pouvoir rouvrir son espace pour retrouver ses anciennes factures — une
                facture doit rester accessible bien après la fin de l'abonnement. Et
                quelqu'un dont le paiement a échoué est repassé « free » alors qu'il a
                justement besoin d'aller corriger sa carte : le lier à la formule aurait
                caché le bouton exactement à celui qui en a le plus besoin. */}
            {/* `Boolean(...)` et non la valeur brute : `profile` est typé
                `Record<string, unknown>`, et rendre un `unknown` faux afficherait
                la valeur elle-même au lieu de masquer le bloc. */}
            {/* `data-hors-appli` (02/12/2026) : dans l'appli des stores, le serveur refuse le
                portail de paiement du site (règle 3.1.1 d'Apple, `/api/stripe/portal` → 403).
                Le bouton y échouait donc à chaque appui : le bloc n'y est pas affiché. */}
            {Boolean(profile?.stripe_customer_id) && (
              <div data-hors-appli className="bento-card">
                <h3 className="font-semibold text-zinc-900">{tr("sub.manage")}</h3>
                <p className="mt-1 text-sm text-zinc-500">{tr("sub.manageDesc")}</p>
                <button
                  onClick={ouvrirPortail}
                  disabled={portail === "ouverture"}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 disabled:opacity-40"
                >
                  {portail === "ouverture" ? tr("sub.manageOpening") : tr("sub.manageCta")}
                  {portail !== "ouverture" && <ChevronRight className="w-4 h-4" />}
                </button>
                {portail === "erreur" && (
                  <p className="mt-3 text-sm font-medium text-red-600">{tr("sub.manageErr")}</p>
                )}
                <p className="mt-4 text-xs leading-relaxed text-zinc-500">{tr("sub.cancelNote")}</p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500">{tr("sub.secure")}</p>
              </div>
            )}

            {profile?.subscription_tier === "free" && (
              <div className="bento-card-dark text-white">
                <div className="mb-4">
                  <div>
                    <div className="font-semibold text-lg">{tr("sub.goPro")}</div>
                    <div className="text-zinc-400 text-sm">{tr("sub.unlock")}</div>
                  </div>
                </div>
                {/* ⚠️ Ce bloc annonçait « 10 € /mois, ou 84 €/an (-30 %) » pour un palier
                    « Pro ». TROIS chiffres dont aucun n'existait : une seule formule
                    payante, Premium (25/12/2026). Les montants viennent maintenant de
                    `lib/billing/prix`, la même source que l'accueil et /pricing. */}
                {/* `data-hors-appli` (02/12/2026) : ces montants sont ceux du SITE. Dans l'appli des
                    stores, le prix facturé est celui du store (autre palier, autre devise selon le
                    pays) : la page des formules l'affiche (`prixDansLAppli`), le bouton y mène. */}
                <div data-hors-appli className="space-y-2 mb-4">
                  {(["premium"] as const).map((f) => (
                    <div key={f} className="flex items-baseline gap-2">
                      <span className="w-20 text-sm font-semibold capitalize text-white/80">{f}</span>
                      <span className="text-2xl font-semibold tabular-nums">{euros(PRIX_AFFICHES[f].mois, lang)}</span>
                      <span className="text-zinc-400 text-sm">{tr("sub.perMonth")}</span>
                      <span className="ml-auto text-xs text-emerald-400 font-semibold tabular-nums">
                        {tr("sub.yearly")
                          .replace("{an}", euros(PRIX_AFFICHES[f].an, lang))
                          .replace("{mois}", String(moisOfferts(f)))}
                      </span>
                    </div>
                  ))}
                </div>
                {/* ⚠️ PLUS DE « 7 JOURS » EN DUR : les jours d'essai RESTANTS, lus sur le serveur
                    comme /pricing, ou aucun jour promis ; et la vente fermée est dite. */}
                {essaiVente && !essaiVente.vente && (
                  <p className="mb-3 text-sm text-zinc-300">{plateforme ? (ACHAT_NATIF[lang as Lang] ?? ACHAT_NATIF.fr).indispo : tr("sub.venteFermee")}</p>
                )}
                <a href="/pricing" className="block w-full text-center bg-emerald-500 hover:bg-emerald-400 text-white py-3 rounded-xl font-semibold transition">
                  {essaiVente && essaiVente.vente && essaiVente.jours > 0 ? tr("sub.trial", { n: essaiVente.jours }) : tr("sub.voir")} <ChevronRight className="w-4 h-4 inline" />
                </a>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
