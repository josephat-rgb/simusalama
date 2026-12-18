import { useEffect, useState } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { signOut, onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";

export default function Dashboard() {
  const [myPhones, setMyPhones] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [userName, setUserName] = useState("");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) { window.location.href = "/login"; return; }
      setUserName(user.displayName || user.email || "");
      // Simu za user huyu tu - kutoka lostPhones, sio phones
      const q = query(collection(db, "lostPhones"), where("userId", "==", user.uid));
      const snap = await getDocs(q);
      setMyPhones(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  const lostCount = myPhones.filter(p => p.status === "lost" || p.status === "pending").length;
  const trackingCount = myPhones.filter(p => p.status === "tracking").length;

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-10">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">Simu Yangu</h1>
          <button onClick={handleLogout} className="bg-red-600 text-white px-4 py-2 rounded-xl font-bold text-sm">Toka</button>
        </div>
        <p className="text-gray-500 mt-1">Karibu, {userName}</p>

        <div className="grid grid-cols-3 gap-3 mt-5">
          <div className="bg-blue-50 rounded-2xl p-4 text-center shadow">
            <p className="text-3xl font-bold text-blue-900">{myPhones.length}</p>
            <p className="text-xs text-gray-500">Simu Zangu</p>
          </div>
          <div className="bg-blue-50 rounded-2xl p-4 text-center shadow">
            <p className="text-3xl font-bold text-red-600">{lostCount}</p>
            <p className="text-xs text-gray-500">Zilizopotea</p>
          </div>
          <div className="bg-blue-50 rounded-2xl p-4 text-center shadow">
            <p className="text-3xl font-bold text-green-600">{trackingCount}</p>
            <p className="text-xs text-gray-500">Zinafuatiliwa</p>
          </div>
        </div>

        <div className="mt-5 space-y-3">
          <button onClick={() => window.location.href = "/report"} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">📢 Ripoti Simu Imepotea</button>
          <button onClick={() => window.location.href = "/found"} className="w-full bg-green-600 text-white font-bold py-4 rounded-xl">✅ Ripoti Simu Imepatikana</button>
          <button onClick={() => window.location.href = "/search"} className="w-full bg-gray-100 font-bold py-4 rounded-xl">🔍 Tafuta kwa IMEI</button>
        </div>

        <h2 className="font-bold text-lg mt-6 mb-3">Simu Zangu</h2>
        {loading && <p className="text-center text-gray-500">Inapakia...</p>}
        {!loading && myPhones.length === 0 && <p className="text-center text-gray-500 bg-blue-50 rounded-2xl p-4">Huna simu uliyoripoti bado</p>}
        <div className="space-y-3">
          {myPhones.map((p) => (
            <div key={p.id} className="bg-blue-50 rounded-2xl p-4 shadow">
              <p className="font-bold">{p.brand || ""} {p.model || "Simu"}</p>
              <p className="text-sm text-gray-500">IMEI: {p.imei || ""}</p>
              <p className="text-sm text-gray-500">Mahali: {p.location || ""}</p>
              <p className="text-sm font-bold text-blue-700">Status: {p.status || "lost"}</p>
              {p.status === "tracking" && <p className="text-xs text-green-600 font-bold mt-1">● INAFUATILIWA SASA - Admin anafanya kazi</p>}
            </div>
          ))}
        </div>

        <div className="bg-gray-100 rounded-2xl p-4 mt-6 text-center">
          <p className="text-sm">🤖 System</p>
          <p className="text-sm text-gray-600 mt-1">Ukipoteza simu, ripoti hapa. Usitumie namba nyingine za malipo - tumia namba utakayoonyeshwa ukilipa.</p>
        </div>
      </div>
    </div>
  );
}
