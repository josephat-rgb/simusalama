import { useEffect, useState } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../../firebase";

export default function MyPhones() {
  const [myPhones, setMyPhones] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) { window.location.href = "/login"; return; }
      const q = query(collection(db, "lostPhones"), where("userId", "==", user.uid));
      const snap = await getDocs(q);
      setMyPhones(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const getStatusLabel = (s: string) => {
    if (s === "tracking") return "Inafuatiliwa";
    if (s === "found") return "Imepatikana";
    if (s === "pending") return "Inasubiri";
    return "Imepotea";
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">Simu Zangu</h1>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">← Dashboard</button>
        </div>
        <p className="text-gray-500 mt-1">Simu Ulizosajili Kwenye Akaunti Yako</p>

        {loading && <p className="text-center text-gray-500 mt-6">Inapakia simu zako...</p>}
        {!loading && myPhones.length === 0 && <p className="text-center text-gray-500 bg-blue-50 rounded-2xl p-4 mt-6">Huna simu uliyosajili bado. Bonyeza Sajili Simu Mpya chini.</p>}

        <div className="mt-6 space-y-3">
          {myPhones.map((p) => (
            <div key={p.id} className="bg-blue-50 rounded-2xl p-4 shadow">
              <div className="flex justify-between items-center">
                <p className="font-bold text-blue-900">{p.brand || ""} {p.model || "Simu"}</p>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${p.status === "found" ? "bg-green-100 text-green-800" : p.status === "tracking" ? "bg-blue-100 text-blue-800" : "bg-red-100 text-red-800"}`}>{getStatusLabel(p.status)}</span>
              </div>
              <p className="text-sm text-gray-600 mt-1">IMEI: {p.imei}</p>
              <p className="text-sm text-gray-600">Mahali: {p.location || "-"}</p>
              <div className="flex gap-2 mt-3">
                <button onClick={() => window.location.href = `/track/${p.id}`} className="flex-1 bg-blue-700 text-white font-bold py-2 rounded-xl text-sm">Fuatilia</button>
                <button onClick={() => window.location.href = `/report?id=${p.id}`} className="flex-1 bg-white border-2 border-blue-200 text-blue-800 font-bold py-2 rounded-xl text-sm">Ripoti Imepotea</button>
              </div>
            </div>
          ))}
        </div>

        <button onClick={() => window.location.href = "/report"} className="w-full mt-4 bg-blue-700 text-white font-bold py-4 rounded-xl">+ Sajili Simu Mpya</button>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
