/**
 * Les textes de la demande de position de la puce météo (03/12/2026), 5 langues.
 * Apple (5.1.1) et Google Play demandent d'expliquer POURQUOI on veut la position AVANT que la
 * fenêtre du système la demande : la fenêtre ne s'ouvre qu'après « Autoriser » ici.
 */
import type { Lang } from "@/lib/i18n/translations";

export type MeteoPositionDict = { puce: string; titre: string; pourquoi: string; garde: string; autoriser: string; plusTard: string };

export const METEO_POSITION_I18N: Record<Lang, MeteoPositionDict> = {
  fr: {
    puce: "Météo près de toi",
    titre: "Afficher la météo de ta ville ?",
    pourquoi: "Pour te donner la température et le nom de ta commune, Pacevo a besoin de ta position. Ton appareil va te demander l'autorisation.",
    garde: "Ta position est arrondie à environ 1 km, puis envoyée à notre serveur, qui interroge MET Norway (météo) et l'API Géo de l'État (commune). Pacevo ne l'enregistre pas. Tu peux retirer l'autorisation à tout moment dans les réglages de ton appareil.",
    autoriser: "Autoriser", plusTard: "Pas maintenant",
  },
  en: {
    puce: "Weather near you",
    titre: "Show the weather for your town?",
    pourquoi: "To give you the temperature and the name of your town, Pacevo needs your location. Your device will ask for your permission.",
    garde: "Your location is rounded to about 1 km, then sent to our server, which queries MET Norway (weather) and the French government's Géo API (town). Pacevo does not store it. You can withdraw permission at any time in your device settings.",
    autoriser: "Allow", plusTard: "Not now",
  },
  de: {
    puce: "Wetter in deiner Nähe",
    titre: "Das Wetter deines Ortes anzeigen?",
    pourquoi: "Für die Temperatur und den Namen deines Ortes braucht Pacevo deinen Standort. Dein Gerät fragt dich gleich um Erlaubnis.",
    garde: "Dein Standort wird auf etwa 1 km gerundet und an unseren Server gesendet, der MET Norway (Wetter) und die Géo-API des französischen Staates (Ort) abfragt. Pacevo speichert ihn nicht. Du kannst die Erlaubnis jederzeit in den Einstellungen deines Geräts entziehen.",
    autoriser: "Erlauben", plusTard: "Nicht jetzt",
  },
  es: {
    puce: "El tiempo cerca de ti",
    titre: "¿Mostrar el tiempo de tu localidad?",
    pourquoi: "Para darte la temperatura y el nombre de tu localidad, Pacevo necesita tu ubicación. Tu dispositivo te pedirá permiso.",
    garde: "Tu ubicación se redondea a aproximadamente 1 km y se envía a nuestro servidor, que consulta MET Norway (tiempo) y la API Géo del Estado francés (localidad). Pacevo no la guarda. Puedes retirar el permiso en cualquier momento en los ajustes de tu dispositivo.",
    autoriser: "Permitir", plusTard: "Ahora no",
  },
  pt: {
    puce: "Meteorologia perto de ti",
    titre: "Mostrar a meteorologia da tua localidade?",
    pourquoi: "Para te dar a temperatura e o nome da tua localidade, a Pacevo precisa da tua localização. O teu dispositivo vai pedir-te autorização.",
    garde: "A tua localização é arredondada a cerca de 1 km e enviada para o nosso servidor, que consulta o MET Norway (meteorologia) e a API Géo do Estado francês (localidade). A Pacevo não a guarda. Podes retirar a autorização a qualquer momento nas definições do teu dispositivo.",
    autoriser: "Permitir", plusTard: "Agora não",
  },
};
