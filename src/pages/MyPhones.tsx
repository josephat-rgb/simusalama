import { useEffect, useState } from "react";
import { apiUrl } from "../api";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { useLanguage } from "../context/LanguageContext";
import { addDoc, collection, doc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";
import { getTrackingDeviceId } from "../lib/trackingDevice";

type DeviceManagementStatus = {
  isDeviceOwner: boolean;
  locationEnabled: boolean;
  supportedRemoteLocationControl: boolean;
  androidSdk: number;
};
const NativeDeviceManagement = registerPlugin<{
  getDeviceManagementStatus(): Promise<DeviceManagementStatus>;
  setLocationEnabled(options: { enabled: boolean }): Promise<DeviceManagementStatus>;
}>("OfflineLocationSync");

const createdAtValue = (value: any) => {
  const date = value?.toDate ? value.toDate() : new Date(value || 0);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
};

async function loadOwned(collectionName: "phones" | "lostPhones", userId: string) {
  const [byUser, byOwner] = await Promise.all([
    getDocs(query(collection(db, collectionName), where("userId", "==", userId))),
    getDocs(query(collection(db, collectionName), where("ownerId", "==", userId))),
  ]);
  return [...new Map([...byUser.docs, ...byOwner.docs].map((item) => [
    item.id, { id: item.id, ...item.data() },
  ])).values()];
}

export default function MyPhones() {
  const { t } = useLanguage();
  const [myPhones, setMyPhones] = useState<any[]>([]);
  const [deviceManagement, setDeviceManagement] = useState<DeviceManagementStatus | null>(null);
  const [deviceManagementError, setDeviceManagementError] = useState("");
  const [lostReports, setLostReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [consentBusyId, setConsentBusyId] = useState("");
  const [consentMessage, setConsentMessage] = useState("");
  const [deletingPhoneId, setDeletingPhoneId] = useState("");
  const [deleteMessage, setDeleteMessage] = useState("");
  const [remoteGpsBusyId, setRemoteGpsBusyId] = useState("");
  const [remoteGpsMessage, setRemoteGpsMessage] = useState("");

  const requestRemoteGps = async (phone: any) => {
    const owner = auth.currentUser;
    if (!owner || (phone.ownerId !== owner.uid && phone.userId !== owner.uid)) {
      setRemoteGpsMessage("Ombi limekataliwa: akaunti hii si mmiliki wa simu.");
      return;
    }
    setRemoteGpsBusyId(phone.id);
    setRemoteGpsMessage("");
    try {
      const idToken = await owner.getIdToken();
      const response = await fetch(apiUrl("/api/device-push"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + idToken },
        body: JSON.stringify({ operation: "create-gps-command", phoneId: phone.id, command: "ENABLE_GPS" }),
      });
      const created = await response.json().catch(() => ({}));
      if (!response.ok || !created.ok || !created.commandId) throw new Error(created.error || "Amri haikutumwa.");
      setRemoteGpsMessage("Amri imetumwa kwa app ya kifaa. Inasubiri uthibitisho wa GPS...");
      for (let attempt = 0; attempt < 8; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 2500));
        const freshToken = await owner.getIdToken();
        const check = await fetch(apiUrl("/api/device-push"), {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + freshToken },
          body: JSON.stringify({ operation: "get-gps-command", commandId: created.commandId }),
        });
        const state = await check.json().catch(() => ({}));
        if (!check.ok || !state.ok) continue;
        if (state.command?.status === "success" && state.command?.locationEnabled === true) {
          setRemoteGpsMessage("SUCCESS: Android imethibitisha kuwa system Location imewashwa.");
          return;
        }
        if (state.command?.status === "failed" || state.command?.status === "delivery_failed") {
          setRemoteGpsMessage("FAILED: " + (state.command?.reason || state.command?.status));
          return;
        }
      }
      setRemoteGpsMessage("Amri imetumwa, lakini kifaa hakijarudisha uthibitisho bado. Hii si SUCCESS; angalia tena baadaye.");
    } catch (error) {
      setRemoteGpsMessage("Imeshindikana: " + (error instanceof Error ? error.message : "Hitilafu ya mtandao."));
    } finally {
      setRemoteGpsBusyId("");
    }
  };

  const deletePhone = async (phone: any) => {
    const uid = auth.currentUser?.uid;
    if (!uid || (phone.userId !== uid && phone.ownerId !== uid)) { setDeleteMessage("Huwezi kufuta simu isiyo kwenye akaunti yako."); return; }
    const label = String(phone.brand || "") + " " + String(phone.model || "Simu") + " • IMEI " + String(phone.imei || "—");
    if (!window.confirm("Una uhakika unataka kufuta " + label + "? Simu itaondolewa kwenye Simu Zangu na Command Center pamoja na ripoti na historia yake ya GPS. Akaunti yako na simu nyingine hazitafutwa.")) return;
    setDeletingPhoneId(phone.id); setDeleteMessage("");
    try {
      const token = await auth.currentUser!.getIdToken();
      const response = await fetch(apiUrl("/api/delete-my-phone"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ action: "delete_my_phone", phoneDocId: phone.id }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || "Imeshindikana kufuta simu.");
      setMyPhones((current) => current.filter((item) => item.id !== phone.id));
      setLostReports((current) => current.filter((item) => item.phoneId !== phone.id && String(item.imei || "") !== String(phone.imei || "")));
      setDeleteMessage("Simu imefutwa kwenye akaunti yako na Command Center pamoja na rekodi zake zilizounganishwa. GPS points zilizofutwa: " + (result.deletedLocationPoints || 0) + ".");
      window.dispatchEvent(new Event("simusalama:tracking-consent-changed"));
    } catch (deleteError) {
      console.error("Could not delete registered phone", deleteError);
      setDeleteMessage(deleteError instanceof Error ? "Imeshindikana kufuta simu: " + deleteError.message : "Imeshindikana kufuta simu. Jaribu tena.");
    } finally { setDeletingPhoneId(""); }
  };
  const setLiveConsent = async (phone: any, grant: boolean) => {
    const uid = auth.currentUser?.uid;
    if (!uid || (phone.userId !== uid && phone.ownerId !== uid)) {
      setConsentMessage("Huwezi kubadilisha ruhusa ya simu isiyo yako.");
      return;
    }
    const currentDeviceId = getTrackingDeviceId();
    setConsentBusyId(phone.id);
    setConsentMessage("");
    try {
      if (grant) {
        // A phone must claim tracking from the physical device that is actually
        // running SimuSalama. One app installation must never stream the same
        // GPS fix into several registered phone records.
        const loadOwnedDevices = async (collectionName: "phones" | "lostPhones") => {
          const [byUser, byOwner] = await Promise.all([
            getDocs(query(collection(db, collectionName), where("userId", "==", uid))),
            getDocs(query(collection(db, collectionName), where("ownerId", "==", uid))),
          ]);
          return [...new Map([...byUser.docs, ...byOwner.docs].map((item) => [
            item.id, { id: item.id, ...item.data() },
          ])).values()];
        };
        const [registeredDevices, lostDevices] = await Promise.all([
          loadOwnedDevices("phones"),
          loadOwnedDevices("lostPhones"),
        ]);
        const anotherActivePhone = [...registeredDevices, ...lostDevices].find((item: any) =>
          item.id !== phone.id
          && item.trackingDeviceId === currentDeviceId
          && item.trackingConsent === "granted"
          && item.trackingStatus === "active",
        );
        if (anotherActivePhone) {
          throw new Error("Kifaa hiki tayari kimeunganishwa na simu nyingine inayofuatiliwa. Zima Live Location ya simu hiyo kwanza, kisha jaribu tena.");
        }
        const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
        if (isNativeAndroid) {
          // Do not call WebView navigator.geolocation first: on Android this can
          // fail before the native background-geolocation plugin gets a chance
          // to request runtime location permission. Consent is saved first;
          // LocationHeartbeat then starts the native watcher with
          // requestPermissions:true and Android presents its own permission flow.
          // The native background-geolocation watcher requests Android location
          // permissions itself. Do not block account consent on notification permission.
          // Android may still require its own foreground-service notification while GPS runs.
        } else {
          if (!navigator.geolocation) throw new Error("Kifaa hiki hakiungi mkono GPS.");
          await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              maximumAge: 0,
              timeout: 15000,
            });
          }).catch(() => {
            throw new Error("GPS haijaruhusiwa au haipatikani. Ruhusu Location kupitia ombi la kifaa kisha ujaribu tena.");
          });
        }
      }
      await updateDoc(doc(db, "phones", phone.id), grant ? {
        // Claim/rebind this registration to the device currently granting
        // consent; registration may originally have been entered elsewhere.
        trackingDeviceId: currentDeviceId,
        deviceId: currentDeviceId,
        trackingConsent: "granted",
        trackingConsentAt: serverTimestamp(),
        trackingConsentDeviceId: currentDeviceId,
        trackingStatus: "active",
      } : {
        trackingConsent: "revoked",
        trackingRevokedAt: serverTimestamp(),
        trackingStatus: "inactive",
      });
      setMyPhones((current) => current.map((item) => item.id === phone.id ? {
        ...item,
        trackingConsent: grant ? "granted" : "revoked",
        trackingStatus: grant ? "active" : "inactive",
      } : item));
      await addDoc(collection(db, "notifications"), {
        userId: uid,
        ownerId: uid,
        type: "location_status",
        source: "system",
        sender: "SimuSalama System",
        title: grant ? "Live Location imewashwa" : "Live Location imezimwa",
        message: grant
          ? `Ruhusa ya Live Location imetolewa kwa ${phone.brand || ""} ${phone.model || "simu yako"}. Mfumo utaonyesha hali halisi ya GPS baada ya kifaa kuruhusu na kutuma location.`
          : `Live Location imezimwa kwa ${phone.brand || ""} ${phone.model || "simu yako"}. Mfumo hautakusanya location mpya.`,
        read: false,
        createdAt: serverTimestamp(),
        phoneId: phone.id,
        trackingStatus: grant ? "active" : "inactive",
      });
      window.dispatchEvent(new Event("simusalama:tracking-consent-changed"));
      setConsentMessage(grant
        ? "Ridhaa imehifadhiwa. Thibitisha ruhusa za kifaa kwenye ombi la Android; hali ya GPS itaonekana hapa baada ya kuthibitishwa."
        : "Live Location imezimwa.");
    } catch (consentError) {
      console.error("Could not update live-location consent", consentError);
      const message = consentError instanceof Error ? consentError.message : "Hitilafu isiyojulikana.";
      setConsentMessage(`Imeshindikana kuwasha Live Location: ${message}`);
    } finally {
      setConsentBusyId("");
    }
  };

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
    let active = true;
    const timeout = window.setTimeout(() => {
      if (active) setDeviceManagementError("Ukaguzi haujajibiwa na Android ndani ya sekunde 8. Funga na fungua tena ukurasa; ikiwa itaendelea, native plugin inahitaji kurekebishwa.");
    }, 8000);
    NativeDeviceManagement.getDeviceManagementStatus()
      .then((status) => {
        if (!active) return;
        window.clearTimeout(timeout);
        setDeviceManagement(status);
        setDeviceManagementError("");
      })
      .catch((error) => {
        if (!active) return;
        window.clearTimeout(timeout);
        console.warn("Device Owner status unavailable", error);
        setDeviceManagementError("Imeshindikana kusoma hali ya Device Owner kutoka Android. Jaribu kufungua upya app.");
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let registeredByUser = new Map<string, any>();
    let registeredByOwner = new Map<string, any>();
    const listeners: Array<() => void> = [];
    const publishRegistered = () => {
      if (!active) return;
      const merged = new Map([...registeredByUser, ...registeredByOwner]);
      setMyPhones([...merged.values()].sort((a: any, b: any) =>
        createdAtValue(b.registeredAt || b.createdAt) - createdAtValue(a.registeredAt || a.createdAt),
      ));
      setLoading(false);
    };
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.href = "/login";
        return;
      }
      listeners.splice(0).forEach((stop) => stop());
      try {
        listeners.push(onSnapshot(
          query(collection(db, "phones"), where("userId", "==", user.uid)),
          (snapshot) => {
            registeredByUser = new Map(snapshot.docs.map((item) => [item.id, { id: item.id, ...item.data() }]));
            publishRegistered();
          },
          (snapshotError) => {
            console.error("Registered phone listener failed", snapshotError);
            if (active) setError(snapshotError.message || "Imeshindikana kusoma simu zilizosajiliwa.");
          },
        ));
        listeners.push(onSnapshot(
          query(collection(db, "phones"), where("ownerId", "==", user.uid)),
          (snapshot) => {
            registeredByOwner = new Map(snapshot.docs.map((item) => [item.id, { id: item.id, ...item.data() }]));
            publishRegistered();
          },
          (snapshotError) => {
            console.error("Owned phone listener failed", snapshotError);
            if (active) setError(snapshotError.message || "Imeshindikana kusoma simu zilizosajiliwa.");
          },
        ));
        const reports = await loadOwned("lostPhones", user.uid);
        if (active) setLostReports(reports.sort((a: any, b: any) =>
          createdAtValue(b.createdAt || b.updatedAt) - createdAtValue(a.createdAt || a.updatedAt),
        ));
      } catch (loadError) {
        console.error("Could not load owned phones", loadError);
        if (active) setError(loadError instanceof Error ? loadError.message : "Imeshindikana kupakia simu zako.");
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
      listeners.forEach((stop) => stop());
      unsubscribe();
    };
  }, []);

  const statusLabel = (phone: any) => {
    if (phone.status === "tracking" || phone.trackingStatus === "active") return "Inafuatiliwa";
    if (phone.status === "found" || phone.status === "recovered") return "Imepatikana";
    if (phone.status === "registered") return "Imesajiliwa";
    if (phone.status === "pending") return "Inasubiri Admin";
    return "Imepotea";
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-2xl mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">{t("Simu Zangu")}</h1>
          <button onClick={() => { window.location.href = "/dashboard"; }} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard")}</button>
        </div>
        <p className="text-gray-500 mt-1">Simu zilizosajiliwa na ripoti zako, mpya zaidi kwanza.</p>
        {loading && <SimuSalamaLoader />}
        {error && <p className="mt-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</p>}
        {consentMessage && <p className="mt-3 p-3 rounded-xl bg-cyan-50 text-cyan-950 text-sm" role="status">{consentMessage}</p>}
        {deleteMessage && <p className="mt-3 p-3 rounded-xl bg-amber-50 text-amber-950 text-sm" role="status">{deleteMessage}</p>}

        <h2 className="font-bold mt-6">Simu Zilizosajiliwa</h2>
        <div className="mt-3 space-y-3">
          {myPhones.map((phone) => (
            <article key={phone.id} className="bg-blue-50 rounded-2xl p-4 shadow">
              <div className="flex justify-between items-center">
                <p className="font-bold text-blue-900">{phone.brand || ""} {phone.model || "Simu"}</p>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">{statusLabel(phone)}</span>
              </div>
              <p className="text-sm text-gray-600 mt-1">IMEI: {phone.imei || "-"}</p>
              <button type="button" disabled={deletingPhoneId === phone.id} onClick={() => void deletePhone(phone)} className="mt-3 w-full rounded-xl bg-red-700 px-4 py-3 text-sm font-extrabold text-white shadow-sm disabled:opacity-50">{deletingPhoneId === phone.id ? "Inafuta simu..." : "🗑 Futa Simu Hii"}</button>
              {Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android" && (
                <div className="mt-2 rounded-xl border border-slate-200 bg-white p-3 text-sm" aria-live="polite">
                  <p className="font-semibold">Android Device Owner: {deviceManagement ? (deviceManagement.isDeviceOwner ? "YES" : "NO") : deviceManagementError ? "Haijajibiwa" : "Inakaguliwa..."}</p>
                  <p className="mt-1 text-xs text-slate-600">{deviceManagement
                    ? deviceManagement.isDeviceOwner
                      ? (deviceManagement.supportedRemoteLocationControl ? "Remote system Location control inasaidiwa na Android hii." : "Device Owner imethibitishwa; remote Location control ya mfumo haiungwi mkono kwenye Android hii.")
                      : "SimuSalama si Device Owner. Device Admin Apps pekee haitoshi kuwasha GPS ya mfumo kwa mbali."
                    : deviceManagementError || "Inasoma hali halisi kutoka Android DevicePolicyManager."}</p>
                </div>
              )}
              <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3">
                <p className="font-bold text-indigo-950">Remote GPS — idhini ya mmiliki kupitia Web Account</p>
                <p className="mt-1 text-xs text-indigo-900">Amri inalenga app iliyosajiliwa kwenye kifaa hiki. GPS itawashwa kimyakimya tu ikiwa Android imetambua SimuSalama kama Device Owner na inaruhusu uwezo huo.</p>
                <button type="button" disabled={remoteGpsBusyId === phone.id || !phone.trackingDeviceId} onClick={() => void requestRemoteGps(phone)} className="mt-2 w-full rounded-lg bg-indigo-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{remoteGpsBusyId === phone.id ? "Inatuma / inasubiri majibu..." : "Omba Kuwasha GPS kwa Mbali"}</button>
                {!phone.trackingDeviceId && <p className="mt-1 text-xs text-red-700">Hakuna kifaa lengwa kilichounganishwa na app.</p>}
                {remoteGpsMessage && <p className="mt-2 text-sm font-semibold text-indigo-950" role="status" aria-live="polite">{remoteGpsMessage}</p>}
              </div>
              <p className="text-xs text-gray-600">Registered - Real Format • GSMA haijathibitishwa</p>
              <p className="text-sm text-gray-600">Mahali: {phone.location || phone.lastLocation || "-"}</p>
              <div className="mt-2 rounded-xl border border-slate-200 bg-white p-3 text-sm" role="status" aria-live="polite">
                <p className="font-semibold">Feedback ya GPS: {
                  phone.lastLocationStatus === "live" ? "Location imepokelewa na kuhifadhiwa."
                  : phone.lastLocationStatus === "background_active" ? "Huduma ya Android imewashwa na inasubiri GPS fix mpya. Hii peke yake haithibitishi kuwa location mpya imerekodiwa."
                  : phone.lastLocationStatus === "background_permission_required" ? "Washa ruhusa ya Background location kwenye mipangilio ya Android."
                  : phone.lastLocationStatus === "permission_denied" ? "Ruhusa ya GPS imekataliwa kwenye kifaa."
                  : phone.lastLocationStatus === "gps_unavailable" ? "GPS haipatikani; washa Location."
                  : phone.lastLocationStatus === "gps_timeout" ? "GPS imechelewa; mfumo utajaribu tena."
                  : phone.lastLocationStatus === "send_failed" ? "GPS imepatikana lakini kutuma kumeshindikana."
                  : phone.lastLocationStatus === "offline_queued" ? "Simu iko offline: locations zimehifadhiwa kwenye foleni na zitasawazishwa internet ikirudi."
                  : "Inasubiri GPS kutoka kwenye kifaa kilichoruhusiwa."
                }</p>
                <p className="mt-1 text-xs text-gray-500">GPS iliporekodiwa: {phone.lastLocationCapturedAt ? new Date(createdAtValue(phone.lastLocationCapturedAt)).toLocaleString("sw-TZ", { timeZone: "Africa/Dar_es_Salaam" }) : phone.lastLocationUpdatedAt ? new Date(createdAtValue(phone.lastLocationUpdatedAt)).toLocaleString("sw-TZ", { timeZone: "Africa/Dar_es_Salaam" }) : "Bado hakuna GPS iliyopokelewa."}</p>{phone.lastLocationUpdatedAt && <p className="text-xs text-gray-500">Server ilipokea sasisho: {new Date(createdAtValue(phone.lastLocationUpdatedAt)).toLocaleString("sw-TZ", { timeZone: "Africa/Dar_es_Salaam" })}</p>}
                {phone.lastLocationAccuracy != null && <p className="text-xs text-gray-500">Usahihi wa GPS: takriban {Math.round(Number(phone.lastLocationAccuracy))} m</p>}
              </div>
              <div className="mt-3 rounded-xl border border-cyan-200 bg-cyan-50 p-3">
                <p className="font-semibold text-cyan-950">Live Location: {phone.trackingConsent === "granted" && phone.trackingStatus === "active" ? "Imewashwa kwa ridhaa yako" : "Haijawashwa"}</p>
                <p className="mt-1 text-xs text-cyan-900">Washa Live Location ukiwa kwenye simu yenyewe unayotaka kufuatilia. Kila kifaa kitaunganishwa na rekodi yake; kifaa kimoja hakiwezi kutuma GPS kwa simu nyingine. Ruhusa inaweza kuzimwa wakati wowote.</p>
                {phone.trackingConsent === "granted" && phone.trackingStatus === "active" ? (
                  <button disabled={consentBusyId === phone.id} onClick={() => void setLiveConsent(phone, false)} className="mt-2 rounded-lg bg-red-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{consentBusyId === phone.id ? "Inahifadhi..." : "Zima Live Location"}</button>
                ) : (
                  <button disabled={consentBusyId === phone.id} onClick={() => void setLiveConsent(phone, true)} className="mt-2 rounded-lg bg-cyan-800 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{consentBusyId === phone.id ? "Inahifadhi..." : "Kubali na Washa Live Location"}</button>
                )}
              </div>
              {Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android" && phone.trackingConsent === "granted" && phone.trackingStatus === "active" && (
                <section className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3" aria-label="Ruhusa za location ya background">
                  <p className="font-bold text-amber-950">Ruhusa za GPS ya Background</p>
                  <p className="mt-1 text-sm text-amber-900">Ili SimuSalama itume location simu ikiwa imefungwa au app ikiwa background, hakikisha ruhusa hizi zimewashwa:</p>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-amber-950">
                    <li>Location: ruhusu matumizi ya location na chagua <strong>Allow all the time</strong> / <strong>Ruhusu kila wakati</strong>.</li>
                    <li>Washa <strong>Use precise location</strong> / Mahali sahihi.</li>
                    <li>Ruhusu notifications za SimuSalama ili huduma ya GPS ya Android iendelee kuonekana.</li>
                    <li>Kwenye Battery settings, chagua <strong>Unrestricted</strong> / <strong>No restrictions</strong> kwa SimuSalama ikiwa chaguo hilo lipo.</li>
                    <li>Ikiwa simu ina Auto-start, ruhusu SimuSalama kuanza yenyewe.</li>
                  </ol>
                  <p className="mt-2 text-xs text-amber-900">Majina ya mipangilio hutofautiana kulingana na Android na aina ya simu. Android inaweza kukupeleka kwenye ukurasa wa ruhusa ili uthibitishe “Allow all the time”.</p>
                  <button
                    type="button"
                    onClick={() => window.dispatchEvent(new Event("simusalama:retry-background-location-permission"))}
                    className="mt-3 w-full rounded-lg bg-amber-800 px-3 py-2 text-sm font-bold text-white"
                  >Omba / Jaribu tena ruhusa za Background</button>
                </section>
              )}
              <div className="flex flex-wrap gap-2 mt-3">
                <button onClick={() => { window.location.href = `/track/${phone.id}`; }} className="bg-blue-700 text-white font-bold px-3 py-2 rounded-xl text-sm">Tazama Hali</button>
                <button onClick={() => { window.location.href = `/report?id=${phone.id}&source=phones`; }} className="bg-white border-2 border-blue-200 text-blue-800 font-bold px-3 py-2 rounded-xl text-sm">Ripoti Imepotea</button>
                
              </div>
            </article>
          ))}
          {!loading && !myPhones.length && <p className="text-center text-gray-500 bg-blue-50 rounded-2xl p-4">Huna simu uliyosajili bado.</p>}
        </div>

        <h2 className="font-bold mt-6">Ripoti Zangu za Simu Zilizopotea</h2>
        <div className="mt-3 space-y-3">
          {lostReports.map((report) => (
            <article key={report.id} className="bg-red-50 rounded-2xl p-4 shadow">
              <p className="font-bold">{report.brand || ""} {report.model || report.phoneModel || "Simu"}</p>
              <p className="text-sm text-gray-600">IMEI: {report.imei || "-"}</p>
              <p className="text-sm text-gray-600">Hali: {statusLabel(report)} • {report.location || report.lastLocation || "Mahali hapajatajwa"}</p>
              <button onClick={() => { window.location.href = `/track/${report.id}`; }} className="mt-3 bg-blue-700 text-white font-bold px-3 py-2 rounded-xl text-sm">Tazama Hali</button>
            </article>
          ))}
          {!loading && !lostReports.length && <p className="text-center text-gray-500 bg-gray-50 rounded-2xl p-4">Huna ripoti ya simu iliyopotea.</p>}
        </div>

        <button onClick={() => { window.location.href = "/register-phone"; }} className="w-full mt-5 bg-blue-700 text-white font-bold py-4 rounded-xl">+ Sajili Simu Mpya</button>
      </div>
    </div>
  );
}
