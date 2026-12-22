import ActivityKit
import Foundation

/// La course en direct (écran verrouillé, Dynamic Island) : ce que l'appli envoie et ce que
/// l'extension affiche. Compilé dans les DEUX cibles (App et CourseEcran) : un seul modèle.
///
/// Les textes viennent de la page, dans la langue du coureur : l'extension n'en contient aucun.
/// Aucune donnée de santé ici (ni fréquence cardiaque, ni lieu) : l'écran verrouillé se lit par
/// n'importe qui.
@available(iOS 16.2, *)
struct CourseAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// Départ théorique du chrono (maintenant moins le temps couru) : iOS fait avancer l'heure seul.
        var debut: Date
        /// Le temps couru, affiché figé en pause.
        var secondes: Int
        var enPause: Bool
        /// Chiffres déjà mis en forme par la page (« 5,24 »), ou « — » quand la mesure manque.
        var distance: String
        var allure: String
        var uniteAllure: String
        /// « En pause », « Signal GPS perdu »… Vide quand tout va bien.
        var statut: String
    }

    var libelleTemps: String
    var libelleDistance: String
    var libelleAllure: String
    /// Dit quand l'appli ne donne plus de nouvelles (fermée par le coureur ou par iOS).
    var texteSansNouvelles: String
}
