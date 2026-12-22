import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "tz.simusalama.app",
  appName: "SimuSalama",
  webDir: "dist",
  bundledWebRuntime: false,
  server: {
    androidScheme: "https",
    cleartext: false
  },
  plugins: {
    CapacitorUpdater: {
      appId: "tz.simusalama.app",
      updateUrl: "https://simusalamatz.vercel.app/api/ota-update",
      autoUpdate: "always",
      autoSplashscreen: true,
      keepUrlPathAfterReload: true,
      appReadyTimeout: 10000,
      responseTimeout: 20,
      periodCheckDelay: 600,
      autoDeleteFailed: true,
      autoDeletePrevious: true,
      resetWhenUpdate: true,
      statsUrl: ""
    },
    SplashScreen: {
      launchAutoHide: false
    }
  }
};

export default config;
