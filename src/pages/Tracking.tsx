import { useState, useEffect } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "../../firebase";

export default function Tracking() {
  const [imei, setImei] = useState("");
  const [loading, setLoading] = useState(false);
  const [phone, setPhone] = useState<any>(null);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // Kama umetoka kwenye MyPhones - Fuatilia - IMEI inajazwa yenyewe
    const parts = window.location.pathname.split("/");
    const id = parts[parts.length - 1];
    if (id && id !== "track" && id !== "tracking") {
      // /track/[id] - tutaangalia kwa id baadaye, kwa sasa tumia IMEI kutoka URL
    }
    const params = new URLSearchParams(window.location.search);
    const qImei = params.get("imei");
    if (qImei) setImei(qImei);
  }, []);

  const track = async () => {
    if (imei.trim().length < 10) {
      setError("Weka IMEI sahihi - tarakimu 15");
      return;
    }
    setLoading(true);
    setError("");
    setSearched(true);
    setPhone(null);
    try {
      const q = query(collection(db, "lostPhones"), where("imei", "==", imei.trim()));
      const snap = await getDocs(q);
      if (snap.empty) {
        setPhone(null);
      } else {
        setPhone({ id: snap.docs[0].id, ...snap.docs[0].data() });
      }
    } catch {
      setError("Kuna tatizo la mtandao. Jaribu tena.");
    } finally { setLoading(false); }
  };

  const getStatusText = (s: string) => {
    if (s === "tracking") return "Inafuatiliwa sasa na Admin";
    if (s === "found") return "Imepatikana!";
    if (s === "pending") return "Inasubiri Admin aianzishe tracking";
    if (s === "safe") return "Simu hii iko salama - haijaripotiwa kupotea";
    return s || "Haijulikani";
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">Tafuta Simu Yako</h1>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">← Dashboard</button>
        </div>
        <p className="text-gray-500 mt-1">Weka IMEI ya simu yako uliyopoteza</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={imei} onChange={(e) => setImei(e.target.value)} onKeyDown={(e) => e.key === "Enter" && track()} placeholder="IMEI mf: 358..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <button onClick={track} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50">{loading ? "Inafuatilia..." : "Fuatilia Sasa"}</button>
          {error && <p className="text-red-600 text-sm text-center font-bold mt-3">{error}</p>}
        </div>

        {searched && !loading && !phone && !error && (
          <div className="bg-yellow-50 rounded-2xl p-6 mt-4 shadow border-2 border-yellow-200 text-center">
            <p className="font-bold text-yellow-800">IMEI hii haijapatikana</p>
            <p className="text-sm text-gray-600 mt-1">Huenda hujairipoti bado. Ripoti kwanza ili Admin aanze kuifuatilia.</p>
            <button onClick={() => window.location.href = "/report"} className="w-full mt-4 bg-red-600 text-white font-bold py-3 rounded-xl">Ripoti Imepotea</button>
          </div>
        )}

        {phone && (
          <div className="bg-green-50 rounded-2xl p-6 mt-4 shadow border-2 border-green-200">
            <p className="font-bold text-green-800">✅ Simu Imepatikana Kwenye Mfumo</p>
            <p className="text-sm text-gray-700 mt-2"><b>Simu:</b> {phone.brand || ""} {phone.model || ""}</p>
            <p className="text-sm text-gray-700">Mahali: {phone.location || phone.lastSeen || "-"}</p>
            <p className="text-sm text-gray-700">Hali: {getStatusText(phone.status)}</p>
            {phone.lat && phone.lng && <button onClick={() => window.location.href = "/map"} className="w-full mt-4 bg-green-600 text-white font-bold py-3 rounded-xl">Nione Mahali Ilipo</button>}
            {phone.status === "pending" && <button onClick={() => window.location.href = "/payment"} className="w-full mt-3 bg-blue-700 text-white font-bold py-3 rounded-xl">Lipia Tracking - 5000 TZS</button>}
          </div>
        )}

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
