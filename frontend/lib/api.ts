export type Me = { email: string | null; city: string; address: string; diet: string; allergens: string[]; budget: number | null };
export type CodeSent = { verify: true; sent: boolean };
export type CartItem = {
  dish_id: string; name: string; quantity: number; unit_price: number; line_total: number;
  spice_level: number; veg_type: string; allergens: string[]; added_by_guest: number | null;
};
export type Cart = {
  restaurant_id: string | null; restaurant_name: string | null; items: CartItem[]; total: number;
  eta_minutes: number | null; version: number; extra_rules: string[]; warnings: string[];
};
export type Preview = { confirmation_id: string; expires_at: string; cart: Cart; deliver_to: string; needs_acknowledgement: string[] };
export type Order = {
  order_id: string; status: string; restaurant_name: string; items: CartItem[]; total: number; deliver_to: string;
  eta_minutes: number; placed_at: string; can_cancel: boolean; timeline: { status: string; at: string; reached: boolean }[];
};
export type ToolStep = { name: string; args: Record<string, unknown>; ok?: boolean; summary?: string };
export type Dish = {
  dish_id: string; name: string; price: number; veg_type: string; spice_level: number; allergens: string[]; rating: number;
  jain_friendly: boolean; allowed: boolean; blocked_reasons: string[];
};
export type Restaurant = {
  restaurant_id: string; name: string; cuisine: string; rating: number; is_open: boolean; price_band: number; travel_minutes: number;
  fastest_eta_minutes: number; matching_dishes: { name: string; price: number }[];
};
export type Menu = { restaurant: Restaurant; can_order: boolean; cannot_order_reason: string | null; dishes: Dish[]; times_ordered: Record<string, number> };
export type SavedChat = { conversation_id: string; title: string; updated_at: string };
export type Suggestion = { label: string; message: string };
export type Group = { active: boolean; members: { name: string; items: string[] }[] };

export type ChatEvent =
  | { type: "start"; conversation_id: string }
  | { type: "text"; text: string }
  | { type: "tool_call"; name: string; args: Record<string, unknown> }
  | { type: "tool_result"; name: string; ok: boolean; summary: string }
  | { type: "cart"; cart: Cart }
  | { type: "preview"; preview: Preview }
  | { type: "confirm_again"; confirmation_id: string; total: number; reasons: string[] }
  | { type: "order"; order: Order; placed?: boolean }
  | { type: "done"; asked: boolean }
  | { type: "error"; code: string; message: string };

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

async function fail(r: Response): Promise<never> {
  const body = await r.json().catch(() => null);
  const detail = Array.isArray(body?.detail) ? body.detail[0]?.msg : null;
  throw new ApiError(r.status, body?.error ?? "ERROR", body?.message ?? detail ?? "Something went wrong. Please try again.");
}

export async function api<T>(path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method, cache: "no-store", body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
  });
  if (!r.ok) return fail(r);
  return r.status === 204 ? (undefined as T) : r.json();
}

export async function* chat(body: Record<string, unknown>): AsyncGenerator<ChatEvent> {
  const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok || !r.body) return void (await fail(r));
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    const parts = buffer.split("\n\n");
    buffer = parts.pop()!;
    for (const p of parts) if (p.startsWith("data: ")) yield JSON.parse(p.slice(6));
  }
}

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
export const DIETS = [["veg", "Vegetarian"], ["eggetarian", "Eggetarian"], ["jain", "Jain"], ["nonveg", "Non-vegetarian"]] as const;
export const ALLERGENS = [["peanut", "Peanuts"], ["tree_nut", "Tree nuts"], ["dairy", "Dairy"], ["gluten", "Gluten"], ["egg", "Egg"], ["soy", "Soy"], ["shellfish", "Shellfish"], ["fish", "Fish"]] as const;
export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
export const STATUS: Record<string, string> = {
  PLACED: "Order placed", ACCEPTED: "Accepted by the restaurant", PREPARING: "Being prepared",
  OUT_FOR_DELIVERY: "Out for delivery", DELIVERED: "Delivered", CANCELLED: "Cancelled",
};
