import { ImageResponse } from "next/og";
import { CHIFFRES } from "@/lib/brand/stats";

// Aperçu social (lien partagé sur WhatsApp, X, LinkedIn, iMessage…). 1200×630.
// ⚠️ Le texte alternatif DÉCRIT L'IMAGE, il ne vend pas le produit. Il annonçait
// « Coaching IA, analyse VFC, Trail Builder » : « Trail Builder » ne figure NULLE PART
// dans l'image, et l'accroche qui la domine — « Pace Your Evolution » — n'y était pas.
// Un lecteur d'écran recevait donc une description fausse.
export const alt = "Pacevo — « Pace Your Evolution » : VFC au réveil, sommeil, fréquence cardiaque, dénivelé, charge";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px",
          background: "linear-gradient(135deg, #1C1C24 0%, #09090B 60%)",
          position: "relative",
        }}
      >
        {/* halo vert */}
        <div
          style={{
            position: "absolute",
            top: -160,
            left: -120,
            width: 520,
            height: 520,
            borderRadius: "50%",
            background: "radial-gradient(closest-side, rgba(52,211,153,0.30), rgba(52,211,153,0))",
            display: "flex",
          }}
        />

        {/* haut : logo + nom */}
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <div
            style={{
              width: 84,
              height: 84,
              borderRadius: 22,
              background: "linear-gradient(135deg, #1c6e56 0%, #0a3a2d 100%)",
              border: "1px solid rgba(255,255,255,0.12)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span style={{ color: "#fff", fontSize: 50, fontWeight: 800 }}>P</span>
          </div>
          {/* Le « e » émeraude, comme dans le wordmark du site : l'aperçu partagé et la
              page doivent porter la même marque. C'est la lettre que « Pace » et « Evo »
              se partagent — voir components/brand/Wordmark.tsx. */}
          <span style={{ color: "#fff", fontSize: 30, fontWeight: 700, display: "flex" }}>
            Pac<span style={{ color: "#10d68a" }}>e</span>vo
          </span>
        </div>

        {/* milieu : accroche */}
        <div style={{ display: "flex", flexDirection: "column" }}>
          {/* Le surtitre est SUPPRIMÉ : il portait « PACE + ÉVOLUTION », que le titre
              ci-dessous dit désormais en toutes lettres. Il avait auparavant remplacé un
              « L'APP RUNNING LA PLUS AVANCÉE · 2026 » que rien ne fondait — cette image
              est la seule que voient WhatsApp, iMessage et X, elle n'a pas droit à un
              superlatif ni à un doublon. */}
          <span style={{ color: "#fff", fontSize: 78, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, display: "flex", flexDirection: "column" }}>
            <span>Pace Your</span>
            <span style={{ display: "flex" }}>
              <span style={{ color: "#10d68a" }}>Evolution</span>
            </span>
          </span>
          {/* Tenu sur UNE ligne : à 83 caractères, la phrase repartait à la ligne pour y
              laisser deux mots isolés, ce qui déséquilibrait le bas de l'image. */}
          <span style={{ color: "rgba(255,255,255,0.55)", fontSize: 30, marginTop: 24, lineHeight: 1.3 }}>
            VFC au réveil, sommeil profond, fréquence cardiaque, dénivelé, charge
          </span>
        </div>

        {/* bas : url + chips */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          {/* Le nom figurait déjà en haut : le répéter ici ne disait rien. On met à la
              place les deux seuls chiffres du site qui soient VÉRIFIABLES — ceux du
              bandeau de la landing (`CHIFFRES`, lib/brand/stats), pas une promesse de plus. */}
          <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 26 }}>{`${CHIFFRES.parcours} parcours · ${CHIFFRES.modeles} chaussures`}</span>
          <div style={{ display: "flex", gap: 12 }}>
            {["Garmin", "Coros", "intervals.icu"].map(s => (
              <span
                key={s}
                style={{
                  color: "rgba(255,255,255,0.7)",
                  fontSize: 22,
                  padding: "8px 18px",
                  borderRadius: 999,
                  border: "1px solid rgba(255,255,255,0.15)",
                  display: "flex",
                }}
              >
                {s}
              </span>
            ))}
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
