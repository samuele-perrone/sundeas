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
          background: "#1e3a8a",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <svg width="64" height="64" viewBox="0 0 40 40">
            <g fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round">
              <path d="M9 22a11 11 0 0 1 22 0" />
              <line x1="4" y1="26.5" x2="36" y2="26.5" />
              <line x1="10" y1="31.5" x2="30" y2="31.5" />
              <line x1="15" y1="36.5" x2="25" y2="36.5" />
            </g>
          </svg>
          <div style={{ fontSize: 52, fontWeight: 700, letterSpacing: -2 }}>{SITE_NAME.toLowerCase()}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, letterSpacing: -2 }}>
            {SITE_TAGLINE}
          </div>
          <div style={{ fontSize: 32, color: "#d4dcf0" }}>
            Your portfolio, the news behind it, and plain-English AI insights.
          </div>
        </div>
        <div style={{ fontSize: 22, color: "#b4c0dc" }}>sundeas.com · Educational information, not financial advice</div>
      </div>
    ),
    size
  );
}
