import { useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { addDoc, collection, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { isValidImei } from "../lib/imei";
import { auth, db } from "../firebase";
import { getTrackingDeviceId } from "../lib/trackingDevice";

type HeartbeatPhone = {
  id: string;
  collectionName: "phones" | "lostPhones";
  recordRefs: { collectionName: "phones" | "lostPhones"; id: string }[];
  imei: string;
  ownerId: string;
  userId: string;
  trackingDeviceId?: string;
  trackingStatus?: string;
  status?: string;
  liveLocationConsent?: boolean;
};

type PendingPoint = {
  imei: string;
  phoneId: string;
  ownerId: string;
  userId: string;
  latitude: number;
  longitude: number;
  locationText: string;
  battery: number | null;
  accuracy: number | null;
  createdAt: string;
  recordRefs: { collectionName: "phones" | "lostPhones"; id: string }[];
  source: "app-heartbeat";
  status: "pending";
};

const QUEUE_PREFIX = "SIMU_YANGU_PENDING_LOCATIONS_";
const isInstalledApp = () => window.matchMedia("(display-mode: standalone)").matches
  || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

function readQueue(userId: string): PendingPoint[] {
  try {
    return JSON.parse(localStorage.getItem(`${QUEUE_PREFIX}${userId}`) || "[]");
  } catch {
    return [];
  }
}

async function getBatteryPercent(): Promise<number | null> {
  try {
    const batteryApi = navigator as Navigator & { getBattery?: () => Promise<{ level: number }> };
    const battery = await batteryApi.getBattery?.();
    return battery ? Math.round(battery.level * 100) : null;
  } catch {
    return null;
  }
}

async function loadOwnedPhones(userId: string): Promise<HeartbeatPhone[]> {
  const trackingDeviceId = getTrackingDeviceId();
  const collections = ["phones", "lostPhones"] as const;
  const records = await Promise.all(collections.map(async (name) => {
    const [byUserId, byOwnerId] = await Promise.all([
      getDocs(query(collection(db, name), where("userId", "==", userId))),
      getDocs(query(collection(db, name), where("ownerId", "==", userId))),
    ]);
    return [...new Map([...byUserId.docs, ...byOwnerId.docs].map((snapshot) => [snapshot.id, snapshot])).values()].map((snapshot) => ({
      id: snapshot.id,
      collectionName: name,
      ...snapshot.data(),
      userId,
      ownerId: userId,
      recordRefs: [{ collectionName: name, id: snapshot.id }],
    } as HeartbeatPhone));
  }));
  const uniqueByImei = new Map<string, HeartbeatPhone>();
  for (const phone of records.flat()) {
    if (!isValidImei(phone.imei) || phone.liveLocationConsent !== true || phone.trackingDeviceId !== trackingDeviceId || phone.status === "found" || phone.status === "blocked") continue;
    const previous = uniqueByImei.get(phone.imei);
    const recordRefs = [...(previous?.recordRefs || []), ...phone.recordRefs];
    const isActive = phone.trackingStatus === "active" || phone.status === "tracking";
    const previousActive = previous?.trackingStatus === "active" || previous?.status === "tracking";
    if (!previous || (isActive && !previousActive) || namePriority(phone.collectionName) < namePriority(previous.collectionName)) {
      phone.recordRefs = recordRefs;
      uniqueByImei.set(phone.imei, phone);
    } else {
      previous.recordRefs = recordRefs;
    }
  }
  return [...uniqueByImei.values()].filter((phone) =>
    phone.trackingStatus === "active"
      || phone.status === "tracking"
      || phone.status === "registered",
  );
}

function namePriority(collectionName: "phones" | "lostPhones") {
  return collectionName === "phones" ? 0 : 1;
}

async function updatePhoneLocation(point: PendingPoint) {
  const updates = await Promise.allSettled((point.recordRefs || []).map(({ collectionName, id }) =>
    updateDoc(doc(db, collectionName, id), {
      latitude: point.latitude,
      longitude: point.longitude,
      location: point.locationText,
      lastLocation: point.locationText,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  ));
  updates.filter((result) => result.status === "rejected").forEach((result) => {
    if (result.status === "rejected") console.error("Could not update phone's latest location", result.reason);
  });
  try {
    await setDoc(doc(db, "live_locations", point.userId), {
      userId: point.userId,
      phoneId: point.phoneId,
      imei: point.imei,
      lat: point.latitude,
      lng: point.longitude,
      latitude: point.latitude,
      longitude: point.longitude,
      accuracy: point.accuracy,
      battery: point.battery,
      sharing: true,
      consent: true,
      source: "consented-app-heartbeat",
      updatedAt: serverTimestamp(),
    }, { merge: true });
  } catch (error) {
    console.error("Could not publish consented live location heartbeat", error);
  }
}

async function flushQueue(userId: string, allowedPhoneIds: Set<string>) {
  if (!navigator.onLine) return;
  const queueKey = `${QUEUE_PREFIX}${userId}`;
  const pending = readQueue(userId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const remaining: PendingPoint[] = [];
  for (const point of pending) {
    // Drop queued GPS points if consent was revoked or the IMEI is no longer eligible.
    if (!allowedPhoneIds.has(point.phoneId)) continue;
    try {
      const { status: _status, createdAt, recordRefs, ...fields } = point;
      await addDoc(collection(db, "locationHistory"), {
        ...fields,
        createdAt: serverTimestamp(),
        capturedAt: new Date(createdAt),
        source: "app-heartbeat",
        status: "sent",
      });
      await updatePhoneLocation({ ...point, recordRefs: recordRefs || [] });
    } catch (error) {
      console.error("Could not sync queued location point", error);
      remaining.push(point);
    }
  }
  localStorage.setItem(queueKey, JSON.stringify(remaining));
}

export default function LocationHeartbeat() {
  useEffect(() => {
    let active = true;
    let busy = false;
    let userId = "";
    let timer: number | undefined;

    const heartbeat = async () => {
      if (!active || busy || !userId || !isInstalledApp()) return;
      busy = true;
      try {
        const phones = await loadOwnedPhones(userId);
        const allowedPhoneIds = new Set(phones.map((phone) => phone.id));
        await flushQueue(userId, allowedPhoneIds);
        if (!phones.length) return;
        const duePhones = phones.filter((phone) => {
          const previous = Number(localStorage.getItem(`SIMU_YANGU_LAST_POINT_${phone.id}`) || 0);
          const period = phone.liveLocationConsent || phone.trackingStatus === "active" || phone.status === "tracking"
            ? 15 * 60 * 1000 : 3 * 60 * 60 * 1000;
          return Date.now() - previous >= period;
        });
        if (!duePhones.length) return;

        await new Promise<void>((resolve) => {
          navigator.geolocation.getCurrentPosition(async (position) => {
            const battery = await getBatteryPercent();
            for (const phone of duePhones) {
              const point: PendingPoint = {
                imei: phone.imei,
                phoneId: phone.id,
                ownerId: phone.ownerId,
                userId: phone.userId,
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                locationText: `${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)}`,
                battery,
                accuracy: position.coords.accuracy,
                createdAt: new Date().toISOString(),
                recordRefs: phone.recordRefs,
                source: "app-heartbeat",
                status: "pending",
              };
              try {
                if (!navigator.onLine) throw new Error("Offline");
                const { status: _status, createdAt, recordRefs, ...fields } = point;
                await addDoc(collection(db, "locationHistory"), {
                  ...fields,
                  createdAt: serverTimestamp(),
                  capturedAt: new Date(createdAt),
                  source: "app-heartbeat",
                  status: "sent",
                });
                await updatePhoneLocation({ ...point, recordRefs });
                localStorage.setItem(`SIMU_YANGU_LAST_POINT_${phone.id}`, String(Date.now()));
              } catch (error) {
                console.warn("Saving location locally until the phone is online", error);
                const queue = readQueue(userId);
                queue.push(point);
                localStorage.setItem(`${QUEUE_PREFIX}${userId}`, JSON.stringify(queue));
                localStorage.setItem(`SIMU_YANGU_LAST_POINT_${phone.id}`, String(Date.now()));
              }
            }
            resolve();
          }, (error) => {
            console.warn("Location heartbeat unavailable", error.message);
            resolve();
          }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
        });
      } catch (error) {
        console.error("Location heartbeat failed", error);
      } finally {
        busy = false;
      }
    };

    const startForUser = (id: string) => {
      userId = id;
      if (timer) window.clearInterval(timer);
      void heartbeat();
      timer = window.setInterval(() => void heartbeat(), 15 * 60_000);
    };
    const unsub = onAuthStateChanged(auth, (user) => {
      userId = user?.uid || "";
      if (timer) window.clearInterval(timer);
      if (userId) startForUser(userId);
    });
    const onOnline = () => { void heartbeat(); };
    window.addEventListener("online", onOnline);

    return () => {
      active = false;
      if (timer) window.clearInterval(timer);
      window.removeEventListener("online", onOnline);
      unsub();
    };
  }, []);

  return null;
}
