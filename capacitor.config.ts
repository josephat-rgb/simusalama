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
      defaultChannel: "production",
      autoUpdate: "always",
      autoSplashscreen: true,
      keepUrlPathAfterReload: true,
      appReadyTimeout: 10000,
      statsUrl: ""
    },
    SplashScreen: {
      launchAutoHide: false
    }
  }
};

export default config;
