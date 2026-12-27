import { cookies } from "next/headers";
import { Home } from "@/components/Home";

export default async function Page() {
  return <Home cookie={(await cookies()).has("twiggy_session")} />;
}
