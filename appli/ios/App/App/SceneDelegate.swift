import UIKit
import WebKit
import Capacitor

/// La fenêtre web de l'appli.
///
/// Le geste « glisser depuis le bord gauche pour revenir » est celui de Safari et de l'app
/// installée depuis le navigateur. L'appli n'a ni barre d'adresse ni bouton Retour : sans ce
/// geste, une page hors de Pacevo (l'autorisation intervals.icu, par exemple) n'offre aucun
/// chemin de retour. Capacitor n'a pas de réglage pour l'activer : d'où cette sous-classe,
/// que le guide « Updating to 8.5 » demande d'instancier ici, dans SceneDelegate.
class FenetrePacevo: CAPBridgeViewController {
    override func capacitorDidLoad() {
        webView?.allowsBackForwardNavigationGestures = true
        // Module écrit dans l'appli (hors npm) : Capacitor ne le découvre pas, il s'enregistre ici.
        bridge?.registerPluginInstance(CourseEnDirect())
        bridge?.registerPluginInstance(AppleSante())
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = FenetrePacevo()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
