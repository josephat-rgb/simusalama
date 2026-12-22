import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater } from "@capgo/capacitor-updater";
import App from "./App";
import "./index.css";
import { AuthProvider } from "./context/AuthContext";

function UpdaterReady() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    CapacitorUpdater.notifyAppReady().catch((error) => {
      console.warn("SimuSalama updater readiness check failed:", error);
    });
  }, []);

  return null;
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.warn("SimuSalama offline cache registration failed:", error);
    });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AuthProvider>
      <UpdaterReady />
      <App />
    </AuthProvider>
  </React.StrictMode>
);
