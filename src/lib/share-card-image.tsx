import { ImageResponse } from "next/og";

import {
  shareCardDimensions,
  type ShareCardData,
  type ShareCardFormat,
} from "./share-card";

export type EmbeddedFont = {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 700;
  style: "normal";
};

/**
 * V1.5 §3.5 — pure server-side renderer of the share card. Kept outside the
 * route so a script can generate a real PNG and check Satori without HTTP.
 */
export function renderShareCardImage(
  data: ShareCardData,
  format: ShareCardFormat,
  fonts: EmbeddedFont[],
): ImageResponse {
  const { width, height } = shareCardDimensions(format);
  const square = format === "square";
  const maxPicks = square ? 4 : 6;
  const picks = data.picks.slice(0, maxPicks);
  const hiddenPicks = data.picks.length - picks.length;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "#0B0D12",
          color: "#F4F6FA",
          fontFamily: "Inter",
          position: "relative",
          padding: square ? "64px 68px" : "72px 76px",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 8,
            display: "flex",
            backgroundImage:
              "linear-gradient(90deg, #E10600 0%, #F97316 55%, #00D2BE 100%)",
          }}
        />

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center" }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                backgroundColor: "#E10600",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 20,
                fontWeight: 700,
                color: "#FFFFFF",
                marginRight: 18,
              }}
            >
              AG
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 30,
                fontWeight: 700,
                letterSpacing: -1,
              }}
            >
              APEX<span style={{ color: "#FF4438" }}>GRID</span>
            </div>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
            }}
          >
            <div
              style={{
                display: "flex",
                fontFamily: "JetBrains Mono",
                fontSize: 15,
                color: "#94A3B8",
                letterSpacing: 2,
              }}
            >
              MANCHE {data.round}
            </div>
            <div
              style={{
                display: "flex",
                marginTop: 4,
                fontFamily: "JetBrains Mono",
                fontSize: 17,
                fontWeight: 700,
                color: "#F4F6FA",
              }}
            >
              {data.country.toUpperCase()}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: square ? 34 : 48,
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: square ? 46 : 58,
              fontWeight: 700,
              letterSpacing: -2,
              lineHeight: 1.05,
            }}
          >
            {data.grandPrixName}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 10,
              fontFamily: "JetBrains Mono",
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: 3,
              color: "#00D2BE",
            }}
          >
            {data.sessionLabel.toUpperCase()}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: square ? 26 : 34,
            paddingTop: 20,
            borderTop: "1px solid #232A3B",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 26, fontWeight: 700 }}>
              {data.displayName}
            </div>
            <div
              style={{
                display: "flex",
                marginTop: 4,
                fontFamily: "JetBrains Mono",
                fontSize: 15,
                color: "#94A3B8",
              }}
            >
              {data.leagueName ?? "Sans ligue"}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              padding: "8px 14px",
              borderRadius: 10,
              border: "1px solid rgba(0,210,190,0.3)",
              backgroundColor: "rgba(0,210,190,0.1)",
              fontFamily: "JetBrains Mono",
              fontSize: 15,
              fontWeight: 700,
              color: "#00D2BE",
            }}
          >
            {data.scoreStatus ?? data.sessionStatus}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: square ? 22 : 30,
          }}
        >
          {picks.map((pick) => (
            <div
              key={pick.bet}
              style={{
                display: "flex",
                alignItems: "center",
                paddingTop: square ? 11 : 15,
                paddingBottom: square ? 11 : 15,
                borderTop: "1px solid #1C2230",
              }}
            >
              <div
                style={{
                  display: "flex",
                  width: square ? 62 : 74,
                  fontFamily: "JetBrains Mono",
                  fontSize: 16,
                  fontWeight: 700,
                  color: "#94A3B8",
                }}
              >
                {pick.label}
              </div>
              <div
                style={{
                  display: "flex",
                  width: 6,
                  height: square ? 28 : 34,
                  borderRadius: 99,
                  backgroundColor: pick.teamColorHex,
                  marginRight: 16,
                }}
              />
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  flex: 1,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    fontSize: square ? 21 : 25,
                    fontWeight: 700,
                  }}
                >
                  {pick.driverCode}
                  <span
                    style={{
                      marginLeft: 12,
                      fontWeight: 400,
                      color: "#F4F6FA",
                    }}
                  >
                    {pick.driverName}
                  </span>
                </div>
                <div
                  style={{
                    display: "flex",
                    marginTop: 2,
                    fontSize: 14,
                    color: "#94A3B8",
                  }}
                >
                  {pick.teamName}
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  fontFamily: "JetBrains Mono",
                  fontSize: square ? 20 : 23,
                  fontWeight: 700,
                  color: "#00D2BE",
                }}
              >
                {pick.odd}
              </div>
            </div>
          ))}
          {hiddenPicks > 0 && (
            <div
              style={{
                display: "flex",
                marginTop: 10,
                fontFamily: "JetBrains Mono",
                fontSize: 14,
                color: "#94A3B8",
              }}
            >
              + {hiddenPicks} pari{hiddenPicks > 1 ? "s" : ""}
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            marginTop: "auto",
            paddingTop: 20,
            borderTop: "1px solid #232A3B",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 14, color: "#94A3B8" }}>
              Jokers
            </div>
            <div
              style={{
                display: "flex",
                marginTop: 6,
                fontSize: 16,
                fontWeight: 700,
                color: "#C084FC",
              }}
            >
              {data.jokers.length > 0 ? data.jokers.join(" · ") : "Aucun"}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
            }}
          >
            <div
              style={{
                display: "flex",
                fontFamily: "JetBrains Mono",
                fontSize: 15,
                color: "#94A3B8",
                letterSpacing: 2,
              }}
            >
              {data.total === null ? "NON NOTÉ" : "POINTS"}
            </div>
            <div
              style={{
                display: "flex",
                fontFamily: "JetBrains Mono",
                fontSize: square ? 44 : 56,
                fontWeight: 700,
                color: "#00D2BE",
                lineHeight: 1,
              }}
            >
              {data.total === null ? "—" : `+${data.total}`}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            marginTop: 16,
            fontFamily: "JetBrains Mono",
            fontSize: 12,
            letterSpacing: 2,
            color: "rgba(148,163,184,0.55)",
          }}
        >
          PRONOSTICS ENTRE AMIS · SANS ARGENT RÉEL
        </div>
      </div>
    ),
    {
      width,
      height,
      fonts,
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
      },
    },
  );
}
