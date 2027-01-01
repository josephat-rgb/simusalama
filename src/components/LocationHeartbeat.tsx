import { useEffect } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { BackgroundGeolocationPlugin } from "@capacitor-community/background-geolocation";
import { onAuthStateChanged } from "firebase/auth";
import { LocalNotifications } from "@capacitor/local-notifications";
import {
  collection, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, waitForPendingWrites, where, writeBatch,
} from "firebase/firestore";
import { auth, db } from "../firebase";
import { getTrackingDeviceId } from "../lib/trackingDevice";

const NativeBackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation");

type NativeOfflineLocationSync = {
  setAuth(options: { refreshToken: string }): Promise<void>;
  clearAuth(): Promise<void>;
  enqueue(options: { record: OfflineLocation }): Promise<{ queued: boolean }>;
};
const NativeOfflineLocationSync = registerPlugin<NativeOfflineLocationSync>("OfflineLocationSync");

type PhoneRef = { collectionName: "phones" | "lostPhones"; id: string };
type TrackedPhone = {
  id: string;
  imei: string;
  userId: string;
  ownerId: string;
  trackingDeviceId?: string;
  trackingConsent?: string;
  trackingConsentDeviceId?: string;
  trackingStatus?: string;
  status?: string;
  refs: PhoneRef[];
};

const LAST_POINT_PREFIX = "SIMU_YANGU_LAST_POINT_";
type RadarState = {
  status: "starting" | "background_active" | "waiting_for_fix" | "gps_fix" | "offline_queued" | "syncing" | "live" | "permission_denied" | "gps_unavailable" | "gps_low_accuracy" | "send_failed";
  pending: number;
  lastCapturedAt: number | null;
  lastSentAt: number | null;
  message: string;
  updatedAt: number;
};
const RADAR_KEY = "simusalama:gps-radar:v1";
function getRadarPendingCount() {
  try { return Math.max(0, Number(JSON.parse(localStorage.getItem(RADAR_KEY) || "{}").pending || 0)); }
  catch { return 0; }
}
function publishRadar(patch: Partial<RadarState>) {
  try {
    const previous = JSON.parse(localStorage.getItem(RADAR_KEY) || "{}");
    const next: RadarState = {
      status: previous.status || "starting",
      pending: Number(previous.pending || 0),
      lastCapturedAt: previous.lastCapturedAt || null,
      lastSentAt: previous.lastSentAt || null,
      message: previous.message || "Inasubiri GPS na ruhusa ya ufuatiliaji.",
      updatedAt: Date.now(),
      ...patch,
    };
    localStorage.setItem(RADAR_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("simusalama:gps-radar", { detail: next }));
  } catch (error) {
    console.warn("Could not update local GPS radar telemetry", error);
  }
}


type OfflineLocation = {
  id: string; phoneId: string; imei: string; userId: string; ownerId: string;
  latitude: number; longitude: number; locationText: string; battery: number | null;
  accuracy: number; capturedAt: number; trackingDeviceId: string;
};
const OFFLINE_DB_NAME = "simusalama-location-queue";
const OFFLINE_DB_VERSION = 1;
function openOfflineLocationDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("locations")) {
        const store = db.createObjectStore("locations", { keyPath: "id" });
        store.createIndex("capturedAt", "capturedAt", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
  });
}
async function requestDurableLocationStorage() {
  try {
    // Ask Chromium/WebView not to evict the offline queue under storage pressure.
    const storage = navigator.storage;
    if (storage?.persist && !(await storage.persisted?.())) {
      const granted = await storage.persist();
      if (!granted) console.warn("Android WebView did not grant persistent storage; offline queue remains subject to OS storage policy.");
    }
  } catch (error) {
    console.warn("Could not request persistent storage for the offline GPS queue", error);
  }
}
async function putOfflineLocation(record: OfflineLocation): Promise<number> {
  const db = await openOfflineLocationDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("locations", "readwrite");
      tx.objectStore("locations").put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("Offline location save failed"));
      tx.onabort = () => reject(tx.error || new Error("Offline location save aborted"));
    });
    return await getOfflineLocationCount(db);
  } finally { db.close(); }
}
function getOfflineLocationCount(db: IDBDatabase): Promise<number> {
  return new Promise((resolve, reject) => {
    const request = db.transaction("locations", "readonly").objectStore("locations").count();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
let offlineQueueFlushPromise: Promise<number> | null = null;

async function flushOfflineLocationQueue(phones: TrackedPhone[], deviceId: string): Promise<number> {
  if (offlineQueueFlushPromise) return offlineQueueFlushPromise;
  if (!navigator.onLine || !phones.length) return getRadarPendingCount();

  offlineQueueFlushPromise = (async () => {
    const activePhones = new Map(phones.filter((phone) =>
      phone.trackingConsent === "granted" && phone.trackingStatus === "active"
        && phone.trackingDeviceId === deviceId && phone.trackingConsentDeviceId === deviceId
    ).map((phone) => [phone.id, phone]));
    const idb = await openOfflineLocationDb();
    try {
      const records = await new Promise<OfflineLocation[]>((resolve, reject) => {
        const request = idb.transaction("locations", "readonly").objectStore("locations").getAll();
        request.onsuccess = () => resolve((request.result as OfflineLocation[]).sort((a,b) => a.capturedAt-b.capturedAt));
        request.onerror = () => reject(request.error);
      });

      const valid: OfflineLocation[] = [];
      const staleIds: string[] = [];
      for (const record of records) {
        const phone = activePhones.get(record.phoneId);
        // Consent revocation, IMEI mismatch, or device reassignment invalidates unsent records.
        if (!phone || record.trackingDeviceId !== deviceId || phone.imei !== record.imei) staleIds.push(record.id);
        else valid.push(record);
      }

      // Delete only records that are no longer authorized. Valid records remain
      // in IndexedDB until the corresponding Firestore batch is acknowledged.
      for (let i = 0; i < staleIds.length; i += 400) {
        const tx = idb.transaction("locations", "readwrite");
        for (const id of staleIds.slice(i, i + 400)) tx.objectStore("locations").delete(id);
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error("Could not clear revoked location records"));
          tx.onabort = () => reject(tx.error || new Error("Location cleanup aborted"));
        });
      }

      // Firestore batches reduce round trips. Keep each batch below the 500
      // write limit, and delete local rows only after the server confirms commit.
      for (let i = 0; i < valid.length; i += 100) {
        const chunk = valid.slice(i, i + 100);
        if (!navigator.onLine) break;
        const batch = writeBatch(db);
        for (const record of chunk) {
          batch.set(doc(db, "locationHistory", record.id), {
            phoneId: record.phoneId, imei: record.imei, userId: record.userId, ownerId: record.ownerId,
            latitude: record.latitude, longitude: record.longitude, locationText: record.locationText,
            battery: record.battery, accuracy: record.accuracy,
            source: Capacitor.isNativePlatform() ? "android-background-gps" : "consented-live-gps",
            status: "received", capturedAt: new Date(record.capturedAt), createdAt: serverTimestamp(),
            trackingDeviceId: deviceId, trackingConsent: "granted", trackingConsentDeviceId: deviceId,
            trackingStatus: "active",
          }, { merge: true });
        }
        await batch.commit();

        await new Promise<void>((resolve, reject) => {
          const tx = idb.transaction("locations", "readwrite");
          for (const record of chunk) tx.objectStore("locations").delete(record.id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error("Could not acknowledge synced location records"));
          tx.onabort = () => reject(tx.error || new Error("Location acknowledgement aborted"));
        });
      }
      return await getOfflineLocationCount(idb);
    } finally {
      idb.close();
    }
  })();

  try {
    return await offlineQueueFlushPromise;
  } finally {
    offlineQueueFlushPromise = null;
  }
}

const MIN_POINT_INTERVAL_MS = 5_000;
const MIN_MOVE_METERS = 15;
// Reject GPS drift by requiring a short cluster of accurate, mutually consistent fixes.
const MAX_STABLE_ACCURACY_METERS = 35;
// Allow a moving handset to travel between native GPS callbacks while still
// rejecting isolated jumps. A 20m cluster could continually reset while moving.
const MAX_STABLE_CLUSTER_METERS = 45;
const MIN_STABLE_FIXES = 2;
const MIN_STABLE_SPAN_MS = 3_000;
const MAX_STABLE_WINDOW_MS = 15_000;
const REFRESH_PHONES_MS = 60_000;

async function getBatteryPercent(): Promise<number | null> {
  try {
    const batteryApi = navigator as Navigator & { getBattery?: () => Promise<{ level: number }> };
    const battery = await batteryApi.getBattery?.();
    return battery ? Math.round(battery.level * 100) : null;
  } catch {
    return null;
  }
}

async function loadConsentedPhones(userId: string, deviceId: string): Promise<TrackedPhone[]> {
  const names = ["phones", "lostPhones"] as const;
  const groups = await Promise.all(names.map(async (collectionName) => {
    const [byUser, byOwner] = await Promise.all([
      getDocs(query(collection(db, collectionName), where("userId", "==", userId))),
      getDocs(query(collection(db, collectionName), where("ownerId", "==", userId))),
    ]);
    const unique = new Map([...byUser.docs, ...byOwner.docs].map((snapshot) => [snapshot.id, snapshot]));
    return [...unique.values()].map((snapshot) => ({
      id: snapshot.id,
      collectionName,
      ...snapshot.data(),
    }));
  }));

  const byId = new Map<string, TrackedPhone>();
  for (const record of groups.flat()) {
    const phone = record as any;
    if (!phone.imei || phone.status === "found" || phone.status === "blocked") continue;
    if (phone.trackingConsent !== "granted" || phone.trackingStatus !== "active") continue;
    if (phone.trackingDeviceId !== deviceId || phone.trackingConsentDeviceId !== deviceId) continue;
    const previous = byId.get(phone.id);
    const ref = { collectionName: phone.collectionName, id: phone.id } as PhoneRef;
    if (previous) {
      previous.refs.push(ref);
    } else {
      byId.set(phone.id, {
        id: phone.id,
        imei: String(phone.imei),
        userId,
        ownerId: userId,
        trackingDeviceId: phone.trackingDeviceId,
        trackingConsent: phone.trackingConsent,
        trackingConsentDeviceId: phone.trackingConsentDeviceId,
        trackingStatus: phone.trackingStatus,
        status: phone.status,
        refs: [ref],
      });
    }
  }
  const claimedPhones = [...byId.values()];
  // A single physical installation has one GPS sensor/location stream. If old
  // data has multiple active phone records claimed by this same device ID,
  // fail closed instead of copying one handset's coordinates into every phone.
  if (claimedPhones.length > 1) {
    console.error(
      "GPS tracking paused: this device is linked to multiple active phone records.",
      claimedPhones.map((phone) => phone.id),
    );
    return [];
  }
  return claimedPhones;
}

function distanceMeters(a: GeolocationCoordinates, b: GeolocationCoordinates) {
  const radians = (value: number) => value * Math.PI / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLng = radians(b.longitude - a.longitude);
  const lat1 = radians(a.latitude);
  const lat2 = radians(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

async function saveLocation(phone: TrackedPhone, position: GeolocationPosition, battery: number | null) {
  // Re-check the device consent identity immediately before writing location data.
  const currentDeviceId = getTrackingDeviceId();
  if (phone.trackingConsent !== "granted"
    || phone.trackingStatus !== "active"
    || phone.trackingDeviceId !== currentDeviceId
    || phone.trackingConsentDeviceId !== currentDeviceId) return false;

  const { latitude, longitude, accuracy } = position.coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180
    || !Number.isFinite(accuracy) || accuracy < 0
    || accuracy > MAX_STABLE_ACCURACY_METERS) return false;

  const locationText = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
  const capturedAt = position.timestamp || Date.now();
  const queueId = `${currentDeviceId}_${phone.id}_${capturedAt}_${Math.random().toString(36).slice(2, 10)}`;
  let pending: number;
  try {
    pending = await putOfflineLocation({
      id: queueId, phoneId: phone.id, imei: phone.imei, userId: phone.userId, ownerId: phone.ownerId,
      latitude, longitude, locationText, battery, accuracy, capturedAt, trackingDeviceId: currentDeviceId,
    });
  } catch (error) {
    publishRadar({ status: "send_failed", message: "GPS imepatikana lakini kuhifadhi kwenye hifadhi ya ndani kumeshindwa. Angalia nafasi ya simu na ruhusa za storage." });
    console.error("Could not persist GPS point in the durable offline queue", phone.id, error);
    return false;
  }

  // Mirror the durable IndexedDB record into Android's native SQLite queue.
  // WorkManager can upload it after WebView suspension or process recreation.
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
    void NativeOfflineLocationSync.enqueue({
      record: {
        id: queueId, phoneId: phone.id, imei: phone.imei, userId: phone.userId, ownerId: phone.ownerId,
        latitude, longitude, locationText, battery, accuracy, capturedAt, trackingDeviceId: currentDeviceId,
      },
    }).catch((error) => console.warn("Native Android GPS queue mirror failed; IndexedDB copy retained", error));
  }

  publishRadar({
    status: navigator.onLine ? "syncing" : "offline_queued",
    pending,
    lastCapturedAt: capturedAt,
    message: navigator.onLine
      ? "Location imehifadhiwa kwenye foleni; inasawazishwa na server."
      : "Location imehifadhiwa kwenye hifadhi ya simu; itatumwa mtandao ukirudi.",
  });

  let remaining = pending;
  if (navigator.onLine) {
    try {
      remaining = await flushOfflineLocationQueue([phone], currentDeviceId);
      publishRadar({
        status: remaining ? "offline_queued" : "live",
        pending: remaining,
        lastSentAt: remaining ? undefined : Date.now(),
        message: remaining
          ? "Location mpya imehifadhiwa; baadhi ya locations bado zinasubiri uthibitisho wa server."
          : "Location imehifadhiwa na server imethibitisha kupokea.",
      });
    } catch (error) {
      // Upload failure must never be reported as local-storage failure. The
      // unacknowledged records remain queued and will retry on reconnect/timer.
      const failure = error as { code?: string; message?: string };
      const detail = [failure?.code, failure?.message].filter(Boolean).join(": ").slice(0, 180) || "Sababu haikutolewa";
      publishRadar({ status: "send_failed", pending, message: `Locations zimehifadhiwa kwenye simu, lakini server imekataa upload (${detail}). Mfumo utajaribu tena; usifute data ya foleni.` });
      console.warn("GPS location upload failed; records retained in the offline queue", phone.id, error);
    }
  }

  const latestUpdate = {
    latitude,
    longitude,
    location: locationText,
    lastLocation: locationText,
    lastSeen: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastLocationAccuracy: accuracy,
    lastLocationStatus: navigator.onLine && remaining === 0 ? "live" : "offline_queued",
    lastLocationSource: Capacitor.isNativePlatform() ? "android-background-gps" : "consented-live-gps",
    // Keep device capture time separate from the later Firestore receipt/update time.
    lastLocationCapturedAt: new Date(capturedAt),
    lastLocationUpdatedAt: serverTimestamp(),
  };
  // Canonical live marker shared by Android, web and Admin maps.
  // This runs only after the GPS movement/accuracy gate accepts a GPS fix.
  if (navigator.onLine && remaining === 0) {
    void setDoc(doc(db, "live_locations", phone.userId), {
      userId: phone.userId,
      phoneId: phone.id,
      imei: phone.imei,
      latitude,
      longitude,
      lat: latitude,
      lng: longitude,
      locationName: locationText,
      lastLocation: locationText,
      accuracy,
      source: Capacitor.isNativePlatform() ? "android-background-gps" : "consented-live-gps",
      sharing: true,
      updatedAt: serverTimestamp(),
      capturedAt: new Date(capturedAt),
      trackingDeviceId: currentDeviceId,
    }, { merge: true }).catch((error) => {
      console.warn("Could not update the canonical live-location marker", phone.id, error);
    });
  }

  // Summary mirrors are best-effort and must never block subsequent GPS fixes.
  for (const { collectionName, id } of phone.refs) {
    void updateDoc(doc(db, collectionName, id), latestUpdate).catch((error) => {
      console.warn("GPS history queued, but phone summary mirror could not update", phone.id, error);
    });
  }
  return true;
}

async function reportGpsState(phones: TrackedPhone[], status: string, message: string) {
  await Promise.allSettled(phones.flatMap((phone) => phone.refs.map(({ collectionName, id }) =>
    updateDoc(doc(db, collectionName, id), {
      lastLocationStatus: status,
      lastLocationFeedback: message,
      lastLocationCheckedAt: serverTimestamp(),
    }),
  )));
}

export default function LocationHeartbeat() {
  useEffect(() => {
    let active = true;
    let userId = "";
    let deviceId = "";
    let watchId: number | string | null = null;
    let nativeWatchStarting = false;
    let refreshTimer: number | undefined;
    let phones: TrackedPhone[] = [];
    let loadingPhones = false;
    let writing = false;
    let pendingPosition: GeolocationPosition | null = null;
    let pendingWriteTimer: number | undefined;
    let lastCoordinates: GeolocationCoordinates | null = null;
    let stableFixes: GeolocationPosition[] = [];
    let lastWrittenAt = 0;
    let lastGpsError = "";

    const schedulePendingWrite = (delayMs: number) => {
      if (!active || pendingWriteTimer !== undefined) return;
      pendingWriteTimer = window.setTimeout(() => {
        pendingWriteTimer = undefined;
        void flushPendingPosition();
      }, Math.max(250, delayMs));
    };

    const refreshPhones = async () => {
      if (!active || !userId || loadingPhones) return;
      loadingPhones = true;
      try {
        phones = await loadConsentedPhones(userId, deviceId);
        if (navigator.onLine && phones.length) {
          void (async () => {
            const queueDb = await openOfflineLocationDb();
            let queuedBefore = 0;
            try { queuedBefore = await getOfflineLocationCount(queueDb); } finally { queueDb.close(); }
            const pending = await flushOfflineLocationQueue(phones, deviceId);
            const uploaded = queuedBefore > pending;
            publishRadar({
              pending,
              status: pending ? "offline_queued" : uploaded ? "live" : "waiting_for_fix",
              ...(uploaded ? { lastSentAt: Date.now() } : {}),
              message: pending
                ? "Foleni ya offline bado ina locations zinazosubiri server."
                : uploaded
                  ? "Locations zilizokuwa kwenye foleni zimepokelewa na server."
                  : "Hakuna location mpya kwenye foleni. Mfumo unasubiri GPS fix mpya; muda wa GPS unaoonekana ni wa rekodi ya mwisho.",
            });
          })().catch((error) => {
            publishRadar({ status: "send_failed", message: "Locations zimebaki salama kwenye foleni ya simu; upload itajaribiwa tena." });
            console.warn("Background retry of offline GPS queue failed", error);
          });
        }
        if (phones.length && !lastCoordinates) {
          try {
            const saved = localStorage.getItem(LAST_POINT_PREFIX + deviceId + "_" + phones[0].id);
            if (saved) {
              const point = JSON.parse(saved);
              if (Number.isFinite(point.latitude) && Number.isFinite(point.longitude)) {
                lastCoordinates = {
                  latitude: point.latitude, longitude: point.longitude, accuracy: point.accuracy || 0,
                  altitude: null, altitudeAccuracy: null, heading: null, speed: null,
                } as GeolocationCoordinates;
              }
            }
          } catch (error) {
            console.warn("Could not restore the last GPS movement baseline", error);
          }
        }
        if (!phones.length && watchId !== null) stopGpsWatch();
        if (phones.length && watchId === null && !nativeWatchStarting && (Capacitor.isNativePlatform() || "geolocation" in navigator)) startGpsWatch();
      } catch (error) {
        console.error("Could not load consented registered phones for GPS tracking", error);
      } finally {
        loadingPhones = false;
      }
    };

    const flushPendingPosition = async () => {
      if (!active || writing || !pendingPosition || !phones.length) return;
      writing = true;
      const currentPosition = pendingPosition;
      pendingPosition = null;
      try {
        const accuracy = currentPosition.coords.accuracy;
        if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > MAX_STABLE_ACCURACY_METERS) {
          stableFixes = [];
          if (lastGpsError !== "low_accuracy") {
            lastGpsError = "low_accuracy";
            void reportGpsState(phones, "gps_low_accuracy", "GPS bado haijatulia au usahihi wake ni mdogo; mfumo unasubiri vipimo sahihi zaidi kabla ya kurekodi.");
          }
          return;
        }

        const fixTime = currentPosition.timestamp || Date.now();
        const firstFix = stableFixes[0];
        if (firstFix && fixTime - firstFix.timestamp > MAX_STABLE_WINDOW_MS) stableFixes = [];
        const anchor = stableFixes[0];
        if (anchor && distanceMeters(anchor.coords, currentPosition.coords) > MAX_STABLE_CLUSTER_METERS) {
          stableFixes = [];
        }
        stableFixes.push(currentPosition);
        if (stableFixes.length > MIN_STABLE_FIXES) stableFixes = stableFixes.slice(-MIN_STABLE_FIXES);
        const stableSpan = stableFixes.length > 1
          ? stableFixes[stableFixes.length - 1].timestamp - stableFixes[0].timestamp
          : 0;
        if (stableFixes.length < MIN_STABLE_FIXES || stableSpan < MIN_STABLE_SPAN_MS) return;

        // Average the stable cluster to suppress single-fix coordinate jumps.
        const stablePosition = {
          coords: {
            ...currentPosition.coords,
            latitude: stableFixes.reduce((sum, fix) => sum + fix.coords.latitude, 0) / stableFixes.length,
            longitude: stableFixes.reduce((sum, fix) => sum + fix.coords.longitude, 0) / stableFixes.length,
            accuracy: Math.max(...stableFixes.map((fix) => fix.coords.accuracy)),
          },
          timestamp: stableFixes[stableFixes.length - 1].timestamp,
        } as GeolocationPosition;
        stableFixes = [];

        const now = Date.now();
        const elapsed = now - lastWrittenAt;
        if (lastWrittenAt > 0 && elapsed < MIN_POINT_INTERVAL_MS) {
          pendingPosition = currentPosition;
          schedulePendingWrite(MIN_POINT_INTERVAL_MS - elapsed);
          return;
        }

        const movementDistance = lastCoordinates ? distanceMeters(lastCoordinates, stablePosition.coords) : Number.POSITIVE_INFINITY;
        const previousAccuracy = lastCoordinates ? Math.max(0, Number(lastCoordinates.accuracy || 0)) : 0;
        const currentAccuracy = Math.max(0, stablePosition.coords.accuracy);
        // Do not add both accuracy radii on top of the 40m movement threshold:
        // that silently raised the effective threshold to 70–90m on normal fixes.
        const effectiveMovementThreshold = Math.max(
          MIN_MOVE_METERS,
          Math.min(35, (previousAccuracy + currentAccuracy) * 0.5 + 8),
        );
        const movedEnough = !lastCoordinates || movementDistance >= effectiveMovementThreshold;
        // Require stable fixes and movement beyond the GPS uncertainty radius.
        // Stationary GPS drift is ignored and never enters the offline queue.
        if (!movedEnough) return;

        const battery = await getBatteryPercent();
        if (!active) return;
        let locallySaved = false;
        for (const phone of phones) {
          if (!active) break;
          // Do not advance the movement baseline until IndexedDB confirms that
          // this GPS fix is durably queued. Server upload may continue in background.
          locallySaved = (await saveLocation(phone, stablePosition, battery)) || locallySaved;
          if (!navigator.onLine) {
            for (const { collectionName, id } of phone.refs) {
              void updateDoc(doc(db, collectionName, id), {
                lastLocationStatus: "offline_queued",
                lastLocationFeedback: "GPS imehifadhiwa kwenye hifadhi ya ndani; itasawazishwa intaneti ikirudi.",
                lastLocationCheckedAt: serverTimestamp(),
              }).catch((error) => console.warn("Could not update offline GPS queue status", error));
            }
          }
        }
        if (!locallySaved) {
          publishRadar({ status: "send_failed", message: "GPS imepatikana lakini haijahifadhiwa; mfumo utajaribu tena kwenye kipimo kijacho." });
          return;
        }
        lastCoordinates = stablePosition.coords;
        try {
          const trackedPhone = phones[0];
          if (trackedPhone) localStorage.setItem(
            LAST_POINT_PREFIX + deviceId + "_" + trackedPhone.id,
            JSON.stringify({
              latitude: currentPosition.coords.latitude,
              longitude: currentPosition.coords.longitude,
              accuracy: currentPosition.coords.accuracy,
              capturedAt: currentPosition.timestamp,
            }),
          );
        } catch (error) {
          console.warn("Could not persist the last accepted GPS point locally", error);
        }
        lastWrittenAt = Date.now();
        lastGpsError = "";
      } catch (error) {
        console.error("Could not process registered phone GPS fix", error);
        await reportGpsState(phones, "send_failed", "GPS imepatikana lakini haikuweza kuongezwa kwenye foleni ya hifadhi.");
      } finally {
        writing = false;
        if (active && pendingPosition) {
          const remaining = MIN_POINT_INTERVAL_MS - (Date.now() - lastWrittenAt);
          if (remaining > 0) schedulePendingWrite(remaining);
          else void flushPendingPosition();
        }
      }
    };

    const onPosition = (position: GeolocationPosition) => {
      if (!active || !phones.length) return;
      // Keep the newest fix while a local queue operation is being processed.
      pendingPosition = position;
      if (!writing) void flushPendingPosition();
    };

    const onPositionError = (error: { code?: number | string; message?: string }) => {
      const denied = error.code === 1 || error.code === "NOT_AUTHORIZED" || error.code === "PERMISSION_DENIED";
      const unavailable = error.code === 2 || error.code === "POSITION_UNAVAILABLE";
      const status = denied ? "permission_denied" : unavailable ? "gps_unavailable" : "gps_timeout";
      publishRadar({ status: denied ? "permission_denied" : "gps_unavailable", message: denied ? "Ruhusa ya GPS imekataliwa." : "GPS haipatikani; inajaribu tena." });
      const message = denied
        ? "Ruhusa ya GPS imekataliwa. Ruhusu Location na Background location kwenye mipangilio ya simu."
        : unavailable
          ? "GPS haipatikani. Washa Location/GPS na ujaribu sehemu yenye mwonekano wa anga."
          : "GPS imechelewa kujibu. Mfumo utajaribu tena.";
      if (lastGpsError === status) return;
      lastGpsError = status;
      void reportGpsState(phones, status, message);
      console.warn("SimuSalama live GPS status:", status, error.message);
    };

    function startGpsWatch() {
      if (watchId !== null || nativeWatchStarting || !phones.length) return;
      if (Capacitor.isNativePlatform()) {
        nativeWatchStarting = true;
        void (async () => {
          // Android 13+ requires the notification runtime permission for the
          // user-visible foreground-service notification to appear normally.
          const currentPermission = await LocalNotifications.checkPermissions();
          const notificationPermission = currentPermission.display === "granted"
            ? currentPermission
            : await LocalNotifications.requestPermissions();
          if (notificationPermission.display !== "granted") {
            publishRadar({
              status: "permission_denied",
              message: "Arifa ya kudumu ya GPS imezuiwa. Ruhusu notifications za SimuSalama ili huduma ya background ionekane na iendelee.",
            });
            await reportGpsState(
              phones,
              "background_notification_permission_required",
              "Ruhusu notifications za SimuSalama kwenye Android; arifa ya huduma ya GPS inahitajika kwa background tracking.",
            );
            return;
          }

          const id = await NativeBackgroundGeolocation.addWatcher({
            backgroundTitle: "SimuSalama — Ulinzi wa kifaa",
            backgroundMessage: "Ufuatiliaji wa kifaa unaendelea kwa ridhaa yako. Gusa ili kufungua SimuSalama.",
            requestPermissions: true,
            stale: false,
            distanceFilter: 10,
          }, (location, error) => {
            if (error) {
              onPositionError(error);
              return;
            }
            if (!location) return;
            const coords = {
              latitude: location.latitude,
              longitude: location.longitude,
              accuracy: location.accuracy,
              altitude: location.altitude,
              altitudeAccuracy: location.altitudeAccuracy,
              heading: location.bearing,
              speed: location.speed,
            } as GeolocationCoordinates;
            const position = {
              coords,
              timestamp: location.time || Date.now(),
            } as GeolocationPosition;
            void onPosition(position);
          });

          if (!active || !phones.length) {
            await NativeBackgroundGeolocation.removeWatcher({ id });
            return;
          }
          watchId = id;
          publishRadar({
            status: "background_active",
            message: "Huduma ya GPS ya Android imewashwa; arifa ya kudumu inapaswa kuonekana wakati tracking inaendelea.",
          });
          await reportGpsState(
            phones,
            "background_active",
            "Huduma ya GPS ya Android imewashwa; arifa ya kudumu inaonekana wakati ufuatiliaji unaendelea.",
          );
        })().catch((error) => {
          publishRadar({
            status: "permission_denied",
            message: "Huduma ya background GPS haijaanza. Kagua ruhusa za Location, background location na notifications.",
          });
          console.error("Could not start Android background GPS service", error);
          void reportGpsState(
            phones,
            "background_permission_required",
            "Huduma ya background GPS haijaanza. Ruhusu Location ya Always/Allow all the time na notifications za SimuSalama kwenye Android.",
          );
        }).finally(() => {
          nativeWatchStarting = false;
        });
        return;
      }
      watchId = navigator.geolocation.watchPosition(
        (position) => { void onPosition(position); },
        onPositionError,
        { enableHighAccuracy: true, maximumAge: 0, timeout: 25_000 },
      );
    }

    const stopGpsWatch = () => {
      if (typeof watchId === "string") {
        void NativeBackgroundGeolocation.removeWatcher({ id: watchId }).catch((error) =>
          console.warn("Could not stop Android background GPS service", error),
        );
      } else if (typeof watchId === "number" && "geolocation" in navigator) {
        navigator.geolocation.clearWatch(watchId);
      }
      watchId = null;
    };

    const onOnline = () => {
      void refreshPhones().then(async () => {
        if (!active || !phones.length) return;
        try {
          // Firestore persistentLocalCache stores offline writes on-device and
          // automatically replays them when connectivity returns.
          const queueDb = await openOfflineLocationDb();
          let queuedBefore = 0;
          try { queuedBefore = await getOfflineLocationCount(queueDb); } finally { queueDb.close(); }
          publishRadar({ status: queuedBefore ? "syncing" : "waiting_for_fix", message: queuedBefore ? "Inatuma locations zilizohifadhiwa offline..." : "Hakuna location mpya inayosubiri kutumwa; mfumo unasubiri GPS fix mpya." });
          const localPending = await flushOfflineLocationQueue(phones, deviceId);
          await waitForPendingWrites(db);
          if (active) {
            const uploaded = queuedBefore > localPending;
            publishRadar({
              status: localPending ? "offline_queued" : uploaded ? "live" : "waiting_for_fix",
              pending: localPending,
              ...(uploaded ? { lastSentAt: Date.now() } : {}),
              message: localPending
                ? "Baadhi ya locations bado zinasubiri kutumwa."
                : uploaded
                  ? "Locations zilizokuwa kwenye foleni zimepokelewa na server."
                  : "Hakuna location mpya kwenye foleni; GPS inasubiri fix mpya.",
            });
            if (uploaded) await reportGpsState(phones, "live", "Locations zilizokuwa kwenye foleni ya offline zimesawazishwa na server.");
          }
        } catch (error) {
          console.warn("SimuSalama offline location sync failed; queued records retained", error);
          if (active) {
            const failure = error as { code?: string; message?: string };
            const detail = [failure?.code, failure?.message].filter(Boolean).join(": ").slice(0, 180) || "Sababu haikutolewa";
            let pending = getRadarPendingCount();
            try {
              const idb = await openOfflineLocationDb();
              try { pending = await getOfflineLocationCount(idb); } finally { idb.close(); }
            } catch (countError) {
              console.warn("Could not count retained offline GPS records", countError);
            }
            publishRadar({ status: "send_failed", pending, message: `Server imeshindwa kupokea locations (${detail}). Data bado ipo salama kwenye foleni na itajaribiwa tena.` });
            await reportGpsState(phones, "send_failed", `Upload ya locations imeshindwa: ${detail}. Data bado imehifadhiwa kwenye simu.`);
          }
        }
      });
    };
    const onConsentChanged = () => { void refreshPhones(); };
    const onBackgroundPermissionRetry = async () => {
      if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android" || !phones.length || nativeWatchStarting) return;
      // Recreate the native watcher only after an explicit user action so Android
      // can show its current permission flow again (including background access).
      if (typeof watchId === "string") {
        try { await NativeBackgroundGeolocation.removeWatcher({ id: watchId }); }
        catch (error) { console.warn("Could not restart Android GPS watcher for permission retry", error); }
      }
      watchId = null;
      startGpsWatch();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void refreshPhones();
        if (phones.length) startGpsWatch();
      } else if (!Capacitor.isNativePlatform()) {
        // Browser geolocation cannot keep running once the browser suspends the page.
        stopGpsWatch();
      }
    };

    const startForUser = (id: string) => {
      userId = id;
      deviceId = getTrackingDeviceId();
      publishRadar({ status: "starting", message: "Inakagua ruhusa na simu zilizoidhinishiwa tracking." });
      void requestDurableLocationStorage();
      void refreshPhones();
      if (refreshTimer) window.clearInterval(refreshTimer);
      refreshTimer = window.setInterval(() => void refreshPhones(), REFRESH_PHONES_MS);
    };

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
        if (user?.refreshToken) {
          void NativeOfflineLocationSync.setAuth({ refreshToken: user.refreshToken })
            .catch((error) => console.warn("Could not refresh native offline GPS worker credentials", error));
        } else {
          void NativeOfflineLocationSync.clearAuth()
            .catch((error) => console.warn("Could not clear signed-out native GPS credentials", error));
        }
      }
      stopGpsWatch();
      userId = user?.uid || "";
      phones = [];
      lastCoordinates = null;
      lastWrittenAt = 0;
      if (refreshTimer) window.clearInterval(refreshTimer);
      if (userId) startForUser(userId);
    });

    window.addEventListener("online", onOnline);
    window.addEventListener("simusalama:tracking-consent-changed", onConsentChanged);
    window.addEventListener("simusalama:retry-background-location-permission", onBackgroundPermissionRetry);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      if (pendingWriteTimer !== undefined) window.clearTimeout(pendingWriteTimer);
      pendingWriteTimer = undefined;
      pendingPosition = null;
      stopGpsWatch();
      if (refreshTimer) window.clearInterval(refreshTimer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("simusalama:tracking-consent-changed", onConsentChanged);
      window.removeEventListener("simusalama:retry-background-location-permission", onBackgroundPermissionRetry);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      unsubscribe();
    };
  }, []);

  return null;
}
