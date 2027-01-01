import { useEffect } from "react";
import { registerPlugin } from "@capacitor/core";
import { apiUrl } from "../api";
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { LocalNotifications } from "@capacitor/local-notifications";
import { useAuth } from "../context/AuthContext";
import { getAppCheckToken } from "../firebase";
import { getTrackingDeviceId } from "../lib/trackingDevice";

async function savePushToken(token: string, userIdToken: string, deviceId: string) {
  const appCheck = await getAppCheckToken();
  const response = await fetch(apiUrl("/api/device-push"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userIdToken}`,
      ...(appCheck ? { "X-Firebase-AppCheck": appCheck } : {})
    },
    body: JSON.stringify({ operation: "register-token", token, deviceId })
  });
  if (!response.ok) throw new Error("Push token registration failed");
}

type NativeGpsStatus = { isDeviceOwner: boolean; locationEnabled: boolean; supportedRemoteLocationControl: boolean };
const NativeGpsControl = registerPlugin<{
  getDeviceManagementStatus(): Promise<NativeGpsStatus>;
  setLocationEnabled(options: { enabled: boolean }): Promise<NativeGpsStatus & { verified?: boolean }>;
}>("OfflineLocationSync");

async function reportGpsCommand(commandId: string, deviceId: string, result: "success" | "failed", locationEnabled: boolean, reason: string, user: any) {
  const idToken = await user.getIdToken();
  const appCheck = await getAppCheckToken();
  const response = await fetch(apiUrl("/api/device-push"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}`, ...(appCheck ? { "X-Firebase-AppCheck": appCheck } : {}) },
    body: JSON.stringify({ operation: "complete-gps-command", commandId, deviceId, result, locationEnabled, reason })
  });
  if (!response.ok) throw new Error("GPS command result upload failed");
}

async function executeRemoteGpsCommand(data: Record<string, any>, user: any, deviceId: string) {
  const commandId = typeof data.commandId === "string" ? data.commandId : "";
  if (!commandId || data.command !== "ENABLE_GPS" || data.targetDeviceId !== deviceId || !user) return;
  let result: "success" | "failed" = "failed";
  let locationEnabled = false;
  let reason = "execution_failed";
  try {
    const status = await NativeGpsControl.getDeviceManagementStatus();
    if (status.locationEnabled) {
      result = "success"; locationEnabled = true; reason = "already_enabled";
    } else if (!status.isDeviceOwner || !status.supportedRemoteLocationControl) {
      reason = !status.isDeviceOwner ? "device_owner_required" : "android_version_unsupported";
    } else {
      const applied = await NativeGpsControl.setLocationEnabled({ enabled: true });
      locationEnabled = applied.locationEnabled === true;
      if (locationEnabled && applied.verified === true) {
        result = "success"; reason = "enabled_and_verified";
      } else {
        reason = "android_did_not_confirm_location_enabled";
      }
    }
  } catch (error) {
    reason = error instanceof Error ? error.message.slice(0, 150) : "android_rejected_command";
    try {
      locationEnabled = (await NativeGpsControl.getDeviceManagementStatus()).locationEnabled === true;
      if (locationEnabled) { result = "success"; reason = "location_enabled_verified"; }
    } catch { /* retain the explicit failed result */ }
  }
  await reportGpsCommand(commandId, deviceId, result, locationEnabled, reason, user);
}

export default function PushNotificationsBridge() {
  const { user } = useAuth();

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
    let active = true;
    const listeners: Array<{ remove: () => Promise<void> }> = [];
    const deviceId = getTrackingDeviceId();

    const start = async () => {
      try {
        const permission = await PushNotifications.checkPermissions();
        const granted = permission.receive === "granted"
          ? permission
          : await PushNotifications.requestPermissions();
        if (!active || granted.receive !== "granted") return;

        await PushNotifications.createChannel({
          id: "simusalama_requests",
          name: "Maombi ya SimuSalama",
          description: "Maombi ya ruhusa na tahadhari muhimu",
          importance: 5,
          visibility: 1,
          sound: "default"
        });

        const localPermission = await LocalNotifications.checkPermissions();
        if (localPermission.display !== "granted") await LocalNotifications.requestPermissions();
        await LocalNotifications.createChannel({
          id: "simusalama_requests",
          name: "Maombi ya SimuSalama",
          description: "Maombi ya ruhusa na tahadhari muhimu",
          importance: 5,
          visibility: 1,
          sound: "default"
        });

        listeners.push(await PushNotifications.addListener("pushNotificationReceived", async (notification) => {
          if (!active) return;
          const payload = notification.data || {};
          if (payload.type === "remote_gps_command") {
            try {
              await executeRemoteGpsCommand(payload, user, deviceId);
            } catch (error) {
              console.error("SimuSalama remote GPS command could not be completed:", error);
            }
            return;
          }
          try {
            await LocalNotifications.schedule({
              notifications: [{
                id: Math.floor(Date.now() % 2147483647),
                title: notification.title || "SimuSalama",
                body: notification.body || "Una taarifa mpya.",
                channelId: "simusalama_requests",
                extra: notification.data || {},
                schedule: { at: new Date(Date.now() + 500) }
              }]
            });
          } catch (error) {
            console.error("SimuSalama could not display a foreground push:", error);
          }
        }));

        listeners.push(await LocalNotifications.addListener("localNotificationActionPerformed", (event) => {
          const data = event.notification.extra || {};
          const route = typeof data.route === "string" && data.route.startsWith("/") ? data.route : "/notifications";
          const requestId = typeof data.requestId === "string" ? data.requestId : "";
          const destination = requestId ? route + "?requestId=" + encodeURIComponent(requestId) : route;
          if (!user) sessionStorage.setItem("SIMUSALAMA_PENDING_PUSH_ROUTE", destination);
          window.location.assign(destination);
        }));

        listeners.push(await PushNotifications.addListener("registration", async ({ value }) => {
          if (!active || !value || !user) return;
          try {
            const idToken = await user.getIdToken();
            await savePushToken(value, idToken, deviceId);
          } catch (error) {
            console.error("SimuSalama could not register push token:", error);
          }
        }));

        listeners.push(await PushNotifications.addListener("registrationError", (error) => {
          console.error("SimuSalama FCM registration error:", error);
        }));

        listeners.push(await PushNotifications.addListener("pushNotificationActionPerformed", (event) => {
          const data = event.notification.data || {};
          const route = typeof data.route === "string" && data.route.startsWith("/") ? data.route : "/notifications";
          const requestId = typeof data.requestId === "string" ? data.requestId : "";
          const destination = requestId ? route + "?requestId=" + encodeURIComponent(requestId) : route;
          if (!user) sessionStorage.setItem("SIMUSALAMA_PENDING_PUSH_ROUTE", destination);
          window.location.assign(destination);
        }));

        await PushNotifications.register();
      } catch (error) {
        console.error("SimuSalama push setup failed:", error);
      }
    };

    void start();
    return () => {
      active = false;
      void Promise.all(listeners.map((listener) => listener.remove()));
    };
  }, [user?.uid]);

  return null;
}
