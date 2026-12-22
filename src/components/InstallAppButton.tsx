import { Capacitor } from "@capacitor/core";

export default function InstallAppButton() {
  const isStandalone = typeof window !== "undefined" && (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );

  // APK / PWA already installed: do not show an install action inside it.
  if (Capacitor.isNativePlatform() || isStandalone) return null;

  return (
    <section className="mt-4">
      <a
        href="/downloads/SimuSalama.apk"
        download="SimuSalama.apk"
        aria-label="Install SimuSalama"
        className="block w-full bg-blue-800 text-center text-white font-bold py-3 rounded-xl"
      >
        INSTALL
      </a>
    </section>
  );
}
