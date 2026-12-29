"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { DietFields, VegMark } from "@/components/bits";
import { TopBar } from "@/components/Chrome";
import { PageBones } from "@/components/Loading";
import { DishArt } from "@/components/DishArt";
import { api, ApiError, rupees } from "@/lib/api";

type Dish = { dish_id: string; name: string; price: number; veg_type: string; spice_level: number; allergens: string[]; allowed: boolean; quantity: number };
type View = { name: string; restaurant: string | null; dishes: Dish[]; my_total: number };

export default function GroupPage() {
  const { link } = useParams<{ link: string }>();
  const key = `twiggy-guest-${link}`;
  const [token, setToken] = useState<string | null | undefined>();
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState("");
  const [closed, setClosed] = useState(false);
  const [form, setForm] = useState({ name: "", diet: "veg", allergens: [] as string[] });

  const problem = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 404) setClosed(true);
    else if (e instanceof ApiError && e.status === 401) setToken(null);
    else setError((e as Error).message);
  }, []);

  useEffect(() => { setToken(sessionStorage.getItem(key)); }, [key]);
  useEffect(() => {
    if (!token) return;
    const load = () => api<View>(`/group/${link}`, "GET", undefined, { "X-Guest-Token": token }).then(setView).catch(problem);
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [token, link, problem]);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const { guest_token } = await api<{ guest_token: string }>(`/group/${link}/join`, "POST", form);
      sessionStorage.setItem(key, guest_token);
      setToken(guest_token);
    } catch (err) { problem(err); }
  }
  async function set(dish_id: string, quantity: number) {
    setError("");
    try {
      setView(await api<View>(`/group/${link}/items`, "PUT", { dish_id, quantity }, { "X-Guest-Token": token! }));
    } catch (err) { problem(err); }
  }

  if (closed) return <p className="p-8 text-center">This group order has ended. Ask your friend for a new link.</p>;
  if (token === undefined) return <PageBones label="Opening the group order" />;
  if (!token) return (
    <>
    <TopBar />
    <main className="mx-auto max-w-lg px-4 pt-6 pb-12">
      <h1 className="text-3xl font-semibold tracking-tight">Join the group order</h1>
      <p className="mt-2 text-muted">Pick your dishes. Your friend pays and places the order.</p>
      <form onSubmit={join} className="panel mt-6 space-y-4 p-5">
        <div><label className="label" htmlFor="name">Your name</label><input id="name" className="field" required maxLength={24} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <DietFields diet={form.diet} allergens={form.allergens} onChange={(v) => setForm({ ...form, ...v })} />
        {error && <p role="alert" className="text-sm font-medium text-chilli">{error}</p>}
        <button className="btn-main w-full">Join</button>
      </form>
    </main>
    </>
  );
  if (!view) return error ? <p role="alert" className="p-8 text-center">{error}</p> : <PageBones label="Loading the menu" />;
  const [ok, hidden] = [view.dishes.filter((d) => d.allowed), view.dishes.filter((d) => !d.allowed).length];
  return (
    <>
    <TopBar />
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-12">
      <h1 className="text-3xl font-semibold tracking-tight">{view.restaurant ?? "Waiting for a restaurant"}</h1>
      <p className="mt-1 text-muted">{view.restaurant ? `Hi ${view.name}. Your dishes come to ${rupees(view.my_total)}.` : `Hi ${view.name}. Your friend needs to add a dish first. This page updates by itself.`}</p>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-chilli">{error}</p>}
      <ul className="mt-5 divide-y divide-line">
        {ok.map((d) => (
          <li key={d.dish_id} className="flex items-center gap-3 py-3">
            <DishArt name={d.name} size={64} square />
            <VegMark type={d.veg_type} />
            <div className="min-w-0 flex-1">
              <p>{d.name}</p>
              <p className="text-xs text-muted">{rupees(d.price)}, spice {d.spice_level} of 5{d.allergens.length > 0 && `, contains ${d.allergens.join(", ").replaceAll("_", " ")}`}</p>
            </div>
            {d.quantity === 0 ? <button className="btn-quiet" onClick={() => set(d.dish_id, 1)} aria-label={`Add ${d.name}`}>Add</button> : (
              <div className="flex items-center rounded-xl border border-accent">
                <button className="size-10" onClick={() => set(d.dish_id, d.quantity - 1)} aria-label={`One less ${d.name}`}>−</button>
                <span className="min-w-5 text-center tabular-nums">{d.quantity}</span>
                <button className="size-10" disabled={d.quantity >= 5} onClick={() => set(d.dish_id, d.quantity + 1)} aria-label={`One more ${d.name}`}>+</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {hidden > 0 && <p className="mt-4 text-sm text-muted">{hidden} dishes are hidden because they do not suit everyone’s diet or allergies.</p>}
    </main>
    </>
  );
}
