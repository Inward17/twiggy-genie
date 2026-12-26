"use client";

import { useState } from "react";
import { api, type Me } from "@/lib/api";
import { emptyProfile, ProfileFields, toBody } from "./bits";

export function AuthForm({ onDone }: { onDone: (me: Me) => void }) {
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState(emptyProfile);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onDone(await api<Me>(`/auth/${mode}`, "POST", { email, password, ...(signup ? toBody(profile) : {}) }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight text-balance">Tell Genie what you feel like eating</h1>
      <p className="mt-2 text-muted">It finds the dish, checks it against your diet and allergies, and orders only after you say yes.</p>
      <form onSubmit={submit} className="mt-6 space-y-4 rounded-xl border border-line bg-card p-5">
        <h2 className="text-lg font-semibold">{signup ? "Create your account" : "Log in"}</h2>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="field" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" className="field" type="password" required minLength={8} autoComplete={signup ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
          {signup && <p className="mt-1 text-xs text-muted">At least 8 characters.</p>}
        </div>
        {signup && <ProfileFields value={profile} onChange={setProfile} />}
        {error && <p role="alert" className="text-sm font-medium text-chilli">{error}</p>}
        <button className="btn-main w-full" disabled={busy}>{busy ? "One moment…" : signup ? "Create account" : "Log in"}</button>
      </form>
      <button className="mt-4 min-h-10 text-sm font-semibold text-leaf underline underline-offset-4" onClick={() => { setMode(signup ? "login" : "signup"); setError(""); }}>
        {signup ? "I already have an account" : "Create a new account"}
      </button>
    </main>
  );
}
