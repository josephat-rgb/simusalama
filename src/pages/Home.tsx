import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { collection, getDocs, query, where } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";

export default function Home() {
  const { t } = useLanguage();
  const [name, setName] = useState("Karibu");
  const [lostToday, setLostToday] = useState(0);
  const [foundToday, setFoundToday] = useState(0);
  const [nearby, setNearby] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) setName(user.displayName?.split(" ")[0] || "Karibu");
      const snap = await getDocs(collection(db, "lostPhones"));
      const all = snap.docs.map(d => ({ id: d.id, ...d.data() as any }));
      // Zilizopotea leo - zile zenye createdAt ya leo
      const today = new Date().toDateString();
      setLostToday(all.filter(p => {
        const d = p.createdAt?.toDate ? p.createdAt.toDate() : p.createdAt ? new Date(p.createdAt) : null;
        return d && d.toDateString() === today && p.status !== "found";
      }).length);
      setFoundToday(all.filter(p => {
        const d = p.createdAt?.toDate ? p.createdAt.toDate() : p.createdAt ? new Date(p.createdAt) : null;
        return d && d.toDateString() === today && p.status === "found";
      }).length);
      // Simu zilizopotea karibu - 3 za mwisho zilizopotea
      setNearby(all.filter(p => p.status === "lost" || p.status === "pending").slice(0, 3));
      setLoading(false);
    });
    return () => unsub();
  }, []);

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <div>
            <h1 className="text-2xl font-bold text-blue-900">Karibu, {name}</h1>
            <p className="text-gray-500">{t("Simu yako iko salama nasi")}</p>
          </div>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("Dashboard")}</button>
        </div>

        <div className="bg-blue-700 rounded-2xl p-6 mt-6 text-white shadow">
          <p className="text-sm opacity-80">{t("Simu Zilizopotea Leo")}</p>
          <p className="text-4xl font-bold mt-1">{loading ? "..." : lostToday}</p>
          <p className="text-sm mt-2">Zilizopatikana Leo: {loading ? "..." : foundToday}</p>
        </div>

        <div className="grid grid-cols-2 gap-3 mt-4">
          <button onClick={() => window.location.href = "/search"} className="bg-blue-50 p-4 rounded-2xl font-bold text-blue-900 shadow">🔍 Angalia IMEI</button>
          <button onClick={() => window.location.href = "/report"} className="bg-red-50 p-4 rounded-2xl font-bold text-red-800 shadow">📢 Ripoti Imepotea</button>
          <button onClick={() => window.location.href = "/found"} className="bg-green-50 p-4 rounded-2xl font-bold text-green-800 shadow">✅ Nimeikuta</button>
          <button onClick={() => window.location.href = "/my-phones"} className="bg-blue-50 p-4 rounded-2xl font-bold text-blue-900 shadow">📍 Fuatilia</button>
        </div>

        <div className="bg-blue-50 rounded-2xl p-4 mt-4 shadow">
          <p className="font-bold text-blue-900">{t("Simu Zilizopotea Karibu Nawe")}</p>
          {nearby.length === 0 && <p className="text-sm text-gray-600 mt-2">{t("Hakuna simu iliyoripotiwa kupotea leo karibu nawe.")}</p>}
          {nearby.map((p) => (
            <button key={p.id} onClick={() => window.location.href = `/track/${p.id}`} className="block w-full text-left text-sm text-gray-600 mt-2">
              {p.brand || ""} {p.model || "Simu"} - {p.location || "-"} - {p.reward ? `Zawadi ${p.reward}` : "Bila zawadi"}
            </button>
          ))}
        </div>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
