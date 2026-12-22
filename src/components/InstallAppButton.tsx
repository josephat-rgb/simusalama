import { Capacitor } from "@capacitor/core";

export default function InstallAppButton() {
  // The native Android APK has the Capacitor bridge. Hide the download prompt
  // inside that installed app; never invoke the browser's PWA install flow.
  if (Capacitor.isNativePlatform()) return null;

  return (
    <section className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-4">
      <div className="flex items-center gap-3">
        <span className="text-3xl" aria-hidden="true">📲</span>
        <div className="min-w-0">
          <h2 className="font-bold text-blue-950">SimuSalama App</h2>
          <p className="text-sm text-blue-800">Pakua app halisi ya Android na isakinishe kwenye simu yako.</p>
        </div>
      </div>
      <a
        href="/downloads/SimuSalama.apk"
        download="SimuSalama.apk"
        className="block w-full mt-3 bg-blue-800 text-center text-white font-bold py-3 rounded-xl"
      >
        PAKUA APP YA ANDROID (APK)
      </a>
      <p className="mt-2 text-xs text-blue-900">Baada ya kupakua, fungua faili la APK na uruhusu usakinishaji ikiwa simu itauliza. Ukifungua SimuSalama iliyosakinishwa, kitufe hiki hakitaonekana ndani ya app.</p>
    </section>
  );
}
