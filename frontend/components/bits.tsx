import { DishArt } from "./DishArt";
import { ALLERGENS, CITIES, DIETS, type CartItem, rupees } from "@/lib/api";

/** India's veg / non-veg mark. */
export function VegMark({ type, size = 14 }: { type: string; size?: number }) {
  const [color, label] = type === "veg" ? ["#1a8a4a", "Vegetarian"] : type === "jain" ? ["#1a8a4a", "Jain"] : type === "egg" ? ["#c98a00", "Contains egg"] : ["#b3261e", "Non-vegetarian"];
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" role="img" aria-label={label} className="shrink-0">
      <rect x="1" y="1" width="12" height="12" rx="2" fill="none" stroke={color} strokeWidth="1.5" />
      {type === "jain" ? <path d="M3.8 10.2C3 6 6 3.6 10.4 3.8 10.6 8 8 10.8 3.8 10.2Z" fill={color} /> : type === "nonveg" ? <path d="M7 3.6 10.6 10H3.4Z" fill={color} /> : <circle cx="7" cy="7" r="3" fill={color} />}
    </svg>
  );
}

export function Lines({ items }: { items: CartItem[] }) {
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={`${i.dish_id}-${i.added_by_guest}`} className="flex items-center gap-3">
          <DishArt name={i.name} size={44} square />
          <VegMark type={i.veg_type} />
          <span className="min-w-0 flex-1">{i.quantity} × {i.name}{i.added_by_guest && <span className="text-muted"> (guest {i.added_by_guest})</span>}</span>
          <span className="tabular-nums">{rupees(i.line_total)}</span>
        </li>
      ))}
    </ul>
  );
}

export type ProfileValues = { city: string; address: string; diet: string; allergens: string[]; budget: string };
export const emptyProfile: ProfileValues = { city: "Bengaluru", address: "", diet: "veg", allergens: [], budget: "" };
export const toBody = (p: ProfileValues) => ({ ...p, address: p.address || null, budget: p.budget ? Number(p.budget) : null });

export function DietFields({ diet, allergens, onChange }: { diet: string; allergens: string[]; onChange: (v: { diet?: string; allergens?: string[] }) => void }) {
  return (
    <>
      <div>
        <label className="label" htmlFor="diet">Diet</label>
        <select id="diet" className="field" value={diet} onChange={(e) => onChange({ diet: e.target.value })}>
          {DIETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <fieldset>
        <legend className="label">Allergies</legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map(([v, l]) => {
            const on = allergens.includes(v);
            return (
              <label key={v} className={`flex min-h-9 cursor-pointer items-center gap-2 rounded-xl border px-3 has-focus-visible:outline-2 has-focus-visible:outline-accent ${on ? "border-accent bg-accent-soft font-semibold" : "border-line"}`}>
                <input type="checkbox" className="accent-(--accent)" checked={on} onChange={() => onChange({ allergens: on ? allergens.filter((a) => a !== v) : [...allergens, v] })} />
                {l}
              </label>
            );
          })}
        </div>
      </fieldset>
    </>
  );
}

export function ProfileFields({ value, onChange }: { value: ProfileValues; onChange: (v: ProfileValues) => void }) {
  const set = (v: Partial<ProfileValues>) => onChange({ ...value, ...v });
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="city">City</label>
          <select id="city" className="field" value={value.city} onChange={(e) => set({ city: e.target.value })}>
            {CITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="budget">Usual budget, ₹ (optional)</label>
          <input id="budget" className="field" type="number" min={1} max={1000000} inputMode="numeric" value={value.budget} onChange={(e) => set({ budget: e.target.value })} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="address">Delivery address</label>
        <input id="address" className="field" maxLength={200} autoComplete="street-address" value={value.address} onChange={(e) => set({ address: e.target.value })} />
        <p className="mt-1 text-xs text-muted">Delivery times are estimated from the centre of your city.</p>
      </div>
      <DietFields diet={value.diet} allergens={value.allergens} onChange={set} />
    </>
  );
}
