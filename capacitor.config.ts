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
      // CI pins this to the exact web bundle embedded in each native APK.
      version: process.env.SIMUSALAMA_BUNDLE_VERSION || "0.0.0",
      autoUpdate: "off",
      appReadyTimeout: 10000,
      autoDeleteFailed: true,
      autoDeletePrevious: true,
      resetWhenUpdate: true,
      keepUrlPathAfterReload: true,
      statsUrl: ""
    },
    SplashScreen: {
      launchAutoHide: true
    }
  }
};

export default config;
