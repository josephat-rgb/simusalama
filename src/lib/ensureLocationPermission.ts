import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";

export async function ensureLocationPermission(): Promise<boolean> {
  try {
    if (Capacitor.isNativePlatform()) {
      let permissions = await Geolocation.checkPermissions();
      if (permissions.location !== "granted") {
        permissions = await Geolocation.requestPermissions();
      }
      return permissions.location === "granted";
    }
    if (!navigator.geolocation) return false;
    return await new Promise<boolean>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        () => resolve(true),
        () => resolve(false),
        { enableHighAccuracy: false, maximumAge: 60000, timeout: 12000 },
      );
    });
  } catch (error) {
    console.warn("Location permission was not granted", error);
    return false;
  }
}
