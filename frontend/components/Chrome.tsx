"use client";

import Link from "next/link";

const icon = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
export const Mic = () => <svg {...icon}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>;
export const Stop = () => <svg {...icon}><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /></svg>;
export const Plus = () => <svg {...icon}><path d="M12 5v14M5 12h14" /></svg>;
export const Sliders = () => <svg {...icon}><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.5" /><circle cx="8" cy="17" r="2.5" /></svg>;
export const Clock = () => <svg {...icon}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
export const Send = () => <svg {...icon}><path d="M12 19V5M6 11l6-6 6 6" /></svg>;

/** Both icons are in the page and CSS picks one, so the server never has to guess the theme. */
export function ThemeToggle() {
  function flip() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch {}
  }
  return (
    <button type="button" className="btn-icon" onClick={flip} aria-label="Switch between light and dark theme" title="Light or dark">
      <svg {...icon} className="dark:hidden"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" /></svg>
      <svg {...icon} className="hidden dark:block"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" /></svg>
    </button>
  );
}

export function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 font-display text-2xl font-bold tracking-tight">
      <svg width="36" height="36" viewBox="0 0 40 40" aria-hidden><rect width="40" height="40" rx="11" fill="var(--brand)" /><path d="M8 21h24a12 12 0 0 1-24 0Z" fill="#2a1230" /><path d="M20 17c-5-3 4-5 0-9" fill="none" stroke="#2a1230" strokeWidth="3" strokeLinecap="round" /></svg>
      Twiggy
    </Link>
  );
}

export function TopBar({ children }: { children?: React.ReactNode }) {
  return <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3"><Brand /><div className="flex items-center gap-2">{children}<ThemeToggle /></div></header>;
}
