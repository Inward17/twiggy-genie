import { type Order, type Preview, rupees, STATUS, type ToolStep } from "@/lib/api";
import { Lines } from "./bits";

const TOOL: Record<string, string> = {
  search_restaurants: "Searched restaurants", get_menu: "Read a menu", add_to_cart: "Added to cart", update_cart_item: "Changed the cart",
  view_cart: "Checked the cart", preview_order: "Prepared a preview", place_order: "Placed the order", track_order: "Checked the order",
  cancel_order: "Cancelled an order", get_past_orders: "Looked at past orders",
};

export function Trace({ tools }: { tools: ToolStep[] }) {
  if (!tools.length) return null;
  const last = tools[tools.length - 1];
  return (
    <details className="text-xs text-muted">
      <summary className="cursor-pointer py-1">
        {last.ok === undefined ? `${TOOL[last.name] ?? last.name}…` : `${tools.length} ${tools.length === 1 ? "step" : "steps"} taken`}
      </summary>
      <ol className="mt-1 space-y-2 border-l border-line pl-3">
        {tools.map((t, i) => (
          <li key={i}>
            <p className="font-medium text-ink">{TOOL[t.name] ?? t.name}{t.ok === false && <span className="text-chilli"> (refused)</span>}</p>
            {Object.keys(t.args).length > 0 && <code className="block break-words">{t.name}({Object.entries(t.args).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", ")})</code>}
            {t.summary && <p className="break-words">{t.summary}</p>}
          </li>
        ))}
      </ol>
    </details>
  );
}

export function PreviewCard({ preview, active, again, onConfirm, onCancel }: { preview: Preview; active: boolean; again: boolean; onConfirm: () => void; onCancel: () => void }) {
  const { cart } = preview;
  return (
    <section aria-label="Order preview" className={`space-y-3 rounded-xl border bg-card p-4 ${active ? "border-leaf" : "border-line opacity-70"}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-semibold">{cart.restaurant_name}</h3>
        <span className="text-xs text-muted">{active ? "Not ordered yet" : "Earlier preview"}</span>
      </div>
      <Lines items={cart.items} />
      <div className="flex justify-between border-t border-line pt-2 font-semibold"><span>Total</span><span className="tabular-nums">{rupees(cart.total)}</span></div>
      <p className="text-sm text-muted">To {preview.deliver_to}, in about {cart.eta_minutes} minutes</p>
      {preview.needs_acknowledgement.map((r) => <p key={r} className="rounded-lg bg-amber-soft px-3 py-2 text-sm text-amber">{r}</p>)}
      {active && (
        <div className="flex flex-wrap gap-2">
          <button className="btn-main" onClick={onConfirm}>{again ? `Yes, order for ${rupees(cart.total)}` : "Place order"}</button>
          <button className="btn-quiet" onClick={onCancel}>Not yet</button>
        </div>
      )}
    </section>
  );
}

export function OrderCard({ order, onCancel }: { order: Order; onCancel: () => void }) {
  return (
    <section aria-label="Order status" className="space-y-3 rounded-xl border border-line bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-semibold">{STATUS[order.status]}</h3>
        <span className="text-sm tabular-nums">{rupees(order.total)}</span>
      </div>
      <p className="text-sm text-muted">{order.restaurant_name}, to {order.deliver_to}</p>
      <ol className="space-y-1.5">
        {order.timeline.map((s) => (
          <li key={s.status} className={`flex items-center gap-2 text-sm ${s.reached ? "" : "text-muted"}`}>
            <span aria-hidden className={`size-2.5 rounded-full ${s.reached ? "bg-leaf" : "border border-line"}`} />
            {STATUS[s.status]}
            <span className="sr-only">{s.reached ? "done" : "waiting"}</span>
            {s.reached && <time className="ml-auto text-xs text-muted tabular-nums">{new Date(s.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</time>}
          </li>
        ))}
      </ol>
      {order.can_cancel && <button className="btn-quiet" onClick={onCancel}>Cancel order</button>}
      <p className="text-xs text-muted">Demo: an order runs from placed to delivered in about five minutes.</p>
    </section>
  );
}
