import Capacitor
import Foundation
import HealthKit

/// APPLE SANTÉ, EN LECTURE SEULE (01/01/2027) : les séances de l'Apple Watch, et de toute appli qui écrit
/// dans Santé, sans compte intervals.icu ni appli tierce.
///
/// Appelé par la page (`src/lib/natif/appleSante.ts`). Rien n'est écrit dans Santé. Une mesure absente part
/// ABSENTE, jamais à 0. iOS ne dit pas si la lecture a été refusée : la liste est alors vide, et l'écran
/// indique où le vérifier.
@objc(AppleSante)
public class AppleSante: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppleSante"
    public let jsName = "AppleSante"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "disponible", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "autoriser", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "seances", returnType: CAPPluginReturnPromise)
    ]

    private let sante = HKHealthStore()
    private static let cardio = HKQuantityType(.heartRate)
    private static let distances = [
        HKQuantityType(.distanceWalkingRunning), HKQuantityType(.distanceCycling), HKQuantityType(.distanceSwimming)
    ]
    /// Au plus ce nombre de séances par lecture, les plus récentes d'abord (`MAX_SEANCES` côté serveur).
    private static let maximum = 300

    @objc func disponible(_ call: CAPPluginCall) {
        call.resolve(["disponible": HKHealthStore.isHealthDataAvailable()])
    }

    /// Les pages d'intervals.icu affichées dans l'appli reçoivent aussi le pont : elles ne lisent rien.
    private func siChezPacevo(_ call: CAPPluginCall, _ suite: @escaping () -> Void) {
        DispatchQueue.main.async {
            let page = self.bridge?.webView?.url
            guard page?.scheme == "https", page?.host == "pacevo.fr" else {
                call.reject("Page étrangère", "INDISPONIBLE")
                return
            }
            suite()
        }
    }

    @objc func autoriser(_ call: CAPPluginCall) {
        siChezPacevo(call) { self.demander(call) }
    }

    private func demander(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("Santé indisponible", "INDISPONIBLE")
            return
        }
        var lecture: Set<HKObjectType> = [HKObjectType.workoutType(), Self.cardio]
        Self.distances.forEach { lecture.insert($0) }
        sante.requestAuthorization(toShare: [], read: lecture) { demandee, erreur in
            if let erreur {
                call.reject("Demande refusée par iOS", "DEMANDE", erreur)
            } else {
                call.resolve(["demandee": demandee])
            }
        }
    }

    /// Les plus récentes d'abord, `maximum` par appel. S'il en reste, `suite` est l'instant à rendre dans `avant`
    /// pour les suivantes : aucune n'est laissée de côté en silence.
    @objc func seances(_ call: CAPPluginCall) {
        siChezPacevo(call) { self.lire(call) }
    }

    private func lire(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("Santé indisponible", "INDISPONIBLE")
            return
        }
        let jours = min(365, max(1, call.getInt("jours") ?? 14))
        let depuis = Date().addingTimeInterval(-Double(jours) * 86_400)
        let avant = call.getString("avant").flatMap { ISO8601DateFormatter().date(from: $0) }
        let periode = HKQuery.predicateForSamples(withStart: depuis, end: avant, options: .strictStartDate)
        let recentes = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)
        let requete = HKSampleQuery(
            sampleType: .workoutType(), predicate: periode, limit: Self.maximum, sortDescriptors: [recentes]
        ) { _, resultats, erreur in
            // Téléphone verrouillé : Santé est chiffrée, iOS rend une erreur. Ce n'est pas « aucune séance ».
            guard let resultats, erreur == nil else {
                call.reject("Santé illisible", "ILLISIBLE", erreur)
                return
            }
            var reponse: [String: Any] = ["seances": resultats.compactMap { $0 as? HKWorkout }.map(Self.decrire)]
            // Une seconde de recouvrement : deux séances parties au même instant ne se perdent pas entre deux pages.
            if resultats.count == Self.maximum, let derniere = resultats.last {
                reponse["suite"] = ISO8601DateFormatter().string(from: derniere.startDate.addingTimeInterval(1))
            }
            call.resolve(reponse)
        }
        sante.execute(requete)
    }

    private static func decrire(_ seance: HKWorkout) -> [String: Any] {
        // Le jour de la séance est celui du lieu où elle a été faite, s'il est écrit ; sinon celui du téléphone.
        let fuseau = (seance.metadata?[HKMetadataKeyTimeZone] as? String).flatMap(TimeZone.init(identifier:)) ?? .current
        let jour = DateFormatter()
        jour.locale = Locale(identifier: "en_US_POSIX")
        jour.calendar = Calendar(identifier: .gregorian)
        jour.timeZone = fuseau
        jour.dateFormat = "yyyy-MM-dd"

        var s: [String: Any] = [
            "id": seance.uuid.uuidString,
            "jour": jour.string(from: seance.startDate),
            "debut": ISO8601DateFormatter().string(from: seance.startDate),
            "secondes": seance.duration,
            "sport": sport(seance.workoutActivityType),
            "source": seance.sourceRevision.source.bundleIdentifier
        ]
        let metres = distances.lazy.compactMap { seance.statistics(for: $0)?.sumQuantity() }.first ?? seance.totalDistance
        if let metres { s["metres"] = metres.doubleValue(for: .meter()) }
        let battements = HKUnit.count().unitDivided(by: .minute())
        if let coeur = seance.statistics(for: cardio) {
            if let moyenne = coeur.averageQuantity() { s["fcMoyenne"] = moyenne.doubleValue(for: battements) }
            if let maximale = coeur.maximumQuantity() { s["fcMax"] = maximale.doubleValue(for: battements) }
        }
        if let montee = seance.metadata?[HKMetadataKeyElevationAscended] as? HKQuantity {
            s["montee"] = montee.doubleValue(for: .meter())
        }
        if let interieur = seance.metadata?[HKMetadataKeyIndoorWorkout] as? Bool { s["interieur"] = interieur }
        if let appareil = seance.device?.name { s["appareil"] = appareil }
        return s
    }

    /// Le nom du sport, classé ensuite par le serveur. Ce qui n'est pas listé part « autre » : hors volume de course.
    private static func sport(_ type: HKWorkoutActivityType) -> String {
        switch type {
        case .running: return "course"
        case .walking: return "marche"
        case .hiking: return "randonnee"
        case .cycling: return "velo"
        case .swimming: return "natation"
        case .functionalStrengthTraining, .traditionalStrengthTraining, .coreTraining: return "renforcement"
        case .highIntensityIntervalTraining: return "hiit"
        case .yoga: return "yoga"
        case .pilates: return "pilates"
        case .flexibility: return "etirements"
        case .rowing: return "rameur"
        case .elliptical: return "elliptique"
        case .crossCountrySkiing: return "skiFond"
        case .downhillSkiing: return "skiAlpin"
        default: return "autre"
        }
    }
}
