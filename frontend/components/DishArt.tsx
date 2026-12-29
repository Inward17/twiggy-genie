import photos from "@/lib/photos.json";

/** Freely licensed photos, credited on /credits. Longest name first, so "Mysore Masala Dosa" is not taken for "Masala Dosa". */
const PHOTOS = Object.keys(photos).sort((a, b) => b.length - a.length);

/** Dishes without a photo are drawn: a few shapes, coloured by what is in them. */
const G = "#4f9d3a";
type Look = [shape: string, main: string, bits: string];
const LOOKS: [RegExp, Look][] = [
  [/bhaji/i, ["curry", "#d3491f", "#f3bd62"]],
  [/thali|usual/i, ["thali", "#e8a020", "#c4512d"]],
  [/dosa/i, ["dosa", "#d98a2b", "#c4512d"]],
  [/paratha|bhature/i, ["bread", "#e3ad5b", "#a8662a"]],
  [/roll/i, ["dosa", "#e3b872", "#c4512d"]],
  [/pav|dabeli/i, ["bun", "#d98a3d", "#c4512d"]],
  [/noodle/i, ["noodles", "#e9b949", "#c4512d"]],
  [/salad|sprout|bhel/i, ["salad", "#7fb84a", "#e0563a"]],
  [/brownie/i, ["slab", "#5b3220", "#8a5638"]],
  [/chikki/i, ["slab", "#c5822f", "#f0cf8e"]],
  [/gulab/i, ["balls", "#8c3f1d", "#e8a94d"]],
  [/rasmalai/i, ["balls", "#fbe9a9", "#f6d977"]],
  [/idli/i, ["balls", "#fffaf0", "#d9692c"]],
  [/vada|puri/i, ["balls", "#c98032", "#ead9b0"]],
  [/custard/i, ["curry", "#f8d670", "#e0563a"]],
  [/lemon|jeera/i, ["rice", "#f6dc6a", "#8a5a1e"]],
  [/biryani|rice|bowl|khichdi|upma/i, ["rice", "#efc063", "#b5512a"]],
  [/dal/i, ["curry", "#8f3f1f", "#f7e3c0"]],
  [/paneer/i, ["curry", "#dd6a26", "#fff3da"]],
  [/fish|prawn|crab/i, ["curry", "#d8562c", "#f6b48a"]],
];

export function DishArt({ name, size = 48, square = false }: { name: string; size?: number; square?: boolean }) {
  const photo = PHOTOS.find((p) => name.includes(p));
  // Always beside the dish's name, so the picture itself stays silent for screen readers.
  if (photo) return <img src={`/dishes/${photo.toLowerCase().replaceAll(" ", "-")}.webp`} alt="" width={size} height={size} loading="lazy" decoding="async" className={`shrink-0 bg-sunk object-cover ${square ? "rounded-xl" : "rounded-full"}`} />;
  const [shape, main, bits] = LOOKS.find(([re]) => re.test(name))?.[1] ?? ["curry", "#c4512d", "#8a3a1c"];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
      <circle cx="32" cy="32" r="30.5" fill="var(--plate)" stroke="var(--plate-rim)" strokeWidth="1.5" />
      <circle cx="32" cy="32" r="24.5" fill="none" stroke="var(--plate-rim)" opacity=".6" />
      {shape === "curry" && <><circle cx="32" cy="32" r="21" fill={main} />{[[24, 26, 15], [38, 24, -20], [30, 39, 40], [42, 37, 10]].map(([x, y, r]) => <rect key={x} x={x - 5} y={y - 5} width="10" height="10" rx="3" fill={bits} transform={`rotate(${r} ${x} ${y})`} />)}<path d="M20 36q4-4 6 0-3 3-6 0M33 30q4-4 6 0-3 3-6 0" fill={G} /></>}
      {shape === "rice" && <><circle cx="32" cy="32" r="21" fill={main} /><path d="M18 30l4-3M24 19l5 1M36 17l3 4M45 24l-1 5M47 36l-4 2M38 46l-2-4M26 47l1-4M18 40l4-1M29 28l4-2M37 33l3 3M27 37l4 2" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity=".8" /><path d="M25 26a5 4 0 1 0 .1 0M39 37a6 4 0 1 0 .1 0M38 23a4 3 0 1 0 .1 0" fill={bits} /><path d="M28 34q4-4 7 0-4 3-7 0" fill={G} /></>}
      {shape === "dosa" && <><rect x="7" y="25" width="46" height="15" rx="7.5" fill={main} transform="rotate(-24 32 32)" /><path d="M16 38l26-12M22 41l24-11" stroke="#fff" strokeWidth="1.5" opacity=".45" /><circle cx="24" cy="19" r="7" fill="#fff7e8" stroke="var(--plate-rim)" /><circle cx="24" cy="19" r="4.5" fill="#e9f0d8" /><circle cx="43" cy="46" r="7" fill="#fff7e8" stroke="var(--plate-rim)" /><circle cx="43" cy="46" r="4.5" fill={bits} /></>}
      {shape === "balls" && <><circle cx="32" cy="32" r="21" fill={bits} />{[[24, 26], [40, 26], [32, 41]].map(([x, y]) => <g key={x}><circle cx={x} cy={y} r="8.5" fill={main} stroke="#00000022" /><path d={`M${x - 4} ${y - 3}q3-4 7-2`} stroke="#fff" strokeWidth="1.5" fill="none" opacity=".6" strokeLinecap="round" /></g>)}</>}
      {shape === "noodles" && <><circle cx="32" cy="32" r="21" fill={main} /><path d="M14 30q9-10 18 0t18 0M15 38q8-9 17 0t16 0M19 22q7-7 13 0t13 0M22 46q5-6 10 0t10 0" stroke="#b97d16" strokeWidth="2" fill="none" /><path d="M24 27l7 3M38 36l6-4M28 42l6-2" stroke={bits} strokeWidth="3" strokeLinecap="round" /><path d="M36 24l5 2M21 35l5 1" stroke={G} strokeWidth="3" strokeLinecap="round" /></>}
      {shape === "salad" && <><circle cx="32" cy="32" r="21" fill={main} /><path d="M18 28q8-12 15 0-8 9-15 0M32 42q8-12 15-1-7 9-15 1" fill={G} />{[[41, 24], [24, 41], [34, 32]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="5" fill={bits} />)}</>}
      {shape === "bun" && <><path d="M14 31a18 14 0 0 1 36 0Z" fill={main} /><rect x="13" y="31" width="38" height="6" rx="3" fill={bits} /><path d="M15 34q4 5 8 1t8 1 8-1 9 0" stroke={G} strokeWidth="3" fill="none" /><path d="M14 39h36v2a7 7 0 0 1-7 7H21a7 7 0 0 1-7-7Z" fill={main} /></>}
      {shape === "bread" && <><circle cx="28" cy="29" r="15" fill={main} /><circle cx="38" cy="37" r="14" fill={main} stroke={bits} strokeWidth="1" />{[[34, 34], [42, 33], [38, 42], [45, 41], [22, 23], [30, 20]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="2" fill={bits} />)}</>}
      {shape === "slab" && [[17, 20, -8], [33, 28, 10]].map(([x, y, r]) => <g key={x} transform={`rotate(${r} ${x} ${y})`}><rect x={x} y={y} width="17" height="17" rx="3" fill={main} /><path d={`M${x + 4} ${y + 5}h4M${x + 10} ${y + 9}h3M${x + 5} ${y + 12}h3`} stroke={bits} strokeWidth="2.5" strokeLinecap="round" /></g>)}
      {shape === "thali" && <>{[[22, 21, main], [42, 21, bits], [47, 38, G], [17, 38, "#fff0c9"]].map(([x, y, c]) => <circle key={`${x}${y}`} cx={x} cy={y} r="8" fill={c as string} stroke="var(--plate-rim)" />)}<path d="M23 48a9 8 0 0 1 18 0Z" fill="#fff" stroke="var(--plate-rim)" /></>}
    </svg>
  );
}
