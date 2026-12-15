import { ImageResponse } from "next/og";

// Home-screen icon (also used as the logo image in emails, since email clients don't render SVG).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#1e3a8a" }}>
        <svg width="180" height="180" viewBox="0 0 64 64">
          <g fill="none" stroke="#ffffff" strokeWidth="4.5" strokeLinecap="round">
            <path d="M18 28a14 14 0 0 1 28 0" />
            <line x1="10" y1="34" x2="54" y2="34" />
            <line x1="18" y1="42" x2="46" y2="42" />
            <line x1="25" y1="50" x2="39" y2="50" />
          </g>
        </svg>
      </div>
    ),
    size
  );
}
