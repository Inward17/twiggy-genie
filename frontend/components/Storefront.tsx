"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, type Cart, type Dish, type Menu, type Order, type Restaurant, rupees, STATUS } from "@/lib/api";
import { VegMark } from "./bits";
import { Sliders } from "./Chrome";
import { DishArt } from "./DishArt";
import { MenuBones, RestaurantBones } from "./Loading";

const SORTS = {
  rating: ["Top rated", (a: Restaurant, b: Restaurant) => b.rating - a.rating],
  eta: ["Fastest", (a: Restaurant, b: Restaurant) => a.fastest_eta_minutes - b.fastest_eta_minutes],
  price: ["Lowest price", (a: Restaurant, b: Restaurant) => a.price_band - b.price_band || b.rating - a.rating],
} as const;
const baseName = (d: { name: string }) => d.name.split(" (")[0];

const Rating = ({ value }: { value: number }) => <span className="shrink-0 rounded-lg bg-done px-1.5 text-sm font-semibold text-page tabular-nums"><span className="sr-only">Rated </span>{value.toFixed(1)}<span aria-hidden> ★</span></span>;

const TYPES = [["veg", "Veg"], ["jain", "Jain"], ["egg", "Egg"], ["nonveg", "Non-veg"]] as const;
const ALLOWED: Record<string, readonly string[]> = { nonveg: ["veg", "jain", "egg", "nonveg"], eggetarian: ["veg", "jain", "egg"], veg: ["jain"], jain: [] };

/** Veg, Jain, Egg and Non-veg buttons, only those the profile allows. A veg or Jain profile shows as a fixed choice that links to the profile. */
function TypeChips({ diet, value, onChange }: { diet: string; value: string; onChange: (v: string) => void }) {
  return (
    <>
      {(diet === "veg" || diet === "jain") && <Link href="/settings" className="chip border-accent bg-accent-soft"><VegMark type={diet} size={20} />{diet === "jain" ? "Jain only" : "Veg only"}<span className="sr-only">, change in your profile</span></Link>}
      {TYPES.filter(([t]) => ALLOWED[diet]?.includes(t)).map(([t, label]) => (
        <button key={t} type="button" className="chip" aria-pressed={value === t} onClick={() => onChange(value === t ? "" : t)}><VegMark type={t} size={20} />{label}</button>
      ))}
    </>
  );
}

type Filters = { sort: keyof typeof SORTS; cuisine: string; type: string; price: number; rated: boolean; fast: boolean };
const NONE: Filters = { sort: "rating", cuisine: "", type: "", price: 0, rated: false, fast: false };

/** Restaurants near the user, with filters. Dishes that break their diet or allergies never reach this list. */
export function Restaurants({ shown, diet }: { shown: boolean; diet: string }) {
  const [all, setAll] = useState<Restaurant[] | null>(null);
  const [error, setError] = useState("");
  const [f, setF] = useState(NONE);
  const sheet = useRef<HTMLDialogElement>(null);
  const set = (v: Partial<Filters>) => setF((old) => ({ ...old, ...v }));

  useEffect(() => {
    if (!shown) return; // reloaded on every return, because an allergy mentioned in chat changes what is safe
    let gone = false;
    api<{ restaurants: Restaurant[] }>(`/restaurants?limit=20&include_closed=true${f.type && `&veg_type=${f.type}`}${f.price ? `&max_price=${f.price}` : ""}`)
      .then((r) => { if (!gone) { setAll(r.restaurants); setError(""); } }).catch((e) => { if (!gone) setError((e as Error).message); });
    return () => { gone = true; };
  }, [shown, f.type, f.price]);

  // The cuisines stay the same while other filters change, so buttons do not jump around under a finger.
  const [cuisines, setCuisines] = useState<string[]>([]);
  if (all && all.some((r) => !cuisines.includes(r.cuisine))) setCuisines([...new Set([...cuisines, ...all.map((r) => r.cuisine)])].sort());

  const list = (all ?? []).filter((r) => (!f.cuisine || r.cuisine === f.cuisine) && (!f.rated || r.rating >= 4) && (!f.fast || r.fastest_eta_minutes <= 35))
    .sort((a, b) => Number(b.is_open) - Number(a.is_open) || SORTS[f.sort][1](a, b));
  const on = [f.sort !== "rating", f.cuisine, f.type, f.price, f.rated, f.fast].filter(Boolean).length;
  const choice = <K extends keyof Filters>(key: K, options: readonly (readonly [Filters[K], string])[]) => options.map(([v, label]) => (
    <button key={label} type="button" className="chip" aria-pressed={f[key] === v} onClick={() => set({ [key]: v } as Partial<Filters>)}>{label}</button>
  ));
  return (
    <section aria-labelledby="near">
      <h2 id="near" className="text-2xl font-semibold">{f.cuisine ? `${f.cuisine} near you` : "Restaurants near you"}</h2>
      <div className="swipe sticky -top-px z-10 bg-page py-3 lg:flex-wrap" role="group" aria-label="Filters">
        <button type="button" className="chip" aria-haspopup="dialog" onClick={() => sheet.current?.showModal()}>
          <Sliders />Filters{on > 0 && <span className="rounded-full bg-brand px-2 text-sm text-on-brand">{on}<span className="sr-only"> in use</span></span>}
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M1.5 3.5h9L6 9Z" fill="currentColor" /></svg>
        </button>
        <TypeChips diet={diet} value={f.type} onChange={(type) => set({ type })} />
        <button type="button" className="chip" aria-pressed={f.fast} onClick={() => set({ fast: !f.fast })}>Under 35 min</button>
        <button type="button" className="chip" aria-pressed={f.rated} onClick={() => set({ rated: !f.rated })}>Highly rated 4.0+</button>
      </div>
      {error && <p role="alert" className="note">{error}</p>}
      {!all && !error && <RestaurantBones />}
      {all && list.length === 0 && <div className="space-y-3 py-4"><p className="text-muted">{on ? "No restaurant matches these filters." : "No restaurant here has dishes that fit your profile right now."}</p>{on > 0 && <button className="btn-quiet" onClick={() => setF(NONE)}>Clear filters</button>}</div>}
      <ul className="mt-1 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
        {list.map((r) => {
          const lead = r.matching_dishes[0];
          const dishes = [...new Set(r.matching_dishes.map(baseName))].slice(0, 3);
          return (
            <li key={r.restaurant_id}>
              <Link href={`/?r=${r.restaurant_id}`} className={`panel flex h-full overflow-hidden sm:block transition-colors hover:border-accent active:bg-sunk ${r.is_open ? "" : "opacity-60"}`}>
                <span className="flex w-28 shrink-0 items-center justify-center bg-accent-soft sm:h-32 sm:w-auto">{dishes.map((d, i) => <span key={d} className={i ? "-ml-4 hidden sm:block" : "relative z-1"}><DishArt name={d} size={i ? 68 : 96} /></span>)}</span>
                <span className="block min-w-0 flex-1 space-y-0.5 p-3 sm:p-4">
                  <span className="flex items-center justify-between gap-2"><span className="truncate font-display text-lg font-semibold">{r.name}</span><Rating value={r.rating} /></span>
                  <span className="block text-sm">{r.cuisine}, <span aria-label={`price level ${r.price_band}`}>{"₹".repeat(r.price_band)}</span>, {r.is_open ? `${r.fastest_eta_minutes} min` : "closed now"}</span>
                  {lead && <span className="flex justify-between gap-2 text-sm"><span className="truncate">{lead.name}</span><span className="font-semibold tabular-nums">{rupees(lead.price)}</span></span>}
                  {dishes.length > 1 && <span className="block truncate text-sm text-muted">Also {dishes.slice(1).join(", ")}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <dialog ref={sheet} aria-labelledby="filters-title" onClick={(e) => { if (e.target === sheet.current) sheet.current.close(); }}
        className="sheet mx-auto mt-auto mb-0 max-h-[85dvh] w-full max-w-lg rounded-t-3xl border border-line bg-card text-ink backdrop:bg-black/50 sm:mb-auto sm:rounded-3xl">
        <div className="space-y-5 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <h3 id="filters-title" className="text-2xl font-semibold">Filters</h3>
          <fieldset><legend className="label">Sort by</legend><div className="flex flex-wrap gap-2">{choice("sort", Object.entries(SORTS).map(([k, [label]]) => [k as Filters["sort"], label] as const))}</div></fieldset>
          <fieldset><legend className="label">Cuisine</legend><div className="flex flex-wrap gap-2">{choice("cuisine", [["", "All"], ...cuisines.map((c) => [c, c] as const)])}</div></fieldset>
          <fieldset><legend className="label">Has dishes under</legend><div className="flex flex-wrap gap-2">{choice("price", [[0, "Any price"], [150, "₹150"], [250, "₹250"], [350, "₹350"]])}</div></fieldset>
          <div className="flex gap-2">
            <button type="button" className="btn-quiet flex-1" onClick={() => setF(NONE)}>Clear all</button>
            <button type="button" className="btn-main flex-1" onClick={() => sheet.current?.close()}>Show {list.length} {list.length === 1 ? "place" : "places"}</button>
          </div>
        </div>
      </dialog>
    </section>
  );
}

const DISH_SORTS = {
  menu: ["Sort", () => 0],
  low: ["Price: low to high", (a: Dish, b: Dish) => a.price - b.price],
  high: ["Price: high to low", (a: Dish, b: Dish) => b.price - a.price],
  rating: ["Rating: high to low", (a: Dish, b: Dish) => b.rating - a.rating],
} as const;

export function MenuView({ id, diet, cart, onCart, onAsk }: { id: string; diet: string; cart: Cart | null; onCart: (c: Cart) => void; onAsk: (message: string) => void }) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [type, setType] = useState("");
  const [sort, setSort] = useState<keyof typeof DISH_SORTS>("menu");
  const [popular, setPopular] = useState(false);
  const [rated, setRated] = useState(false);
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
  if (!menu) return <div>{back}{error ? <p role="alert" className="note">{error}</p> : <MenuBones />}</div>;
  const r = menu.restaurant;
  const orders = (d: Dish) => menu.times_ordered[d.dish_id] ?? 0;
  const safe = menu.dishes.filter((d) => d.allowed && (!type || (type === "jain" ? d.jain_friendly : d.veg_type === type)) && (!rated || d.rating >= 4) && (!popular || orders(d) > 0))
    .sort((a, b) => DISH_SORTS[sort][1](a, b) || (popular ? orders(b) - orders(a) : 0));
  const filtered = Boolean(type || rated || popular), unsafe = menu.dishes.filter((d) => !d.allowed);
  return (
    <div className="space-y-6">
      <div>
        {back}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 text-3xl sm:text-4xl font-semibold tracking-tight">{r.name}<Rating value={r.rating} /></h1>
            <p className="mt-1 text-muted">{r.cuisine}, {r.travel_minutes} min away plus cooking time</p>
          </div>
          <button className="btn-quiet" onClick={() => onAsk(`What do you recommend from ${r.name}?`)}>Ask Genie what’s good here</button>
        </div>
      </div>
      {menu.cannot_order_reason && <p className="note">{menu.cannot_order_reason.split(": ").at(-1)}</p>}
      {error && <p role="alert" className="note">{error}</p>}
      <div className="swipe sticky -top-[9px] z-10 bg-page py-3 sm:-top-[17px] lg:flex-wrap" role="group" aria-label="Sort and filter dishes">
        <select aria-label="Sort dishes" className={`chip field-sizing-content cursor-pointer ${sort === "menu" ? "" : "border-accent bg-accent-soft"}`} value={sort} onChange={(e) => setSort(e.target.value as keyof typeof DISH_SORTS)}>
          {Object.entries(DISH_SORTS).map(([k, [label]]) => <option key={k} value={k} className="bg-card text-ink">{label}</option>)}
        </select>
        <TypeChips diet={diet} value={type} onChange={setType} />
        <button type="button" className="chip" aria-pressed={popular} onClick={() => setPopular(!popular)}>Most ordered</button>
        <button type="button" className="chip" aria-pressed={rated} onClick={() => setRated(!rated)}>Highly rated 4.0+</button>
      </div>
      <ul className="divide-y divide-line">
        {safe.map((d) => (
          <li key={d.dish_id} className="flex items-center gap-4 py-4">
            <DishArt name={d.name} size={72} />
            <div className="min-w-0 flex-1">
              <h2 className="flex items-baseline gap-2 text-lg font-semibold"><VegMark type={d.veg_type} />{d.name}</h2>
              <p className="font-semibold tabular-nums">{rupees(d.price)}</p>
              <p className="text-sm text-muted">{d.rating.toFixed(1)} ★, {["not spicy", "mild", "mild", "spicy", "hot", "very hot"][d.spice_level]}{d.allergens.length > 0 && `, contains ${d.allergens.join(", ").replaceAll("_", " ")}`}</p>
              {orders(d) > 0 && <p className="text-sm font-semibold text-accent">Ordered {orders(d) === 1 ? "once" : `${orders(d)} times`} on Twiggy</p>}
            </div>
            {mine(d) > 0 ? (
              <div className="flex items-center rounded-xl border border-accent bg-accent-soft font-semibold">
                <button className="size-11" disabled={saving} onClick={() => change(d, mine(d) - 1)} aria-label={`One less ${d.name}`}>−</button>
                <span className="min-w-6 text-center tabular-nums" aria-live="polite">{mine(d)}</span>
                <button className="size-11" disabled={saving} onClick={() => change(d, mine(d) + 1)} aria-label={`One more ${d.name}`}>+</button>
              </div>
            ) : <button className="btn-main" disabled={saving || !menu.can_order} onClick={() => change(d, 1)} aria-label={`Add ${d.name}`}>Add</button>}
          </li>
        ))}
      </ul>
      {safe.length === 0 && <div className="space-y-3"><p className="text-muted">{popular && Object.keys(menu.times_ordered).length === 0 ? "Nobody has ordered from this menu yet." : filtered ? "No dish here matches these filters." : "Nothing on this menu fits your profile."}</p>{filtered && <button className="btn-quiet" onClick={() => { setType(""); setRated(false); setPopular(false); }}>Clear filters</button>}</div>}
      {unsafe.length > 0 && (
        <details className="rounded-2xl bg-sunk px-4 py-3">
          <summary className="cursor-pointer font-semibold">{unsafe.length} {unsafe.length === 1 ? "dish does" : "dishes do"} not fit your profile</summary>
          <ul className="mt-2 space-y-1 text-sm">{unsafe.map((d) => <li key={d.dish_id}>{d.name} <span className="text-muted">({d.blocked_reasons.join(", ")})</span></li>)}</ul>
        </details>
      )}
      <dialog ref={dialog} aria-labelledby="swap-title" className="panel m-auto w-[calc(100%-2rem)] max-w-md p-6 text-ink backdrop:bg-black/50">
        <h3 id="swap-title" className="text-xl font-semibold">Start a new cart?</h3>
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
        <p role="status" className="text-lg font-semibold">{STATUS[order.status]}</p>
        <p className="truncate text-sm text-muted">{order.restaurant_name}, {rupees(order.total)}</p>
      </div>
      {order.can_cancel && <button className="btn-quiet" onClick={onCancel}>Cancel order</button>}
      <div aria-hidden className="flex w-full gap-1">{order.timeline.map((s) => <span key={s.status} className={`h-1.5 flex-1 rounded-full ${s.reached ? "bg-done" : "bg-line"}`} />)}</div>
    </section>
  );
}
