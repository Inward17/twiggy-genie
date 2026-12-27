"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Lines } from "@/components/bits";
import { Tabs, TopBar } from "@/components/Chrome";
import { api, ApiError, type Order, rupees, type SavedChat, STATUS } from "@/lib/api";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function History() {
  const [data, setData] = useState<{ chats: SavedChat[]; orders: Order[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api<SavedChat[]>("/chats"), api<Order[]>("/orders")])
      .then(([chats, orders]) => setData({ chats, orders }))
      .catch((e) => { if (e instanceof ApiError && e.status === 401) location.href = "/"; else setError("Your history could not be loaded. Please refresh in a moment."); });
  }, []);

  if (error) return <p role="alert" className="p-8 text-center">{error}</p>;
  if (!data) return <p className="p-8 text-center text-muted">Loading…</p>;
  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar />
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-10 px-4 pt-4 pb-12">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold tracking-tight">History</h1>
          <Link href="/" className="py-2 text-sm font-semibold text-accent underline underline-offset-4">Back to home</Link>
        </div>
        <section aria-labelledby="orders" className="space-y-3">
          <h2 id="orders" className="text-lg font-semibold">Orders</h2>
          {data.orders.length === 0 && <p className="text-muted">No orders yet. The ones you place will be listed here.</p>}
          {data.orders.map((o) => (
            <details key={o.order_id} className="panel px-4 py-3">
              <summary className="cursor-pointer">
                <span className="inline-flex w-[calc(100%-1.5rem)] items-baseline justify-between gap-3 align-top">
                  <span className="min-w-0"><span className="block font-semibold">{o.restaurant_name}</span><span className="text-sm text-muted"><time dateTime={o.placed_at}>{when(o.placed_at)}</time>, {STATUS[o.status].toLowerCase()}</span></span>
                  <span className="font-semibold tabular-nums">{rupees(o.total)}</span>
                </span>
              </summary>
              <div className="mt-3 space-y-3 border-t border-line pt-3"><Lines items={o.items} /><p className="text-sm text-muted">To {o.deliver_to}</p></div>
            </details>
          ))}
        </section>
        <section aria-labelledby="chats" className="space-y-3">
          <h2 id="chats" className="text-lg font-semibold">Chats</h2>
          {data.chats.length === 0 ? <p className="text-muted">No chats yet.</p> : (
            <ul className="panel divide-y divide-line overflow-hidden">
              {data.chats.map((c) => (
                <li key={c.conversation_id}>
                  <Link href={`/?id=${c.conversation_id}`} className="flex min-h-11 items-baseline justify-between gap-4 px-4 py-3 hover:bg-sunk">
                    <span className="truncate">{c.title}</span><time dateTime={c.updated_at} className="shrink-0 text-sm text-muted">{when(c.updated_at)}</time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <Tabs active="history" />
    </div>
  );
}
