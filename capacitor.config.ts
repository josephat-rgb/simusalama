import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "tz.simusalama.app",
  appName: "SimuSalama",
  webDir: "dist",
  bundledWebRuntime: false,
  server: {
    androidScheme: "https",
    // Load the live Vercel app so web deployments reach installed APK users.
    url: "https://simusalama.vercel.app",
    cleartext: false
  }
};

export default config;
