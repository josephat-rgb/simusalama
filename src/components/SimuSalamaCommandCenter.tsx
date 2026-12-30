import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiUrl } from "../api";
import { useLanguage } from "../context/LanguageContext";
import { auth, db } from "../firebase";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import L from "leaflet";
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import SimuSalamaLoader from "./SimuSalamaLoader";

type Snapshot = { collections?: Record<string, any[]>; collectionErrors?: Array<{ name: string; error: string }>; updatedAt?: string };
type Device = {
  id: string; key: string; userId: string; trackingDeviceId: string; userName: string; email: string; brand: string; model: string;
  imei: string; status: string; battery: string | number; latitude: number | null;
  longitude: number | null; location: string; lastSeen: any; capturedAt: any; accuracy: number | null; source: string;
};

const MIN_VALID_GPS_TIME = Date.UTC(2020, 0, 1);
const millis = (value: any): number => {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value?.toDate === "function") {
    const date = value.toDate();
    return date instanceof Date && Number.isFinite(date.getTime()) ? date.getTime() : 0;
  }
  // Firebase Admin Timestamp objects are JSON-serialized as {_seconds, _nanoseconds}.
  if (typeof value === "object" && !(value instanceof Date)) {
    const seconds = Number(value.seconds ?? value._seconds);
    const nanos = Number(value.nanoseconds ?? value._nanoseconds ?? 0);
    if (Number.isFinite(seconds) && seconds > 0) { const parsed = seconds * 1000 + Math.floor(nanos / 1e6); return parsed >= MIN_VALID_GPS_TIME ? parsed : 0; }
    return 0;
  }
  if (value instanceof Date) return Number.isFinite(value.getTime()) && value.getTime() >= MIN_VALID_GPS_TIME ? value.getTime() : 0;
  if (typeof value === "number") { const parsed = Number.isFinite(value) ? (value < 1e12 ? value * 1000 : value) : 0; return parsed >= MIN_VALID_GPS_TIME ? parsed : 0; }
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) && parsed >= MIN_VALID_GPS_TIME ? parsed : 0;
};
const coords = (lat: any, lng: any) => {
  const latitude = Number(lat), longitude = Number(lng);
  return Number.isFinite(latitude) && Number.isFinite(longitude)
    && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
    ? { latitude, longitude } : null;
};
const timeLabel = (value: any, locale = "en-GB") => {
  const timestamp = millis(value);
  return timestamp > 0
    ? new Date(timestamp).toLocaleString(locale, { timeZone: "Africa/Dar_es_Salaam", hour12: false })
    : "Muda haujapokelewa";
};
// A server receipt timestamp alone is NOT proof of a fresh GPS fix:
 // Firestore can replay an offline-queued location much later. Require both
 // the device capture time and the server receipt time to be recent.
const isFreshGps = (capturedAt: any, receivedAtValue: any, accuracy: number | null) => {
  const now = Date.now();
  const capturedAtMs = millis(capturedAt);
  const receivedAtMs = millis(receivedAtValue);
  const isRecent = (timestamp: number) =>
    timestamp > 0 && timestamp <= now + 30_000 && now - timestamp <= 120_000;
  // Do not label a coarse/network-derived fix as precise LIVE. Keep its
  // history available, but require a reported device accuracy <= 50 metres.
  return isRecent(capturedAtMs) && isRecent(receivedAtMs)
    && receivedAtMs >= capturedAtMs - 30_000
    && accuracy !== null && Number.isFinite(accuracy) && accuracy > 0 && accuracy <= 50;
};
const distanceBetween = (a: any, b: any) => {
  const rad = (n: number) => n * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude), dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
};
const bearingBetween = (a: any, b: any) => {
  const rad = (n: number) => n * Math.PI / 180;
  const y = Math.sin(rad(b.longitude - a.longitude)) * Math.cos(rad(b.latitude));
  const x = Math.cos(rad(a.latitude)) * Math.sin(rad(b.latitude)) - Math.sin(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.cos(rad(b.longitude - a.longitude));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
};
const elapsedLabel = (from: any, to: any) => {
  const delta = Math.max(0, millis(to) - millis(from));
  if (!delta) return "—";
  const minutes = Math.round(delta / 60000);
  return minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${Math.floor(minutes / 1440)} d ${Math.floor(minutes % 1440 / 60)} h`;
};


function LiveLocationViewport({ devices }: { devices: Device[] }) {
  const map = useMap();
  const signature = devices.map((device) => `${device.key}:${device.latitude}:${device.longitude}:${millis(device.lastSeen)}`).join("|");
  useEffect(() => {
    if (!devices.length) return;
    const points = devices.filter((device) => device.latitude !== null && device.longitude !== null);
    if (!points.length) return;
    if (points.length === 1) {
      map.setView([points[0].latitude!, points[0].longitude!], Math.max(map.getZoom(), 15), { animate: true });
      return;
    }
    const bounds = L.latLngBounds(points.map((device) => [device.latitude!, device.longitude!] as [number, number]));
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15, animate: true });
  }, [map, signature]);

  // Leaflet can calculate a zero/old viewport when its panel becomes visible
  // after a tab/layout change. Re-measure the existing map instead of remounting it.
  useEffect(() => {
    const element = map.getContainer();
    let frame = 0;
    const invalidate = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => map.invalidateSize({ pan: false, debounceMoveend: true }));
    };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(invalidate) : null;
    observer?.observe(element);
    window.addEventListener("resize", invalidate);
    document.addEventListener("visibilitychange", invalidate);
    invalidate();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", invalidate);
      document.removeEventListener("visibilitychange", invalidate);
    };
  }, [map]);
  return null;
}

function SelectedDeviceViewport({ device }: { device: Device | null }) {
  const map = useMap();
  useEffect(() => {
    if (!device || device.latitude === null || device.longitude === null) return;
    map.setView([device.latitude, device.longitude], Math.max(map.getZoom(), 15), { animate: true });
  }, [map, device?.key, device?.latitude, device?.longitude]);
  return null;
}

function SelectedPhoneRadar({ points, device, request }: {
  points: Array<{ latitude: number; longitude: number }>;
  device: Device | null;
  request: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!request) return;
    const validPoints = points.filter((point) =>
      Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    );
    if (validPoints.length > 1) {
      const bounds = L.latLngBounds(validPoints.map((point) =>
        [point.latitude, point.longitude] as [number, number]
      ));
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16, animate: true });
      return;
    }
    const point = validPoints[0] || (
      device?.latitude !== null && device?.longitude !== null && device
        ? { latitude: device.latitude, longitude: device.longitude }
        : null
    );
    if (point) map.flyTo([point.latitude, point.longitude], Math.max(map.getZoom(), 16), { duration: 1.1 });
  }, [map, request, points, device?.key, device?.latitude, device?.longitude]);
  return null;
}

export default function SimuSalamaCommandCenter() {
  const { t, language } = useLanguage();
  const [data, setData] = useState<Snapshot>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [radarScanRequest, setRadarScanRequest] = useState(0);
  const refreshing = useRef(false);

  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    const user = auth.currentUser;
    if (!user) {
      setError(t("Kikao kimeisha. Ingia tena."));
      setLoading(false);
      refreshing.current = false;
      return;
    }
    try {
      const token = await user.getIdToken();
      const response = await fetch(apiUrl("/api/iris-mfumo-data"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || `HTTP ${response.status}`);
      setData(result);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Imeshindwa kupakia taarifa za mfumo."));
    } finally {
      setLoading(false);
      refreshing.current = false;
    }
  }, [t]);

  // Keep the map's small, essential inventory stream independent from the
  // large Iris dashboard endpoint. A quota failure in unrelated collections
  // must not hide registered phones or their consented GPS history.
  useEffect(() => {
    const unsubscribers = [
      onSnapshot(query(collection(db, "users"), limit(5000)), (snapshot) => {
        const items = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        setData((current) => ({ ...current, collections: { ...(current.collections || {}), users: items } }));
      }, (snapshotError) => console.error("Command Center users stream failed", snapshotError)),
      onSnapshot(query(collection(db, "phones"), limit(5000)), (snapshot) => {
        const items: any[] = snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).sort((a: any, b: any) => {
          const time = (value: any) => value?.toDate ? value.toDate().getTime() : new Date(value || 0).getTime();
          return time(b.registeredAt || b.createdAt) - time(a.registeredAt || a.createdAt);
        });
        setData((current) => ({ ...current, collections: { ...(current.collections || {}), phones: items } }));
      }, (snapshotError) => console.error("Command Center phones stream failed", snapshotError)),
      onSnapshot(query(collection(db, "lostPhones"), limit(120)), (snapshot) => {
        const items = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        setData((current) => ({ ...current, collections: { ...(current.collections || {}), lostPhones: items } }));
      }, (snapshotError) => console.error("Command Center lost phones stream failed", snapshotError)),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, []);

  useEffect(() => {
    void refresh();
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 900000);
    return () => window.clearInterval(timer);
  }, [refresh, autoRefresh]);

  const collections = data.collections || {};
  const collectionErrors = data.collectionErrors || [];
  const rows = (name: string): any[] => Array.isArray(collections[name]) ? collections[name]! : [];
  const users = rows("users");
  const rawDevices = useMemo(() => {
    const byKey = new Map<string, Device>();
    const userById = new Map(users.map((u) => [u.id, u]));
    const historyByPhone = new Map<string, any>();
    rows("locationHistory").forEach((point) => {
      const phoneId = String(point.phoneId || "");
      const pointOwnerId = String(point.userId || point.ownerId || "");
      if (!phoneId || !pointOwnerId || !Number.isFinite(Number(point.latitude)) || !Number.isFinite(Number(point.longitude))) return;
      const historyKeys = [pointOwnerId + ":" + phoneId, point.imei ? pointOwnerId + ":imei:" + String(point.imei).replace(/\D/g, "") : ""].filter(Boolean);
      // Support older records keyed by IMEI while keeping the owner boundary.
      for (const historyKey of historyKeys) {
        const previous = historyByPhone.get(historyKey);
        if (!previous || millis(point.capturedAt) > millis(previous.capturedAt)) historyByPhone.set(historyKey, point);
      }
    });
    const add = (record: any, source: string) => {
      const ownerId = String(record.userId || record.ownerId || record.uid || "");
      const owner = userById.get(ownerId) || {};
      const recordHasLiveConsent = record.trackingConsent === "granted"
        && record.trackingStatus === "active"
        && Boolean(record.trackingDeviceId)
        && record.trackingConsentDeviceId === record.trackingDeviceId;
      const recordId = String(record.id || record.phoneId || "");
      const history = historyByPhone.get(ownerId + ":" + recordId) || (record.imei ? historyByPhone.get(ownerId + ":imei:" + String(record.imei).replace(/\D/g, "")) : undefined);
      const historyHasConsent = Boolean(history)
        && history.trackingConsent === "granted"
        && history.trackingStatus === "active"
        && Boolean(history.trackingDeviceId)
        && history.trackingConsentDeviceId === history.trackingDeviceId
        && history.trackingDeviceId === record.trackingDeviceId;
      const canShowLocation = source !== "registered" || recordHasLiveConsent || historyHasConsent;
      const recordPoint = coords(record.latitude ?? record.lat, record.longitude ?? record.lng);
      const historyPoint = historyHasConsent ? coords(history.latitude, history.longitude) : null;
      // Only consent-verified GPS history is authoritative for the map.
      // Phone summary coordinates can be stale and must never masquerade as live GPS.
      const point = canShowLocation ? historyPoint : null;
      const id = recordId || String(record.imei || ownerId || source);
      // IDs can repeat across Firestore collections and owners. Keep a stable,
      // owner-scoped identity for selection and map interactions.
      const key = `${source}:${ownerId}:${id}`;
      const previous = byKey.get(key);
      byKey.set(key, {
        id, key, userId: ownerId, trackingDeviceId: String(record.trackingDeviceId || ""),
        userName: String(record.userName || record.ownerName || owner.name || owner.displayName || record.userEmail || owner.email || "—"),
        email: String(record.userEmail || record.email || owner.email || "—"),
        brand: String(record.brand || record.manufacturer || ""),
        model: String(record.model || record.phoneModel || record.deviceModel || ""),
        imei: String(record.imei || "—"),
        status: String(record.trackingStatus === "active" ? "tracking" : record.status || record.trackingStatus || (point ? "tracking" : "registered")),
        battery: historyHasConsent ? history.battery ?? record.batteryLevel ?? record.battery ?? "—"
          : record.batteryLevel ?? record.battery ?? "—",
        latitude: point?.latitude ?? previous?.latitude ?? null,
        longitude: point?.longitude ?? previous?.longitude ?? null,
        location: canShowLocation ? String(
          (historyHasConsent ? history.locationText : "") || record.location || record.locationName || record.lastLocation || "—"
        ) : "Location haijashirikiwa",
        // createdAt is the server receipt time; capturedAt is the device GPS fix time.
        lastSeen: canShowLocation && historyHasConsent ? history.createdAt : undefined,
        capturedAt: canShowLocation && historyHasConsent ? history.capturedAt : undefined,
        accuracy: canShowLocation && historyHasConsent && Number.isFinite(Number(history.accuracy)) ? Number(history.accuracy) : null,
        source,
      });
    };
    rows("phones").forEach((x) => add(x, "registered"));
    rows("lostPhones").forEach((x) => add(x, "case"));
    return [...byKey.values()].sort((a, b) => millis(b.lastSeen) - millis(a.lastSeen));
  }, [collections, users]);

  const filteredDevices = useMemo(() => rawDevices.filter((device) => {
    const state = device.status.toLowerCase();
    if (filter === "tracking" && !state.includes("tracking") && !state.includes("active")) return false;
    if (filter === "lost" && !["lost", "pending"].includes(state)) return false;
    if (filter === "found" && !["found", "recovered"].includes(state)) return false;
    if (filter === "located" && device.latitude === null) return false;
    const term = search.trim().toLowerCase();
    return !term || [device.userName, device.email, device.imei, device.brand, device.model].some((v) => String(v).toLowerCase().includes(term));
  }), [rawDevices, filter, search]);

  useEffect(() => {
    if (selectedId && !rawDevices.some((device) => device.key === selectedId)) setSelectedId("");
  }, [rawDevices, selectedId]);

  const selected = rawDevices.find((device) => device.key === selectedId)
    || filteredDevices.find((device) => device.latitude !== null)
    || filteredDevices[0] || null;
  // A point is called LIVE only when Firestore confirms it was received recently.
  const located = filteredDevices.filter((d) =>
    d.latitude !== null && d.longitude !== null
    && isFreshGps(d.capturedAt, d.lastSeen, d.accuracy)
  );
  const staleLocated = filteredDevices.filter((d) =>
    d.latitude !== null && d.longitude !== null && !isFreshGps(d.capturedAt, d.lastSeen, d.accuracy)
  );
  // Build route trails from actual, consent-verified GPS history records.
  // Each point remains tied to its registered phone and is plotted on this map;
  // Google Maps is only an optional external navigation link, not the history viewer.
  const recordedTracks = useMemo(() => {
    const grouped = new Map<string, { point: any; latitude: number; longitude: number; ownerId: string; phoneId: string; imei: string; trackingDeviceId: string }[]>();
    rows("locationHistory").forEach((point) => {
      const phoneId = String(point.phoneId || "");
      const ownerId = String(point.userId || point.ownerId || "");
      const trackingDeviceId = String(point.trackingDeviceId || "");
      const latitude = coords(point.latitude, point.longitude);
      const accuracy = Number(point.accuracy);
      // Keep poor-quality or untimed fixes out of the map; raw records remain stored for diagnostics.
      if (!latitude || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 50 || !millis(point.capturedAt)) return;
      const pointImei = String(point.imei || "").replace(/\\D/g, "");
      const device = rawDevices.find((item) =>
        item.userId === ownerId
        && item.trackingDeviceId === trackingDeviceId
        && (item.id === phoneId || (pointImei && String(item.imei || "").replace(/\\D/g, "") === pointImei)),
      );
      const consentIsValid = point.trackingConsent === "granted"
        && point.trackingStatus === "active"
        && Boolean(trackingDeviceId)
        && point.trackingConsentDeviceId === trackingDeviceId
        && Boolean(ownerId)
        && Boolean(device);
      if (!phoneId || !latitude || !consentIsValid) return;
      const groupKey = `${ownerId}:${phoneId}:${trackingDeviceId}`;
      const points = grouped.get(groupKey) || [];
      points.push({ point, latitude: latitude.latitude, longitude: latitude.longitude, ownerId, phoneId, imei: pointImei, trackingDeviceId });
      grouped.set(groupKey, points);
    });
    return [...grouped.values()].map((points) => ({
      phoneId: points[0].phoneId,
      ownerId: points[0].ownerId,
      trackingDeviceId: points[0].trackingDeviceId,
      device: rawDevices.find((item) =>
        item.userId === points[0].ownerId
        && item.trackingDeviceId === points[0].trackingDeviceId
        && (item.id === points[0].phoneId
          || (points[0].imei && String(item.imei || "").replace(/\\D/g, "") === points[0].imei)),
      ),
      // Route chronology must follow the GPS fix time from the device.
      points: points.sort((a, b) => millis(a.point.capturedAt) - millis(b.point.capturedAt)),
    }));
  }, [collections, rawDevices]);
  // The map is a per-device inspection view, not an aggregate overlay.
  // Filter every GPS layer by the currently selected registered device so a
  // previous phone's route/marker can never remain visible after switching.
  const selectedRecordedTracks = recordedTracks.filter((track) =>
    Boolean(selected)
    && (track.phoneId === selected?.id || (track.imei && String(selected?.imei || "").replace(/\\D/g, "") === track.imei))
    && track.ownerId === selected?.userId
    && track.trackingDeviceId === selected?.trackingDeviceId,
  );
  const selectedTrack = selectedRecordedTracks[0];
  const selectedHistory = selectedTrack?.points || [];

  // Subscribe to GPS by registered document ID and IMEI. Older app records
  // may have used IMEI as phoneId; owner and consent checks still gate display.
  useEffect(() => {
    if (!selected?.id || !selected.userId) return;
    const merged = new Map<string, any>();
    const publish = () => {
      const livePoints = [...merged.values()]
        .filter((point: any) => String(point.userId || point.ownerId || "") === selected.userId)
        .sort((a: any, b: any) => millis(b.capturedAt) - millis(a.capturedAt));
      setData((current) => ({
        ...current,
        collections: { ...(current.collections || {}), locationHistory: livePoints },
        updatedAt: new Date().toISOString(),
      }));
    };
    const unsubscribers = [
      onSnapshot(query(collection(db, "locationHistory"), where("phoneId", "==", selected.id), limit(500)), (snapshot) => {
        snapshot.docs.forEach((item) => merged.set(item.id, { id: item.id, ...item.data() }));
        publish();
        setError("");
      }, (snapshotError) => {
        console.error("Selected phone ID GPS subscription failed", snapshotError);
        setError(snapshotError.message || "Imeshindikana kupokea GPS ya kifaa hiki.");
      }),
    ];
    if (selected.imei && selected.imei !== "—") {
      unsubscribers.push(onSnapshot(
        query(collection(db, "locationHistory"), where("imei", "==", selected.imei), limit(500)),
        (snapshot) => {
          snapshot.docs.forEach((item) => merged.set(item.id, { id: item.id, ...item.data() }));
          publish();
        },
        (snapshotError) => console.warn("Selected phone IMEI GPS fallback failed", snapshotError),
      ));
    }
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [selected?.id, selected?.userId, selected?.imei]);
  const selectedLiveDevices = selected && located.some((device) => device.key === selected.key)
    ? [selected]
    : [];
  const selectedStaleDevices = selected && staleLocated.some((device) => device.key === selected.key)
    ? [selected]
    : [];
  const alerts = rows("alerts").slice().sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
  const alertDelivery = {
    pending: alerts.filter((item) => ["pending", "processing"].includes(String(item.emailDeliveryStatus || "").toLowerCase())).length,
    sent: alerts.filter((item) => String(item.emailDeliveryStatus || "").toLowerCase() === "sent").length,
    failed: alerts.filter((item) => ["failed", "failed_final"].includes(String(item.emailDeliveryStatus || "").toLowerCase())).length,
  };
  const notifications = rows("notifications").slice().sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
  const logs = rows("irisAgentLogs").slice().sort((a, b) => millis(b.createdAt || b.updatedAt) - millis(a.createdAt || a.updatedAt)).slice(0, 12);
  const protections = rows("protectedAccounts");
  const protectionRequests = rows("protectionRequests");
  const protectedEmailRows = [
    ...protections.map((record) => ({
      email: record.protectedEmail || record.emailKulindwa || record.email || record.emailAddress || "",
      status: record.status || "active",
      owner: record.userName || record.userEmail || record.userId || "—",
    })),
    ...protectionRequests.filter((record) => record.status === "approved").flatMap((record) => {
      const emails = Array.isArray(record.emailsToProtect) ? record.emailsToProtect
        : String(record.emailKulindwa || record.email || "").split(/[;,\\n]/);
      return emails.map((email: string) => ({
        email: String(email || "").trim(),
        status: record.status,
        owner: record.userName || record.userEmail || record.userId || "—",
      }));
    }),
  ].filter((record) => record.email && record.email.includes("@"));
  const uniqueProtectedEmails = [...new Map(protectedEmailRows.map((record) => [record.email.toLowerCase(), record])).values()];
  const activeProtectedEmails = uniqueProtectedEmails.filter((record) => record.status === "active" || record.status === "approved");
  const pending = protectionRequests.filter((x) => x.status === "pending").length;
  const activeTracking = rawDevices.filter((x) => ["tracking", "active"].includes(x.status.toLowerCase())).length;
  const threats = alerts.filter((x) => x.source === "system" || x.type === "security" || x.type === "auto_protection").length;
  const activityTrend = Array.from({ length: 7 }, (_, index) => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - (6 - index));
    const nextDay = new Date(day);
    nextDay.setDate(nextDay.getDate() + 1);
    const inDay = (value: any) => millis(value) >= day.getTime() && millis(value) < nextDay.getTime();
    return {
      label: day.toLocaleDateString(language === "English" ? "en-GB" : "sw-TZ", { weekday: "short" }),
      alerts: alerts.filter((item) => inDay(item.createdAt)).length,
      notifications: notifications.filter((item) => inDay(item.createdAt)).length,
      iris: logs.filter((item) => inDay(item.createdAt || item.updatedAt)).length,
    };
  });
  const activityMax = Math.max(1, ...activityTrend.map((day) => day.alerts + day.notifications + day.iris));
  const alertTypes = [
    { label: t("Mfumo"), count: alerts.filter((item) => item.source === "system").length, tone: "system" },
    { label: t("Usalama"), count: alerts.filter((item) => item.type === "security" || item.dangerType).length, tone: "security" },
    { label: t("Nyingine"), count: alerts.filter((item) => item.source !== "system" && item.type !== "security" && !item.dangerType).length, tone: "other" },
  ];
  const alertTypeTotal = Math.max(1, alertTypes.reduce((sum, item) => sum + item.count, 0));
  const dateLocale = language === "English" ? "en-GB" : "sw-TZ";
  const latestSystemAlert = alerts.find((item) => item.source === "system");
  const latestProtectedEmail = uniqueProtectedEmails[0];
  const latestEvents = [
    ...alerts.slice(0, 8).map((x) => ({ ...x, eventTime: x.createdAt, eventKind: "alert" })),
    ...logs.slice(0, 8).map((x) => ({ ...x, eventTime: x.createdAt || x.updatedAt, eventKind: "agent" })),
    ...notifications.slice(0, 6).map((x) => ({ ...x, eventTime: x.createdAt, eventKind: "notification" })),
  ].sort((a, b) => millis(b.eventTime) - millis(a.eventTime)).slice(0, 12);

  const jumpTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const statusText = error ? t("Hitilafu ya data") : loading ? t("Inapakia") : collectionErrors.length ? t("Data hazijakamilika") : t("Mfumo unasoma data");

  return (
    <section className="ss-command" aria-label="SimuSalama Command Center">
      <header className="ss-command-hero">
        <div className="ss-command-hero-copy">
          <span className="ss-command-eyebrow">{t("OPERESHENI ZA USALAMA SIMUSALAMA")}</span>
          <h2>Command Center</h2>
          <p>{t("Kituo kikuu cha ufuatiliaji wa vifaa, vitisho na shughuli za Iris.")}</p>
          <div className="ss-command-statusline"><span className={error ? "ss-status-dot danger" : "ss-status-dot"} />{statusText}<span>•</span>{t("Sasisho la mwisho")}: {data.updatedAt ? new Date(data.updatedAt).toLocaleTimeString(dateLocale, { timeZone: "Africa/Dar_es_Salaam" }) : "—"}</div>
        </div>
        <div className="ss-command-hero-actions">
          <div className="ss-command-live"><i /> {t("UFUATILIAJI WA MOJA KWA MOJA")}</div>
          <button type="button" onClick={() => void refresh()} disabled={loading}>{loading ? t("Inapakia...") : t("Refresh sasa")}</button>
        </div>
        <div className="ss-hero-orbit orbit-one" /><div className="ss-hero-orbit orbit-two" />
      </header>

      {error && <div className="ss-command-error" role="alert">{error}</div>}

      <div className="ss-command-metrics">
        <article><span className="ss-metric-icon cyan">▣</span><strong>{users.length}</strong><small>{t("Watumiaji")}</small><em>{t("WATUMIAJI WALIOSAJILIWA")}</em></article>
        <article><span className="ss-metric-icon blue">⌖</span><strong>{rawDevices.length}</strong><small>{t("Vifaa vilivyosajiliwa")}</small><em>{t("ORODHA YA VIFAA")}</em></article>
        <article><span className="ss-metric-icon violet">◉</span><strong>{activeTracking}</strong><small>{t("Tracking inayoendelea")}</small><em>{t("UFUATILIAJI UNAOFANYIKA")}</em></article>
        <article><span className="ss-metric-icon red">⚠</span><strong>{threats}</strong><small>{t("Tahadhari za usalama")}</small><em>{t("ISHARA ZA USALAMA")}</em></article>
        <article><span className="ss-metric-icon green">⛨</span><strong>{protections.filter((x) => x.status === "active").length}</strong><small>{t("Ulinzi ulio hai")}</small><em>{t("ULINZI ULIO HAI")}</em></article>
        <article><span className="ss-metric-icon amber">◷</span><strong>{pending}</strong><small>{t("Maombi yanayosubiri")}</small><em>{t("MAOMBI YANAYOSUBIRI")}</em></article>
      </div>

      <div className="ss-command-toolbar">
        <div><span className="ss-toolbar-kicker">{t("UDHIBITI WA MFUMO")}</span><strong>{t("Ufuatiliaji wa mfumo")}</strong></div>
        <label className="ss-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} /> {t("Refresh automatic kila dakika 5")}</label>
        <span className="ss-data-stamp">{t("Data husasishwa bila polling nzito")}</span>
      </div>

      <section className="ss-command-deck" aria-label="Command modules visual preview">
        <div className="ss-deck-heading"><div><span>{t("KITUO CHA UDHIBITI WA KIMKAKATI")}</span><h3>{t("Vituo vya udhibiti")}</h3></div><b>{t("MUONEKANO WA AWALI")}</b></div>
        <div className="ss-deck-grid">
          <article className="ss-deck-card active"><span className="ss-deck-icon">⌖</span><div><small>01 / {t("UJASUSI WA MAENEO")}</small><strong>{t("Ufuatiliaji wa moja kwa moja")}</strong><em>{t("Ramani na maeneo")}</em></div><i className="ss-deck-pulse" /></article>
          <article className="ss-deck-card"><span className="ss-deck-icon">◉</span><div><small>02 / {t("UCHANGANUZI WA IRIS AI")}</small><strong>{t("Uchanganuzi wa Iris")}</strong><em>{t("Rada na uchunguzi")}</em></div><i className="ss-deck-pulse" /></article>
          <article className="ss-deck-card"><span className="ss-deck-icon">▦</span><div><small>03 / {t("MTANDAO WA VIFAA")}</small><strong>{t("Mtandao wa vifaa")}</strong><em>{t("Mwonekano wa vifaa")}</em></div><i className="ss-deck-pulse" /></article>
          <article className="ss-deck-card"><span className="ss-deck-icon">⌁</span><div><small>04 / {t("UCHAMBUZI WA VITISHO")}</small><strong>{t("Ufuatiliaji wa vitisho")}</strong><em>{t("Paneli ya usalama")}</em></div><i className="ss-deck-pulse" /></article>
          <article className="ss-deck-card"><span className="ss-deck-icon">◎</span><div><small>05 / {t("UPELEKAJI WA TAHADHARI")}</small><strong>{t("Njia za tahadhari")}</strong><em>{t("Mwonekano wa arifa")}</em></div><i className="ss-deck-pulse" /></article>
          <article className="ss-deck-card"><span className="ss-deck-icon">⛨</span><div><small>06 / {t("AFYA YA MFUMO")}</small><strong>{t("Afya ya mfumo")}</strong><em>{t("Muonekano wa huduma")}</em></div><i className="ss-deck-pulse" /></article>
        </div>
      </section>

      <section className="ss-command-analytics" aria-label="Command Center analytics">
        <article className="ss-command-panel ss-activity-chart">
          <div className="ss-panel-heading"><div><span>{t("UCHAMBUZI WA UENDESHAJI")}</span><h3>{t("Mwenendo wa shughuli")}</h3></div><b className="ss-count-pill">7 {t("siku")}</b></div>
          <div className="ss-chart-legend"><span><i className="chart-alert" />{t("Alerts")}</span><span><i className="chart-notice" />{t("Arifa")}</span><span><i className="chart-iris" />Iris</span></div>
          <div className="ss-activity-bars">
            {activityTrend.map((day) => <div className="ss-activity-day" key={day.label}>
              <div className="ss-bar-stack" title={`Alerts: ${day.alerts}, Notifications: ${day.notifications}, Iris: ${day.iris}`}>
                <i className="bar-alert" style={{ height: `${day.alerts / activityMax * 100}%` }} />
                <i className="bar-notice" style={{ height: `${day.notifications / activityMax * 100}%` }} />
                <i className="bar-iris" style={{ height: `${day.iris / activityMax * 100}%` }} />
              </div><small>{day.label}</small>
            </div>)}
          </div>
          <p className="ss-panel-note">{t("Chati inahesabu rekodi zilizopokelewa katika siku saba zilizopita; siku zisizo na rekodi huonekana sifuri.")}</p>
        </article>
        <article className="ss-command-panel ss-threat-chart">
          <div className="ss-panel-heading"><div><span>{t("MGAWANYO WA VITISHO")}</span><h3>{t("Mgawanyo wa alerts")}</h3></div><b className="ss-count-pill">{alerts.length}</b></div>
          <div className="ss-threat-chart-body">
            <div className="ss-donut-chart" style={{ background: `conic-gradient(#fb7185 0 ${alertTypes[0].count / alertTypeTotal * 100}%, #f59e0b ${alertTypes[0].count / alertTypeTotal * 100}% ${(alertTypes[0].count + alertTypes[1].count) / alertTypeTotal * 100}%, #38bdf8 ${(alertTypes[0].count + alertTypes[1].count) / alertTypeTotal * 100}% 100%)` }}><strong>{alerts.length}</strong><small>{t("Alerts")}</small></div>
            <div className="ss-threat-legend">{alertTypes.map((item) => <div key={item.tone}><i className={`threat-${item.tone}`} /><span>{item.label}</span><b>{item.count}</b></div>)}</div>
          </div>
          <p className="ss-panel-note">{t("Mgawanyo huu ni wa rekodi za alerts zilizopakiwa, si utabiri wa vitisho.")}</p>
        </article>
      </section>

      <section className="ss-command-security-grid" aria-label="Protected email and alert production monitors">
        <article className="ss-command-panel ss-protected-radar">
          <div className="ss-panel-heading"><div><span>{t("MTANDAO WA EMAIL ZILIZOLINDWA")}</span><h3>{t("Ufuatiliaji wa Protected Emails")}</h3></div><b className="ss-count-pill">{activeProtectedEmails.length} {t("ZILIZO HAI")}</b></div>
          <div className="ss-security-monitor">
            <div className="ss-radar-stage ss-radar-email"><div className="ss-radar-grid"><i /><i /><i /><span /></div><div className="ss-radar-sweep" /><b className="ss-radar-core">EMAIL</b>
              {activeProtectedEmails.slice(0, 8).map((record, index) => <em key={record.email} className="ss-network-blip" style={{ "--blip-angle": `${index * 45}deg`, "--blip-radius": `${30 + (index % 3) * 8}%` } as any} />)}
            </div>
            <div className="ss-security-readout"><strong>{uniqueProtectedEmails.length}</strong><span>{t("Emails zilizotambuliwa")}</span><strong>{activeProtectedEmails.length}</strong><span>{t("Zilizo active")}</span><small>{latestProtectedEmail ? `${t("Rekodi ya karibuni")}: ${latestProtectedEmail.email}` : t("Hakuna protected email iliyopatikana kwenye data iliyosomwa.")}</small></div>
          </div>
          <div className="ss-email-list">{uniqueProtectedEmails.slice(0, 4).map((record) => <div key={record.email}><span>{record.email}</span><b>{record.status}</b></div>)}</div>
          <p className="ss-panel-note">{t("Radar inaonyesha idadi ya protected email zilizorudishwa na backend. Haiskani inbox wala kuthibitisha kuingia bila data ya tukio.")}</p>
        </article>
        <article className="ss-command-panel ss-alert-radar">
          <div className="ss-panel-heading"><div><span>{t("UTENGENEZAJI WA ALERTS • ISHARA HALISI")}</span><h3>{t("Kituo cha uzalishaji wa tahadhari")}</h3></div><b className="ss-scan-state"><i /> {t("UFUATILIAJI")}</b></div>
          <div className="ss-security-monitor">
            <div className="ss-radar-stage ss-radar-alert"><div className="ss-radar-grid"><i /><i /><i /><span /></div><div className="ss-radar-sweep" /><b className="ss-radar-core">ALERT</b>
              {alerts.slice(0, 8).map((item, index) => <em key={item.id || index} className="ss-alert-blip" style={{ "--blip-angle": `${index * 45}deg`, "--blip-radius": `${28 + (index % 3) * 9}%` } as any} />)}
            </div>
            <div className="ss-security-readout"><strong>{alerts.length}</strong><span>{t("Alerts zilizorekodiwa")}</span><strong>{notifications.length}</strong><span>{t("Arifa")}</span><small>{latestSystemAlert ? `${t("Tukio la mwisho")}: ${latestSystemAlert.title || latestSystemAlert.type || t("Alert ya mfumo")}` : t("Hakuna system alert iliyopatikana kwenye data iliyosomwa.")}</small></div>
          </div>
          <div className="ss-alert-queue">
            <div><strong>{alertDelivery.pending}</strong><span>{t("Zinasubiri kutumwa")}</span></div>
            <div><strong>{alertDelivery.sent}</strong><span>{t("Zilizotumwa")}</span></div>
            <div><strong>{alertDelivery.failed}</strong><span>{t("Zilizoshindwa")}</span></div>
          </div>
          <div className="ss-alert-production-status"><span><i />{t("Security Engine active")}</span><span>{t("Injini ya usalama huzalisha alerts; Iris Agent huzituma kwa email. Paneli hii huonyesha hali halisi ya foleni.")}</span></div>
          <div className="ss-sensitivity-policy">
            <span>{t("Sera ya sensitivity")}</span>
            <b>3 / 15 min</b><small>{t("Majaribio yaliyoshindikana")}</small>
            <b>30 min</b><small>{t("Muda wa kuzuia kurudia alert")}</small>
            <b>8 / 15 min</b><small>{t("Kikomo cha matukio yanayohesabiwa")}</small>
          </div>
          <p className="ss-panel-note">{t("Takwimu za kutuma zinatokana na emailDeliveryStatus ya kila alert; hakuna mafanikio yanayokadiriwa.")}</p>
        </article>
      </section>

      <div className="ss-command-main-grid">
        <section className="ss-command-panel ss-map-panel" id="ss-live-map">
          <div className="ss-panel-heading"><div><span>{t("TAARIFA ZA ENEO MUDA HALISI")}</span><h3>{t("Ramani ya Live Tracking")}</h3></div><b className="ss-count-pill">{selectedHistory.length} {t("Rekodi za GPS")}</b></div>
          <div className="ss-map-wrap">
            <div className="ss-map-radar-trigger" aria-hidden="false">
              <div className="ss-map-radar-grid"><i /><i /><i /><span /></div>
              <div className="ss-map-radar-sweep" />
              <button className="ss-map-radar-core" type="button" aria-label={t("Tafuta maeneo ya kifaa kilichochaguliwa")} title={t("Tafuta maeneo ya kifaa kilichochaguliwa")} onClick={() => setRadarScanRequest((value) => value + 1)} disabled={!selected || (!selectedHistory.length && selected.latitude === null)} />
            </div>
            <MapContainer center={[0, 0]} zoom={1} minZoom={1} maxZoom={18} scrollWheelZoom className="ss-live-map">
              <LiveLocationViewport devices={selectedLiveDevices} />
              <SelectedDeviceViewport device={selected} />
              <SelectedPhoneRadar points={selectedHistory} device={selected} request={radarScanRequest} />
              <TileLayer attribution='Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community' url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" />
              {selectedRecordedTracks.flatMap((track) => {
                const points = track.points;
                if (points.length < 2) return [];
                return [
                  <Polyline key={`track-line:${track.ownerId}:${track.phoneId}:${track.trackingDeviceId}`} positions={points.map((point) => [point.latitude, point.longitude] as [number, number])}
                    pathOptions={{ color: "#fbbf24", weight: 1.5, opacity: 0.62, lineCap: "round", lineJoin: "round" }} />,
                  ...points.slice(1).map((point, index) => {
                    const previous = points[index];
                    const lat1 = previous.latitude * Math.PI / 180;
                    const lat2 = point.latitude * Math.PI / 180;
                    const dLon = (point.longitude - previous.longitude) * Math.PI / 180;
                    const y = Math.sin(dLon) * Math.cos(lat2);
                    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
                    const bearing = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
                    const mid: [number, number] = [(previous.latitude + point.latitude) / 2, (previous.longitude + point.longitude) / 2];
                    const arrowIcon = L.divIcon({ className: "ss-track-direction-arrow", html: '<span style="display:block;color:#fbbf24;font-size:13px;line-height:16px;text-shadow:0 0 4px #06152b;transform:rotate(' + bearing + 'deg)">➤</span>', iconSize: [16, 16], iconAnchor: [8, 8] });
                    return <Marker key={`track-arrow:${track.ownerId}:${track.phoneId}:${track.trackingDeviceId}:${index}`} position={mid} icon={arrowIcon} interactive={false} />;
                  })
                ];
              })}
              {selectedRecordedTracks.flatMap((track) => track.points.map((entry, index) => (
                <CircleMarker key={`${track.ownerId}:${track.phoneId}:${track.trackingDeviceId}:${entry.point.id || index}`}
                  center={[entry.latitude, entry.longitude]}
                  radius={index === track.points.length - 1 ? 7 : 4}
                  pathOptions={{ color: index === track.points.length - 1 ? "#fbbf24" : "#67e8f9", fillColor: index === track.points.length - 1 ? "#f59e0b" : "#0891b2", fillOpacity: .9, weight: 2 }}
                  eventHandlers={{ click: () => track.device && setSelectedId(track.device.key) }}>
                  <Popup>
                    <strong>{track.device?.userName || t("Kifaa kilichosajiliwa")}</strong><br />
                    {track.device ? `${track.device.brand} ${track.device.model}` : track.phoneId}<br />
                    {entry.point.locationText || `${entry.latitude}, ${entry.longitude}`}<br />
                    {t("Rekodi ya GPS")}: {timeLabel(entry.point.capturedAt || entry.point.createdAt, dateLocale)}<br />
                    {t("Usahihi")}: {entry.point.accuracy != null ? `${Math.round(Number(entry.point.accuracy))} m` : "—"}
                  </Popup>
                </CircleMarker>
              )))}
              {selectedLiveDevices.map((device) => (
                <Fragment key={`live-group:${device.key}`}>
                <CircleMarker key={`accuracy:${device.key}`} center={[device.latitude!, device.longitude!]} radius={Math.max(8, Math.min(28, (device.accuracy || 0) / 2))}
                  pathOptions={{ color: "#22d3ee", fillColor: "#22d3ee", fillOpacity: .12, weight: 1, opacity: .65 }} />
                <CircleMarker key={`latest:${device.key}`} center={[device.latitude!, device.longitude!]} radius={selected?.key === device.key ? 10 : 7}
                  pathOptions={{ color: selected?.key === device.key ? "#fbbf24" : "#67e8f9", fillColor: selected?.key === device.key ? "#f59e0b" : "#0891b2", fillOpacity: .9, weight: 2 }}
                  eventHandlers={{ click: () => setSelectedId(device.key) }}>
                  <Popup><strong>{device.userName}</strong><br />{device.brand} {device.model}<br />{device.location}<br />{t("Hali")}: LIVE • {t("GPS imepokelewa hivi karibuni")}<br />{t("Muda wa kupokelewa na server")}: {timeLabel(device.lastSeen, dateLocale)}<br />{t("Muda wa GPS")}: {timeLabel(device.capturedAt, dateLocale)}<br />{t("Usahihi wa GPS")}: {device.accuracy != null ? `${Math.round(device.accuracy)} m` : "—"}</Popup>
                </CircleMarker>
                </Fragment>
              ))}
            </MapContainer>
          </div>
          <div className="ss-map-legend"><span><i className="cyan-dot" /> {t("Historia ya GPS")}</span><span><i className="amber-dot" /> {t("GPS ya sasa")}</span><span>{selectedHistory.length} {t("rekodi")} • {selectedLiveDevices.length} {t("LIVE")} • {selectedStaleDevices.length} {t("za zamani")}</span></div>
          <div className="ss-map-foot"><span>{selectedLiveDevices.length ? t("Kifaa hiki kina GPS mpya iliyothibitishwa.") : t("Kifaa hiki hakina GPS mpya iliyothibitishwa ndani ya dakika 2. Historia ya zamani haionyeshwi kama LIVE.")}</span><button type="button" onClick={() => jumpTo("ss-device-inventory")}>{t("Orodha ya vifaa")} ↓</button></div>
          <section className="ss-location-timeline" aria-label="GPS location timeline">
            <div className="ss-timeline-heading"><strong>{t("Mtiririko wa location kwa muda")}</strong><span>{selectedHistory.length} {t("rekodi")}</span></div>
            {!selectedHistory.length ? <p className="ss-empty-copy">{t("Hakuna historia ya GPS ya kifaa hiki iliyopatikana.")}</p> :
              <ol>{selectedHistory.slice(-12).reverse().map((entry, index, newestFirst) => {
                const previous = newestFirst[index + 1];
                const currentTime = entry.point.capturedAt || entry.point.createdAt;
                const previousTime = previous?.point.capturedAt || previous?.point.createdAt;
                return <li key={entry.point.id || `${entry.latitude}:${entry.longitude}:${index}`}>
                  <span className="ss-timeline-dot" />
                  <div><b>{timeLabel(currentTime, dateLocale)}</b><small>{entry.point.locationText || `${entry.latitude.toFixed(6)}, ${entry.longitude.toFixed(6)}`}</small>
                    <small>{t("Usahihi")}: {entry.point.accuracy != null ? `${Math.round(Number(entry.point.accuracy))} m` : "—"}{previous ? ` • ${t("Muda tangu rekodi iliyotangulia")}: ${elapsedLabel(previousTime, currentTime)}` : ` • ${t("Rekodi ya mwisho")}`}</small></div>
                </li>;
              })}</ol>}
          </section>
        </section>

        <aside className="ss-command-side">
          <section className="ss-command-panel ss-radar-panel">
            <div className="ss-panel-heading"><div><span>{t("IRIS • UCHANGANUZI WA USALAMA")}</span><h3>{t("Kichanganuzi cha usalama")}</h3></div><b className="ss-scan-state"><i /> {t("INACHANGANUA")}</b></div>
            <div className="ss-radar-stage"><div className="ss-radar-grid"><i /><i /><i /><span /></div><div className="ss-radar-sweep" /><b className="ss-radar-core">IRIS</b><em className="radar-blip blip-a" /><em className="radar-blip blip-b" /><em className="radar-blip blip-c" /></div>
            <div className="ss-radar-caption"><span>{t("Muonekano wa scan")}</span><strong>{t("Matukio halisi")}: {alerts.length + logs.length}</strong></div>
            <p className="ss-panel-note">{t("Miondoko ya radar ni kiashirio cha muonekano tu; matukio na takwimu hutokana na rekodi halisi zilizopokelewa.")}</p>
          </section>
          <section className="ss-command-panel ss-selected-panel">
            <div className="ss-panel-heading"><div><span>{t("UKAGUZI WA KIFAA")}</span><h3>{t("Kifaa kilichochaguliwa")}</h3></div><b className="ss-count-pill">{selected ? "01" : "00"}</b></div>
            {selected ? <div className="ss-device-detail">
              <strong>{selected.brand} {selected.model || t("Kifaa")}</strong>
              <span>{selected.userName} • {selected.email}</span>
              <div className="ss-detail-grid"><div><small>IMEI</small><b>{selected.imei}</b></div><div><small>{t("Hali")}</small><b>{selected.status}</b></div><div><small>{t("Betri")}</small><b>{selected.battery}{typeof selected.battery === "number" ? "%" : ""}</b></div><div><small>{t("Mara ya mwisho")}</small><b>{timeLabel(selected.lastSeen, dateLocale)}</b></div></div>
              <p>{t("Mahali")}: {selected.location}</p>
              {selected.latitude !== null && selected.longitude !== null && <a href={`https://www.google.com/maps/search/?api=1&query=${selected.latitude},${selected.longitude}`} target="_blank" rel="noreferrer">{t("Fungua Google Maps")} ↗</a>}
            </div> : <p className="ss-empty-copy">{t("Chagua kifaa chenye GPS kwenye ramani au orodha ya vifaa.")}</p>}
          </section>
        </aside>
      </div>

      <section className="ss-command-panel ss-inventory-panel" id="ss-device-inventory">
        <div className="ss-panel-heading"><div><span>{t("VIFAA VILIVYOUNGANISHWA")}</span><h3>{t("Vifaa na taarifa za tracking")}</h3></div><b className="ss-count-pill">{filteredDevices.length} {t("Vifaa")}</b></div>
        <div className="ss-inventory-tools">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Tafuta IMEI, mtumiaji, email au modeli")} aria-label={t("Tafuta vifaa")} />
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t("Chuja vifaa")}>
            <option value="all">{t("Vifaa vyote")}</option><option value="tracking">{t("Ufuatiliaji")}</option><option value="lost">{t("Vilivyoripotiwa kupotea")}</option><option value="found">{t("Vilivyopatikana")}</option><option value="located">{t("Vyenye GPS")}</option>
          </select>
        </div>
        <div className="ss-device-table-wrap"><table className="ss-device-table"><thead><tr><th>{t("Mtumiaji / Kifaa")}</th><th>IMEI</th><th>{t("Hali")}</th><th>{t("Betri")}</th><th>{t("Mahali")}</th><th>{t("Mara ya mwisho")}</th><th /></tr></thead>
          <tbody>{filteredDevices.slice(0, 100).map((device) => <tr key={device.key} className={selected?.key === device.key ? "selected" : ""} onClick={() => setSelectedId(device.key)}>
            <td><strong>{device.userName}</strong><small>{device.brand} {device.model} • {device.email}</small></td><td>{device.imei}</td><td><span className={`ss-device-state ${device.status.toLowerCase().includes("track") ? "tracking" : device.status.toLowerCase().includes("found") ? "found" : "neutral"}`}>{device.status}</span></td><td>{device.battery}{typeof device.battery === "number" ? "%" : ""}</td><td>{device.location}</td><td>{timeLabel(device.lastSeen)}</td><td><button type="button" onClick={(e) => { e.stopPropagation(); setSelectedId(device.key); jumpTo("ss-live-map"); }}>{t("Angalia")} ↗</button></td>
          </tr>)}</tbody></table>
          {!filteredDevices.length && <p className="ss-empty-copy">{t("Hakuna kifaa kinacholingana na kichujio au hakuna data iliyopatikana.")}</p>}
        </div>
        {rawDevices.length > 100 && <p className="ss-panel-note">{t("Inaonyesha vifaa 100 vya kwanza kati ya")} {rawDevices.length}.</p>}
      </section>

      <div className="ss-command-bottom-grid">
        <section className="ss-command-panel">
          <div className="ss-panel-heading"><div><span>{t("MTIRIRIKO WA MATUKIO HALISI")}</span><h3>{t("Matukio ya hivi karibuni")}</h3></div><b className="ss-count-pill">{latestEvents.length}</b></div>
          <div className="ss-event-list">{latestEvents.map((event, index) => <article key={event.id || index}><i className={event.eventKind} /><div><strong>{event.title || event.action || event.eventType || event.type || t("Tukio la mfumo")}</strong><p>{event.message || event.reason || event.outcome || event.userName || "—"}</p><small>{event.eventKind.toUpperCase()} • {timeLabel(event.eventTime, dateLocale)}</small></div></article>)}
            {!latestEvents.length && <p className="ss-empty-copy">{t("Hakuna matukio yaliyorekodiwa bado.")}</p>}</div>
        </section>
        <section className="ss-command-panel">
          <div className="ss-panel-heading"><div><span>{t("IRIS AGENT • UENDESHAJI OTOMATIKI")}</span><h3>{t("Shughuli za Iris Agent")}</h3></div><b className="ss-count-pill">{logs.length}</b></div>
          <div className="ss-agent-feed">{logs.map((log, index) => <article key={log.id || index}><span className={log.outcome === "success" ? "success" : log.outcome === "error" ? "failed" : "held"}>{log.outcome || "LOG"}</span><div><strong>{log.action || t("Hatua ya Agent")}</strong><p>{log.reason || log.message || "—"}</p><small>{timeLabel(log.createdAt || log.updatedAt, dateLocale)}</small></div></article>)}
            {!logs.length && <p className="ss-empty-copy">{t("Hakuna log zilizorudishwa bado.")}</p>}</div>
          <p className="ss-panel-note">{t("Command Center inaonyesha ripoti tu; haianzishi kazi za Iris Agent.")}</p>
        </section>
      </div>

      <footer className="ss-command-footer"><span>{t("KITUO CHA AMRI CHA SIMUSALAMA")}</span><span>{t("Hali ya data")}: {collectionErrors.length ? t("Sehemu hazijapatikana") : t("Usomaji umekamilika")}</span><span>{t("Sasisho")}: {data.updatedAt ? new Date(data.updatedAt).toLocaleString(dateLocale, { timeZone: "Africa/Dar_es_Salaam" }) : "—"}</span></footer>
      {collectionErrors.length > 0 && <div className="ss-command-error"><strong>{t("Baadhi ya data haikupatikana")}:</strong> {collectionErrors.map((x) => x.name).join(", ")}<details><summary>{t("Maelezo ya hitilafu")}</summary>{collectionErrors.map((x) => <p key={x.name}>{x.name}: {x.error}</p>)}</details></div>}
    </section>
  );
}
