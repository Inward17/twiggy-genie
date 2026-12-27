"use client";

import { useState } from "react";
import { api, ApiError, type CodeSent, type Me } from "@/lib/api";
import { TopBar } from "./Chrome";
import { DishArt } from "./DishArt";
import { emptyProfile, ProfileFields, toBody } from "./bits";

export function AuthForm({ login, ask, onDone }: { login: boolean; ask: string; onDone: (me: Me) => void }) {
  const [mode, setMode] = useState<"signup" | "login">(login ? "login" : "signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState<string | null>(null); // null until a code has been emailed
  const [note, setNote] = useState("");
  const [profile, setProfile] = useState(emptyProfile);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function send(path: string, extra: object = {}) {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const r = await api<Me | CodeSent>(`/auth/${path}`, "POST", { email, password, ...extra });
      if (!("verify" in r)) return onDone(r);
      setNote(r.sent ? `We sent a 6-digit code to ${email}. Check spam if you cannot see it.` : `We sent a code to ${email} less than a minute ago. Use that one.`);
      setCode("");
    } catch (err) {
      // The account exists by now, so the next try is a login: it sends a new code.
      if (err instanceof ApiError && err.code === "EMAIL_NOT_SENT") setMode("login");
      setError((err as Error).message);
    }
    setBusy(false);
  }

  if (code !== null) return (
    <>
    <TopBar />
    <main className="mx-auto max-w-lg px-4 pt-6 pb-12">
      <h1 className="text-4xl font-semibold tracking-tight">Check your email</h1>
      <form onSubmit={(e) => { e.preventDefault(); send("verify", { code }); }} className="panel mt-4 space-y-4 p-5 sm:p-6">
        <p role="status" className="text-muted">{note || `Enter the code we sent to ${email}.`}</p>
        <div>
          <label className="label" htmlFor="code">6-digit code</label>
          <input id="code" className="field text-center text-2xl tracking-[0.4em]" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" title="The 6 digits from the email" required autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
        </div>
        {error && <p role="alert" className="text-sm font-medium text-chilli">{error}</p>}
        <button className="btn-main w-full" disabled={busy}>{busy ? "One moment…" : "Verify email"}</button>
        <div className="flex flex-wrap justify-between gap-x-4">
          <button type="button" className="min-h-11 font-semibold text-accent underline underline-offset-4" disabled={busy} onClick={() => send("login")}>Send a new code</button>
          <button type="button" className="min-h-11 font-semibold text-accent underline underline-offset-4" disabled={busy} onClick={() => { setCode(null); setError(""); }}>Change email</button>
        </div>
      </form>
    </main>
    </>
  );

  return (
    <>
    <TopBar />
    <main className="mx-auto max-w-lg px-4 pt-6 pb-12">
      <div className="mb-4 flex -space-x-3">{["Masala Dosa", "Veg Dum Biryani", "Paneer Butter Masala", "Gulab Jamun"].map((d) => <DishArt key={d} name={d} size={64} />)}</div>
      <h1 className="text-4xl font-semibold tracking-tight text-balance">Tell Genie what you feel like eating</h1>
      <p className="mt-2 text-muted">It finds the dish, checks it against your diet and allergies, and orders only after you say yes.</p>
      {ask && <p className="note mt-3">Your message is saved for after this step: {ask}</p>}
      <button className="mt-3 min-h-10 font-semibold text-accent underline underline-offset-4" onClick={() => { setMode(signup ? "login" : "signup"); setError(""); }}>
        {signup ? "I already have an account" : "Create a new account"}
      </button>
      <form onSubmit={(e) => { e.preventDefault(); send(mode, signup ? toBody(profile) : {}); }} className="panel mt-3 space-y-4 p-5 sm:p-6">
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
    </main>
    </>
  );
}
