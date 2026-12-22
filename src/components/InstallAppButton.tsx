import { useEffect, useState } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function isAppInstalled() {
  return window.matchMedia("(display-mode: standalone)").matches
    || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

export default function InstallAppButton() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setInstalled(isAppInstalled());
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  const install = async () => {
    if (!installPrompt) return;
    setBusy(true);
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") setInstallPrompt(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-4">
      <div className="flex items-center gap-3">
        <span className="text-3xl" aria-hidden="true">📲</span>
        <div className="min-w-0">
          <h2 className="font-bold text-blue-950">SimuSalama App</h2>
          <p className="text-sm text-blue-800">Sakinisha app kwenye simu yako ili ifunguke haraka na iwe rahisi kuitumia.</p>
        </div>
      </div>
      {installPrompt ? (
        <button type="button" onClick={() => void install()} disabled={busy} className="block w-full mt-3 bg-blue-800 text-center text-white font-bold py-3 rounded-xl disabled:opacity-60">
          {busy ? "Inasakinisha..." : "INSTALL APP"}
        </button>
      ) : (
        <p className="mt-3 text-xs text-blue-900">Ikiwa kitufe hakijaonekana, fungua menyu ya Chrome (alama ⋮) kisha chagua “Install app” au “Add to Home screen”. Kitufe hiki kitaondoka baada ya app kusakinishwa.</p>
      )}
    </section>
  );
}
