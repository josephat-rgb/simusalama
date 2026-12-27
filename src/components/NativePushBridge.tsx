import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { PushNotifications, type Token, type PushNotificationSchema, type ActionPerformed } from "@capacitor/push-notifications";
import { auth } from "../firebase";
import { getTrackingDeviceId } from "../lib/trackingDevice";

type Notice = { title: string; body: string; requestId: string };
function publishStatus(message: string) {
  window.dispatchEvent(new CustomEvent("simusalama:push-status", { detail: { message } }));
}

export default function NativePushBridge() {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    let registering = false;
    const listeners: Array<{ remove: () => Promise<void> }> = [];
    const registerToken = async (token: Token) => {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Ingia kwenye akaunti kabla ya kusajili push token.");
      const response = await fetch("/api/push-register", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await currentUser.getIdToken()}` },
        body: JSON.stringify({ token: token.value, deviceId: getTrackingDeviceId(), platform: "android" }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || "Push token registration failed");
      publishStatus("Push Notifications zimewashwa kwenye kifaa hiki.");
    };
    const openRequest = (data: Record<string, unknown>) => {
      if (data.type === "tracking_consent_request" && data.requestId) {
        window.location.assign("/tracking-consent?requestId=" + encodeURIComponent(String(data.requestId)));
      }
    };
    const activate = async () => {
      if (registering || disposed) return;
      registering = true;
      try {
        let permission = await PushNotifications.checkPermissions();
        if (permission.receive !== "granted") permission = await PushNotifications.requestPermissions();
        if (permission.receive !== "granted") {
          publishStatus("Ruhusa ya notifications imekataliwa. Iwashe kwenye mipangilio ya Android.");
          return;
        }
        await PushNotifications.createChannel({
          id: "simusalama-security",
          name: "Usalama na maombi ya SimuSalama",
          description: "Maombi ya Live Location na taarifa muhimu za usalama",
          importance: 5,
          visibility: 1,
          sound: "default",
        });
        await PushNotifications.register();
        publishStatus("Usajili wa Push Notifications unaendelea...");
      } catch (error) {
        console.error("Could not enable native push notifications", error);
        publishStatus("Imeshindikana kuwasha Push Notifications. Kagua intaneti na ruhusa za Android.");
      } finally {
        registering = false;
      }
    };
    const setup = async () => {
      try {
        listeners.push(await PushNotifications.addListener("registration", (token) => {
          void registerToken(token).catch((error) => {
            console.error("Could not save FCM token", error);
            publishStatus("FCM token imepatikana lakini server haikuisajili.");
          });
        }));
        listeners.push(await PushNotifications.addListener("registrationError", (error) => {
          console.error("Native push registration error", error);
          publishStatus("Firebase FCM imeshindwa kusajili kifaa hiki.");
        }));
        listeners.push(await PushNotifications.addListener("pushNotificationReceived", (notification: PushNotificationSchema) => {
          const data = notification.data || {};
          if (data.type === "tracking_consent_request" && data.requestId) {
            setNotice({
              title: notification.title || "Ombi la Live Location",
              body: notification.body || "Fungua ili uchague Kubali au Kataa.",
              requestId: String(data.requestId),
            });
          }
        }));
        listeners.push(await PushNotifications.addListener("pushNotificationActionPerformed", (action: ActionPerformed) => {
          openRequest((action.notification.data || {}) as Record<string, unknown>);
        }));
        if (disposed) return;
        window.addEventListener("simusalama:enable-push", activate);
        const permission = await PushNotifications.checkPermissions();
        if (permission.receive === "granted") await activate();
      } catch (error) {
        console.error("Could not initialize native push listeners", error);
      }
    };
    void setup();
    return () => {
      disposed = true;
      window.removeEventListener("simusalama:enable-push", activate);
      void Promise.all(listeners.map((listener) => listener.remove()));
    };
  }, []);
  if (!notice) return null;
  return (
    <div className="fixed bottom-4 left-4 right-4 z-[10000] rounded-2xl border border-cyan-300 bg-slate-950 p-4 text-white shadow-2xl">
      <p className="font-bold">{notice.title}</p>
      <p className="mt-1 text-sm text-slate-200">{notice.body}</p>
      <div className="mt-3 flex gap-2">
        <button onClick={() => window.location.assign("/tracking-consent?requestId=" + encodeURIComponent(notice.requestId))} className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-bold">Fungua Ombi</button>
        <button onClick={() => setNotice(null)} className="rounded-lg bg-slate-700 px-4 py-2 text-sm">Funga</button>
      </div>
    </div>
  );
}
