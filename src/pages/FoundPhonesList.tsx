import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { collection, query, where, getDocs, orderBy } from "firebase/firestore";
import { db } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";

export default function FoundPhonesList() {
  const { t } = useLanguage();
  const [found, setFound] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const q = query(collection(db, "lostPhones"), where("status", "==", "found"), orderBy("createdAt", "desc"));
      const snap = await getDocs(q);
      setFound(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    };
    load();
  }, []);

  const getDate = (p: any) => {
    if (!p.createdAt) return "-";
    const d = p.createdAt.toDate ? p.createdAt.toDate() : new Date(p.createdAt);
    return d.toLocaleDateString("sw-TZ", { day: "numeric", month: "short", year: "numeric" });
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">{t("Simu Zilizopatikana")}</h1>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard")}</button>
        </div>
        <p className="text-gray-500 mt-1">{t("Angalia Kama Simu Yako Ipo Hapa")}</p>

        {loading && <SimuSalamaLoader />}
        {!loading && found.length === 0 && (
          <div className="text-center bg-blue-50 rounded-2xl p-6 mt-6">
            <p className="text-4xl">📱</p>
            <p className="font-bold mt-2">{t("Hakuna simu iliyopatikana bado")}</p>
            <p className="text-sm text-gray-500 mt-1">{t("Ukikuta simu, ripoti hapa ili mwenyewe aipate.")}</p>
            <button onClick={() => window.location.href = "/found"} className="mt-4 bg-green-600 text-white font-bold px-5 py-3 rounded-xl text-sm">{t("Nimekuta Simu - Ripoti")}</button>
          </div>
        )}

        <div className="mt-6 space-y-3">
          {found.map((p) => (
            <div key={p.id} className="bg-blue-50 rounded-2xl p-4 shadow">
              <div className="flex justify-between items-center">
                <p className="font-bold text-blue-900">{p.brand || ""} {p.model || "Simu"}</p>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-green-100 text-green-800">{t("Imepatikana")}</span>
              </div>
              <p className="text-sm text-gray-600 mt-1">Imepatikana: {p.location || "-"}</p>
              <p className="text-xs text-gray-500">Tarehe: {getDate(p)}</p>
              <p className="text-xs text-gray-500">IMEI: {p.imei ? p.imei.slice(0, 4) + "****" + p.imei.slice(-3) : "-"}</p>
              <button onClick={() => window.location.href = `/track/${p.id}`} className="w-full mt-3 bg-blue-700 text-white font-bold py-3 rounded-xl text-sm">{t("Hii ni Simu Yangu")}</button>
            </div>
          ))}
        </div>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
