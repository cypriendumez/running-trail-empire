import ActivityKit
import SwiftUI
import WidgetKit

/// L'extension qui dessine la course en direct (écran verrouillé et Dynamic Island).
@main
struct CourseEcranBundle: WidgetBundle {
    var body: some Widget {
        CourseEcran()
    }
}

private let vert = Color(red: 0.29, green: 0.87, blue: 0.50)

/// Le chrono : iOS le fait avancer seul ; figé en pause, ou sans nouvelles de l'appli.
/// Écran atténué (toujours activé) : iOS n'en montre que les minutes, et jusqu'à 4 de trop (essai sur
/// simulateur, 01/01/2027). On y écrit donc le temps envoyé par l'appli, rafraîchi comme la distance.
private struct Chrono: View {
    @Environment(\.isLuminanceReduced) private var attenue
    let etat: CourseAttributes.ContentState
    let fige: Bool

    var body: some View {
        if fige || etat.enPause || attenue {
            Text(Self.texte(etat.secondes))
        } else {
            Text(timerInterval: etat.debut...etat.debut.addingTimeInterval(12 * 3600), countsDown: false)
        }
    }

    static func texte(_ s: Int) -> String {
        s >= 3600
            ? String(format: "%d:%02d:%02d", s / 3600, (s % 3600) / 60, s % 60)
            : String(format: "%d:%02d", s / 60, s % 60)
    }
}

private struct Chiffre<Valeur: View>: View {
    let libelle: String
    let unite: String
    @ViewBuilder let valeur: Valeur

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(libelle)
                .font(.caption2)
                .foregroundStyle(.white.opacity(0.7))
                .lineLimit(1)
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                valeur
                    .font(.system(size: 26, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                if !unite.isEmpty {
                    Text(unite).font(.caption).foregroundStyle(.white.opacity(0.7))
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

private struct Chiffres: View {
    let contexte: ActivityViewContext<CourseAttributes>

    var body: some View {
        let etat = contexte.state
        HStack(alignment: .top, spacing: 10) {
            Chiffre(libelle: contexte.attributes.libelleTemps, unite: "") {
                Chrono(etat: etat, fige: contexte.isStale)
            }
            Chiffre(libelle: contexte.attributes.libelleDistance, unite: "km") { Text(etat.distance) }
            Chiffre(libelle: contexte.attributes.libelleAllure, unite: etat.uniteAllure) { Text(etat.allure) }
        }
    }
}

/// « En pause », « Signal GPS perdu », ou l'aveu que l'appli ne donne plus de nouvelles.
private func statut(_ contexte: ActivityViewContext<CourseAttributes>) -> String {
    contexte.isStale ? contexte.attributes.texteSansNouvelles : contexte.state.statut
}

struct CourseEcran: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: CourseAttributes.self) { contexte in
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Label("Pacevo", systemImage: "figure.run")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(vert)
                    Spacer()
                    Text(statut(contexte))
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.yellow)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                Chiffres(contexte: contexte)
            }
            .foregroundStyle(.white)
            .padding(16)
            .activityBackgroundTint(Color.black.opacity(0.85))
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { contexte in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label("Pacevo", systemImage: "figure.run")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(vert)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(statut(contexte))
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.yellow)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Chiffres(contexte: contexte)
                }
            } compactLeading: {
                Image(systemName: contexte.state.enPause ? "pause.fill" : "figure.run")
                    .foregroundStyle(vert)
            } compactTrailing: {
                Text("\(contexte.state.distance) km")
                    .font(.caption2.weight(.semibold))
                    .monospacedDigit()
            } minimal: {
                Image(systemName: contexte.state.enPause ? "pause.fill" : "figure.run")
                    .foregroundStyle(vert)
            }
            .keylineTint(vert)
        }
    }
}
