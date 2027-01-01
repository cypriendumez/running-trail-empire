/**
 * AUDIT DU CATALOGUE DES COURSES, COURSE PAR COURSE (29/11/2026, nuit).
 *
 * Demandé par Cyprien : « je veux que cette page soit parfaite, aucune erreur ». Chaque ligne
 * de `races` passe par les mêmes contrôles ; chaque constat porte un CODE, et seuls les
 * constats qui ont une correction PROUVÉE par les données produisent une opération. Le reste
 * se compte et se relit à la main. Logique pure : la lecture de la base et de l'API Géo
 * (référentiel des communes, Licence Ouverte) vit dans `scripts/courses-audit-complet.ts`.
 *
 * Défauts réels trouvés le 29/11/2026 sur les 15 157 lignes, à l'origine de chaque règle :
 * - 48 courses ÉTRANGÈRES rangées dans un département au hasard : « 20 km de Bruxelles »
 *   dans l'Aube, « Marathon de Vienne » (Wien) dans l'Aube, « Salt Lake City Marathon »
 *   dans le Vaucluse, épinglées en France (Paris, Lille, Dammarie-sur-Loing) ;
 * - des épingles à 35-95 km de leur commune (« Lugd'O Night », La Mulatière, posée en
 *   Saône-et-Loire ; « Run'Barbe », Cantin, posée à Abbeville) ;
 * - des départements faux sur une commune juste (La Turballe « en Mayenne ») ;
 * - « Semi-marathon Lourdes Tarbes » : 1 km, typé « Trail S » ; 171 lignes sous 4 km ;
 * - 1 511 lignes dont le type contredit la distance : un 10 km rangé « Semi-marathon »
 *   ou « Marathon » apparaissait sous ces filtres ;
 * - 695 dénivelés à 0 m, c'est-à-dire inconnus affichés comme une mesure.
 */
import { DEPARTEMENTS, departementDe, type Departement } from "./departements";
import { nomCanonique } from "./groupes";

// ── Référentiel des communes (API Géo) ──────────────────────────────────────────────

/** Une commune du référentiel : nom officiel, département, centre. */
export type Commune = { nom: string; code: string; dep: string; lat: number; lon: number };

/** La clé de comparaison d'un nom de commune : sans accents, tirets, apostrophes, « St ». */
export function cleVille(v: unknown): string {
  return String(v ?? "").replace(/\(.*?\)/g, " ")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bst\b/g, "saint").replace(/\bste\b/g, "sainte")
    .replace(/\b(cedex|centre ville|ville)\b/g, " ")
    .replace(/\s+/g, " ").trim();
}

export type Referentiel = {
  /** clé de ville → communes de ce nom (plusieurs départements possibles). */
  parNom: Map<string, Commune[]>;
  /** département → communes. */
  parDep: Map<string, Commune[]>;
};

export function referentiel(communes: readonly Commune[]): Referentiel {
  const parNom = new Map<string, Commune[]>(), parDep = new Map<string, Commune[]>();
  for (const c of communes) {
    const k = cleVille(c.nom);
    (parNom.get(k) ?? parNom.set(k, []).get(k)!).push(c);
    (parDep.get(c.dep) ?? parDep.set(c.dep, []).get(c.dep)!).push(c);
  }
  return { parNom, parDep };
}

/**
 * La commune d'un département qui porte ce nom. Nom exact d'abord ; sinon un nom officiel
 * qui COMMENCE par celui de la base (« Brive » → « Brive-la-Gaillarde »), ou le CONTIENT en
 * mots entiers (« Bourgtheroulde » → « Grand Bourgtheroulde »), à condition qu'une seule
 * commune du département corresponde : deux candidates, on ne choisit pas.
 */
export function communeDans(ref: Referentiel, ville: unknown, dep: string): Commune | null {
  const k = cleVille(ville);
  if (!k || k.length < 3) return null;
  const exactes = (ref.parNom.get(k) ?? []).filter((c) => c.dep === dep);
  if (exactes.length === 1) return exactes[0];
  if (exactes.length > 1) return null;
  const autour = (ref.parDep.get(dep) ?? []).filter((c) => {
    const n = cleVille(c.nom);
    return n.startsWith(k + " ") || n.endsWith(" " + k) || n.includes(" " + k + " ");
  });
  return autour.length === 1 ? autour[0] : null;
}

/** Les départements où une commune porte ce nom (exact). */
export function departementsDuNom(ref: Referentiel, ville: unknown): string[] {
  return [...new Set((ref.parNom.get(cleVille(ville)) ?? []).map((c) => c.dep))];
}

// ── Collectivités d'outre-mer absentes de la table des départements ────────────────

/** 975, 977, 978, 987, 988 : la base les écrivait vides ou au nom d'une commune (« Mont-Dore »). */
export const COLLECTIVITES: Record<string, { nom: string; region: string }> = {
  "975": { nom: "Saint-Pierre-et-Miquelon", region: "saint-pierre-et-miquelon" },
  "977": { nom: "Saint-Barthélemy", region: "saint-barthelemy" },
  "978": { nom: "Saint-Martin", region: "saint-martin" },
  "987": { nom: "Polynésie française", region: "polynesie-francaise" },
  "988": { nom: "Nouvelle-Calédonie", region: "nouvelle-caledonie" },
};

/** Le département (ou la collectivité) d'un code INSEE de département. */
export function departementDuCode(code: string): { nom: string; region: string } | null {
  const d = DEPARTEMENTS.find((x) => x.code === code);
  if (d) return { nom: d.nom, region: d.region };
  return COLLECTIVITES[code] ?? null;
}

/** Le code du département écrit en base, collectivités d'outre-mer comprises. */
export function codeDuDepartement(valeur: unknown): string | null {
  const d: Departement | null = departementDe(valeur);
  if (d) return d.code;
  const k = cleVille(valeur);
  for (const [code, c] of Object.entries(COLLECTIVITES)) if (cleVille(c.nom) === k) return code;
  return null;
}

/**
 * Une ligne de finishers, prouvée par son LIEN : `organization` ment (des lignes jogging-plus
 * portent « finishers.com », retirer-non-course.ts l'a mesuré le 30/09/2026 ; visa @Oracle du 29/11).
 */
export const deFinishers = (l: { registration_url?: string | null }) => /finishers\.com\/course\//i.test(String(l.registration_url ?? ""));

// ── Distances ─────────────────────────────────────────────────────────────────────────

export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(x));
}

/**
 * Au-delà, l'épingle n'est plus dans la commune annoncée. Mesuré le 29/11/2026 : 14 010
 * lignes à moins de 5 km du centre de leur commune, 386 entre 5 et 15 km (départ au stade,
 * hameau, grande commune), puis des écarts de 16 à 95 km qui sont tous des erreurs.
 */
export const ECART_MAX_KM = 15;

// ── Types et familles de distance ───────────────────────────────────────────────────

export const TYPES_ROUTE = ["road_5k", "road_10k", "semi", "marathon"] as const;
export const estRoute = (t: unknown) => (TYPES_ROUTE as readonly string[]).includes(String(t));

/**
 * La famille d'une distance, dans la discipline de la ligne (route ou trail). La discipline
 * vient de la source ; la distance la classe. Mêmes bornes que `typeDe` (lib/races/majFinishers).
 */
export function familleDe(route: boolean, km: number): string {
  if (route) return km < 7.5 ? "road_5k" : km < 16 ? "road_10k" : km < 30 ? "semi" : "marathon";
  return km < 30 ? "trail_s" : km < 50 ? "trail_m" : km < 80 ? "trail_l" : km < 100 ? "trail_xl" : "ultra";
}

// ── Les distances écrites dans un texte ──────────────────────────────────────────────

const forme = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Distances (4 à 250 km) écrites dans un texte, semi et marathon compris. */
export function distancesEcrites(texte: unknown): number[] {
  const t = forme(texte);
  const out = new Set<number>();
  for (const m of t.matchAll(/(\d{1,3}(?:[.,]\d{1,3})?)\s?(?:km|kms|kilometres?)\b/g)) {
    const v = Number(m[1].replace(",", "."));
    if (v >= 4 && v <= 250) out.add(Math.round(v * 10) / 10);
  }
  if (/\bsemi[- ]?marathon\b|\bhalf[- ]marathon\b/.test(t)) out.add(21.1);
  if (/(^|[^-])\bmarathon\b/.test(t.replace(/semi[- ]?marathon/g, ""))) out.add(42.2);
  return [...out].sort((a, b) => a - b);
}

// ── Les contrôles ─────────────────────────────────────────────────────────────────────

export type LigneAudit = {
  id: string; name: string; city: string | null; department: string | null; region: string | null;
  date: string; distance_km: number | null; type: string; elevation_gain_m: number | null;
  latitude: number | null; longitude: number | null; description?: string | null;
  organization?: string | null; registration_url?: string | null;
};

/** La commune où tombe l'épingle (API Géo, recherche par position), ou `null` (mer, étranger). */
export type CommuneDuPoint = { nom: string; code: string; dep: string } | null;

export type Operation =
  | { id: string; action: "modifier"; champs: Record<string, unknown>; code: string; avant: Record<string, unknown>; raison: string }
  | { id: string; action: "retirer"; code: string; raison: string; ligne: string };

export type Constat = { id: string; code: string; detail: string };

const resume = (l: LigneAudit) => `${l.name} — ${l.city ?? "?"} (${l.department ?? "?"}) ${l.distance_km} km ${l.date}`;

/**
 * Le contrôle GÉOGRAPHIQUE d'une ligne. Ordre des règles (chaque cas vu le 29/11/2026) :
 * 1. épingle en outre-mer : le département devient celui de l'épingle (collectivités comprises) ;
 * 2. la commune existe dans le département écrit : l'épingle doit en être à moins de 15 km,
 *    sinon elle revient au centre de la commune ; mais si la commune existe AUSSI là où tombe
 *    l'épingle (Dury : Aisne, Somme, Pas-de-Calais), on ne choisit pas : à relire ;
 * 3. la commune n'existe que là où tombe l'épingle : le département écrit est faux ;
 * 4. la ville n'est AUCUNE commune française et l'épingle tombe dans un autre département :
 *    course étrangère (« Wien », « Bruxelles », « Salt Lake City ») → retirée.
 *    Une ancienne commune fusionnée (« Valleraugue ») dont l'épingle est dans le bon
 *    département n'est PAS étrangère : rien à faire.
 */
export function controleGeo(l: LigneAudit, ref: Referentiel, point: CommuneDuPoint): { ops: Operation[]; constats: Constat[] } {
  const ops: Operation[] = [], constats: Constat[] = [];
  const lat = Number(l.latitude), lon = Number(l.longitude);
  const aPoint = l.latitude != null && l.longitude != null && Number.isFinite(lat) && Number.isFinite(lon);
  const depEcrit = codeDuDepartement(l.department);

  // 1. Outre-mer : la position fait foi pour le département.
  if (point && /^9[78]/.test(point.dep) && depEcrit !== point.dep) {
    // ⚠️ Seulement si rien ne contredit l'outre-mer : « Machu Picchu Trail », Aguas
    // Calientes, était épinglé à L'Étang-Salé avec « Ardennes » pour département ; cette
    // règle l'avait rangé à La Réunion (29/11/2026). Un département MÉTROPOLITAIN écrit, une
    // ville inconnue de la collectivité : à relire.
    const ecritMetropole = depEcrit != null && !/^9[78]/.test(depEcrit);
    if (ecritMetropole && !communeDans(ref, l.city, point.dep)) {
      constats.push({ id: l.id, code: "geo.outremer_douteux", detail: `${resume(l)} : épingle à ${point.nom} (${point.dep})` });
      return { ops, constats };
    }
    const d = departementDuCode(point.dep);
    if (d) ops.push({ id: l.id, action: "modifier", code: "geo.departement_outremer", champs: { department: d.nom, region: d.region },
      avant: { department: l.department, region: l.region }, raison: `épingle à ${point.nom} (${point.dep}) — ${resume(l)}` });
    return { ops, constats };
  }

  const ici = depEcrit ? communeDans(ref, l.city, depEcrit) : null;
  if (ici) {
    if (!aPoint) {
      ops.push({ id: l.id, action: "modifier", code: "geo.sans_position", champs: { latitude: ici.lat, longitude: ici.lon },
        avant: { latitude: l.latitude, longitude: l.longitude }, raison: `centre de ${ici.nom} (${ici.dep}) — ${resume(l)}` });
      return { ops, constats };
    }
    const ecart = haversineKm({ lat, lon }, ici);
    // Dans la commune elle-même, l'épingle est juste, même loin du centre : Kourou couvre
    // 2 160 km², son « centre » géométrique est en forêt.
    if (ecart <= ECART_MAX_KM || point?.code === ici.code) return { ops, constats };
    // « Anglars » contre une épingle à « Anglars-Juillac » : deux communes du même nom de tête,
    // rien ne dit laquelle organise.
    if (point && cleVille(point.nom).startsWith(cleVille(l.city) + " ")) {
      constats.push({ id: l.id, code: "geo.homonyme_ambigu", detail: `${resume(l)} : épingle à ${point.nom} (${point.dep}), ${Math.round(ecart)} km de ${ici.nom} (${ici.dep})` });
      return { ops, constats };
    }
    if (point && point.dep !== ici.dep && departementsDuNom(ref, l.city).includes(point.dep)) {
      constats.push({ id: l.id, code: "geo.homonyme_ambigu", detail: `${resume(l)} : épingle à ${point.nom} (${point.dep}), ${Math.round(ecart)} km de ${ici.nom} (${ici.dep})` });
      return { ops, constats };
    }
    ops.push({ id: l.id, action: "modifier", code: "geo.epingle_deplacee", champs: { latitude: ici.lat, longitude: ici.lon },
      avant: { latitude: l.latitude, longitude: l.longitude },
      raison: `épingle à ${Math.round(ecart)} km de ${ici.nom} (${ici.dep})${point ? `, posée à ${point.nom} (${point.dep})` : ""} — ${resume(l)}` });
    return { ops, constats };
  }

  if (point && depEcrit !== point.dep) {
    const la = communeDans(ref, l.city, point.dep);
    // ⚠️ Sans département écrit, rien ne « contredit » l'épingle (relecture du 29/11/2026) : un
    // lieu-dit absent du référentiel (« Alpe d'Huez », « Méribel ») serait pris pour l'étranger.
    if (!la && depEcrit == null) {
      constats.push({ id: l.id, code: "geo.departement_inconnu", detail: `${resume(l)} : épingle à ${point.nom} (${point.dep})` });
      return { ops, constats };
    }
    if (la) {
      const d = departementDuCode(point.dep);
      if (d) ops.push({ id: l.id, action: "modifier", code: "geo.departement_corrige", champs: { department: d.nom, region: d.region },
        avant: { department: l.department, region: l.region }, raison: `${la.nom} est en ${d.nom} (${point.dep}), épingle comprise — ${resume(l)}` });
      return { ops, constats };
    }
    if (departementsDuNom(ref, l.city).length === 0 && !communeDans(ref, l.city, point.dep)) {
      ops.push({ id: l.id, action: "retirer", code: "geo.etranger",
        raison: `« ${l.city} » n'est aucune commune française et l'épingle (${point.nom}, ${point.dep}) contredit le département « ${l.department} »`,
        ligne: resume(l) });
      return { ops, constats };
    }
    constats.push({ id: l.id, code: "geo.departement_incoherent", detail: `${resume(l)} : épingle à ${point.nom} (${point.dep})` });
    return { ops, constats };
  }
  if (!point && aPoint) constats.push({ id: l.id, code: "geo.hors_commune", detail: `${resume(l)} : l'épingle ne tombe dans aucune commune française` });
  else if (!depEcrit) constats.push({ id: l.id, code: "geo.departement_inconnu", detail: resume(l) });
  return { ops, constats };
}

/** Sous 4 km, sauf kilomètre vertical (≥ 300 m de D+) : un format enfants, hors catalogue (`kmDe`). */
export const KM_MIN = 4;

/**
 * DISTANCE, TYPE, DÉNIVELÉ ET NOM d'une ligne, connaissant les autres formats du MÊME
 * événement (`freres` : même nom canonique, même ville, même date, la ligne comprise).
 */
export function controleCourse(l: LigneAudit, freres: readonly LigneAudit[], memeNomVille: readonly LigneAudit[] = freres): { ops: Operation[]; constats: Constat[] } {
  const ops: Operation[] = [], constats: Constat[] = [];
  const km = Number(l.distance_km);
  const dplus = l.elevation_gain_m;
  const vertical = typeof dplus === "number" && dplus >= 300;
  let kmFinal = km;

  // « 42,195 km » lu « 195 km » (Marathon de Paris, Ekiden de Strasbourg… 17 lignes le
  // 29/11/2026) : le marathon et l'ekiden font 42,195 km, rien d'autre ne fait 195 km.
  if (km === 195) {
    if (/\b(marathon|ekiden)\b/.test(forme(l.name)) && !/\bsemi\b/.test(forme(l.name))) {
      kmFinal = 42.2;
      ops.push({ id: l.id, action: "modifier", code: "distance.marathon_mal_lu", champs: { distance_km: 42.2, type: "marathon" },
        avant: { distance_km: l.distance_km, type: l.type }, raison: `« 42,195 » lu « 195 km » — ${resume(l)}` });
      return { ops, constats };
    }
    constats.push({ id: l.id, code: "distance.a_verifier", detail: `${resume(l)} : 195 km, sans doute « 42,195 » mal lu` });
    return { ops, constats };
  }
  if (km >= 250 && !estRoute(l.type) && l.type !== "ultra") constats.push({ id: l.id, code: "distance.a_verifier", detail: `${resume(l)} : ${km} km rangé « ${l.type} »` });

  // Distance d'un format enfants, ou distance fausse d'une course seule.
  if (km > 0 && km < KM_MIN && !vertical) {
    // Les formats d'un même événement n'ont pas toujours la même date en base : « 20 bornes
    // d'Andrésy » avait son 2 km au 28/11/2027 et ses 5, 10 et 21,1 km au 21/11/2027 (dates
    // estimées séparément). Même nom, même ville suffit pour reconnaître le format enfants.
    const autres = [...freres, ...memeNomVille].filter((f) => f.id !== l.id && Number(f.distance_km) >= KM_MIN);
    if (autres.length) {
      ops.push({ id: l.id, action: "retirer", code: "distance.format_enfants", raison: `${km} km à côté de ${autres.map((f) => f.distance_km).join(", ")} km`, ligne: resume(l) });
      return { ops, constats };
    }
    // Un format enfants se reconnaît AVANT toute lecture du texte (« Mini semi-marathon » de 2 km
    // ne devient pas un 21,1 km ; visa @Oracle du 29/11/2026).
    if (/\b(kids?|enfants?|jeunes|mini|poussins?|benjamins?)\b/.test(forme(l.name))) {
      ops.push({ id: l.id, action: "retirer", code: "distance.course_enfants", raison: `${km} km, course enfants (hors catalogue sous 4 km)`, ligne: resume(l) });
      return { ops, constats };
    }
    const lues = [...new Set([...distancesEcrites(l.name), ...distancesEcrites(l.description)])];
    // Une distance déduite d'un MOT (« semi-marathon ») sans chiffre écrit n'est pas une mesure : à relire.
    const chiffree = /\d\s?(km|kms|kilometres?)\b/.test(forme(`${l.name} ${l.description ?? ""}`));
    if (lues.length === 1 && !chiffree) {
      constats.push({ id: l.id, code: "distance.a_relire", detail: `${resume(l)} : le nom dit « ${lues[0]} km » sans chiffre écrit` });
      return { ops, constats };
    }
    if (lues.length === 1) {
      kmFinal = lues[0];
      ops.push({ id: l.id, action: "modifier", code: "distance.lue_dans_la_fiche", champs: { distance_km: kmFinal },
        avant: { distance_km: l.distance_km }, raison: `${km} km alors que le nom ou la description dit ${kmFinal} km — ${resume(l)}` });
    } else if (lues.length > 1) {
      constats.push({ id: l.id, code: "distance.a_relire", detail: `${resume(l)} : la fiche cite ${lues.join(", ")} km` });
      return { ops, constats };
    } else if (/\b(kids?|enfants?|jeunes|mini|poussins?|benjamins?)\b/.test(forme(l.name))) {
      ops.push({ id: l.id, action: "retirer", code: "distance.course_enfants", raison: `${km} km, course enfants (hors catalogue sous 4 km)`, ligne: resume(l) });
      return { ops, constats };
    } else {
      // « 20 bornes d'Andrésy » à 2 km, « 6 h de Montmeyran » à 3 km : la distance est fausse,
      // pas la course. On ne la retire pas sur un soupçon : la page officielle tranche.
      constats.push({ id: l.id, code: "distance.a_verifier", detail: `${resume(l)} : ${km} km, aucune autre distance dans la fiche` });
      return { ops, constats };
    }
  }

  // Type ↔ distance, dans la discipline de la source — sauf un « semi-marathon » ou un
  // « marathon » sans aucun mot de trail, que jogging-plus rangeait en « Trail S »
  // (« Semi-marathon Lourdes Tarbes », ville à ville sur route).
  if (kmFinal > 0) {
    // ⚠️ SEULEMENT pour une source qui ne dit pas la discipline (jogging-plus, DATAtourisme) :
    // finishers range le « Marathon du Mont-Blanc » (42 km, 2 540 m) en trail, et il a raison
    // (relecture du 29/11/2026 : 47 lignes finishers passées à tort sur route, remises en trail).
    // Jamais au-delà de 50 km, jamais avec un dénivelé de montagne (≥ 25 m/km).
    const pente = typeof dplus === "number" && kmFinal > 0 ? dplus / kmFinal : 0;
    const nomRoute = !deFinishers(l) && kmFinal < 50 && pente < 25
      && /\b(semi[- ]?marathon|marathon)\b/.test(forme(l.name)) && !/\b(trail|nature|montagne|sky|cross|ultra|vertical)\b/.test(forme(l.name));
    const attendu = familleDe(estRoute(l.type) || nomRoute, kmFinal);
    if (attendu !== l.type) {
      const champs: Record<string, unknown> = { type: attendu };
      const op = ops.find((o) => o.action === "modifier") as Extract<Operation, { action: "modifier" }> | undefined;
      if (op) { Object.assign(op.champs, champs); op.avant.type = l.type; }
      else ops.push({ id: l.id, action: "modifier", code: "type.distance", champs, avant: { type: l.type }, raison: `${kmFinal} km rangé « ${l.type} » — ${resume(l)}` });
    }
  }

  // Dénivelé : 0 m = inconnu (jamais une mesure) ; au-delà de 250 m/km sur plus de 5 km, impossible.
  // Sur route, zéro peut être vrai (décision de `dplusDe`, lib/races/majFinishers, testée) : seul un
  // trail à 0 m est une donnée absente. Sinon l'import du mardi réécrirait 0 et l'audit l'effacerait.
  if (dplus === 0 && !estRoute(l.type)) {
    ops.push({ id: l.id, action: "modifier", code: "dplus.zero_inconnu", champs: { elevation_gain_m: null }, avant: { elevation_gain_m: 0 }, raison: `0 m de D+ = donnée absente — ${resume(l)}` });
  } else if (typeof dplus === "number" && kmFinal > 5 && dplus / kmFinal > 250) {
    ops.push({ id: l.id, action: "modifier", code: "dplus.aberrant", champs: { elevation_gain_m: null }, avant: { elevation_gain_m: dplus }, raison: `${dplus} m sur ${kmFinal} km (${Math.round(dplus / kmFinal)} m/km) — ${resume(l)}` });
  }

  // Nom : espaces parasites seulement (la casse est corrigée à l'AFFICHAGE, lib/races/libelles).
  const propre = l.name.replace(/\s+/g, " ").trim();
  if (propre !== l.name && propre.length >= 3) {
    const op = ops.find((o) => o.action === "modifier") as Extract<Operation, { action: "modifier" }> | undefined;
    if (op) { op.champs.name = propre; op.avant.name = l.name; }
    else ops.push({ id: l.id, action: "modifier", code: "nom.espaces", champs: { name: propre }, avant: { name: l.name }, raison: `« ${l.name} »` });
  }
  if (nomParasite(l.name)) ops.push({ id: l.id, action: "retirer", code: "nom.parasite", raison: "texte de navigation repris d'une page de calendrier", ligne: resume(l) });
  // Texte illisible : à relire, jamais réparé au jugé (la lettre perdue ne se devine pas).
  const illisibles = (["name", "city"] as const).filter((k) => texteIllisible(l[k]));
  if (illisibles.length) constats.push({ id: l.id, code: "texte.illisible", detail: `${resume(l)} : ${illisibles.join(" et ")} contient le caractère de remplacement U+FFFD` });

  // Le nom annonce un semi ou un marathon que l'événement n'a pas : à relire, jamais deviné.
  const n = forme(l.name);
  const kms = freres.map((f) => Number(f.distance_km));
  if (/\bsemi\b/.test(n) && !kms.some((k) => k >= 20.5 && k <= 21.5) && freres[0]?.id === l.id)
    constats.push({ id: l.id, code: "distance.semi_absent", detail: `${resume(l)} : formats ${kms.join(", ")} km` });
  return { ops, constats };
}

/**
 * UN TEXTE MAL DÉCODÉ. Vu le 14/12/2026 : l'import DATAtourisme du 08/12 a écrit
 * « Bagn‹?›‹?›res-de-Luchon » et « Le M‹?›‹?›nil » (caractère de remplacement U+FFFD à la place
 * des lettres accentuées). Ces villes n'étant dans aucun référentiel, l'audit restait muet,
 * et le rapprochement par commune de l'import ne reconnaissait plus les courses déjà au
 * catalogue : 9 lignes mal décodées, dont des doublons.
 */
export const texteIllisible = (v: unknown) => String(v ?? "").includes("\uFFFD");

/** « Janvier 2026 CarteFévrier 2026Mars 2026… » : le menu d'un calendrier pris pour un nom. */
export function nomParasite(nom: unknown): boolean {
  const n = forme(nom);
  const mois = (n.match(/\b(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\s+20\d\d/g) ?? []).length;
  return mois >= 3 || /\bcarte(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)/.test(n);
}

// ── Doublons entre sources ───────────────────────────────────────────────────────────

/**
 * UNE ÉDITION « DATE À VENIR » DÉPASSÉE PAR UNE ÉDITION DATÉE DU MÊME ÉVÉNEMENT.
 *
 * Vu le 29/11/2026 : « Marathon du Cognac » (Jarnac) affiché deux fois, une fois daté du
 * 13/11/2027 par finishers (5, 10,5, 21,1 et 42,2 km), une fois en « Date à venir » repris
 * de jogging-plus avec « 10 km ». La clé de `dedoublonner` exige la même distance (10 ≠
 * 10,5) : le doublon survivait. Ici : même nom canonique, même ville, la ligne à retirer
 * est en 2099, l'autre est datée, et elle ne vient pas de finishers (que la collecte du
 * mardi recréerait). Les favoris sont protégés par le script.
 */
export function editionsDepassees(lignes: readonly LigneAudit[], aujourdhui: string): Operation[] {
  const datees = new Set<string>();
  const cle = (l: LigneAudit) => `${nomCanonique(l.name)}|${cleVille(l.city)}`;
  // ⚠️ Seulement une édition À VENIR : une édition PASSÉE ne remplace pas la prochaine
  // (relecture du 29/11/2026 ; ce jour-là aucune date n'était passée, rien n'a été retiré à tort).
  for (const l of lignes) if (!l.date.startsWith("2099") && l.date >= aujourdhui) datees.add(cle(l));
  const ops: Operation[] = [];
  for (const l of lignes) {
    if (!l.date.startsWith("2099") || deFinishers(l)) continue;
    if (!nomCanonique(l.name) || !cleVille(l.city)) continue;
    if (datees.has(cle(l))) ops.push({ id: l.id, action: "retirer", code: "doublon.edition_datee_existe", raison: "la même course existe avec une date annoncée", ligne: resume(l) });
  }
  return ops;
}

/** Une opération par ligne : un retrait l'emporte ; sinon les modifications se fondent. */
export function fusionner(ops: Operation[]): Operation[] {
  const par = new Map<string, Operation>();
  for (const o of ops) {
    const deja = par.get(o.id);
    if (!deja) { par.set(o.id, structuredClone(o)); continue; }
    if (deja.action === "retirer") continue;
    if (o.action === "retirer") { par.set(o.id, structuredClone(o)); continue; }
    Object.assign(deja.champs, o.champs); Object.assign(deja.avant, o.avant);
    deja.code = `${deja.code}+${o.code}`; deja.raison = `${deja.raison} ; ${o.raison}`;
  }
  return [...par.values()];
}

// ── Contrôles propres à la source jogging-plus (fermée depuis juin, jamais relue) ──────

const slugDep = (v: string) => cleVille(v).replace(/ /g, "-");
const DEPS_PAR_SLUG = [...DEPARTEMENTS].sort((a, b) => b.nom.length - a.nom.length).map((d) => ({ d, s: slugDep(d.nom) }));

/** Le département écrit en fin d'adresse d'une fiche jogging-plus (« …-rieux-morbihan/ »). */
export function departementDeLAdresse(url: unknown): Departement | null {
  const m = String(url ?? "").match(/jogging-plus\.com\/presentation-courses-trails\/([^/?#]+)/);
  if (!m) return null;
  return DEPS_PAR_SLUG.find((x) => m[1].endsWith("-" + x.s))?.d ?? null;
}

/**
 * UNE COMMUNE HOMONYME DU MAUVAIS DÉPARTEMENT. Vu le 29/11/2026 sur 42 lignes jogging-plus :
 * « Trail du Bro Reoz », Rieux, rangé en Seine-Maritime alors que sa fiche source dit
 * « rieux-morbihan » ; « Ronde de Ramonville » en Moselle. Le géocodage avait pris le
 * premier Rieux venu, et l'épingle suivait : le contrôle géographique ne pouvait rien voir.
 * L'adresse de la fiche source fait foi quand la commune existe dans SON département.
 */
export function controleAdresseSource(l: LigneAudit, ref: Referentiel): { ops: Operation[]; constats: Constat[] } {
  const ops: Operation[] = [], constats: Constat[] = [];
  const d = departementDeLAdresse(l.registration_url);
  if (!d || codeDuDepartement(l.department) === d.code) return { ops, constats };
  const c = communeDans(ref, l.city, d.code);
  if (c) ops.push({ id: l.id, action: "modifier", code: "geo.departement_de_la_source",
    champs: { department: d.nom, region: d.region, latitude: c.lat, longitude: c.lon },
    avant: { department: l.department, region: l.region, latitude: l.latitude, longitude: l.longitude },
    raison: `la fiche source dit « ${d.nom} » et ${c.nom} y existe — ${resume(l)}` });
  else constats.push({ id: l.id, code: "geo.source_autre_departement", detail: `${resume(l)} : la fiche source dit « ${d.nom} » (${l.registration_url})` });
  return { ops, constats };
}

/**
 * UN RAID MULTISPORT OU UN TRIATHLON PRIS POUR UNE COURSE. finishers dit la discipline de
 * chaque format ; jogging-plus ne dit rien, et ses « Raid Aventure », raids d'écoles (INSA,
 * ICAM, EDHEC…) et cross-triathlons étaient rangés parmi les trails. « Grand Raid » (de la
 * Réunion, des Pyrénées…) est un ultra-trail : jamais touché.
 */
export function multisportParNom(nom: unknown): boolean {
  const n = forme(nom).replace(/[^a-z0-9]+/g, " ");
  if (/\bgrand raid\b/.test(n)) return false;
  return /\b(raid aventure|raid nature|raid multisports?|aventuraid|raid orient\w*|raid o|orientalp\w*|cross triathlon|triathlon|xterra|x terra|x race|duathlon|swimrun)\b/.test(n)
    || (/\braid\b/.test(n) && /\b(insa|isae|icam|edhec|essec|mines|centrale|polytech|sigma|enssat|inp|uga|ey|ub|decouverte)\b/.test(n));
}

export function controleNature(l: LigneAudit): Operation[] {
  if (deFinishers(l) || !multisportParNom(l.name)) return [];
  return [{ id: l.id, action: "retirer", code: "nature.multisport", raison: "raid multisport ou triathlon : pas de la course à pied", ligne: resume(l) }];
}

// ── Doublons entre sources sous des noms différents ─────────────────────────────────

const MOTS_VIDES = new Set(("de du des la le les l d et en a au aux sur sous trail trails course courses foulee foulees run running "
  + "km semi marathon corrida cross nature urban urbain nocturne edition grand petit tour boucle boucles ronde the of and by "
  + "saint sainte st pour par avec").split(" "));

/** Les mots qui identifient une épreuve : ni mots de genre, ni nombres, ni mots de sa ville. */
export function motsIdentifiants(nom: unknown, ville: unknown): Set<string> {
  const mv = new Set(cleVille(ville).split(" "));
  return new Set(cleVille(nom).split(" ").filter((m) => m.length > 2 && !/^\d+$/.test(m) && !MOTS_VIDES.has(m) && !mv.has(m)));
}

/**
 * LA MÊME COURSE, DEUX SOURCES, DEUX NOMS. Mesuré le 29/11/2026 : 47 formats datés en double,
 * « Colmarienne - Les Courses Yago » (jogging-plus) et « La Colmarienne » (finishers), même
 * jour, même distance ; « 10 km Tour Eiffel » et « Saucony 10 km de la Tour Eiffel ».
 * Preuve exigée : même date, même département, distance à 0,6 km près, épingles à moins de
 * 12 km, et au moins un mot identifiant commun. On retire la ligne qui ne vient PAS de
 * finishers (fermée ou plus pauvre) ; deux lignes finishers ne se touchent jamais ici.
 */
export function doublonsEntreSources(lignes: readonly LigneAudit[]): Operation[] {
  const estFi = deFinishers;
  const par = new Map<string, LigneAudit[]>();
  for (const l of lignes) {
    if (l.date.startsWith("2099")) continue;
    const k = `${l.date}|${codeDuDepartement(l.department) ?? l.department}`;
    (par.get(k) ?? par.set(k, []).get(k)!).push(l);
  }
  const ops: Operation[] = [];
  for (const g of par.values()) {
    const fis = g.filter(estFi);
    if (!fis.length) continue;
    for (const a of g) {
      if (estFi(a)) continue;
      // ⚠️ UN MOT GÉNÉRIQUE NE PROUVE RIEN (relecture du 29/11/2026) : « Course du Téléthon » et
      // « Foulées du Téléthon » tombent le même week-end dans deux villes voisines. Il faut un mot
      // commun d'au moins 5 lettres qui ne soit pas un mot de saison, de cause ou de lieu banal.
      const ma = new Set([...motsIdentifiants(a.name, a.city)].filter((m) => m.length >= 5 && !MOTS_GENERIQUES.has(m)));
      const b = fis.find((f) => Math.abs(Number(f.distance_km) - Number(a.distance_km)) <= 0.6
        && a.latitude != null && f.latitude != null
        && haversineKm({ lat: Number(a.latitude), lon: Number(a.longitude) }, { lat: Number(f.latitude), lon: Number(f.longitude) }) <= 12
        && [...motsIdentifiants(f.name, f.city)].some((m) => ma.has(m)));
      if (b) ops.push({ id: a.id, action: "retirer", code: "doublon.autre_source", raison: `même course que « ${b.name} » (${b.city}, ${b.distance_km} km, finishers)`, ligne: resume(a) });
    }
  }
  return ops;
}

/**
 * « DATE À VENIR » D'UN ÉVÉNEMENT DATÉ SOUS UN NOM VOISIN (29/11/2026 : 212 paires, 199
 * vraies, 13 fausses à la relecture : « Tout Betton Court » n'est pas « Tout Rennes Court »,
 * « Light On Run » n'est pas « Light On Tri »). D'où des CONSTATS, jamais des retraits
 * automatiques : la liste se relit, puis s'applique par un rapport manuel.
 * Preuve minimale : même département, épingles à moins de 12 km, même distance à 0,6 km
 * près, et les mots identifiants de l'un CONTENUS dans ceux de l'autre (un mot de 5 lettres
 * au moins en commun).
 */
const MOTS_GENERIQUES = new Set(("chateau fondation race espoir defi snow lac mont monts vallee vallees foret bois coteaux nuit night "
  + "solidaire telethon rose roses noel ville parc plage plages pays val vert verte croix moulin moulins pont ponts relais duo "
  + "ekiden mer terre entre challenge festival classic kids enfants femmes feminine trophee coupe saison hiver hivernal "
  + "hivernale printemps ete automne montagne").split(" "));
export function sansDateNomVoisin(lignes: readonly LigneAudit[]): Constat[] {
  const ident = (l: LigneAudit) => new Set([...motsIdentifiants(l.name, l.city)].filter((m) => !MOTS_GENERIQUES.has(m)));
  const datees = new Map<string, LigneAudit[]>();
  for (const l of lignes) if (!l.date.startsWith("2099")) {
    const k = codeDuDepartement(l.department) ?? String(l.department);
    (datees.get(k) ?? datees.set(k, []).get(k)!).push(l);
  }
  const out: Constat[] = [];
  for (const a of lignes) {
    if (!a.date.startsWith("2099") || deFinishers(a) || a.latitude == null) continue;
    const ma = ident(a);
    if (!ma.size) continue;
    const b = (datees.get(codeDuDepartement(a.department) ?? String(a.department)) ?? []).find((f) => {
      if (Math.abs(Number(f.distance_km) - Number(a.distance_km)) > 0.6 || f.latitude == null) return false;
      if (haversineKm({ lat: Number(a.latitude), lon: Number(a.longitude) }, { lat: Number(f.latitude), lon: Number(f.longitude) }) > 12) return false;
      const mb = ident(f);
      if (!mb.size) return false;
      const inclus = [...ma].every((m) => mb.has(m)) || [...mb].every((m) => ma.has(m));
      return inclus && [...ma].some((m) => mb.has(m) && m.length >= 5);
    });
    if (b) out.push({ id: a.id, code: "doublon.sans_date_nom_voisin", detail: `${resume(a)} ≈ ${resume(b)}` });
  }
  return out;
}

// ── Liens : domaines rachetés, pages mortes ──────────────────────────────────────────

/**
 * UN SITE DE COURSE RACHETÉ PAR UN CASINO (29/11/2026). Le domaine d'une course abandonné
 * expire, un tiers le rachète pour son trafic : « 10kmmontpellier.fr » titrait « Running
 * Betting », « raid-golfe-morbihan.org » « Pinco Casino », « ekidenbretagne.com » « Slot
 * Online Gacor » — 19 adresses du catalogue, où le bouton « Site officiel » envoyait des
 * coureurs (et l'App Store regarde où mène une application). Reconnu au TITRE de la page :
 * jeux d'argent, domaine à vendre, caractères chinois ou cyrilliques sur un site français.
 * « Paris » (la ville) ne compte pas : seuls « paris sportif(s) » et « conseils de paris ».
 */
export function pageSquattee(titre: unknown): boolean {
  const t = String(titre ?? "");
  const course = /(\d+ ?km\b|\b(trail|course|courses|foul[ée]es?|marathon|semi|corrida|cross|run|running|ekiden|ultra|raid|inscriptions?)\b)/i.test(t);
  // Écriture chinoise ou cyrillique : seulement si le titre ne parle d'aucune course (une course
  // franco-russe ou une page traduite ne se vide pas sur un seul relevé).
  if (/[一-鿿Ѐ-ӿ]/.test(t) && !course) return true;
  if (/\b(domain for sale|domaine (à|a) vendre|this domain is for sale|buy this domain|parked domain)\b/i.test(t)) return true;
  // Les mots du JEU EN LIGNE ne s'emploient pas pour une course : ils suffisent (« Running Betting »).
  if (/\b(slots?|gacor|maxwin|betting|bookmakers?|paris sportifs?|conseils de paris|tours gratuits|bonus sans d[ée]p[ôo]t|casino en ligne|online casino)\b/i.test(t)) return true;
  // ⚠️ MAIS UNE COURSE PEUT ÊTRE PARRAINÉE PAR UN CASINO (« 10 km du Casino de Vittel ») : « casino »
  // ou « poker » seuls ne comptent que si le titre ne parle d'AUCUNE course (relecture du 29/11/2026).
  const jeu = /\b(casino|kasino|kazino|poker)\b/i.test(t);
  return jeu && !course;
}

/** Les champs d'adresse d'une course qu'un lien mort ou racheté doit vider. */
export const CHAMPS_LIENS = ["site_officiel", "inscription_url", "resultats_url", "parcours_url"] as const;
