import { useState, useEffect } from "react";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../../firebase";

export default function RegisterPhone() {
  const [phoneName, setPhoneName] = useState("");
  const [imei, setImei] = useState("");
  const [color, setColor] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      if (!u) { window.location.href = "/login"; return; }
      setUser(u);
    });
    return () => unsub();
  }, []);

  const save = async () => {
    if (!phoneName.trim() || !imei.trim()) {
      setError("Weka Jina la Simu na IMEI kwanza");
      return;
    }
    if (imei.trim().length < 10) {
      setError("IMEI sahihi ni tarakimu 15");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const parts = phoneName.trim().split(" ");
      await addDoc(collection(db, "lostPhones"), {
        userId: user.uid,
        userEmail: user.email,
        brand: parts[0] || "",
        model: parts.slice(1).join(" ") || phoneName.trim(),
        imei: imei.trim(),
        color: color.trim(),
        status: "safe",
        location: "",
        createdAt: serverTimestamp(),
      });
      window.location.href = "/my-phones";
    } catch {
      setError("Imeshindikana kuhifadhi. Jaribu tena.");
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">Sajili Simu</h1>
          <button onClick={() => window.location.href = "/my-phones"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">← Simu Zangu</button>
        </div>
        <p className="text-gray-500 mt-1">Weka Taarifa za Simu Yako</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={phoneName} onChange={(e) => setPhoneName(e.target.value)} placeholder="Jina la Simu - Mf: Samsung A15" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={imei} onChange={(e) => setImei(e.target.value)} placeholder="IMEI - Mf: 8675..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={color} onChange={(e) => setColor(e.target.value)} placeholder="Rangi ya Simu - Mf: Nyeusi" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />

          {error && <p className="text-red-600 text-sm text-center font-bold mb-3">{error}</p>}

          <button onClick={save} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50">{loading ? "Inahifadhi..." : "Sajili Simu"}</button>
          <p className="text-center text-xs text-gray-500 mt-3">IMEI unapata kwa kupiga *#06# • Simu ikipotea baadaye, utairipoti kutoka Simu Zangu</p>
        </div>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
