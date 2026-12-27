"use client";

import Link from "next/link";

const icon = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
export const Mic = () => <svg {...icon}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>;
export const Stop = () => <svg {...icon}><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /></svg>;
export const Plus = () => <svg {...icon}><path d="M12 5v14M5 12h14" /></svg>;
export const Sliders = () => <svg {...icon}><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.5" /><circle cx="8" cy="17" r="2.5" /></svg>;
const House = () => <svg {...icon}><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z" /></svg>;
const Lamp = () => <svg {...icon}><path d="M4 5h16v11H11l-4 4v-4H4Z" /><path d="M8 10h8" /></svg>;
const Bag = () => <svg {...icon}><path d="M5 8h14l-1 12H6Z" /><path d="M9 8V7a3 3 0 0 1 6 0v1" /></svg>;
const Person = () => <svg {...icon}><circle cx="12" cy="8" r="4" /><path d="M4 21c1-5 4-7 8-7s7 2 8 7" /></svg>;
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

/** The bowl. Its steam draws itself in when it appears. */
export const Mark = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden><rect width="40" height="40" rx="11" fill="var(--brand)" /><path d="M8 21h24a12 12 0 0 1-24 0Z" fill="var(--on-brand)" /><path className={size > 40 ? "steam" : undefined} pathLength={1} d="M20 17c-5-3 4-5 0-9" fill="none" stroke="var(--on-brand)" strokeWidth="3" strokeLinecap="round" /></svg>
);

export function Brand({ name = true }: { name?: boolean }) {
  return (
    <Link href="/" aria-label="Twiggy home" className="flex shrink-0 items-center gap-2.5 font-display text-2xl font-semibold tracking-tight">
      <Mark size={36} />
      {name && <span>Twiggy</span>}
    </Link>
  );
}

const TABS = [["home", "/", "Home", House], ["chat", "/?chat=new", "Genie", Lamp], ["cart", "/?cart=1", "Cart", Bag], ["history", "/history", "History", Clock], ["profile", "/settings", "Profile", Person]] as const;

/** The main way around on a phone. Wide screens use the links in the header. */
export function Tabs({ active, count = 0, chat }: { active: string; count?: number; chat?: string | null }) {
  return (
    <nav aria-label="Main" className="sticky bottom-0 z-20 grid shrink-0 grid-cols-5 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
      {TABS.map(([key, href, label, Icon]) => (
        <Link key={key} href={key === "chat" && chat ? `/?id=${chat}` : href} aria-current={active === key ? "page" : undefined} className={`relative m-1 flex min-h-13 flex-col items-center justify-center rounded-2xl text-xs font-medium transition-colors ${active === key ? "bg-bubble text-on-bubble" : "text-muted active:bg-accent-soft"}`}>
          <Icon />{label}
          {key === "cart" && count > 0 && <span className="absolute top-1 left-1/2 ml-1.5 min-w-5 rounded-full bg-brand px-1 text-center text-on-brand"><span className="sr-only">items: </span>{count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function TopBar({ children }: { children?: React.ReactNode }) {
  return <header className="safe-top mx-auto flex w-full max-w-6xl items-center justify-between px-4 pb-2"><Brand /><div className="flex items-center gap-2">{children}<ThemeToggle /></div></header>;
}
