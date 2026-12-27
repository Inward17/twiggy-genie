"use client";

import { useEffect, useState } from "react";
import { AuthForm } from "@/components/AuthForm";
import { Chat } from "@/components/Chat";
import { HomeBones, Splash } from "@/components/Loading";
import { api, ApiError, type Me } from "@/lib/api";

export default function Home() {
  const [me, setMe] = useState<Me | null | undefined>();
  const [error, setError] = useState("");
  useEffect(() => {
    api<Me>("/me").then(setMe).catch((e) => (e instanceof ApiError && e.status === 401 ? setMe(null) : setError(e instanceof ApiError && e.status === 429 ? e.message : "Twiggy cannot be reached right now.")));
  }, []);

  return (
    <>
      <Splash ready={!!error || me !== undefined} />
      {error ? (
        <div className="space-y-4 p-8 text-center"><p role="alert">{error}</p><button className="btn-main" onClick={() => location.reload()}>Try again</button></div>
      ) : me === undefined ? <HomeBones /> : me ? <Chat me={me} onLogout={() => setMe(null)} /> : <AuthForm onDone={setMe} />}
    </>
  );
}
