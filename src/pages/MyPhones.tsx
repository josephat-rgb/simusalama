import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { ensureLocationPermission } from "../lib/ensureLocationPermission";
import { useLanguage } from "../context/LanguageContext";
import { collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";
import { getTrackingDeviceId } from "../lib/trackingDevice";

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
  const [lostReports, setLostReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [consentBusyId, setConsentBusyId] = useState("");
  const [consentMessage, setConsentMessage] = useState("");
  const [pushMessage, setPushMessage] = useState("");
  const [requestBusyId, setRequestBusyId] = useState("");

  const enablePushNotifications = () => {
    window.dispatchEvent(new Event("simusalama:enable-push"));
    setPushMessage("Tunaomba ruhusa ya notifications. Fuata ujumbe wa ruhusa kwenye simu.");
  };

  const sendLiveLocationRequest = async (phone: any) => {
    setRequestBusyId(phone.id);
    setConsentMessage("");
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Ingia tena kwenye akaunti yako.");
      const response = await fetch("/api/tracking-request", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await currentUser.getIdToken()}` },
        body: JSON.stringify({ action: "request", phoneId: phone.id, phoneCollection: "phones", deviceId: getTrackingDeviceId() }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || "Imeshindikana kutuma ombi.");
      setConsentMessage("Ombi limetumwa kwenye simu iliyosajiliwa. Mmiliki wa kifaa hicho lazima abonyeze Kubali kwenye notification ili Live Location ianze.");
    } catch (requestError) {
      setConsentMessage(requestError instanceof Error ? requestError.message : "Imeshindikana kutuma ombi.");
    } finally {
      setRequestBusyId("");
    }
  };

  useEffect(() => {
    const onPushStatus = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      if (detail?.message) setPushMessage(detail.message);
    };
    window.addEventListener("simusalama:push-status", onPushStatus);
    return () => window.removeEventListener("simusalama:push-status", onPushStatus);
  }, []);

  const setLiveConsent = async (phone: any, grant: boolean) => {
    const uid = auth.currentUser?.uid;
    if (!uid || (phone.userId !== uid && phone.ownerId !== uid)) {
      setConsentMessage("Huwezi kubadilisha ruhusa ya simu isiyo yako.");
      return;
    }
    const currentDeviceId = getTrackingDeviceId();
    if (grant && phone.trackingDeviceId !== currentDeviceId) {
      setConsentMessage("Fungua SimuSalama kwenye simu/kifaa kilekile kilichotumika kusajili simu hii, kisha ukubali Live Location hapo.");
      return;
    }
    setConsentBusyId(phone.id);
    setConsentMessage("");
    try {
      if (grant && !(await ensureLocationPermission())) throw new Error("Ruhusa ya GPS haijatolewa. Ruhusu Location kwenye simu kabla ya kuwasha Live Location.");
      await updateDoc(doc(db, "phones", phone.id), grant ? {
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
      setConsentMessage(grant ? "Umeruhusu Live Location kwenye kifaa hiki. Unaweza kusitisha ruhusa wakati wowote." : "Live Location imezimwa. Mfumo hautakusanya location mpya ya simu hii.");
    } catch (consentError) {
      console.error("Could not update live-location consent", consentError);
      setConsentMessage("Imeshindikana kuhifadhi ruhusa. Hakikisha uko online kisha jaribu tena.");
    } finally {
      setConsentBusyId("");
    }
  };

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.href = "/login";
        return;
      }
      try {
        const [registered, reports] = await Promise.all([
          loadOwned("phones", user.uid),
          loadOwned("lostPhones", user.uid),
        ]);
        if (!active) return;
        setMyPhones(registered.sort((a: any, b: any) => createdAtValue(b.registeredAt || b.createdAt) - createdAtValue(a.registeredAt || a.createdAt)));
        setLostReports(reports.sort((a: any, b: any) => createdAtValue(b.createdAt || b.updatedAt) - createdAtValue(a.createdAt || a.updatedAt)));
      } catch (loadError) {
        console.error("Could not load owned phones", loadError);
        if (active) setError(loadError instanceof Error ? loadError.message : "Imeshindikana kupakia simu zako.");
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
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
        {Capacitor.isNativePlatform() && <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3"><p className="font-semibold text-blue-950">Push Notifications za SimuSalama</p><p className="mt-1 text-xs text-blue-900">Washa ili simu hii ipokee ombi la Live Location hata app ikiwa imefungwa.</p><button onClick={enablePushNotifications} className="mt-2 rounded-lg bg-blue-800 px-3 py-2 text-sm font-bold text-white">Washa Push Notifications</button>{pushMessage && <p className="mt-2 text-xs text-blue-900" role="status">{pushMessage}</p>}</div>}
        {loading && <SimuSalamaLoader />}
        {error && <p className="mt-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</p>}
        {consentMessage && <p className="mt-3 p-3 rounded-xl bg-cyan-50 text-cyan-950 text-sm" role="status">{consentMessage}</p>}

        <h2 className="font-bold mt-6">Simu Zilizosajiliwa</h2>
        <div className="mt-3 space-y-3">
          {myPhones.map((phone) => (
            <article key={phone.id} className="bg-blue-50 rounded-2xl p-4 shadow">
              <div className="flex justify-between items-center">
                <p className="font-bold text-blue-900">{phone.brand || ""} {phone.model || "Simu"}</p>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">{statusLabel(phone)}</span>
              </div>
              <p className="text-sm text-gray-600 mt-1">IMEI: {phone.imei || "-"}</p>
              <p className="text-xs text-gray-600">Registered - Real Format • GSMA haijathibitishwa</p>
              <p className="text-sm text-gray-600">Mahali: {phone.location || phone.lastLocation || "-"}</p>
              <div className="mt-3 rounded-xl border border-cyan-200 bg-cyan-50 p-3">
                <p className="font-semibold text-cyan-950">Live Location: {phone.trackingConsent === "granted" && phone.trackingStatus === "active" ? "Imewashwa kwa ridhaa yako" : "Haijawashwa"}</p>
                <p className="mt-1 text-xs text-cyan-900">Simu hii itaonekana kwenye ramani ya Live Tracking tu baada ya mmiliki kukubali. Ruhusa inaweza kuzimwa wakati wowote.</p>
                {phone.trackingConsent === "granted" && phone.trackingStatus === "active" ? (
                  <button disabled={consentBusyId === phone.id} onClick={() => void setLiveConsent(phone, false)} className="mt-2 rounded-lg bg-red-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{consentBusyId === phone.id ? "Inahifadhi..." : "Zima Live Location"}</button>
                ) : (
                  <>
                    {phone.trackingDeviceId === getTrackingDeviceId() && <button disabled={consentBusyId === phone.id} onClick={() => void setLiveConsent(phone, true)} className="mt-2 rounded-lg bg-cyan-800 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{consentBusyId === phone.id ? "Inahifadhi..." : "Kubali na Washa Live Location"}</button>}
                    {phone.trackingDeviceId && phone.trackingDeviceId !== getTrackingDeviceId() && <button disabled={requestBusyId === phone.id} onClick={() => void sendLiveLocationRequest(phone)} className="mt-2 rounded-lg bg-indigo-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{requestBusyId === phone.id ? "Inatuma..." : "Tuma Ombi kwenye Simu Iliyosajiliwa"}</button>}
                  </>
                )}
              </div>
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
