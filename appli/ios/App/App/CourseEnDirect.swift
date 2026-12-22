import ActivityKit
import Capacitor
import Foundation
import UIKit

/// LA COURSE EN DIRECT (22/12/2026) : temps, distance et allure sur l'écran verrouillé et dans la
/// Dynamic Island, et une vibration au départ, à la pause et à chaque kilomètre (appli à l'écran).
///
/// Appelé par la page (`src/lib/natif/courseDirecte.ts`). L'activité est locale : aucune
/// notification, aucun serveur. Avant iOS 16.2, `afficher` répond `affiche: false` et la course
/// s'enregistre comme avant.
@objc(CourseEnDirect)
public class CourseEnDirect: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CourseEnDirect"
    public let jsName = "CourseEnDirect"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "afficher", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "terminer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vibrer", returnType: CAPPluginReturnPromise)
    ]

    /// Sans nouvelles de la page pendant ce délai, l'écran verrouillé le dit au lieu de laisser un
    /// chrono courir pour une course qui ne s'enregistre plus.
    private static let delaiSansNouvelles: TimeInterval = 120
    /// En pause, le chrono est figé : rien de faux ne défile, et la page peut se taire plus longtemps.
    private static let delaiEnPause: TimeInterval = 1800

    /// Une seule file : deux appels rapprochés ne créent jamais deux activités, et un `terminer`
    /// ne peut pas passer avant un `afficher` parti plus tôt.
    private var file: Task<Void, Never>?

    /// L'appli vient de démarrer : une activité restée d'un lancement précédent (appli fermée en
    /// pleine course) n'a plus personne pour la mettre à jour.
    override public func load() {
        enfiler { if #available(iOS 16.2, *) { await ActiviteCourse.terminer() } }
    }

    private func enfiler(_ travail: @escaping @Sendable () async -> Void) {
        let precedent = file
        file = Task {
            await precedent?.value
            await travail()
        }
    }

    @objc func afficher(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve(["affiche": false])
            return
        }
        let secondes = max(0, call.getInt("secondes") ?? 0)
        let etat = CourseAttributes.ContentState(
            debut: Date().addingTimeInterval(-Double(secondes)),
            secondes: secondes,
            enPause: call.getBool("enPause") ?? false,
            distance: call.getString("distance") ?? "—",
            allure: call.getString("allure") ?? "—",
            uniteAllure: call.getString("uniteAllure") ?? "",
            statut: call.getString("statut") ?? ""
        )
        let textes = CourseAttributes(
            libelleTemps: call.getString("libelleTemps") ?? "",
            libelleDistance: call.getString("libelleDistance") ?? "",
            libelleAllure: call.getString("libelleAllure") ?? "",
            texteSansNouvelles: call.getString("texteSansNouvelles") ?? ""
        )
        enfiler {
            let perimeeA = Date().addingTimeInterval(etat.enPause ? Self.delaiEnPause : Self.delaiSansNouvelles)
            let affiche = await ActiviteCourse.montrer(etat, textes, perimeeA: perimeeA)
            call.resolve(["affiche": affiche])
        }
    }

    @objc func terminer(_ call: CAPPluginCall) {
        enfiler {
            if #available(iOS 16.2, *) { await ActiviteCourse.terminer() }
            call.resolve()
        }
    }

    @objc func vibrer(_ call: CAPPluginCall) {
        let fort = call.getString("genre") == "kilometre"
        DispatchQueue.main.async {
            if fort {
                UINotificationFeedbackGenerator().notificationOccurred(.success)
            } else {
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            }
            call.resolve()
        }
    }
}

/// L'activité de la course en cours : une seule, et jamais réimposée au coureur qui l'a balayée.
@available(iOS 16.2, *)
private enum ActiviteCourse {
    /// Vrai dès que l'activité de CETTE course est partie ; remis à faux à la fin. Lu et écrit
    /// seulement par la file de `CourseEnDirect`, un travail à la fois.
    private static var lancee = false

    static func montrer(_ etat: CourseAttributes.ContentState, _ textes: CourseAttributes, perimeeA: Date) async -> Bool {
        let contenu = ActivityContent(state: etat, staleDate: perimeeA)
        let visible = Activity<CourseAttributes>.activities.first {
            $0.activityState == .active || $0.activityState == .stale
        }
        if let visible {
            await visible.update(contenu)
            return true
        }
        guard !lancee, ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
        do {
            _ = try Activity.request(attributes: textes, content: contenu, pushType: nil)
            lancee = true
            return true
        } catch {
            // Refus d'iOS (réglage éteint, appli à l'arrière-plan) : la course continue sans.
            CAPLog.print("CourseEnDirect : activité refusée par iOS (\(error.localizedDescription))")
            return false
        }
    }

    static func terminer() async {
        lancee = false
        for activite in Activity<CourseAttributes>.activities {
            await activite.end(nil, dismissalPolicy: .immediate)
        }
    }
}
