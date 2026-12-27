"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiError, type Me } from "@/lib/api";
import { AuthForm } from "./AuthForm";
import { Chat } from "./Chat";
import { Landing } from "./Landing";
import { HomeBones, Splash } from "./Loading";

/** `cookie` is only a hint for the first paint. The server still checks the session. */
export function Home({ cookie }: { cookie: boolean }) {
  const [me, setMe] = useState<Me | null | undefined>(cookie ? undefined : null);
  const [error, setError] = useState("");
  const [ask, setAsk] = useState(""); // typed on the landing page, put in the message box after sign-up
  const params = useSearchParams();
  const router = useRouter();
  const start = params.get("start");
  useEffect(() => {
    if (!cookie) return;
    api<Me>("/me").then(setMe).catch((e) => (e instanceof ApiError && e.status === 401 ? setMe(null) : setError(e instanceof ApiError && e.status === 429 ? e.message : "Twiggy cannot be reached right now.")));
  }, [cookie]);

  let view;
  if (error) view = <div className="space-y-4 p-8 text-center"><p role="alert">{error}</p><button className="btn-main" onClick={() => location.reload()}>Try again</button></div>;
  else if (me === undefined) view = <HomeBones />;
  else if (me) view = <Chat me={me} ask={ask} onLogout={() => setMe(null)} />;
  else if (!params.size) view = <Landing onAsk={(t) => { setAsk(t); router.push("/?start=signup"); }} />;
  else view = <AuthForm key={start} login={start === "login"} ask={ask} onDone={(m) => { setMe(m); if (start) router.replace("/"); }} />; // other addresses open once signed in

  return <><Splash ready={!!error || me !== undefined} />{view}</>;
}
