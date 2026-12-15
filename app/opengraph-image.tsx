import { ImageResponse } from "next/og";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

// Social share card (Open Graph + Twitter) used for every page unless a route overrides it.
export const alt = `${SITE_NAME} — ${SITE_TAGLINE}`;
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
          padding: "72px 80px",
          background: "#0b1730",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: -1 }}>{SITE_NAME}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>
            {SITE_TAGLINE}
          </div>
          <div style={{ fontSize: 32, color: "#aebbd3" }}>
            Your portfolio, the news behind it, and plain-English AI insights.
          </div>
        </div>
        <div style={{ fontSize: 22, color: "#7f8fab" }}>sundeas.com · Educational information, not financial advice</div>
      </div>
    ),
    size
  );
}
