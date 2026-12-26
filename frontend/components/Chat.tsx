"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type Cart, chat, type Me, type Order, type Preview, rupees, STATUS, type Suggestion, type ToolStep } from "@/lib/api";
import { canListen, listen, speak } from "@/lib/voice";
import { OrderCard, PreviewCard, Trace } from "./Cards";
import { CartPanel } from "./CartPanel";
import { Brand, Clock, Mic, Plus, Send, Sliders, Stop, ThemeToggle } from "./Chrome";
import { DishArt } from "./DishArt";
import { MenuView, OrderStrip, Restaurants } from "./Storefront";

type Msg = { id: number; role: "user" | "assistant"; text: string; tools?: ToolStep[]; preview?: Preview; again?: boolean; order?: Order; error?: string };

const LANGS = [["en-IN", "English"], ["hi-IN", "Hindi"]] as const;
const finished = (s: string) => s === "DELIVERED" || s === "CANCELLED";

/** The address decides the screen, so refresh and Back always work: "/" is the storefront, "?r=" a menu, "?id=" a chat. */
export function Chat({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const params = useSearchParams();
  const chatId = params.get("id"), restaurant = params.get("r");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [active, setActive] = useState<Order | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [ideas, setIdeas] = useState<Suggestion[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState(false); // the message box moves after the first message; keep the cursor in it
  const [showCart, setShowCart] = useState(false);
  const [voice, setVoice] = useState(false);
  const [lang, setLang] = useState("en-IN");
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState("");
  const conversation = useRef<string | null>(null);
  const sending = useRef(false);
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
  const setOrder = useCallback((o: Order) => {
    setActive(o);
    setMsgs((all) => all.map((m) => (m.order?.order_id === o.order_id ? { ...m, order: o } : m)));
  }, []);

  /** Follow an order. EventSource reconnects by itself, and the server always sends the current state first. */
  const follow = useCallback((first: Order) => {
    if (finished(first.status) || streams.current.has(first.order_id)) return;
    let last = first.status;
    const es = new EventSource(`/api/orders/${first.order_id}/stream`);
    streams.current.set(first.order_id, es);
    es.onmessage = (e) => {
      const o: Order = JSON.parse(e.data);
      setOrder(o);
      if (o.status !== last && o.status !== "CANCELLED" && conversation.current) push({ role: "assistant", text: `${STATUS[o.status]}: your order from ${o.restaurant_name}.` });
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
    api<Order[]>("/orders").then((all) => {
      const o = all.find((x) => !finished(x.status));
      if (o && !gone) { setOrder(o); follow(o); }
    }).catch(() => {});
    return () => { gone = true; open.forEach((es) => es.close()); open.clear(); };
  }, [follow, setOrder]);

  useEffect(() => {
    if (restaurant || sending.current || (chatId && chatId === conversation.current)) return;
    conversation.current = chatId;
    setMsgs([]);
    if (!chatId) return;
    let gone = false;
    api<{ messages: Omit<Msg, "id">[] } | null>(`/chat?id=${encodeURIComponent(chatId)}`).catch(() => null).then((saved) => {
      if (gone) return;
      if (saved) setMsgs(saved.messages.map((m) => ({ ...m, id: nextId.current++ })));
      else history.replaceState(null, "", "/");
    });
    return () => { gone = true; if (conversation.current === chatId && !sending.current) conversation.current = null; };
  }, [chatId, restaurant]);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs]);

  async function send(message: string, opts: { confirmation_id?: string; via?: "voice" } = {}) {
    if (!message.trim() || busy) return;
    setBusy(true);
    sending.current = true;
    if (restaurant) history.pushState(null, "", "/"); // leave the menu; the chat's own address follows
    setShowCart(false);
    setText("");
    setNotice("");
    push({ role: "user", text: message });
    const id = push({ role: "assistant", text: "", tools: [] });
    let spoken = "";
    try {
      for await (const e of chat({ message, conversation_id: conversation.current, ...opts })) {
        if (e.type === "start") {
          conversation.current = e.conversation_id;
          const url = `/?id=${e.conversation_id}`;
          if (restaurant) history.replaceState(null, "", url);
          else if (chatId !== e.conversation_id) history.pushState(null, "", url);
        }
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
      sending.current = false;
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
    await send("Review my order", { confirmation_id: "new" });
  }

  async function cancel(o: Order) {
    try {
      setOrder(await api<Order>(`/orders/${o.order_id}/cancel`, "POST"));
      if (conversation.current) push({ role: "assistant", text: `Your order from ${o.restaurant_name} is cancelled.` });
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  function newChat() {
    conversation.current = null;
    history.pushState(null, "", "/");
    setMsgs([]);
  }

  const lastPreview = msgs.findLast((m) => m.preview || m.order)?.preview;
  const count = cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const view = restaurant ? "menu" : chatId || msgs.length > 0 ? "chat" : "home";
  const panel = <CartPanel cart={cart} onCart={setCart} busy={busy} onPreview={reviewCart} />;
  const hour = new Date().getHours();
  const meal = hour < 4 ? "tonight" : hour < 11 ? "this morning" : hour < 16 ? "for lunch" : hour < 19 ? "this evening" : "for dinner";

  const composer = (
    <div>
      {notice && <p role="status" className="mb-2 text-sm text-amber">{notice}</p>}
      <form className="flex items-center gap-1 rounded-[1.75rem] border border-line bg-card p-1.5 pl-5 shadow-[0_4px_24px_rgb(42_18_48/0.08)] focus-within:border-accent" onSubmit={(e) => { e.preventDefault(); setTyped(true); send(text); }}>
        <label htmlFor="message" className="sr-only">Message Genie</label>
        <input id="message" autoFocus={typed} className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted" maxLength={600} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)}
          placeholder={listening ? "Listening…" : "Ask Genie: something spicy under ₹300"} />
        {voice && (
          <>
            <label htmlFor="lang" className="sr-only">Voice language</label>
            <select id="lang" className="hidden h-11 rounded-full bg-transparent px-2 text-sm text-muted sm:block" value={lang} onChange={(e) => setLang(e.target.value)}>
              {LANGS.map(([v, l]) => <option key={v} value={v} className="bg-card text-ink">{l}</option>)}
            </select>
            <button type="button" className={`btn-icon ${listening ? "bg-accent-soft text-accent" : ""}`} disabled={busy} onClick={toggleMic} aria-label={listening ? "Stop listening" : "Speak your order"} title={listening ? "Stop" : "Speak"}>{listening ? <Stop /> : <Mic />}</button>
          </>
        )}
        <button className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand transition-colors hover:bg-brand-deep disabled:bg-sunk disabled:text-muted" disabled={busy || !text.trim()} aria-label="Send" title="Send"><Send /></button>
      </form>
    </div>
  );

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-2.5 sm:px-6">
        <Brand />
        <p className="ml-3 hidden min-w-0 truncate md:block"><span className="text-muted">Deliver to</span> <span className="font-semibold">{me.address || me.city}</span></p>
        <p className="hidden shrink-0 rounded-lg bg-sunk px-2.5 py-0.5 text-sm text-muted xl:block">{me.diet}{me.allergens.length > 0 && `, no ${me.allergens.join(", ").replaceAll("_", " ")}`}</p>
        <nav className="ml-auto flex items-center font-semibold sm:gap-2">
          <button className="min-h-11 rounded-xl px-2.5 whitespace-nowrap hover:bg-sunk lg:hidden" aria-expanded={showCart} onClick={() => setShowCart(!showCart)}>{showCart ? "Close" : `Cart (${count})`}</button>
          {view === "chat" && <button className="flex min-h-11 min-w-11 items-center justify-center rounded-xl px-2.5 whitespace-nowrap hover:bg-sunk disabled:opacity-50" disabled={busy} onClick={newChat} aria-label="New chat"><span className="sm:hidden"><Plus /></span><span className="max-sm:hidden">New chat</span></button>}
          <Link className="flex min-h-11 min-w-11 items-center justify-center rounded-xl px-2.5 whitespace-nowrap hover:bg-sunk" href="/history" aria-label="History"><span className="sm:hidden"><Clock /></span><span className="max-sm:hidden">History</span></Link>
          <Link className="flex min-h-11 min-w-11 items-center justify-center rounded-xl px-2.5 whitespace-nowrap hover:bg-sunk" href="/settings" aria-label="Settings"><span className="sm:hidden"><Sliders /></span><span className="max-sm:hidden">Settings</span></Link>
          <span className="max-sm:hidden"><ThemeToggle /></span>
        </nav>
      </header>
      <div className="flex min-h-0 flex-1">
        <main className={`min-w-0 flex-1 flex-col ${showCart ? "hidden lg:flex" : "flex"}`}>
          {/* Hidden rather than removed, so Back from a menu keeps the scroll position and filters. */}
          <div className={`flex-1 overflow-y-auto px-4 py-6 sm:px-6 ${view === "home" ? "" : "hidden"}`}>
            <div className="mx-auto w-full max-w-5xl space-y-8">
              {active && !finished(active.status) && <OrderStrip order={active} onCancel={() => cancel(active)} />}
              <section>
                <h1 className="mb-4 text-3xl font-bold tracking-tight text-balance sm:text-4xl">What are we eating {meal}?</h1>
                {view === "home" && composer}
                <div className="mt-3 flex flex-wrap gap-2">
                  {ideas.map((s) => (
                    <button key={s.label} className="flex min-h-11 items-center gap-2 rounded-full bg-sunk py-1 pr-4 pl-1.5 text-left font-semibold transition-colors hover:bg-accent-soft disabled:opacity-50" disabled={busy} onClick={() => send(s.message)}>
                      <DishArt name={s.message} size={34} />{s.label}
                    </button>
                  ))}
                </div>
              </section>
              <Restaurants shown={view === "home"} />
            </div>
          </div>
          {restaurant && <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6"><div className="mx-auto w-full max-w-3xl"><MenuView key={restaurant} id={restaurant} cart={cart} onCart={setCart} onAsk={send} /></div></div>}
          {view === "chat" && (
            <>
              <div className="relative flex-1 overflow-y-auto px-4 py-6 sm:px-6">
                <div className="mx-auto w-full max-w-2xl space-y-5" role="log" aria-live="polite" aria-busy={busy}>
                  {msgs.length === 0 && <p className="animate-pulse text-muted">Opening your chat…</p>}
                  {msgs.map((m) => m.role === "user" ? (
                    <p key={m.id} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-bubble px-4 py-2.5 whitespace-pre-wrap break-words text-on-bubble">{m.text}</p>
                  ) : (
                    <div key={m.id} className="max-w-[95%] space-y-3">
                      {m.tools && <Trace tools={m.tools} />}
                      {m.text && <p className="text-[1.0625rem] leading-relaxed whitespace-pre-wrap break-words">{m.text}</p>}
                      {!m.text && !m.error && !m.order && <p className="animate-pulse text-muted">Thinking…</p>}
                      {m.preview && !m.order && (
                        <PreviewCard preview={m.preview} active={m.preview === lastPreview && !busy} again={Boolean(m.again)}
                          onConfirm={() => send(m.again ? `Yes, order for ${rupees(m.preview!.cart.total)}` : "Yes, place the order", { confirmation_id: m.preview!.confirmation_id })}
                          onCancel={() => send("No")} />
                      )}
                      {m.order && <OrderCard order={m.order} onCancel={() => cancel(m.order!)} />}
                      {m.error && <p role="alert" className="note">{m.error}</p>}
                    </div>
                  ))}
                  {active && !finished(active.status) && !msgs.some((m) => m.order?.order_id === active.order_id) && <OrderCard order={active} onCancel={() => cancel(active)} />}
                  <div ref={end} />
                </div>
              </div>
              <div className="px-4 pt-2 pb-4 sm:px-6"><div className="mx-auto max-w-2xl">{composer}</div></div>
            </>
          )}
          {view !== "chat" && count > 0 && (
            <button className="btn-main m-3 justify-between lg:hidden" onClick={() => setShowCart(true)}><span>{count} {count === 1 ? "item" : "items"}, {rupees(cart!.total)}</span><span>View cart</span></button>
          )}
        </main>
        <aside aria-label="Cart" className={`relative w-full overflow-y-auto border-line p-5 sm:p-6 lg:block lg:w-[25rem] lg:border-l ${showCart ? "block" : "hidden"}`}>{panel}</aside>
      </div>
    </div>
  );
}
