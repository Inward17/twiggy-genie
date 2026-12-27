import type { Metadata, Viewport } from "next";
import { Baloo_2, Mukta } from "next/font/google";
import "./globals.css";

// Both cover Devanagari, because Genie also answers in Hindi.
const baloo = Baloo_2({ variable: "--font-baloo", subsets: ["latin", "devanagari"] });
const mukta = Mukta({ variable: "--font-mukta", subsets: ["latin", "devanagari"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food by chatting. Your diet and allergies are always respected.",
};

export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content", // the message box stays above the phone keyboard
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#1b1021" }],
};

// Runs before the first paint, so the page never flashes in the wrong theme or repeats the opening screen on a refresh.
const theme = `try{var t=localStorage.getItem("theme")}catch(e){}document.documentElement.dataset.theme=t||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");try{if(sessionStorage.getItem("opened"))document.documentElement.dataset.opened=""}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${baloo.variable} ${mukta.variable} h-full antialiased`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
