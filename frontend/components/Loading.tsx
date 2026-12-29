"use client";

import { useEffect, useState } from "react";
import { Mark } from "./Chrome";

const OPENING_MS = 1100; // counted from the start of the page load, so a slow connection never waits longer
let opened = false;

/** The opening screen. Shown once per visit: a refresh and moving between tabs go straight to the skeletons. */
export function Splash({ ready }: { ready: boolean }) {
  const [stage, setStage] = useState<"shown" | "leaving" | "gone">(opened ? "gone" : "shown");
  useEffect(() => {
    if (!ready || opened) return;
    const root = document.documentElement;
    const leave = setTimeout(() => {
      opened = true;
      try { sessionStorage.setItem("opened", "1"); } catch {}
      setStage("leaving");
    }, "opened" in root.dataset ? 0 : Math.max(0, OPENING_MS - performance.now()));
    return () => clearTimeout(leave);
  }, [ready]);
  useEffect(() => {
    if (stage !== "leaving") return;
    const gone = setTimeout(() => setStage("gone"), 250);
    return () => clearTimeout(gone);
  }, [stage]);
  if (stage === "gone") return null;
  return (
    <div role="status" className={`splash fixed inset-0 z-50 flex flex-col items-center justify-center bg-brand text-on-brand transition-opacity duration-250 ${stage === "leaving" ? "pointer-events-none opacity-0" : ""}`}>
      <Mark size={132} />
      <p className="font-display text-5xl font-semibold tracking-tight">Twiggy</p>
      <span className="sr-only">is opening</span>
    </div>
  );
}

/** Placeholders in the shape of what is coming. They stay invisible for a moment, so fast loads never flicker. */
function Bones({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return <div role="status" className={`bones ${className}`}><span className="sr-only">{label}</span>{children}</div>;
}
const Bone = ({ className }: { className: string }) => <span aria-hidden className={`bone block ${className}`} />;
const times = (n: number, f: (i: number) => React.ReactNode) => Array.from({ length: n }, (_, i) => f(i));

export const IdeaBones = () => times(3, (i) => <Bone key={i} className="h-11 w-48 shrink-0 rounded-full" />);

export function RestaurantBones() {
  return (
    <Bones label="Finding restaurants near you" className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
      {times(6, (i) => (
        <div key={i} className="panel flex overflow-hidden sm:block">
          <Bone className="h-[118px] w-28 shrink-0 rounded-none sm:h-40 sm:w-auto" />
          <div className="flex-1 space-y-2 p-3 sm:p-4"><Bone className="h-6 w-2/5" /><Bone className="h-4 w-3/5" /><Bone className="h-4 w-4/5" /></div>
        </div>
      ))}
    </Bones>
  );
}

const Rows = ({ count }: { count: number }) => (
  <div className="divide-y divide-line">
    {times(count, (i) => (
      <div key={i} className="flex items-center gap-4 py-4">
        <Bone className="size-22 shrink-0 rounded-xl" />
        <div className="flex-1 space-y-2"><Bone className="h-5 w-3/5" /><Bone className="h-4 w-16" /><Bone className="h-4 w-2/5" /></div>
        <Bone className="h-11 w-20 rounded-xl" />
      </div>
    ))}
  </div>
);

export function MenuBones() {
  return (
    <Bones label="Loading the menu">
      <Bone className="h-9 w-48" /><Bone className="mt-2 h-5 w-64" /><Bone className="mt-4 h-11 w-52 rounded-xl" />
      <div className="mt-9 mb-3 flex gap-2 overflow-hidden">{times(4, (i) => <Bone key={i} className="h-11 w-24 shrink-0 rounded-xl" />)}</div>
      <Rows count={6} />
    </Bones>
  );
}

export function ChatBones() {
  return (
    <Bones label="Opening your chat" className="space-y-5">
      <Bone className="ml-auto h-11 w-3/5 rounded-2xl" />
      <div className="space-y-2"><Bone className="h-4 w-4/5" /><Bone className="h-4 w-3/5" /><Bone className="h-4 w-2/3" /></div>
    </Bones>
  );
}

export function CartBones() {
  return (
    <Bones label="Loading your cart" className="space-y-4">
      <Bone className="h-7 w-32" />
      <div className="flex items-center gap-3"><Bone className="size-11 shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Bone className="h-4 w-3/5" /><Bone className="h-4 w-1/4" /></div></div>
      <Bone className="h-11 rounded-xl" />
    </Bones>
  );
}

export function ListBones({ label }: { label: string }) {
  return <Bones label={label} className="space-y-3"><Bone className="h-6 w-24" />{times(5, (i) => <Bone key={i} className="h-18 rounded-2xl" />)}</Bones>;
}

export function PageBones({ label }: { label: string }) {
  return <Bones label={label} className="mx-auto max-w-2xl px-4 pt-20"><Bone className="mb-4 h-9 w-56" /><Rows count={5} /></Bones>;
}

/** The whole home screen before we know who is asking. */
export function HomeBones() {
  return (
    <Bones label="Loading Twiggy" className="flex h-dvh flex-col overflow-hidden">
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 pb-2 sm:px-6"><Bone className="size-9 rounded-xl" /><div className="space-y-1"><Bone className="h-4 w-20" /><Bone className="h-5 w-40" /></div></div>
      <div className="bg-brand px-4 py-5 sm:px-6 sm:pt-8 sm:pb-7 dark:bg-sunk">
        <div className="mx-auto w-full max-w-5xl opacity-60">
          <Bone className="h-[72px] w-4/5 max-w-lg sm:h-12 lg:h-15" /><Bone className="mt-4 h-14 rounded-full" />
          <div className="mt-3 flex gap-2 overflow-hidden"><IdeaBones /></div>
        </div>
      </div>
      <div className="flex-1 px-4 pt-6 sm:px-6"><div className="mx-auto w-full max-w-5xl">
        <Bone className="h-7 w-56" />
        <div className="flex gap-2 overflow-hidden py-3">{times(4, (i) => <Bone key={i} className="h-11 w-24 shrink-0 rounded-xl" />)}</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">{times(6, (i) => <Bone key={i} className="h-[120px] rounded-2xl sm:h-68" />)}</div>
      </div></div>
    </Bones>
  );
}
