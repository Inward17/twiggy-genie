"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type Cart, chat, type Me, type Order, type Preview, rupees, STATUS, type Suggestion, type ToolStep } from "@/lib/api";
import { canListen, listen, speak } from "@/lib/voice";
import { OrderCard, PreviewCard, Trace } from "./Cards";
import { CartPanel } from "./CartPanel";

type Msg = { id: number; role: "user" | "assistant"; text: string; tools?: ToolStep[]; preview?: Preview; again?: boolean; order?: Order; error?: string };

const LANGS = [["en-IN", "English"], ["hi-IN", "Hindi"]] as const;
const finished = (s: string) => s === "DELIVERED" || s === "CANCELLED";

export function Chat({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [ideas, setIdeas] = useState<Suggestion[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [showCart, setShowCart] = useState(false);
  const [voice, setVoice] = useState(false);
  const [lang, setLang] = useState("en-IN");
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const conversation = useRef<string | null>(null);
  const nextId = useRef(1);
  const stopListening = useRef<(() => void) | null>(null);
  const streams = useRef(new Map<string, EventSource>());
  const end = useRef<HTMLDivElement>(null);

  const push = useCallback((m: Omit<Msg, "id">) => {
    const id = nextId.current++;
    setMsgs((all) => [...all, { ...m, id }]);
    return id;
  }, []);
  const patch = useCallback((id: number, f: (m: Msg) => Partial<Msg>) => setMsgs((all) => all.map((m) => (m.id === id ? { ...m, ...f(m) } : m))), []);
  const setOrder = useCallback((o: Order) => setMsgs((all) => all.map((m) => (m.order?.order_id === o.order_id ? { ...m, order: o } : m))), []);

  /** Follow an order. EventSource reconnects by itself, and the server always sends the current state first. */
  const follow = useCallback((first: Order) => {
    if (finished(first.status) || streams.current.has(first.order_id)) return;
    let last = first.status;
    const es = new EventSource(`/api/orders/${first.order_id}/stream`);
    streams.current.set(first.order_id, es);
    es.onmessage = (e) => {
      const o: Order = JSON.parse(e.data);
      setOrder(o);
      if (o.status !== last && o.status !== "CANCELLED") push({ role: "assistant", text: `${STATUS[o.status]}: your order from ${o.restaurant_name}.` });
      last = o.status;
      if (finished(o.status)) {
        es.close();
        streams.current.delete(o.order_id);
      }
    };
  }, [push, setOrder]);

  useEffect(() => {
    const open = streams.current;
    let gone = false;
    setVoice(canListen());
    api<Cart>("/cart").then(setCart).catch(() => {});
    api<Suggestion[]>("/suggestions").then(setIdeas).catch(() => {});
    (async () => {
      const last = await api<{ conversation_id: string; messages: Omit<Msg, "id">[] } | null>("/chat").catch(() => null);
      const active = (await api<Order[]>("/orders").catch(() => [])).find((o) => !finished(o.status));
      if (gone) return;
      if (last) {
        conversation.current = last.conversation_id;
        setMsgs(last.messages.map((m) => ({ ...m, id: nextId.current++ })));
      }
      if (active) {
        push({ role: "assistant", text: "", order: active });
        follow(active);
      }
    })();
    return () => { gone = true; open.forEach((es) => es.close()); open.clear(); };
  }, [follow, push]);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs]);

  async function send(message: string, opts: { confirmation_id?: string; via?: "voice" } = {}) {
    if (!message.trim() || busy) return;
    setBusy(true);
    setText("");
    setNotice("");
    push({ role: "user", text: message });
    const id = push({ role: "assistant", text: "", tools: [] });
    let spoken = "";
    try {
      for await (const e of chat({ message, conversation_id: conversation.current, ...opts })) {
        if (e.type === "start") conversation.current = e.conversation_id;
        else if (e.type === "text") { spoken += e.text; patch(id, (m) => ({ text: m.text + e.text })); }
        else if (e.type === "tool_call") patch(id, (m) => ({ tools: [...(m.tools ?? []), { name: e.name, args: e.args }] }));
        else if (e.type === "tool_result") patch(id, (m) => ({ tools: m.tools?.map((t, i, a) => (i === a.length - 1 ? { ...t, ok: e.ok, summary: e.summary } : t)) }));
        else if (e.type === "cart") setCart(e.cart);
        else if (e.type === "preview") patch(id, () => ({ preview: e.preview }));
        else if (e.type === "confirm_again") setMsgs((all) => all.map((m) => (m.preview?.confirmation_id === e.confirmation_id ? { ...m, again: true } : m)));
        else if (e.type === "order") { patch(id, () => ({ order: e.order })); setOrder(e.order); follow(e.order); }
        else if (e.type === "error") patch(id, () => ({ error: e.message }));
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return onLogout();
      patch(id, () => ({ error: err instanceof ApiError ? err.message : "The connection dropped. Check your cart and orders before trying again." }));
      api<Cart>("/cart").then(setCart).catch(() => {});
    } finally {
      setBusy(false);
      if (opts.via === "voice" && spoken) speak(spoken, lang);
    }
  }

  function toggleMic() {
    if (listening) return stopListening.current?.();
    setListening(true);
    setNotice("");
    stopListening.current = listen(lang, {
      text: (t, final) => { setText(t); if (final) send(t, { via: "voice" }); },
      error: setNotice,
      end: () => setListening(false),
    });
  }

  async function reviewCart() {
    setShowCart(false);
    await send("Review my order", { confirmation_id: "new" });
  }

  async function cancel(o: Order) {
    try {
      setOrder(await api<Order>(`/orders/${o.order_id}/cancel`, "POST"));
      push({ role: "assistant", text: `Your order from ${o.restaurant_name} is cancelled.` });
    } catch (e) {
      push({ role: "assistant", text: "", error: (e as Error).message });
    }
  }

  function newChat() {
    conversation.current = null;
    setMsgs([]);
  }

  const lastPreview = msgs.findLast((m) => m.preview || m.order)?.preview;
  const count = cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const panel = <CartPanel cart={cart} onCart={setCart} busy={busy} onPreview={reviewCart} />;

  return (
    <div className="mx-auto flex h-dvh max-w-6xl flex-col">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-3">
        <h1 className="text-xl font-bold tracking-tight text-leaf">Twiggy Genie</h1>
        <p className="hidden text-sm text-muted sm:block">{me.city}, {me.diet}{me.allergens.length > 0 && `, no ${me.allergens.join(", ").replaceAll("_", " ")}`}</p>
        <nav className="ml-auto flex items-center gap-4 text-sm font-semibold">
          <button className="min-h-10 lg:hidden" aria-expanded={showCart} onClick={() => setShowCart(!showCart)}>{showCart ? "Back to chat" : `Cart (${count})`}</button>
          <button className="min-h-10 disabled:opacity-50" disabled={busy} onClick={newChat}>New chat</button>
          <Link className="py-2" href="/settings">Settings</Link>
        </nav>
      </header>
      <div className="flex min-h-0 flex-1">
        <main className={`min-w-0 flex-1 flex-col ${showCart ? "hidden lg:flex" : "flex"}`}>
          <div className="relative flex-1 overflow-y-auto px-4 py-6">
            <div className="mx-auto max-w-2xl space-y-5" role="log" aria-live="polite" aria-busy={busy}>
              {msgs.length === 0 && (
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">What are you in the mood for?</h2>
                  <p className="mt-1 text-muted">Name a dish, a budget or a craving. English or Hinglish, both work.</p>
                </div>
              )}
              {msgs.map((m) => m.role === "user" ? (
                <p key={m.id} className="ml-auto w-fit max-w-[85%] rounded-xl bg-leaf-soft px-4 py-2 whitespace-pre-wrap break-words">{m.text}</p>
              ) : (
                <div key={m.id} className="max-w-[95%] space-y-3">
                  {m.tools && <Trace tools={m.tools} />}
                  {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                  {!m.text && !m.error && !m.order && <p className="text-muted">Thinking…</p>}
                  {m.preview && !m.order && (
                    <PreviewCard preview={m.preview} active={m.preview === lastPreview && !busy} again={Boolean(m.again)}
                      onConfirm={() => send(m.again ? `Yes, order for ${rupees(m.preview!.cart.total)}` : "Yes, place the order", { confirmation_id: m.preview!.confirmation_id })}
                      onCancel={() => send("No")} />
                  )}
                  {m.order && <OrderCard order={m.order} onCancel={() => cancel(m.order!)} />}
                  {m.error && <p role="alert" className="rounded-lg bg-amber-soft px-3 py-2 text-sm text-amber">{m.error}</p>}
                </div>
              ))}
              <div ref={end} />
            </div>
          </div>
          <div className="border-t border-line px-4 py-3">
            <div className="mx-auto max-w-2xl">
              {msgs.length === 0 && ideas.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {ideas.map((s) => <button key={s.label} className="btn-quiet font-medium" disabled={busy} onClick={() => send(s.message)}>{s.label}</button>)}
                </div>
              )}
              {notice && <p role="status" className="mb-2 text-sm text-amber">{notice}</p>}
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
                <label htmlFor="message" className="sr-only">Message Genie</label>
                <input id="message" className="field min-w-0 flex-1" maxLength={600} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)}
                  placeholder={listening ? "Listening…" : "Something spicy under ₹300, no peanuts"} />
                {voice && (
                  <>
                    <label htmlFor="lang" className="sr-only">Voice language</label>
                    <select id="lang" className="hidden rounded-lg border border-line bg-card px-2 text-sm sm:block" value={lang} onChange={(e) => setLang(e.target.value)}>
                      {LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    <button type="button" className={listening ? "btn-main" : "btn-quiet"} disabled={busy} onClick={toggleMic}>{listening ? "Stop" : "Speak"}</button>
                  </>
                )}
                <button className="btn-main" disabled={busy || !text.trim()}>Send</button>
              </form>
            </div>
          </div>
        </main>
        <aside aria-label="Cart" className={`relative w-full overflow-y-auto border-line bg-card p-5 lg:block lg:w-96 lg:border-l ${showCart ? "block" : "hidden"}`}>{panel}</aside>
      </div>
    </div>
  );
}
