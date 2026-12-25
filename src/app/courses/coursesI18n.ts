/**
 * Textes des pages PUBLIQUES de courses, dans les cinq langues.
 *
 * ⚠️ SEULE L'INTERFACE EST TRADUITE, PAS LES DONNÉES. Le nom d'une course, sa ville et
 * sa région sont des noms propres français : « Trail des Crêtes » reste « Trail des
 * Crêtes » en allemand, et « Épinal » reste « Épinal ». Traduire une donnée pour faire
 * joli la rendrait fausse et introuvable.
 */
export type LangCourses = "fr" | "en" | "de" | "es" | "pt";

export const C: Record<LangCourses, Record<string, string>> = {
  fr: {
    "index.titre": "Calendrier des courses et trails en France",
    "index.titreRegion": "Courses et trails {region}",
    "index.sous": "Dates, distances, dénivelé et lien d'inscription officiel. Les prochaines épreuves d'abord.",
    "index.meta": "Le calendrier des courses à pied, trails et ultras en France : dates, distances, dénivelé et lien d'inscription officiel.",
    "index.metaRegion": "Toutes les courses à pied et trails à venir {region} : dates, distances, dénivelé et inscription.",
    "index.toutes": "Toutes", "index.vide": "Aucune course à venir n'est enregistrée pour cette région.",
    "index.limite": "Les {n} prochaines épreuves.", "fil.courses": "Courses", "index.ajouter": "Vous organisez une course ? Ajoutez-la gratuitement au calendrier →",
    "terrain.forest": "forêt", "terrain.asphalt": "route", "terrain.coastal": "littoral", "terrain.limestone": "calcaire", "terrain.garrigue": "garrigue", "terrain.gravel": "chemin gravillonné", "terrain.pasture": "pâturage", "terrain.vineyard": "vignes", "terrain.wetland": "zone humide", "terrain.alpine": "haute montagne", "terrain.sandy": "sable", "terrain.technical": "technique", "terrain.single_track": "sentier", "terrain.trail": "sentier", "terrain.mountain": "montagne",
    "f.distance": "Distance", "f.denivele": "Dénivelé positif", "f.terrain": "Terrain",
    "f.orga": "Organisation", "f.itra": "Certification ITRA", "f.points": "{n} point(s)", "f.oui": "oui",
    "resultats.editions": "Éditions précédentes :", "parcours": "Voir le parcours", "cta.inscriptionDirecte": "S'inscrire sur le site officiel", "topchrono.source": "Source :", "chronometrage.source": "Source :", "nextrun.source": "Source :", "tickrace.source": "Source :", "cta.tickrace": "S'inscrire sur TickRace", "sasdepart.avant": "Dates et inscriptions :", "sasdepart.apres": ", licence CC BY 4.0, relevé du {date}. Le site de l'organisateur fait foi.", "helloasso.bouton": "S'inscrire sur HelloAsso", "helloasso.mention": "Inscriptions sur", "helloasso.note": "L'inscription et le paiement se font sur HelloAsso, la plateforme de l'association organisatrice. Pacevo ne prend aucune commission.", "cta.siteOfficiel": "Site officiel de la course", "resultats.direct": "Classement {a}", "resultats.voir": "Voir le classement", "resultats.chercher": "Chercher les classements", "f.depart": "Départ", "date.aConfirmer": "Date estimée d'après l'édition précédente — vérifie-la auprès de l'organisateur avant de t'y préparer.", "cta.chercher": "Chercher le site de la course",
    "cta.inscription": "Voir les inscriptions sur {site}",
    "source.datatourismeDetail": "Données : {c}, via DATAtourisme, mise à jour le {d} — Licence Ouverte (Etalab).", "cta.avertissement": "Informations données à titre indicatif : seul l'organisateur fait foi pour les dates, tarifs et conditions.", "cta.tiers": "Ce lien mène à {site}, un calendrier de courses indépendant de Pacevo — pas au site de l'organisateur.", "cta.direct": "Ce lien mène à {site}.", "source.datatourisme": "Informations reprises de DATAtourisme, base nationale des offices de tourisme (Licence Ouverte 2.0).",
    "lire.titre": "À lire pour préparer cette course",
    "prep.titre": "Se préparer pour cette course",
    "prep.texte": "Pacevo construit un plan d'entraînement qui vise cette date. Avec Premium, il l'ajuste à ta forme réelle et l'envoie sur ta montre.",
    "prep.bouton": "Créer mon plan", "sansDate.titre": "Date non encore annoncée", "sansDate.texte": "L'organisateur n'a pas publié la date de la prochaine édition. Le lien ci-dessous mène à son site officiel, où elle paraîtra.", "sansDate.liste": "Date non annoncée", "index.sansDate": "Épreuves dont la date n'est pas encore annoncée",
 "introuvable": "Course introuvable",
  },
  en: {
    "index.titre": "Running races and trails calendar in France",
    "index.titreRegion": "Races and trails in {region}",
    "index.sous": "Dates, distances, elevation gain and official registration link. Upcoming events first.",
    "index.meta": "The calendar of road races, trails and ultras in France: dates, distances, elevation gain and official registration link.",
    "index.metaRegion": "All upcoming races and trails in {region}: dates, distances, elevation gain and registration.",
    "index.toutes": "All", "index.vide": "No upcoming race is listed for this region.",
    "index.limite": "The next {n} events.", "fil.courses": "Races", "index.ajouter": "Organising a race? Add it to the calendar for free →",
    "terrain.forest": "forest", "terrain.asphalt": "road", "terrain.coastal": "coastal", "terrain.limestone": "limestone", "terrain.garrigue": "scrubland", "terrain.gravel": "gravel track", "terrain.pasture": "pasture", "terrain.vineyard": "vineyards", "terrain.wetland": "wetland", "terrain.alpine": "high mountain", "terrain.sandy": "sand", "terrain.technical": "technical", "terrain.single_track": "single track", "terrain.trail": "trail", "terrain.mountain": "mountain",
    "f.distance": "Distance", "f.denivele": "Elevation gain", "f.terrain": "Terrain",
    "f.orga": "Organiser", "f.itra": "ITRA certification", "f.points": "{n} point(s)", "f.oui": "yes",
    "resultats.editions": "Previous editions:", "parcours": "View the course map", "cta.inscriptionDirecte": "Register on the official site", "topchrono.source": "Source:", "chronometrage.source": "Source:", "nextrun.source": "Source:", "tickrace.source": "Source:", "cta.tickrace": "Register on TickRace", "sasdepart.avant": "Dates and registration:", "sasdepart.apres": ", CC BY 4.0 licence, checked on {date}. The organiser's website takes precedence.", "helloasso.bouton": "Register on HelloAsso", "helloasso.mention": "Registration on", "helloasso.note": "Registration and payment take place on HelloAsso, the organising association's platform. Pacevo takes no commission.", "cta.siteOfficiel": "Official race website", "resultats.direct": "{a} results", "resultats.voir": "See the results", "resultats.chercher": "Search for the results", "f.depart": "Start", "date.aConfirmer": "Date estimated from the previous edition — check it with the organiser before training for it.", "cta.chercher": "Search for the race website",
    "cta.inscription": "See registration on {site}",
    "source.datatourismeDetail": "Data: {c}, via DATAtourisme, updated on {d} — Licence Ouverte (Etalab).", "cta.avertissement": "Information is indicative only: the organiser alone is authoritative on dates, prices and conditions.", "cta.tiers": "This link goes to {site}, a race calendar independent of Pacevo — not to the organiser's own site.", "cta.direct": "This link goes to {site}.", "source.datatourisme": "Information taken from DATAtourisme, the French national tourism database (Licence Ouverte 2.0).",
    "lire.titre": "Reading to prepare for this race",
    "prep.titre": "Train for this race",
    "prep.texte": "Pacevo builds a training plan aimed at this date. With Premium, it adjusts the plan to your actual fitness and sends it to your watch.",
    "prep.bouton": "Build my plan", "sansDate.titre": "Date not announced yet", "sansDate.texte": "The organiser has not published the date of the next edition. The link below leads to their official site, where it will appear.", "sansDate.liste": "Date not announced", "index.sansDate": "Events whose date is not announced yet",
 "introuvable": "Race not found",
  },
  de: {
    "index.titre": "Lauf- und Trailkalender in Frankreich",
    "index.titreRegion": "Läufe und Trails in {region}",
    "index.sous": "Termine, Distanzen, Höhenmeter und offizieller Anmeldelink. Die nächsten Veranstaltungen zuerst.",
    "index.meta": "Der Kalender der Straßenläufe, Trails und Ultras in Frankreich: Termine, Distanzen, Höhenmeter und offizieller Anmeldelink.",
    "index.metaRegion": "Alle kommenden Läufe und Trails in {region}: Termine, Distanzen, Höhenmeter und Anmeldung.",
    "index.toutes": "Alle", "index.vide": "Für diese Region ist kein kommender Lauf erfasst.",
    "index.limite": "Die nächsten {n} Veranstaltungen.", "fil.courses": "Läufe", "index.ajouter": "Sie organisieren einen Lauf? Tragen Sie ihn kostenlos in den Kalender ein →",
    "terrain.forest": "Wald", "terrain.asphalt": "Straße", "terrain.coastal": "Küste", "terrain.limestone": "Kalkstein", "terrain.garrigue": "Garrigue", "terrain.gravel": "Schotterweg", "terrain.pasture": "Weide", "terrain.vineyard": "Weinberge", "terrain.wetland": "Feuchtgebiet", "terrain.alpine": "Hochgebirge", "terrain.sandy": "Sand", "terrain.technical": "technisch", "terrain.single_track": "Singletrail", "terrain.trail": "Trail", "terrain.mountain": "Berg",
    "f.distance": "Distanz", "f.denivele": "Höhenmeter", "f.terrain": "Gelände",
    "f.orga": "Veranstalter", "f.itra": "ITRA-Zertifizierung", "f.points": "{n} Punkt(e)", "f.oui": "ja",
    "resultats.editions": "Frühere Ausgaben:", "parcours": "Strecke ansehen", "cta.inscriptionDirecte": "Auf der offiziellen Seite anmelden", "topchrono.source": "Quelle:", "chronometrage.source": "Quelle:", "nextrun.source": "Quelle:", "tickrace.source": "Quelle:", "cta.tickrace": "Bei TickRace anmelden", "sasdepart.avant": "Termine und Anmeldung:", "sasdepart.apres": ", Lizenz CC BY 4.0, Stand {date}. Maßgeblich ist die Website des Veranstalters.", "helloasso.bouton": "Bei HelloAsso anmelden", "helloasso.mention": "Anmeldung über", "helloasso.note": "Anmeldung und Zahlung erfolgen bei HelloAsso, der Plattform des veranstaltenden Vereins. Pacevo erhält keine Provision.", "cta.siteOfficiel": "Offizielle Website des Rennens", "resultats.direct": "Ergebnisse {a}", "resultats.voir": "Ergebnisse ansehen", "resultats.chercher": "Nach den Ergebnissen suchen", "f.depart": "Start", "date.aConfirmer": "Datum anhand der letzten Ausgabe geschätzt — prüfe es beim Veranstalter, bevor du dafür trainierst.", "cta.chercher": "Website des Laufs suchen",
    "cta.inscription": "Anmeldung auf {site} ansehen",
    "source.datatourismeDetail": "Daten: {c}, über DATAtourisme, aktualisiert am {d} — Licence Ouverte (Etalab).", "cta.avertissement": "Die Angaben sind unverbindlich: Für Termine, Preise und Bedingungen gilt allein der Veranstalter.", "cta.tiers": "Dieser Link führt zu {site}, einem von Pacevo unabhängigen Laufkalender — nicht zur Seite des Veranstalters.", "cta.direct": "Dieser Link führt zu {site}.", "source.datatourisme": "Angaben aus DATAtourisme, der nationalen Datenbank der französischen Tourismusbüros (Licence Ouverte 2.0).",
    "lire.titre": "Lesestoff zur Vorbereitung auf diesen Lauf",
    "prep.titre": "Für diesen Lauf trainieren",
    "prep.texte": "Pacevo erstellt einen Trainingsplan für dieses Datum. Mit Premium passt Pacevo ihn an deine tatsächliche Form an und schickt ihn auf deine Uhr.",
    "prep.bouton": "Plan erstellen", "sansDate.titre": "Termin noch nicht bekannt", "sansDate.texte": "Der Veranstalter hat den Termin der nächsten Ausgabe noch nicht veröffentlicht. Der Link unten führt auf seine offizielle Seite, wo er erscheinen wird.", "sansDate.liste": "Termin offen", "index.sansDate": "Veranstaltungen ohne bekannten Termin",
 "introuvable": "Lauf nicht gefunden",
  },
  es: {
    "index.titre": "Calendario de carreras y trails en Francia",
    "index.titreRegion": "Carreras y trails en {region}",
    "index.sous": "Fechas, distancias, desnivel y enlace de inscripción oficial. Las próximas pruebas primero.",
    "index.meta": "El calendario de carreras, trails y ultras en Francia: fechas, distancias, desnivel y enlace de inscripción oficial.",
    "index.metaRegion": "Todas las carreras y trails próximos en {region}: fechas, distancias, desnivel e inscripción.",
    "index.toutes": "Todas", "index.vide": "No hay ninguna carrera próxima registrada para esta región.",
    "index.limite": "Las próximas {n} pruebas.", "fil.courses": "Carreras", "index.ajouter": "¿Organiza una carrera? Añádala gratis al calendario →",
    "terrain.forest": "bosque", "terrain.asphalt": "asfalto", "terrain.coastal": "litoral", "terrain.limestone": "caliza", "terrain.garrigue": "matorral", "terrain.gravel": "pista de grava", "terrain.pasture": "pasto", "terrain.vineyard": "viñedos", "terrain.wetland": "humedal", "terrain.alpine": "alta montaña", "terrain.sandy": "arena", "terrain.technical": "técnico", "terrain.single_track": "sendero", "terrain.trail": "sendero", "terrain.mountain": "montaña",
    "f.distance": "Distancia", "f.denivele": "Desnivel positivo", "f.terrain": "Terreno",
    "f.orga": "Organización", "f.itra": "Certificación ITRA", "f.points": "{n} punto(s)", "f.oui": "sí",
    "resultats.editions": "Ediciones anteriores:", "parcours": "Ver el recorrido", "cta.inscriptionDirecte": "Inscribirse en la web oficial", "topchrono.source": "Fuente:", "chronometrage.source": "Fuente:", "nextrun.source": "Fuente:", "tickrace.source": "Fuente:", "cta.tickrace": "Inscribirse en TickRace", "sasdepart.avant": "Fechas e inscripciones:", "sasdepart.apres": ", licencia CC BY 4.0, consultado el {date}. Prevalece la web del organizador.", "helloasso.bouton": "Inscribirse en HelloAsso", "helloasso.mention": "Inscripciones en", "helloasso.note": "La inscripción y el pago se hacen en HelloAsso, la plataforma de la asociación organizadora. Pacevo no cobra ninguna comisión.", "cta.siteOfficiel": "Web oficial de la carrera", "resultats.direct": "Clasificación {a}", "resultats.voir": "Ver la clasificación", "resultats.chercher": "Buscar las clasificaciones", "f.depart": "Salida", "date.aConfirmer": "Fecha estimada a partir de la edición anterior — compruébala con el organizador antes de prepararte.", "cta.chercher": "Buscar la web de la carrera",
    "cta.inscription": "Ver las inscripciones en {site}",
    "source.datatourismeDetail": "Datos: {c}, vía DATAtourisme, actualizados el {d} — Licence Ouverte (Etalab).", "cta.avertissement": "La información es orientativa: solo el organizador da fe de fechas, precios y condiciones.", "cta.tiers": "Este enlace lleva a {site}, un calendario de carreras independiente de Pacevo — no a la web del organizador.", "cta.direct": "Este enlace lleva a {site}.", "source.datatourisme": "Información tomada de DATAtourisme, base nacional de las oficinas de turismo francesas (Licence Ouverte 2.0).",
    "lire.titre": "Lecturas para preparar esta carrera",
    "prep.titre": "Preparar esta carrera",
    "prep.texte": "Pacevo construye un plan de entrenamiento que apunta a esta fecha. Con Premium, lo ajusta a tu forma real y lo envía a tu reloj.",
    "prep.bouton": "Crear mi plan", "sansDate.titre": "Fecha aún no anunciada", "sansDate.texte": "El organizador no ha publicado la fecha de la próxima edición. El enlace de abajo lleva a su web oficial, donde aparecerá.", "sansDate.liste": "Fecha no anunciada", "index.sansDate": "Pruebas cuya fecha aún no se ha anunciado",
 "introuvable": "Carrera no encontrada",
  },
  pt: {
    "index.titre": "Calendário de corridas e trails em França",
    "index.titreRegion": "Corridas e trails em {region}",
    "index.sous": "Datas, distâncias, desnível e link de inscrição oficial. As próximas provas primeiro.",
    "index.meta": "O calendário de corridas, trails e ultras em França: datas, distâncias, desnível e link de inscrição oficial.",
    "index.metaRegion": "Todas as corridas e trails a chegar em {region}: datas, distâncias, desnível e inscrição.",
    "index.toutes": "Todas", "index.vide": "Nenhuma corrida a chegar está registada para esta região.",
    "index.limite": "As próximas {n} provas.", "fil.courses": "Corridas", "index.ajouter": "Organiza uma prova? Adicione-a gratuitamente ao calendário →",
    "terrain.forest": "floresta", "terrain.asphalt": "estrada", "terrain.coastal": "litoral", "terrain.limestone": "calcário", "terrain.garrigue": "matagal", "terrain.gravel": "caminho de gravilha", "terrain.pasture": "pastagem", "terrain.vineyard": "vinhas", "terrain.wetland": "zona húmida", "terrain.alpine": "alta montanha", "terrain.sandy": "areia", "terrain.technical": "técnico", "terrain.single_track": "trilho", "terrain.trail": "trilho", "terrain.mountain": "montanha",
    "f.distance": "Distância", "f.denivele": "Desnível positivo", "f.terrain": "Terreno",
    "f.orga": "Organização", "f.itra": "Certificação ITRA", "f.points": "{n} ponto(s)", "f.oui": "sim",
    "resultats.editions": "Edições anteriores:", "parcours": "Ver o percurso", "cta.inscriptionDirecte": "Inscrever-se no site oficial", "topchrono.source": "Fonte:", "chronometrage.source": "Fonte:", "nextrun.source": "Fonte:", "tickrace.source": "Fonte:", "cta.tickrace": "Inscrever-se na TickRace", "sasdepart.avant": "Datas e inscrições:", "sasdepart.apres": ", licença CC BY 4.0, consultado a {date}. Prevalece o site do organizador.", "helloasso.bouton": "Inscrever-se no HelloAsso", "helloasso.mention": "Inscrições no", "helloasso.note": "A inscrição e o pagamento fazem-se no HelloAsso, a plataforma da associação organizadora. O Pacevo não cobra qualquer comissão.", "cta.siteOfficiel": "Site oficial da prova", "resultats.direct": "Classificação {a}", "resultats.voir": "Ver a classificação", "resultats.chercher": "Procurar as classificações", "f.depart": "Partida", "date.aConfirmer": "Data estimada a partir da edição anterior — confirma-a com o organizador antes de te preparares.", "cta.chercher": "Procurar o site da corrida",
    "cta.inscription": "Ver as inscrições em {site}",
    "source.datatourismeDetail": "Dados: {c}, via DATAtourisme, atualizados em {d} — Licence Ouverte (Etalab).", "cta.avertissement": "As informações são indicativas: só o organizador faz fé quanto a datas, preços e condições.", "cta.tiers": "Este link leva a {site}, um calendário de corridas independente da Pacevo — não ao site do organizador.", "cta.direct": "Este link leva a {site}.", "source.datatourisme": "Informação retirada da DATAtourisme, base nacional dos postos de turismo franceses (Licence Ouverte 2.0).",
    "lire.titre": "Leituras para preparar esta corrida",
    "prep.titre": "Preparar esta corrida",
    "prep.texte": "A Pacevo constrói um plano de treino que aponta para esta data. Com o Premium, ajusta-o à tua forma real e envia-o para o teu relógio.",
    "prep.bouton": "Criar o meu plano", "sansDate.titre": "Data ainda não anunciada", "sansDate.texte": "O organizador não publicou a data da próxima edição. O link abaixo leva ao seu site oficial, onde ela aparecerá.", "sansDate.liste": "Data não anunciada", "index.sansDate": "Provas cuja data ainda não foi anunciada",
 "introuvable": "Corrida não encontrada",
  },
};

export function texteCourses(lang: string, cle: string, p: Record<string, string | number> = {}): string {
  const table = C[(lang as LangCourses)] ?? C.fr;
  const brut = table[cle] ?? C.fr[cle] ?? cle;
  return brut.replace(/\{(\w+)\}/g, (m, k) => (k in p ? String(p[k]) : m));
}
