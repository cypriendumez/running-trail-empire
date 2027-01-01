package fr.pacevo.app

import android.content.Context
import android.net.Uri
import android.os.Build
import androidx.activity.result.ActivityResultLauncher
import androidx.annotation.RequiresApi
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ElevationGainedRecord
import androidx.health.connect.client.records.ExerciseSegment
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * HEALTH CONNECT, EN LECTURE SEULE (01/01/2027) : les séances que les applis de montre y écrivent, sans
 * compte intervals.icu ni accord de chaque marque. Le pendant Android d'`AppleSante.swift`.
 *
 * Appelé par la page (`src/lib/natif/appleSante.ts`). Rien n'est écrit. Une mesure absente part ABSENTE,
 * jamais à 0 ; une lecture en échec rejette tout, elle ne se déguise pas en mesure absente.
 *
 * Health Connect n'existe pas avant Android 9 : `MainActivity` n'inscrit ce module qu'à partir de là.
 */
@RequiresApi(Build.VERSION_CODES.P)
@CapacitorPlugin(name = "HealthConnect")
class HealthConnect : Plugin() {
    private val portee = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var demande: ActivityResultLauncher<Set<String>>? = null
    private var enAttente: PluginCall? = null

    override fun load() {
        demande = bridge.registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { finirDemande() }
    }

    override fun handleOnDestroy() {
        portee.cancel()
    }

    /** `aInstaller` : Android 9 à 13 sans l'appli Health Connect, ou trop ancienne. */
    @PluginMethod
    fun disponible(call: PluginCall) {
        val etat = etat()
        if (etat != HealthConnectClient.SDK_AVAILABLE) {
            call.resolve(
                JSObject().put("disponible", false)
                    .put("aInstaller", etat == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED)
            )
            return
        }
        lancer(call) {
            // Permissions illisibles un instant : Health Connect est bien là, la carte ne doit pas disparaître.
            val historique = try {
                HISTORIQUE in accordees()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                false
            }
            call.resolve(JSObject().put("disponible", true).put("historique", historique))
        }
    }

    @PluginMethod
    fun autoriser(call: PluginCall) {
        val lanceur = demande
        if (lanceur == null || !lisible()) return call.reject("Health Connect indisponible", "INDISPONIBLE")
        if (enAttente != null) return call.reject("Demande déjà ouverte", "EN_COURS")
        lancer(call) {
            if (!chezPacevo()) {
                call.reject("Page étrangère", "INDISPONIBLE")
                return@lancer
            }
            val voulues = NECESSAIRES + FACULTATIVES +
                (if (historiquePossible()) setOf(HISTORIQUE) else emptySet())
            val deja = accordees()
            if (deja.containsAll(voulues)) {
                call.resolve(JSObject().put("demandee", false))
            } else if (enAttente != null) {
                call.reject("Demande déjà ouverte", "EN_COURS")
            } else {
                enAttente = call
                try {
                    lanceur.launch(voulues)
                } catch (e: Exception) {
                    enAttente = null
                    throw e
                }
            }
        }
    }

    /** Ce qui compte n'est pas la réponse de la feuille, mais ce qui est accordé au bout du compte. */
    private fun finirDemande() {
        val call = enAttente ?: return
        enAttente = null
        lancer(call) {
            if (accordees().containsAll(NECESSAIRES)) call.resolve(JSObject().put("demandee", true))
            else call.reject("Lecture refusée", "REFUS")
        }
    }

    /**
     * Les séances les plus récentes d'abord, `MAXIMUM` par appel. S'il en reste, `suite` est l'instant à rendre
     * dans `avant` pour les suivantes : aucune n'est laissée de côté en silence.
     */
    @PluginMethod
    fun seances(call: PluginCall) {
        if (!lisible()) return call.reject("Health Connect indisponible", "INDISPONIBLE")
        val jours = (call.getInt("jours") ?: 14).coerceIn(1, 365)
        lancer(call) {
            if (!chezPacevo()) {
                call.reject("Page étrangère", "INDISPONIBLE")
                return@lancer
            }
            val accordees = accordees()
            if (!accordees.containsAll(NECESSAIRES)) {
                call.reject("Lecture refusée", "REFUS")
                return@lancer
            }
            val maintenant = Instant.now()
            val voulu = maintenant.minus(Duration.ofDays(jours.toLong()))
            // Sans la permission « historique », Android refuse ce qui précède de plus de 30 jours le premier accord.
            val plancher = if (HISTORIQUE in accordees) null else premierAccord(maintenant).minus(Duration.ofDays(30)).plus(Duration.ofHours(1))
            val depuis = if (plancher != null && plancher.isAfter(voulu)) plancher else voulu
            val avant = call.getString("avant")?.let { Instant.parse(it) } ?: maintenant
            if (!avant.isAfter(depuis)) {
                call.resolve(JSObject().put("seances", JSArray()).put("limite", depuis != voulu).put("limiteOuvrable", historiquePossible()))
                return@lancer
            }
            val page = client().readRecords(
                ReadRecordsRequest(
                    recordType = ExerciseSessionRecord::class,
                    timeRangeFilter = TimeRangeFilter.between(depuis, avant),
                    ascendingOrder = false,
                    pageSize = MAXIMUM
                )
            )
            val lues = page.records
            val mesures = buildSet<AggregateMetric<*>> {
                add(DistanceRecord.DISTANCE_TOTAL)
                if (FC in accordees) {
                    add(HeartRateRecord.BPM_AVG)
                    add(HeartRateRecord.BPM_MAX)
                }
                if (DENIVELE in accordees) add(ElevationGainedRecord.ELEVATION_GAINED_TOTAL)
            }
            val liste = JSArray()
            for (s in lues) liste.put(decrire(s, mesures))
            val reponse = JSObject().put("seances", liste)
                .put("limite", depuis != voulu).put("limiteOuvrable", historiquePossible())
            // Une milliseconde de recouvrement : deux séances parties au même instant ne se perdent pas entre deux pages.
            if (page.pageToken != null) lues.lastOrNull()?.let { reponse.put("suite", it.startTime.plusMillis(1).toString()) }
            call.resolve(reponse)
        }
    }

    private suspend fun decrire(s: ExerciseSessionRecord, mesures: Set<AggregateMetric<*>>): JSObject {
        val origine = s.metadata.dataOrigin
        val decalage = s.startZoneOffset ?: ZoneId.systemDefault().rules.getOffset(s.startTime)
        val pauses = s.segments.filter { it.segmentType == ExerciseSegment.EXERCISE_SEGMENT_TYPE_PAUSE }
            .sumOf { Duration.between(it.startTime, it.endTime).seconds }
        val o = JSObject()
            .put("id", s.metadata.id)
            .put("jour", s.startTime.atOffset(decalage).toLocalDate().toString())
            .put("debut", s.startTime.toString())
            .put("secondes", Duration.between(s.startTime, s.endTime).seconds - pauses)
            .put("sport", sport(s.exerciseType))
            .put("source", origine.packageName)
        if (s.exerciseType in INTERIEURS) o.put("interieur", true)
        s.metadata.device?.model?.let { o.put("appareil", it) }
        if (!s.endTime.isAfter(s.startTime)) return o
        // Les mesures de la MÊME appli que la séance : sans ce filtre, la FC de deux applis se mélange.
        val total = client().aggregate(
            AggregateRequest(mesures, TimeRangeFilter.between(s.startTime, s.endTime), setOf(origine))
        )
        total[DistanceRecord.DISTANCE_TOTAL]?.let { o.put("metres", it.inMeters) }
        if (HeartRateRecord.BPM_AVG in mesures) {
            total[HeartRateRecord.BPM_AVG]?.let { o.put("fcMoyenne", it) }
            total[HeartRateRecord.BPM_MAX]?.let { o.put("fcMax", it) }
        }
        if (ElevationGainedRecord.ELEVATION_GAINED_TOTAL in mesures) {
            total[ElevationGainedRecord.ELEVATION_GAINED_TOTAL]?.let { o.put("montee", it.inMeters) }
        }
        return o
    }

    private fun etat(): Int = HealthConnectClient.getSdkStatus(context)

    /** Les pages d'intervals.icu affichées dans l'appli reçoivent aussi le pont : elles ne lisent rien. Fil principal. */
    private fun chezPacevo(): Boolean {
        val page = Uri.parse(bridge.webView.url ?: "")
        return page.scheme == "https" && page.host == "pacevo.fr"
    }

    private fun lisible() = etat() == HealthConnectClient.SDK_AVAILABLE
    private fun client() = HealthConnectClient.getOrCreate(context)

    /** Les permissions accordées. Retient au passage la date du premier accord vu, oubliée dès qu'il est retiré. */
    private suspend fun accordees(): Set<String> {
        val a = client().permissionController.getGrantedPermissions()
        val p = preferences()
        if (!a.containsAll(NECESSAIRES)) p.edit().remove(CLE_ACCORD).apply()
        else if (!p.contains(CLE_ACCORD)) p.edit().putLong(CLE_ACCORD, System.currentTimeMillis()).apply()
        return a
    }

    private fun premierAccord(defaut: Instant): Instant =
        preferences().getLong(CLE_ACCORD, 0L).let { if (it > 0L) Instant.ofEpochMilli(it) else defaut }

    private fun preferences() = context.getSharedPreferences("pacevo_health_connect", Context.MODE_PRIVATE)

    private fun historiquePossible() = client().features.getFeatureStatus(
        HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_HISTORY
    ) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE

    private fun lancer(call: PluginCall, suite: suspend () -> Unit) {
        portee.launch {
            try {
                suite()
            } catch (e: CancellationException) {
                throw e
            } catch (e: SecurityException) {
                // Android lève la même erreur quand l'appli passe en arrière-plan : ce n'est un refus que si l'accord manque.
                val refus = try {
                    !accordees().containsAll(NECESSAIRES)
                } catch (e2: CancellationException) {
                    throw e2
                } catch (e2: Exception) {
                    false
                }
                if (refus) call.reject("Lecture refusée", "REFUS", e) else call.reject("Health Connect illisible", "ILLISIBLE", e)
            } catch (e: Exception) {
                call.reject("Health Connect illisible", "ILLISIBLE", e)
            }
        }
    }

    private companion object {
        /** Au plus ce nombre de séances par lecture, les plus récentes d'abord (`MAX_SEANCES` côté serveur). */
        const val MAXIMUM = 300
        const val CLE_ACCORD = "premier_accord"
        const val HISTORIQUE = HealthPermission.PERMISSION_READ_HEALTH_DATA_HISTORY

        /** Sans la distance, une course entrerait sans kilomètres et fausserait le volume : elle est exigée. */
        val NECESSAIRES = setOf(
            HealthPermission.getReadPermission(ExerciseSessionRecord::class),
            HealthPermission.getReadPermission(DistanceRecord::class)
        )
        val FC = HealthPermission.getReadPermission(HeartRateRecord::class)
        val DENIVELE = HealthPermission.getReadPermission(ElevationGainedRecord::class)
        val FACULTATIVES = setOf(FC, DENIVELE)

        val INTERIEURS = setOf(
            ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL,
            ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY,
            ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE
        )

        /** Le nom du sport, classé ensuite par le serveur. Ce qui n'est pas listé part « autre » : hors volume de course. */
        fun sport(type: Int): String = when (type) {
            ExerciseSessionRecord.EXERCISE_TYPE_RUNNING,
            ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "course"
            ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "marche"
            ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "randonnee"
            ExerciseSessionRecord.EXERCISE_TYPE_BIKING,
            ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "velo"
            ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL,
            ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "natation"
            ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING,
            ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING,
            ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS -> "renforcement"
            ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING -> "hiit"
            ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "yoga"
            ExerciseSessionRecord.EXERCISE_TYPE_PILATES -> "pilates"
            ExerciseSessionRecord.EXERCISE_TYPE_STRETCHING -> "etirements"
            ExerciseSessionRecord.EXERCISE_TYPE_ROWING,
            ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE -> "rameur"
            ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL -> "elliptique"
            else -> "autre"
        }
    }
}
