"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Tabs, TopBar } from "@/components/Chrome";
import { ListBones } from "@/components/Loading";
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
  const [revoking, setRevoking] = useState<Token | null>(null);
  const [revokeError, setRevokeError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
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
  function askRevoke(t: Token) {
    setRevoking(t);
    setRevokeError("");
    dialog.current?.showModal();
  }
  async function revoke() {
    try {
      await api(`/tokens/${revoking!.id}`, "DELETE");
      setFresh("");
      dialog.current?.close();
      load();
    } catch (err) {
      setRevokeError((err as Error).message);
    }
  }
  async function logout() {
    await api("/auth/logout", "POST");
    location.href = "/";
  }

  if (!profile) return (
    <div className="flex min-h-dvh flex-col">
      <TopBar />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-4 pb-12"><h1 className="mb-6 text-3xl font-semibold tracking-tight">Settings</h1><ListBones label="Loading your settings" /></main>
      <Tabs active="profile" />
    </div>
  );
  return (
    <div className="flex min-h-dvh flex-col">
    <TopBar />
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-4 pt-4 pb-12">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <Link href="/" className="hidden min-h-11 items-center font-medium text-accent underline underline-offset-4 lg:flex">Back to home</Link>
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
              <button className="min-h-9 px-2 font-semibold text-chilli" onClick={() => askRevoke(t)} aria-label={`Revoke ${t.label}`}>Revoke</button>
            </li>
          ))}
        </ul>
        <dialog ref={dialog} aria-labelledby="revoke-title" aria-describedby="revoke-text" className="panel m-auto w-[calc(100%-2rem)] max-w-md p-6 text-ink backdrop:bg-black/50">
          <h3 id="revoke-title" className="text-xl font-semibold break-words">Revoke “{revoking?.label}”?</h3>
          <p id="revoke-text" className="mt-2 text-muted">Any app using this token will stop working straight away. You cannot undo this, but you can create a new token.</p>
          {revokeError && <p role="alert" className="mt-3 font-semibold text-chilli">{revokeError}</p>}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-quiet" onClick={() => dialog.current?.close()}>Keep token</button>
            <button type="button" className="btn-danger" onClick={revoke}>Revoke token</button>
          </div>
        </dialog>
      </section>
      <div className="flex flex-wrap items-center gap-4"><button className="btn-quiet" onClick={logout}>Log out</button><Link href="/credits" className="inline-flex min-h-11 items-center text-muted underline underline-offset-4">Photo credits</Link></div>
    </main>
    <Tabs active="profile" />
    </div>
  );
}
