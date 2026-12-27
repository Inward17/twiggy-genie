import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: "#ffb31a" }}>
      <svg width="180" height="180" viewBox="0 0 40 40"><path d="M8 21h24a12 12 0 0 1-24 0Z" fill="#2a1230" /><path d="M20 17c-5-3 4-5 0-9" fill="none" stroke="#2a1230" strokeWidth="3" strokeLinecap="round" /></svg>
    </div>, size);
}
