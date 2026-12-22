import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "tz.simusalama.app",
  appName: "SimuSalama",
  webDir: "dist",
  bundledWebRuntime: false,
  server: {
    androidScheme: "https",
    // Load the confirmed production Vercel app so installed APK users reach SimuSalama.
    url: "https://simusalamatz.vercel.app",
    cleartext: false
  }
};

export default config;
