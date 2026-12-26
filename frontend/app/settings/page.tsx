"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TopBar } from "@/components/Chrome";
import { ProfileFields, type ProfileValues, toBody } from "@/components/bits";
import { api, type Me } from "@/lib/api";

type Token = { id: number; label: string };
const fromMe = (m: Me): ProfileValues => ({ city: m.city, address: m.address, diet: m.diet, allergens: m.allergens, budget: m.budget ? String(m.budget) : "" });

export default function Settings() {
  const [profile, setProfile] = useState<ProfileValues | null>(null);
  const [status, setStatus] = useState("");
  const [tokens, setTokens] = useState<Token[]>([]);
  const [label, setLabel] = useState("Claude");
  const [fresh, setFresh] = useState("");
  const [origin, setOrigin] = useState("");
  const load = () => api<Token[]>("/tokens").then(setTokens);

  useEffect(() => {
    setOrigin(location.origin);
    api<Me>("/me").then((m) => { setProfile(fromMe(m)); load(); }).catch(() => { location.href = "/"; });
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      setProfile(fromMe(await api<Me>("/me", "PUT", toBody(profile!))));
      setStatus("Saved");
    } catch (err) {
      setStatus((err as Error).message);
    }
  }
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setFresh((await api<{ token: string }>("/tokens", "POST", { label })).token);
    load();
  }
  async function logout() {
    await api("/auth/logout", "POST");
    location.href = "/";
  }

  if (!profile) return <p className="p-8 text-center text-muted">Loading…</p>;
  return (
    <>
    <TopBar />
    <main className="mx-auto max-w-2xl space-y-6 px-4 pt-4 pb-12">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <Link href="/" className="py-2 text-sm font-semibold text-accent underline underline-offset-4">Back to chat</Link>
      </div>
      <form onSubmit={save} className="panel space-y-4 p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Your food profile</h2>
        <ProfileFields value={profile} onChange={(p) => { setProfile(p); setStatus(""); }} />
        <div className="flex items-center gap-3"><button className="btn-main">Save</button><span role="status" className="text-sm text-muted">{status}</span></div>
      </form>
      <section className="panel space-y-4 p-5 sm:p-6">
        <h2 className="text-lg font-semibold">Use Twiggy in another assistant</h2>
        <p className="text-sm text-muted">Create a token and add this server to Claude, Cursor or any MCP app: <code className="break-all text-ink">{origin}/mcp</code></p>
        <form onSubmit={create} className="flex flex-wrap items-end gap-2">
          <div className="flex-1"><label className="label" htmlFor="label">Name</label><input id="label" className="field" required maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} /></div>
          <button className="btn-main min-h-11">Create token</button>
        </form>
        {fresh && (
          <div role="status" className="note space-y-2">
            <p className="font-semibold text-amber">Copy this now. It will not be shown again.</p>
            <code className="block break-all">{fresh}</code>
            <button className="btn-quiet" onClick={() => navigator.clipboard.writeText(fresh)}>Copy token</button>
          </div>
        )}
        <ul className="divide-y divide-line">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center justify-between py-2 text-sm">
              {t.label}
              <button className="min-h-9 px-2 font-semibold text-chilli" onClick={async () => { await api(`/tokens/${t.id}`, "DELETE"); load(); }} aria-label={`Revoke ${t.label}`}>Revoke</button>
            </li>
          ))}
        </ul>
      </section>
      <button className="btn-quiet" onClick={logout}>Log out</button>
    </main>
    </>
  );
}
