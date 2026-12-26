// Browser speech only: no audio passes through Twiggy's servers.
type Recognition = {
  lang: string; interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start(): void; stop(): void;
};
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

export function canListen() {
  const w = window as unknown as SpeechWindow;
  return Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition);
}

export function listen(lang: string, on: { text: (t: string, final: boolean) => void; error: (m: string) => void; end: () => void }) {
  const w = window as unknown as SpeechWindow;
  const rec = new (w.SpeechRecognition ?? w.webkitSpeechRecognition)!();
  rec.lang = lang;
  rec.interimResults = true;
  rec.onresult = (e) => {
    const results = Array.from(e.results);
    on.text(results.map((r) => r[0].transcript).join(""), results.every((r) => r.isFinal));
  };
  rec.onerror = (e) => {
    if (e.error === "aborted") return;
    on.error(e.error === "not-allowed" ? "Allow the microphone in your browser to speak your order." : "I did not catch that. Try again or type it.");
  };
  rec.onend = on.end;
  window.speechSynthesis?.cancel();
  rec.start();
  return () => rec.stop();
}

export function speak(text: string, lang: string) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/₹\s?(\d+)/g, "$1 rupees").replace(/[*_#]/g, ""));
  u.lang = lang;
  window.speechSynthesis.speak(u);
}
