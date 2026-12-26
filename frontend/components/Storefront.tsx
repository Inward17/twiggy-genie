"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, type Cart, type Dish, type Menu, type Order, type Restaurant, rupees, STATUS } from "@/lib/api";
import { VegMark } from "./bits";
import { DishArt } from "./DishArt";

const CUISINES = [["South Indian", "Masala Dosa"], ["North Indian", "Kadai Paneer"], ["Biryani", "Biryani"], ["Chinese", "Noodles"], ["Street Food", "Pav Bhaji"], ["Healthy", "Quinoa Salad"], ["Seafood", "Fish Curry"], ["Desserts", "Gulab Jamun"]];
const SORTS = {
  rating: ["Top rated", (a: Restaurant, b: Restaurant) => b.rating - a.rating],
  eta: ["Fastest", (a: Restaurant, b: Restaurant) => a.fastest_eta_minutes - b.fastest_eta_minutes],
  price: ["Lowest price", (a: Restaurant, b: Restaurant) => a.price_band - b.price_band || b.rating - a.rating],
} as const;
const baseName = (d: { name: string }) => d.name.split(" (")[0];

const Rating = ({ value }: { value: number }) => <span className="shrink-0 rounded-lg bg-done px-1.5 text-sm font-bold text-page tabular-nums"><span className="sr-only">Rated </span>{value.toFixed(1)}<span aria-hidden> ★</span></span>;

/** Cuisines and restaurants near the user. Dishes that break their diet or allergies never reach this list. */
export function Restaurants({ shown }: { shown: boolean }) {
  const [all, setAll] = useState<Restaurant[] | null>(null);
  const [error, setError] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [sort, setSort] = useState<keyof typeof SORTS>("rating");

  useEffect(() => {
    if (!shown) return; // reloaded on every return, because an allergy mentioned in chat changes what is safe
    api<{ restaurants: Restaurant[] }>("/restaurants?limit=20&include_closed=true").then((r) => { setAll(r.restaurants); setError(""); }).catch((e) => setError((e as Error).message));
  }, [shown]);

  if (error) return <p role="alert" className="note">{error}</p>;
  if (!all) return <p className="animate-pulse text-muted">Finding restaurants near you…</p>;
  const list = all.filter((r) => !cuisine || r.cuisine === cuisine).sort((a, b) => Number(b.is_open) - Number(a.is_open) || SORTS[sort][1](a, b));
  return (
    <div className="space-y-8">
      <section aria-labelledby="cuisines">
        <h2 id="cuisines" className="mb-3 text-2xl font-bold">Pick a cuisine</h2>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:-mx-6 sm:px-6">
          {CUISINES.filter(([c]) => all.some((r) => r.cuisine === c)).map(([c, dish]) => (
            <button key={c} type="button" aria-pressed={cuisine === c} onClick={() => setCuisine(cuisine === c ? "" : c)}
              className={`flex w-24 shrink-0 flex-col items-center gap-1.5 rounded-2xl p-2 text-center text-sm font-semibold transition-colors ${cuisine === c ? "bg-accent-soft text-accent" : "hover:bg-sunk"}`}>
              <DishArt name={dish} size={68} />{c}
            </button>
          ))}
        </div>
      </section>
      <section aria-labelledby="near">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="near" className="text-2xl font-bold">{cuisine ? `${cuisine} near you` : "Restaurants near you"}</h2>
          <label className="flex items-center gap-2 text-sm text-muted">Sort by
            <select className="h-11 rounded-xl border border-line bg-card px-2 font-semibold text-ink" value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}>
              {Object.entries(SORTS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
        </div>
        {list.length === 0 && <p className="text-muted">No restaurant here has dishes that fit your profile right now.</p>}
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((r) => {
            const dishes = [...new Set(r.matching_dishes.map(baseName))].slice(0, 3);
            return (
              <li key={r.restaurant_id}>
                <Link href={`/?r=${r.restaurant_id}`} className={`panel block h-full overflow-hidden transition-colors hover:border-accent ${r.is_open ? "" : "opacity-60"}`}>
                  <span className="flex h-28 items-center justify-center bg-accent-soft">{dishes.map((d, i) => <span key={d} className={i ? "-ml-5" : ""}><DishArt name={d} size={84} /></span>)}</span>
                  <span className="block space-y-0.5 p-4">
                    <span className="flex items-center justify-between gap-2"><span className="truncate font-display text-lg font-bold">{r.name}</span><Rating value={r.rating} /></span>
                    <span className="block text-sm">{r.cuisine}, <span aria-label={`price level ${r.price_band}`}>{"₹".repeat(r.price_band)}</span>, {r.is_open ? `${r.fastest_eta_minutes} min` : "closed now"}</span>
                    <span className="block truncate text-sm text-muted">{dishes.join(", ")}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export function MenuView({ id, cart, onCart, onAsk }: { id: string; cart: Cart | null; onCart: (c: Cart) => void; onAsk: (message: string) => void }) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [swap, setSwap] = useState<Dish | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => { api<Menu>(`/restaurants/${encodeURIComponent(id)}/menu`).then(setMenu).catch((e) => setError((e as Error).message)); }, [id]);

  async function change(d: Dish, quantity: number, replace = false) {
    setSaving(true);
    setError("");
    try {
      const adding = quantity === 1 && !mine(d);
      onCart(await api<Cart>("/cart/items", adding ? "POST" : "PUT", adding ? { dish_id: d.dish_id, quantity, replace_cart: replace } : { dish_id: d.dish_id, quantity }));
      dialog.current?.close();
    } catch (e) {
      if (e instanceof ApiError && e.code === "DIFFERENT_RESTAURANT") { setSwap(d); dialog.current?.showModal(); }
      else { setError((e as Error).message); dialog.current?.close(); }
    } finally {
      setSaving(false);
    }
  }
  const mine = (d: Dish) => cart?.items.find((i) => i.dish_id === d.dish_id && !i.added_by_guest)?.quantity ?? 0;

  const back = <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4">All restaurants</Link>;
  if (!menu) return <div>{back}<p role={error ? "alert" : undefined} className={error ? "note" : "animate-pulse text-muted"}>{error || "Loading the menu…"}</p></div>;
  const r = menu.restaurant;
  const safe = menu.dishes.filter((d) => d.allowed), unsafe = menu.dishes.filter((d) => !d.allowed);
  return (
    <div className="space-y-6">
      <div>
        {back}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 text-4xl font-bold tracking-tight">{r.name}<Rating value={r.rating} /></h1>
            <p className="mt-1 text-muted">{r.cuisine}, {r.travel_minutes} min away plus cooking time</p>
          </div>
          <button className="btn-quiet" onClick={() => onAsk(`What do you recommend from ${r.name}?`)}>Ask Genie what’s good here</button>
        </div>
      </div>
      {menu.cannot_order_reason && <p className="note">{menu.cannot_order_reason.split(": ").at(-1)}</p>}
      {error && <p role="alert" className="note">{error}</p>}
      <ul className="divide-y divide-line">
        {safe.map((d) => (
          <li key={d.dish_id} className="flex items-center gap-4 py-4">
            <DishArt name={d.name} size={72} />
            <div className="min-w-0 flex-1">
              <h2 className="flex items-baseline gap-2 text-lg font-semibold"><VegMark type={d.veg_type} />{d.name}</h2>
              <p className="font-semibold tabular-nums">{rupees(d.price)}</p>
              <p className="text-sm text-muted">{d.rating.toFixed(1)} ★, {["not spicy", "mild", "mild", "spicy", "hot", "very hot"][d.spice_level]}{d.allergens.length > 0 && `, contains ${d.allergens.join(", ").replaceAll("_", " ")}`}</p>
            </div>
            {mine(d) > 0 ? (
              <div className="flex items-center rounded-xl border border-accent bg-accent-soft font-bold">
                <button className="size-11" disabled={saving} onClick={() => change(d, mine(d) - 1)} aria-label={`One less ${d.name}`}>−</button>
                <span className="min-w-6 text-center tabular-nums" aria-live="polite">{mine(d)}</span>
                <button className="size-11" disabled={saving} onClick={() => change(d, mine(d) + 1)} aria-label={`One more ${d.name}`}>+</button>
              </div>
            ) : <button className="btn-main" disabled={saving || !menu.can_order} onClick={() => change(d, 1)} aria-label={`Add ${d.name}`}>Add</button>}
          </li>
        ))}
      </ul>
      {safe.length === 0 && <p className="text-muted">Nothing on this menu fits your profile.</p>}
      {unsafe.length > 0 && (
        <details className="rounded-2xl bg-sunk px-4 py-3">
          <summary className="cursor-pointer font-semibold">{unsafe.length} {unsafe.length === 1 ? "dish does" : "dishes do"} not fit your profile</summary>
          <ul className="mt-2 space-y-1 text-sm">{unsafe.map((d) => <li key={d.dish_id}>{d.name} <span className="text-muted">({d.blocked_reasons.join(", ")})</span></li>)}</ul>
        </details>
      )}
      <dialog ref={dialog} aria-labelledby="swap-title" className="panel m-auto w-[calc(100%-2rem)] max-w-md p-6 text-ink backdrop:bg-black/50">
        <h3 id="swap-title" className="text-xl font-bold">Start a new cart?</h3>
        <p className="mt-2 text-muted">Your cart has dishes from {cart?.restaurant_name}. An order can only come from one restaurant, so adding {swap?.name} will remove them.</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button className="btn-quiet" onClick={() => dialog.current?.close()}>Keep my cart</button>
          <button className="btn-main" disabled={saving} onClick={() => change(swap!, 1, true)}>Start new cart</button>
        </div>
      </dialog>
    </div>
  );
}

export function OrderStrip({ order, onCancel }: { order: Order; onCancel: () => void }) {
  return (
    <section aria-label="Your current order" className="panel flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
      <div className="min-w-0 flex-1">
        <p role="status" className="text-lg font-bold">{STATUS[order.status]}</p>
        <p className="truncate text-sm text-muted">{order.restaurant_name}, {rupees(order.total)}</p>
      </div>
      {order.can_cancel && <button className="btn-quiet" onClick={onCancel}>Cancel order</button>}
      <div aria-hidden className="flex w-full gap-1">{order.timeline.map((s) => <span key={s.status} className={`h-1.5 flex-1 rounded-full ${s.reached ? "bg-done" : "bg-line"}`} />)}</div>
    </section>
  );
}
