import type { Metadata } from "next";
import { TopBar } from "@/components/Chrome";
import { DishArt } from "@/components/DishArt";
import photos from "@/lib/photos.json";

export const metadata: Metadata = { title: "Photo credits" };

/** The licences ask for the author, the source, the licence and a note of what we changed. */
export default function Credits() {
  return (
    <>
      <TopBar />
      <main className="mx-auto max-w-2xl px-4 pt-4 pb-16">
        <h1 className="text-3xl font-semibold tracking-tight">Photo credits</h1>
        <p className="mt-2 text-muted">Dish photos come from Wikimedia Commons. They show the kind of dish, not the exact plate a restaurant serves. We cropped and resized each one, and each stays under its original licence.</p>
        <ul className="mt-4 divide-y divide-line">
          {Object.entries(photos).map(([dish, p]) => (
            <li key={dish} className="flex items-center gap-4 py-3">
              <DishArt name={dish} size={56} square />
              <div className="min-w-0">
                <p className="font-semibold">{dish}</p>
                <p className="text-sm break-words text-muted"><a className="underline underline-offset-2" href={p.source}>{p.title}</a> by {p.author}, <a className="whitespace-nowrap underline underline-offset-2" href={p.license_url}>{p.license}</a></p>
              </div>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
