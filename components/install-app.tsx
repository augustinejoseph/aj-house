"use client";
import { useEffect, useState } from "react";
type InstallPrompt = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
export default function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(true);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(display-mode: standalone)");
    setInstalled(
      media.matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    );
    const available = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const done = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", available);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", available);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  if (installed) return null;
  return (
    <section className="install-panel">
      <div>
        <strong>Keep your house hunt close.</strong>
        <p>Install aj-house for a home-screen shortcut and offline browsing.</p>
        {help && (
          <p role="status">
            On iPhone or iPad, open in Safari, tap Share, then Add to Home
            Screen. On Android or desktop, use your browser menu and choose
            Install app or Add to Home screen. Installation needs HTTPS or
            localhost.
          </p>
        )}
      </div>
      <button
        onClick={async () => {
          if (prompt) {
            await prompt.prompt();
            await prompt.userChoice;
            setPrompt(null);
          } else setHelp((value) => !value);
        }}
      >
        Install app ↗
      </button>
    </section>
  );
}
