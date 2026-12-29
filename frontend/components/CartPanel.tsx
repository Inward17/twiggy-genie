"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Cart, type Group, rupees } from "@/lib/api";
import { VegMark } from "./bits";
import { DishArt } from "./DishArt";
import { CartBones } from "./Loading";

export function CartPanel({ cart, onCart, busy, onPreview }: { cart: Cart | null; onCart: (c: Cart) => void; busy: boolean; onPreview: () => void }) {
  const [error, setError] = useState("");

  async function setQuantity(dish_id: string, quantity: number, guest?: number) {
    try {
      setError("");
      onCart(await api<Cart>("/cart/items", "PUT", { dish_id, quantity, guest }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!cart) return <CartBones />;
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-2xl font-semibold">Your cart</h2>
        {cart.eta_minutes && <span className="text-sm text-muted">about {cart.eta_minutes} min</span>}
      </div>
      {cart.items.length === 0 ? (
        <div className="rounded-2xl bg-sunk px-5 py-8 text-center"><div className="mb-3 flex justify-center opacity-60 grayscale"><DishArt name="thali" size={72} /></div><p className="text-muted">Nothing here yet. Add dishes from a menu, or ask Genie.</p></div>
      ) : (
        <>
          <p className="font-semibold">{cart.restaurant_name}</p>
          <ul className="space-y-3">
            {cart.items.map((i) => (
              <li key={`${i.dish_id}-${i.added_by_guest}`} className="flex items-center gap-3">
                <DishArt name={i.name} square />
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline gap-1.5 leading-snug"><VegMark type={i.veg_type} />{i.name}</p>
                  <p className="text-sm text-muted">{rupees(i.unit_price)} each{i.added_by_guest ? `, added by guest ${i.added_by_guest}` : ""}</p>
                </div>
                {i.added_by_guest ? (
                  <button className="min-h-8 rounded px-2 text-xs font-semibold text-chilli" disabled={busy} onClick={() => setQuantity(i.dish_id, 0, i.added_by_guest!)} aria-label={`Remove ${i.name}`}>Remove</button>
                ) : (
                  <div className="flex items-center rounded-xl border border-line">
                    <button className="size-11" disabled={busy} onClick={() => setQuantity(i.dish_id, i.quantity - 1)} aria-label={`One less ${i.name}`}>−</button>
                    <span className="min-w-5 text-center tabular-nums">{i.quantity}</span>
                    <button className="size-11" disabled={busy} onClick={() => setQuantity(i.dish_id, i.quantity + 1)} aria-label={`One more ${i.name}`}>+</button>
                  </div>
                )}
                <span className="w-14 text-right tabular-nums">{rupees(i.line_total)}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-between border-t border-dashed border-line pt-3 text-lg font-semibold"><span>Total</span><span className="tabular-nums">{rupees(cart.total)}</span></div>
          <p className="text-xs text-muted">No extra fees or taxes.</p>
        </>
      )}
      {cart.extra_rules.length > 0 && <p className="text-xs text-muted">Also following: {cart.extra_rules.join(", ").replaceAll("_", " ")}</p>}
      {cart.warnings.map((w) => <p key={w} className="note">{w}</p>)}
      {error && <p role="alert" className="text-sm font-medium text-chilli">{error}</p>}
      {cart.items.length > 0 && <button className="btn-main w-full" disabled={busy} onClick={onPreview}>Review order</button>}
      <GroupBox />
    </div>
  );
}

function GroupBox() {
  const [group, setGroup] = useState<Group | null>(null);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const refresh = useCallback(() => api<Group>("/group").then(setGroup).catch(() => {}), []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 8000);
    return () => clearInterval(t);
  }, [refresh]);

  async function start() {
    const { link } = await api<{ link: string }>("/group", "POST");
    setLink(`${location.origin}/group/${link}`);
    refresh();
  }
  async function stop() {
    await api("/group", "DELETE");
    setLink("");
    refresh();
  }
  async function copy() {
    await navigator.clipboard.writeText(link);
    setNote("Link copied");
    setTimeout(() => setNote(""), 2000);
  }

  return (
    <details className="border-t border-line pt-3" open={group?.active || undefined}>
      <summary className="cursor-pointer text-sm font-semibold">Order with friends</summary>
      <div className="mt-2 space-y-2 text-sm">
        {!group?.active ? (
          <>
            <p className="text-muted">Add your own dish first, then share a link. Friends add dishes from the same restaurant and you place the order.</p>
            <button className="btn-quiet w-full" onClick={start}>Create a link</button>
          </>
        ) : (
          <>
            {link ? <button className="btn-quiet w-full" onClick={copy}>{note || "Copy the link"}</button> : <button className="btn-quiet w-full" onClick={start}>Replace with a new link</button>}
            {group.members.length === 0 && <p className="text-muted">Nobody has joined yet.</p>}
            <ul className="space-y-1">
              {group.members.map((m, i) => <li key={i}><b className="font-semibold">{m.name}</b> <span className="text-muted">{m.items.join(", ") || "is choosing"}</span></li>)}
            </ul>
            <button className="min-h-9 text-sm font-semibold text-chilli" onClick={stop}>Close the group and remove guests’ dishes</button>
          </>
        )}
      </div>
    </details>
  );
}
