import { Capacitor } from "@capacitor/core";

// Firebase remains the source of truth for identity and application data.
// Native-only privileged/server operations still require a trusted HTTPS API.
// Keep the current Vercel origin as a compatibility fallback so existing
// Google Cloud OAuth, App Check, API restrictions and callback allowlists remain valid.
const LEGACY_API_ORIGIN = "https://simusalama-beta.vercel.app";
const configuredApiOrigin = String(import.meta.env.VITE_SIMUSALAMA_API_ORIGIN || "").trim();

function normalizeOrigin(value: string): string {
  return value.replace(/\\/+$/, "");
}

const API_ORIGIN = Capacitor.isNativePlatform()
  ? normalizeOrigin(configuredApiOrigin || LEGACY_API_ORIGIN)
  : "";

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : "/" + path;
  return API_ORIGIN + normalizedPath;
}

// Exposed for diagnostics/settings without leaking secrets (the origin is public).
export function getApiOrigin(): string {
  return API_ORIGIN;
}
