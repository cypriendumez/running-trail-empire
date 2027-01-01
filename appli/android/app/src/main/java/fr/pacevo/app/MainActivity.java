package fr.pacevo.app;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.widget.TextView;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;

/**
 * PAS D'ANCIEN PONT, MÊME SUR UNE VIEILLE WEBVIEW (03/12/2026, relecture de @Architect).
 *
 * Capacitor Android 8.5.3 (`MessageHandler`) installe l'ancien pont (`addJavascriptInterface`,
 * ouvert à toutes les iframes de la page, sans contrôle d'origine : une iframe pourrait
 * rattacher les achats à un autre compte) quand la WebView n'a pas `WEB_MESSAGE_LISTENER`,
 * sans rien dire. L'appli vise Android 7 (API 24), où une WebView jamais mise à jour est
 * possible : dans ce cas on NE CRÉE PAS le pont, et on demande de mettre la WebView à jour.
 *
 * L'autre cause du même repli (une règle d'origine refusée) est fermée ailleurs : adresse sans
 * barre finale (`appli/scripts/adresse-android.cjs`) et format des règles vérifié par le flux
 * `appli-android.yml`. Toutes les méthodes de `BridgeActivity` tolèrent un pont absent.
 *
 * MÊME MÉCANISME, AUTRES PORTES (relecture de @Architect, 03/12/2026) : les modules de base
 * CapacitorCookies et CapacitorHttp ajoutent chacun une interface `addJavascriptInterface`, sans
 * condition ni contrôle d'origine. Pacevo ne s'en sert pas (modules désactivés, et le script de
 * Capacitor tolère leur absence) : on les retire dès la création du pont. Le flux
 * `appli-android.yml` échoue si une version de Capacitor en apporte une nouvelle.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle etat) {
        // Un module écrit dans l'appli (pas livré par npm) s'inscrit avant la création du pont.
        // Health Connect n'existe pas avant Android 9 : sa bibliothèque n'y est même pas chargée.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) registerPlugin(HealthConnect.class);
        super.onCreate(etat);
    }

    @Override
    protected void load() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            TextView message = new TextView(this);
            message.setText(R.string.webview_trop_ancienne);
            message.setGravity(Gravity.CENTER);
            message.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
            message.setTextColor(Color.parseColor("#18181B"));
            message.setBackgroundColor(Color.parseColor("#FAFAFA"));
            int marge = Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, 32, getResources().getDisplayMetrics()));
            message.setPadding(marge, marge, marge, marge);
            setContentView(message);
            return;
        }
        super.load();
        // Retirées avant que le premier chargement (asynchrone) ne s'engage ; la preuve se fait sur
        // le téléphone, dans la page ET dans une iframe (fiche Google Play, section 8).
        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().removeJavascriptInterface("CapacitorCookiesAndroidInterface");
            bridge.getWebView().removeJavascriptInterface("CapacitorHttpAndroidInterface");
        }
    }
}
