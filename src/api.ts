import { Capacitor } from "@capacitor/core";

// Native Android bundles run from a local WebView origin, not the website origin.
// Send protected server requests to the live SimuSalama API in native builds.
const API_ORIGIN = Capacitor.isNativePlatform()
  ? "https://simusalama-beta.vercel.app"
  : "";

export function apiUrl(path: string): string {
  return API_ORIGIN + (path.startsWith("/") ? path : "/" + path);
}
