import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { collection, getDocs, query, where } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";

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
        {loading && <SimuSalamaLoader />}
        {error && <p className="mt-4 p-3 bg-red-50 text-red-700 rounded-xl text-sm">{error}</p>}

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
