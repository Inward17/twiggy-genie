"use client";

import Link from "next/link";
import { useState } from "react";
import { rupees } from "@/lib/api";
import { Brand, ThemeToggle } from "./Chrome";
import { DishArt } from "./DishArt";

// Real rows from the dataset: Sweet Corner 85, Bengaluru.
const MENU: [name: string, price: number, avoid: string[]][] = [
  ["Masala Dosa", 272, []], ["Lemon Rice", 272, ["Peanuts"]], ["Rava Upma", 272, ["Gluten", "Tree nuts"]],
  ["Medu Vada", 272, []], ["Chettinad Chicken", 341, ["Meat"]], ["Idli Sambar", 272, []],
];
const RULES = ["Peanuts", "Tree nuts", "Gluten", "Meat"];

const SAYINGS: [said: string, lang: string, then: string][] = [
  ["Something spicy under ₹300, no dairy", "en", "Offers two or three dishes that fit. Nothing goes in your cart until you choose."],
  ["Ek masala dosa mangwa do, moongfali mat dalna", "hi-Latn", "Finds a dosa without peanuts and answers in Hinglish."],
  ["मसाला डोसा मंगा दो", "hi", "Understands Hindi too, typed or spoken."],
  ["Make it two", "en", "Changes the cart and shows you the new total before ordering."],
];

const Start = ({ className }: { className: string }) => <Link href="/?start=signup" className={className}>Create an account</Link>;

function Menu() {
  const [avoid, setAvoid] = useState(["Peanuts"]);
  return (
    <div className="panel p-4 sm:p-6">
      <p id="avoid" className="font-semibold">I avoid</p>
      <div role="group" aria-labelledby="avoid" className="mt-2 flex flex-wrap gap-2">
        {RULES.map((r) => (
          <button key={r} type="button" className="chip" aria-pressed={avoid.includes(r)} onClick={() => setAvoid((a) => (a.includes(r) ? a.filter((x) => x !== r) : [...a, r]))}>{r}</button>
        ))}
      </div>
      <ul className="mt-4 divide-y divide-line">
        {MENU.map(([name, price, has]) => {
          const hit = has.filter((h) => avoid.includes(h));
          return (
            <li key={name} className="flex items-center gap-3 py-2.5">
              <span className={`transition-opacity ${hit.length ? "opacity-35 grayscale" : ""}`}><DishArt name={name} size={44} /></span>
              <span className="min-w-0 flex-1">
                <span className={`block font-medium ${hit.length ? "text-muted line-through" : ""}`}>{name}</span>
                {hit.length > 0 && <span className="block text-sm text-chilli">{hit[0] === "Meat" ? "Not vegetarian" : `Contains ${hit.join(" and ").toLowerCase()}`}</span>}
              </span>
              <span className={`tabular-nums ${hit.length ? "text-muted" : "font-semibold"}`}>{rupees(price)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** What a visitor who is not signed in sees at "/". */
export function Landing() {
  const link = "inline-flex min-h-11 items-center font-semibold underline underline-offset-4";
  return (
    <>
      <div className="bg-brand text-on-brand dark:bg-sunk dark:text-ink">
        <header className="safe-top mx-auto flex max-w-6xl items-center justify-between px-4 pb-2 sm:px-6">
          <Brand />
          <div className="flex items-center gap-3"><Link href="/?start=login" className={link}>Log in</Link><ThemeToggle /></div>
        </header>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-8 pb-14 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pt-14 lg:pb-20">
          <div>
            <h1 className="text-5xl font-semibold tracking-tight text-balance sm:text-6xl">Tell Genie what you feel like eating</h1>
            <p className="mt-4 max-w-md text-lg">It finds the dish, leaves out what you can&apos;t eat, and orders only after you say yes.</p>
            <Start className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-bubble px-6 text-lg font-semibold text-on-bubble transition-opacity hover:opacity-90 dark:bg-brand dark:text-on-brand" />
          </div>
          <figure className="rounded-3xl bg-page p-4 text-ink sm:p-5">
            <figcaption className="sr-only">An example conversation with Genie</figcaption>
            <div className="space-y-3">
              <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-bubble px-4 py-2.5 text-on-bubble">Add a masala dosa under ₹300. I can&apos;t have peanuts.</p>
              <p>Added one from Sweet Corner 85. No peanuts in it. Shall I place the order?</p>
              <div className="rounded-2xl border border-line bg-card p-4">
                <div className="flex items-center gap-3"><DishArt name="Masala Dosa" size={52} /><div className="min-w-0 flex-1"><p className="font-semibold">Masala Dosa (Large)</p><p className="text-sm text-muted">Sweet Corner 85, about 19 min</p></div></div>
                <p className="mt-3 flex justify-between border-t border-dashed border-line pt-3 text-lg font-semibold"><span>Total</span><span className="tabular-nums">₹272</span></p>
              </div>
              <p className="ml-auto w-fit rounded-2xl rounded-br-md bg-bubble px-4 py-2.5 text-on-bubble">yes</p>
              <p className="flex items-center gap-2 font-medium text-done"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 13l5 5 9-11" /></svg>Order placed</p>
            </div>
          </figure>
        </section>
      </div>

      <main>
        <section className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:items-center lg:gap-16 lg:py-24">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Menus that know what you can&apos;t eat</h2>
            <p className="mt-3 max-w-md text-lg text-muted">Set your diet and allergies once. Twiggy then refuses any dish that breaks them, whether you tap it, ask Genie for it, or a friend adds it to your group order.</p>
            <p className="mt-3 font-medium">Try it on this menu.</p>
          </div>
          <Menu />
        </section>

        <section className="border-y border-line bg-sunk">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Say it the way you would say it</h2>
            <dl className="mt-8 divide-y divide-line">
              {SAYINGS.map(([said, lang, then]) => (
                <div key={said} className="grid gap-1 py-5 lg:grid-cols-[1.2fr_1fr] lg:items-baseline lg:gap-16">
                  <dt lang={lang} className="font-display text-xl font-medium text-accent sm:text-2xl">{said}</dt>
                  <dd className="text-muted">{then}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:py-24">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">Ordering with friends?</h2>
            <p className="mt-3 max-w-md text-lg text-muted">Send them a link. They add their own dishes without an account, each checked against their diet and yours. Only you can place the order.</p>
          </div>
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">Already use Claude or Cursor?</h2>
            <p className="mt-3 max-w-md text-lg text-muted">Order from there. Twiggy is an MCP server, so your assistant gets the same menus and the same safety rules.</p>
            <a className={`${link} mt-2 text-accent`} href="https://github.com/Inward17/twiggy-genie#connect-an-mcp-client">How to connect it</a>
          </div>
        </section>
      </main>

      <footer className="bg-bubble text-on-bubble">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 pt-14 pb-[calc(2.5rem+env(safe-area-inset-bottom))] sm:px-6">
          <h2 className="text-4xl font-semibold tracking-tight">Hungry?</h2>
          <Start className="btn-main text-lg" />
          <p className="max-w-xl text-sm opacity-85">Twiggy is a demo with 120 sample restaurants in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. No real food is delivered and no money is taken.</p>
        </div>
      </footer>
    </>
  );
}
