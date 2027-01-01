package fr.pacevo.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

/**
 * « Pourquoi cette appli lit-elle mes données ? » : Health Connect ouvre cet écran depuis sa feuille
 * d'autorisation et ses réglages. Google exige la même politique que celle de la fiche du store : on l'ouvre.
 */
public class ConfidentialiteActivity extends Activity {
    private static final String ADRESSE = "https://pacevo.fr/confidentialite";

    @Override
    protected void onCreate(Bundle etat) {
        super.onCreate(etat);
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(ADRESSE)));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, ADRESSE, Toast.LENGTH_LONG).show();
        }
        finish();
    }
}
