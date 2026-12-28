import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { collection, getDoc, getDocs, limit, query, where, doc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";

const timeValue = (value: any) => {
  const date = value?.toDate ? value.toDate() : new Date(value || 0);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
};

const formatTime = (value: any) => {
  if (!value) return "Haijulikani";
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "Haijulikani" : date.toLocaleString("sw-TZ");
};

export default function Tracking() {
  const { t } = useLanguage();
  const [imei, setImei] = useState("");
  const [loading, setLoading] = useState(false);
  const [phone, setPhone] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        window.location.href = "/login";
        return;
      }
      const parts = window.location.pathname.split("/");
      const id = parts[parts.length - 1];
      if (id && id !== "track" && id !== "tracking") {
        setImei("");
        void track(user.uid, id);
      } else {
        const qImei = new URLSearchParams(window.location.search).get("imei");
        if (qImei) setImei(qImei);
      }
    });
    return () => unsubscribe();
  }, []);

  const track = async (userId?: string, recordId?: string) => {
    const user = auth.currentUser;
    const ownerId = userId || user?.uid;
    if (!ownerId) {
      setError("Ingia kwanza.");
      return;
    }
    if (!recordId && imei.trim().length !== 15) {
      setError("Weka IMEI sahihi - tarakimu 15");
      return;
    }
    setLoading(true);
    setError("");
    setSearched(true);
    setPhone(null);
    setHistory([]);
    try {
      const isAdmin = user?.email === "jacobsilondwa10@gmail.com";
      const records: any[][] = await Promise.all((["phones", "lostPhones"] as const).map(async (name) => {
        if (isAdmin) {
          const snapshot = await getDocs(collection(db, name));
          return snapshot.docs.map((item) => ({ id: item.id, ...item.data(), collectionName: name }));
        }
        const [byUser, byOwner] = await Promise.all([
          getDocs(query(collection(db, name), where("userId", "==", ownerId))),
          getDocs(query(collection(db, name), where("ownerId", "==", ownerId))),
        ]);
        const unique = new Map([...byUser.docs, ...byOwner.docs].map((item) => [item.id, {
          id: item.id, ...item.data(), collectionName: name,
        }]));
        return [...unique.values()];
      }));
      const allRecords = records.flat();
      const found = allRecords.find((item: any) => item.id === recordId)
        || allRecords.find((item: any) => item.imei === imei.trim());
      if (!found) {
        setPhone(null);
        return;
      }
      setPhone(found);
      const phoneId = found.phoneId || found.id;
      // Avoid a composite Firestore index: fetch a bounded set by phoneId,
      // then sort locally so history works with the existing single-field index.
      // Firestore security rules require an owner filter for non-admin reads.
      // Querying only by phoneId cannot prove ownership and returns
      // "Missing or insufficient permissions" even after the phone is found.
      let pointRecords: any[] = [];
      if (isAdmin) {
        const points = await getDocs(query(
          collection(db, "locationHistory"),
          where("phoneId", "==", phoneId),
          limit(100),
        ));
        pointRecords = points.docs.map((item) => ({ id: item.id, ...item.data() }));
      } else {
        const [byUser, byOwner] = await Promise.all([
          getDocs(query(
            collection(db, "locationHistory"),
            where("phoneId", "==", phoneId),
            where("userId", "==", ownerId),
            limit(100),
          )),
          getDocs(query(
            collection(db, "locationHistory"),
            where("phoneId", "==", phoneId),
            where("ownerId", "==", ownerId),
            limit(100),
          )),
        ]);
        pointRecords = [...new Map([...byUser.docs, ...byOwner.docs].map((item) => [
          item.id, { id: item.id, ...item.data() },
        ])).values()];
      }
      const orderedHistory = pointRecords.sort(
        (a: any, b: any) => timeValue(b.createdAt || b.capturedAt) - timeValue(a.createdAt || a.capturedAt),
      );
      setHistory(orderedHistory);
    } catch (trackError) {
      console.error("Could not load owned phone tracking data", trackError);
      setError(trackError instanceof Error ? trackError.message : "Kuna tatizo la mtandao. Jaribu tena.");
    } finally {
      setLoading(false);
    }
  };

  const getStatusText = (status: string) => {
    if (status === "tracking" || phone?.trackingStatus === "active") return "Tracking imeidhinishwa na Admin";
    if (status === "found" || status === "recovered") return "Imepatikana";
    if (status === "pending" || phone?.trackingStatus === "pending") return "Subiri Admin akubali tracking";
    if (status === "registered") return "Imesajiliwa; tracking inasubiri idhini ya Admin";
    return status || "Haijulikani";
  };

  const approved = phone?.trackingStatus === "active" || phone?.status === "tracking";
  const latest = history[0];
  const lastSeenAge = latest ? Date.now() - timeValue(latest.createdAt) : Infinity;

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-2xl mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">{t("Tafuta Simu Yako")}</h1>
          <button onClick={() => { window.location.href = "/dashboard"; }} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard")}</button>
        </div>
        <p className="text-gray-500 mt-1">Taarifa zako binafsi pekee ndizo zinazoweza kuonyeshwa.</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={imei} onChange={(event) => setImei(event.target.value)} onKeyDown={(event) => event.key === "Enter" && void track()} placeholder="IMEI ya simu yako (tarakimu 15)" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <button onClick={() => void track()} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50">{loading ? <SimuSalamaLoader /> : "Fuatilia Simu Yangu"}</button>
          {error && <p className="text-red-600 text-sm text-center font-bold mt-3">{error}</p>}
        </div>

        {searched && !loading && !phone && !error && (
          <p className="bg-yellow-50 rounded-2xl p-6 mt-4 text-center">IMEI hii haipo kwenye simu zilizosajiliwa au kuripotiwa na akaunti yako.</p>
        )}

        {phone && (
          <div className="bg-green-50 rounded-2xl p-6 mt-4 shadow border-2 border-green-200">
            <p className="font-bold text-green-800">{t("Simu Yako")}</p>
            <p className="text-sm mt-2"><b>Simu:</b> {phone.brand || ""} {phone.model || phone.phoneModel || ""}</p>
            <p className="text-sm"><b>IMEI:</b> {phone.imei || "-"}</p>
            <p className="text-sm"><b>Hali:</b> {getStatusText(phone.status)}</p>
            {!approved && <p className="mt-3 p-3 bg-amber-100 text-amber-900 rounded-xl text-sm font-bold">Subiri Admin akubali tracking. GPS ya simu iliyopotea itaonekana baada ya idhini.</p>}
            {approved && (
              <>
                <p className={`mt-3 text-sm font-bold ${lastSeenAge > 24 * 60 * 60 * 1000 ? "text-red-700" : lastSeenAge > 60 * 60 * 1000 ? "text-amber-700" : "text-green-700"}`}>
                  {latest
                    ? lastSeenAge > 24 * 60 * 60 * 1000
                      ? `Imezimwa / App haipatikani • Mara ya mwisho: ${formatTime(latest.capturedAt || latest.createdAt)} (hali haijathibitishwa)`
                      : lastSeenAge > 60 * 60 * 1000
                        ? `Offline - Inasubiri irudi online • Mara ya mwisho: ${formatTime(latest.capturedAt || latest.createdAt)}`
                        : "● Live"
                    : "Hakuna GPS iliyotumwa na simu hii bado."}
                </p>
                <div className="mt-3 space-y-2">
                  {history.map((point) => (
                    <article key={point.id} className="bg-white rounded-xl p-3 text-sm">
                      <p className="font-bold">{formatTime(point.capturedAt || point.createdAt)}</p>
                      <p>{point.locationText || "Location haijawekwa"}</p>
                      {point.latitude != null && point.longitude != null && <p>Lat/Lng: {point.latitude}, {point.longitude}</p>}
                    </article>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
