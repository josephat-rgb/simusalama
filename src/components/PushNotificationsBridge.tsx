import { useEffect } from "react";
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
