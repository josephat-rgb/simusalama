import { useEffect, useState } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { signOut, onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";

export default function Dashboard() {
  const [myPhones, setMyPhones] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [irisOpen, setIrisOpen] = useState(false);
  const [irisKey, setIrisKey] = useState(localStorage.getItem("IRIS_USER_KEY") || "");
  const [tempKey, setTempKey] = useState("");
  const [irisInput, setIrisInput] = useState("");
  const [irisAnswer, setIrisAnswer] = useState("");

  const isAdmin = userEmail === "josephatmakoye21@gmail.com";

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) { window.location.href = "/login"; return; }
      setUserName(user.displayName || user.email || "");
      setUserEmail(user.email || "");
      try {
        const q = query(collection(db, "lostPhones"), where("userId", "==", user.uid));
        const snap = await getDocs(q);
        setMyPhones(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      } catch (e) {
        console.log(e);
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  const unlockIris = () => {
    if (!tempKey.trim()) return alert("Weka API Key kwanza");
    localStorage.setItem("IRIS_USER_KEY", tempKey.trim());
    setIrisKey(tempKey.trim());
    alert("Iris amefunguliwa! Sasa unaweza kumtumia.");
  };

  const askIris = () => {
    if (!irisKey) return alert("Weka API Key kwanza ili Iris aanze kazi");
    if (!irisInput.trim()) return;
    setIrisAnswer(`Iris: Nimepokea "${irisInput}". Una simu ${myPhones.length}, zilizopotea ${lostCount}. Kama ni kesi ya kufuatilia, Admin ataitazama kwenye Command Center.`);
  };

  const lostCount = myPhones.filter(p => p.status === "lost" || p.status === "pending").length;
  const trackingCount = myPhones.filter(p => p.status === "tracking").length;
  const foundCount = myPhones.filter(p => p.status === "found" || p.status === "recovered").length;

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">Simu Yangu</h1>
          <button onClick={handleLogout} className="bg-red-600 text-white px-4 py-2 rounded-xl font-bold text-sm">Toka</button>
        </div>
        <p className="text-gray-500 mt-1">Karibu, {userName}</p>

        {isAdmin && (
          <button onClick={() => window.location.href = "/admin"} className="w-full bg-purple-700 text-white font-bold py-3 rounded-xl mt-3">
            🛡️ Ingia Admin Command Center
          </button>
        )}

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
              {(p.status === "found" || p.status === "recovered") && <p className="text-xs text-green-600 font-bold mt-1">✅ IMEPATIKANA - {foundCount} kati ya {myPhones.length}</p>}
            </div>
          ))}
        </div>

        <div className="bg-gray-100 rounded-2xl p-4 mt-6 text-center">
          <p className="text-sm">🤖 System</p>
          <p className="text-sm text-gray-600 mt-1">Ukipoteza simu, ripoti hapa. Usitumie namba nyingine za malipo - tumia namba utakayoonyeshwa ukilipa.</p>
        </div>
      </div>

      {/* IRIS WA USER - ANAFUNGWA NA API KEY KAMA WA ADMIN */}
      <button onClick={() => setIrisOpen(!irisOpen)} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold z-50">Iris</button>

      {irisOpen && (
        <div className="fixed bottom-20 right-4 left-4 max-w-md mx-auto bg-white rounded-2xl shadow-2xl border p-4 z-50">
          <div className="flex justify-between items-center">
            <p className="font-bold">Iris 🤖</p>
            <button onClick={() => setIrisOpen(false)} className="font-bold">✕</button>
          </div>
          {!irisKey ? (
            <div>
              <p className="text-sm text-gray-600 mt-2">Weka Gemini API Key kwanza ili Iris aanze kukusaidia. Kama tulivyokubaliana, bila key hafanyi kazi.</p>
              <input value={tempKey} onChange={(e) => setTempKey(e.target.value)} type="password" placeholder="Weka Gemini API Key..." className="w-full p-3 rounded-xl border mt-3" />
              <button onClick={unlockIris} className="w-full bg-blue-700 text-white font-bold py-3 rounded-xl mt-2">Fungua Iris</button>
            </div>
          ) : (
            <div>
              <p className="text-xs text-green-600 font-bold mt-1">✅ Iris yuko ON</p>
              <input value={irisInput} onChange={(e) => setIrisInput(e.target.value)} placeholder="Niulize chochote kuhusu simu yako..." className="w-full p-3 rounded-xl border mt-2" />
              <button onClick={askIris} className="w-full bg-blue-700 text-white font-bold py-3 rounded-xl mt-2">Tuma</button>
              {irisAnswer && <p className="bg-blue-50 p-3 rounded-xl mt-2 text-sm">{irisAnswer}</p>}
              <button onClick={() => { localStorage.removeItem("IRIS_USER_KEY"); setIrisKey(""); setTempKey(""); }} className="text-red-500 text-xs mt-2 underline">Badilisha API Key</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
