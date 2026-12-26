"use client";

import { useEffect, useState } from "react";
import { AuthForm } from "@/components/AuthForm";
import { Chat } from "@/components/Chat";
import { api, ApiError, type Me } from "@/lib/api";

export default function Home() {
  const [me, setMe] = useState<Me | null | undefined>();
  const [error, setError] = useState(false);
  useEffect(() => {
    api<Me>("/me").then(setMe).catch((e) => (e instanceof ApiError && e.status === 401 ? setMe(null) : setError(true)));
  }, []);

  if (error) return <p role="alert" className="p-8 text-center">Twiggy cannot be reached right now. Please refresh in a moment.</p>;
  if (me === undefined) return <p className="p-8 text-center text-muted">Loading…</p>;
  return me ? <Chat me={me} onLogout={() => setMe(null)} /> : <AuthForm onDone={setMe} />;
}
