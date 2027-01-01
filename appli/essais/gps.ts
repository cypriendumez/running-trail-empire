// ESSAI DU GPS EN ARRIÈRE-PLAN (01/01/2027) : page d'essai, jamais embarquée dans l'appli des
// stores. Le flux essai-gps-simulateur.yml la met à la place du site, dans l'appli compilée pour
// le simulateur. Elle appelle le VRAI code du site (startRunTracking, avancerGps, course en direct).
// Mode « temoin » : même suivi sans `backgroundMessage`. iOS doit alors suspendre la page : sinon
// le simulateur ne suspend rien et le mode « vrai » ne prouverait rien.
import { startRunTracking, type GeoPoint } from "@/lib/native/geo";
import { avancerGps, ETAT_INITIAL } from "@/lib/enregistrer/gps";
import { afficherCourse } from "@/lib/natif/courseDirecte";

type Fenetre = { MODE_ESSAI?: string; Capacitor?: { Plugins?: { BackgroundGeolocation?: { addWatcher: (o: object, cb: (...a: never[]) => void) => unknown } } } };
const f = window as unknown as Fenetre;
const mode = f.MODE_ESSAI ?? "vrai";
const ecrit = (genre: string, o: object) => console.log(`ESSAI ${JSON.stringify({ genre, mode, recu: Date.now(), ...o })}`);

const ecran = document.getElementById("etat")!;
const debut = Date.now();
let etat = ETAT_INITIAL, metres = 0, points = 0;

function point(p: GeoPoint) {
  const pas = avancerGps(etat, p);
  etat = pas.etat; metres += pas.metres; points++;
  ecrit("point", { heureGps: p.time, lat: p.lat, lng: p.lng, metres: Math.round(metres), motif: pas.motif });
  ecran.textContent = `${mode} : ${points} points, ${Math.round(metres)} m`;
  if (mode === "vrai") afficherCourse({
    secondes: Math.round((Date.now() - debut) / 1000), enPause: false, distance: (metres / 1000).toFixed(2), allure: "—",
    uniteAllure: "/km", statut: "essai", libelleTemps: "Temps", libelleDistance: "Distance", libelleAllure: "Allure", texteSansNouvelles: "Ouvre Pacevo",
  });
}

document.addEventListener("visibilitychange", () => ecrit("visibilite", { etat: document.visibilityState }));
setInterval(() => ecrit("battement", {}), 1000);

async function demarrer() {
  const bg = f.Capacitor?.Plugins?.BackgroundGeolocation;
  if (!bg) { ecrit("erreur", { raison: "module GPS absent" }); return; }
  if (mode === "temoin") {
    const vrai = bg.addWatcher.bind(bg);
    // Le pont rend un objet figé ou un mandataire : on passe par un pont d'essai, pas par lui.
    const sansFond = { addWatcher: (o: object, cb: (...a: never[]) => void) => vrai({ ...o, backgroundMessage: undefined }, cb) };
    const pont = f.Capacitor!;
    f.Capacitor = new Proxy(pont, { get: (c, k) => (k === "Plugins" ? { BackgroundGeolocation: sansFond } : Reflect.get(c, k)) });
  }
  await startRunTracking(point, (raison) => ecrit("erreur", { raison }));
  ecrit("depart", {});
}
void demarrer().catch((e) => ecrit("erreur", { raison: String(e) }));
