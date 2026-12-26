import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater } from "@capgo/capacitor-updater";
import { startNativeOtaUpdateChecks } from "./lib/ota-updater";
import App from "./App";
import PushNotificationsBridge from "./components/PushNotificationsBridge";
import "./index.css";
import { AuthProvider } from "./context/AuthContext";
import { LanguageProvider } from "./context/LanguageContext";

function NativeStartup() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    // Mark the bundle healthy only after React has mounted successfully.
    CapacitorUpdater.notifyAppReady().catch((error) => {
      console.warn("SimuSalama updater readiness check failed:", error);
    });
    startNativeOtaUpdateChecks();
  }, []);

  return null;
}

if (Capacitor.isNativePlatform()) {
  // CapacitorUpdater owns native bundle storage. Remove any older PWA service worker
  // and its app-shell cache so they cannot serve stale files over an OTA bundle.
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.getRegistrations()
      .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
      .catch((error) => console.warn("SimuSalama native service-worker cleanup failed:", error));
  }
  if ("caches" in window) {
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith("simu-yangu-")).map((key) => caches.delete(key))
      ))
      .catch((error) => console.warn("SimuSalama native cache cleanup failed:", error));
  }
} else if ("serviceWorker" in navigator) {
  // Keep offline PWA caching for browsers; native APK updates use CapacitorUpdater.
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.warn("SimuSalama offline cache registration failed:", error);
    });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AuthProvider>
      <LanguageProvider>
        <NativeStartup />
        <PushNotificationsBridge />
        <App />
      </LanguageProvider>
    </AuthProvider>
  </React.StrictMode>
);
