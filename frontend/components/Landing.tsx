"use client";

import Link from "next/link";
import { useState } from "react";
import { Brand, Send, ThemeToggle } from "./Chrome";
import { DishArt } from "./DishArt";

// Real dishes, with the allergens the dataset gives them.
const DISHES: [name: string, has: string[]][] = [
  ["Masala Dosa", []], ["Vada Pav", ["Peanuts", "Gluten"]], ["Prawn Curry", ["Shellfish", "Meat and fish"]], ["Gulab Jamun", ["Dairy", "Gluten"]],
  ["Idli Sambar", []], ["Lemon Rice", ["Peanuts"]], ["Mutton Biryani", ["Meat and fish"]], ["Dal Makhani", ["Dairy"]],
];
const RULES = ["Peanuts", "Gluten", "Dairy", "Shellfish", "Meat and fish"];

const SAYINGS: [said: string, lang: string, then: string][] = [
  ["Something spicy under ₹300, no dairy", "en", "Genie offers two or three that fit. Nothing goes in your cart until you choose."],
  ["Ek masala dosa mangwa do, moongfali mat dalna", "hi-Latn", "It finds a dosa without peanuts and answers in Hinglish."],
  ["मसाला डोसा मंगा दो", "hi", "Hindi works too, typed or spoken."],
  ["Make it two", "en", "The cart changes and you see the new total before ordering."],
];

const LINK = "inline-flex min-h-11 items-center font-semibold underline underline-offset-4";

/** One big plate seen from above. Tapping something you avoid takes those dishes off it. */
function Thali() {
  const [avoid, setAvoid] = useState(["Peanuts"]);
  const left = DISHES.filter(([, has]) => !has.some((h) => avoid.includes(h))).length;
  return (
    <section aria-labelledby="avoid" className="px-4 pt-12 pb-16 sm:pt-16 lg:pb-24">
      <h2 id="avoid" className="text-center text-2xl font-semibold sm:text-3xl">What should we leave out?</h2>
      <div className="mx-auto mt-4 flex max-w-xl flex-wrap justify-center gap-2">
        {RULES.map((r) => (
          <button key={r} type="button" aria-pressed={avoid.includes(r)} onClick={() => setAvoid((a) => (a.includes(r) ? a.filter((x) => x !== r) : [...a, r]))}
            className="chip border-transparent text-ink aria-pressed:border-transparent aria-pressed:bg-bubble aria-pressed:text-on-bubble dark:aria-pressed:bg-brand dark:aria-pressed:text-on-brand">{r}</button>
        ))}
      </div>
      <div className="thali mx-auto mt-6 aspect-square w-[min(100%,max(17rem,100svh-18rem))] max-w-3xl rounded-full bg-bubble text-on-bubble">
        <p role="status" className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
          <span className="font-display text-[13cqw] leading-none font-semibold text-brand tabular-nums">{left}</span>
          <span className="text-[clamp(0.875rem,3.4cqw,1.125rem)]">{left === DISHES.length ? "all fine for you" : `of ${DISHES.length} left for you`}</span>
        </p>
        <ul>
          {DISHES.map(([name, has], i) => {
            const why = has.filter((h) => avoid.includes(h));
            return (
              <li key={name} style={{ "--a": `${(i * 360) / DISHES.length}deg` } as React.CSSProperties}>
                <span className={`block size-[16cqw] transition-[scale,opacity,filter] duration-300 origin-bottom *:size-full ${why.length ? "scale-60 opacity-40 grayscale" : ""}`}><DishArt name={name} /></span>
                <span className={`mt-1 text-[clamp(0.75rem,2.8cqw,1rem)] leading-tight font-medium ${why.length ? "line-through opacity-75" : ""}`}>{name}</span>
                {why.length > 0 && <span className="sr-only">, left out: {why.join(", ").toLowerCase()}</span>}
              </li>
            );
          })}
        </ul>
      </div>
      <p className="mx-auto mt-6 max-w-xl text-center text-lg text-balance">Set it once in your profile. Twiggy then refuses those dishes everywhere: on the menu, in chat and in group orders.</p>
    </section>
  );
}

/** What a visitor who is not signed in sees at "/". `onAsk` keeps their message for after they sign up. */
export function Landing({ onAsk }: { onAsk: (text: string) => void }) {
  return (
    <>
      <main>
      <div className="overflow-hidden bg-brand text-on-brand dark:bg-sunk dark:text-ink">
        <header className="safe-top mx-auto flex max-w-6xl items-center justify-between px-4 pb-2 sm:px-6">
          <Brand />
          <div className="flex items-center gap-3"><Link href="/?start=login" className={LINK}>Log in</Link><ThemeToggle /></div>
        </header>
        <section className="px-4 pt-10 sm:pt-14">
          <h1 className="mx-auto max-w-5xl text-center text-[clamp(3rem,8.5vw,6rem)] leading-none font-semibold tracking-tight text-balance">Tell Genie what you feel like eating</h1>
          <form className="mx-auto mt-8 flex max-w-xl items-center gap-2 rounded-2xl bg-card p-2 text-ink focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-current"
            onSubmit={(e) => { e.preventDefault(); onAsk(String(new FormData(e.currentTarget).get("ask")).trim()); }}>
            <label htmlFor="ask" className="sr-only">What would you like to eat?</label>
            <input id="ask" name="ask" maxLength={600} autoComplete="off" placeholder="Masala dosa under ₹300" className="h-12 min-w-0 flex-1 bg-transparent px-3 text-lg outline-none placeholder:text-muted" />
            <button className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-bubble px-4 font-semibold text-on-bubble transition-opacity hover:opacity-90 dark:bg-brand dark:text-on-brand"><span>Ask<span className="max-sm:sr-only"> Genie</span></span><Send /></button>
          </form>
          <p className="mt-3 text-center">You&apos;ll make a free account first. Your message will be waiting.</p>
        </section>
        <Thali />
      </div>

        <section className="mx-auto max-w-4xl px-4 py-20 sm:px-6 lg:py-32">
          <h2 className="text-4xl font-semibold tracking-tight text-balance sm:text-6xl">Nothing is ordered until you say yes</h2>
          <div className="mt-12 space-y-8 text-2xl sm:text-3xl">
            <p className="ml-auto max-w-2xl text-right text-balance font-display font-medium text-accent">Add a masala dosa under ₹300. I can&apos;t have peanuts.</p>
            <div className="max-w-md">
              <p className="text-lg">Added one with no peanuts. Shall I place the order?</p>
              <div className="mt-3 rounded-2xl border border-line bg-card p-5 text-base">
                <div className="flex items-center gap-4"><DishArt name="Masala Dosa" size={88} square /><div className="min-w-0 flex-1"><p className="text-lg font-semibold">Masala Dosa (Large)</p><p className="text-muted">Sweet Corner 85, about 19 min</p></div></div>
                <p className="mt-4 flex justify-between border-t border-dashed border-line pt-4 text-xl font-semibold"><span>Total</span><span className="tabular-nums">₹272</span></p>
              </div>
            </div>
            <p className="text-right font-display text-5xl font-semibold text-accent sm:text-7xl">Yes</p>
            <p className="font-display font-medium text-done">Order placed.</p>
          </div>
        </section>

        <section className="border-y border-line bg-sunk">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
            <h2 className="text-lg font-semibold">Say it the way you would say it</h2>
            <dl className="mt-4 divide-y divide-line">
              {SAYINGS.map(([said, lang, then]) => (
                <div key={said} className="py-7">
                  <dt lang={lang} className="font-display text-3xl leading-tight font-medium text-balance text-accent sm:text-5xl">{said}</dt>
                  <dd className="mt-2 text-lg text-muted">{then}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-14 px-4 py-20 sm:px-6 lg:grid-cols-[1.4fr_1fr] lg:gap-20 lg:py-28">
          <div>
            <h2 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Ordering with friends? Send one link.</h2>
            <p className="mt-4 max-w-lg text-lg text-muted">They add their own dishes without an account, each checked against their diet and yours. Only you can place the order.</p>
          </div>
          <div className="lg:pt-3">
            <h2 className="text-2xl font-semibold tracking-tight">Already use Claude or Cursor?</h2>
            <p className="mt-2 text-lg text-muted">Order from there. Twiggy is an MCP server, so your assistant gets the same menus and the same rules.</p>
            <a className={`${LINK} mt-1 text-accent`} href="https://github.com/Inward17/twiggy-genie#connect-an-mcp-client">How to connect it</a>
          </div>
        </section>
      </main>

      <footer className="bg-bubble text-on-bubble">
        <div className="mx-auto max-w-6xl px-4 pt-20 pb-[calc(2.5rem+env(safe-area-inset-bottom))] sm:px-6">
          <h2 className="text-[clamp(4rem,14vw,6rem)] leading-none font-semibold tracking-tight">Hungry?</h2>
          <Link href="/?start=signup" className="btn-main mt-6 min-h-12 text-lg">Create an account</Link>
          <p className="mt-16 max-w-xl text-sm opacity-85">Twiggy is a demo with 120 sample restaurants in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. No real food is delivered and no money is taken. <Link href="/credits" className="font-semibold underline underline-offset-4">Photo credits</Link></p>
        </div>
      </footer>
    </>
  );
}
