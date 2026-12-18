import { useState, useEffect } from "react";
import { addDoc, collection, serverTimestamp, doc, updateDoc, getDoc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../firebase";

export default function ReportLostPhone() {
  const [phoneModel, setPhoneModel] = useState("");
  const [imei, setImei] = useState("");
  const [lastSeen, setLastSeen] = useState("");
  const [reward, setReward] = useState("");
  const [loading, setLoading] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [editId, setEditId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      if (!u) { window.location.href = "/login"; return; }
      setUser(u);
    });
    // Kama umetoka kwenye MyPhones - Ripoti Imepotea - simu inajazwa yenyewe
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");
    if (id) {
      setEditId(id);
      getDoc(doc(db, "lostPhones", id)).then(snap => {
        if (snap.exists()) {
          const d = snap.data();
          setPhoneModel(`${d.brand || ""} ${d.model || ""}`.trim());
          setImei(d.imei || "");
          setLastSeen(d.location || "");
          setReward(d.reward || "");
        }
      });
    }
    return () => unsub();
  }, []);

  const report = async () => {
    if (!phoneModel.trim() || !imei.trim() || !lastSeen.trim()) return alert("Jaza zote kwanza");
    if (!user) return alert("Ingia kwanza");
    setLoading(true);

    const save = async (lat: number | null, lng: number | null) => {
      try {
        const parts = phoneModel.trim().split(" ");
        const data = {
          brand: parts[0] || "",
          model: parts.slice(1).join(" ") || phoneModel.trim(),
          phoneModel: phoneModel.trim(),
          imei: imei.trim(),
          lastSeen: lastSeen.trim(),
          location: lastSeen.trim(),
          reward: reward.trim(),
          lat,
          lng,
          latitude: lat,
          longitude: lng,
          lastLocation: lastSeen.trim(),
          updatedAt: serverTimestamp(),
          userId: user.uid,
          userEmail: user.email,
          status: "pending",
          createdAt: serverTimestamp(),
        };
        if (editId) {
          await updateDoc(doc(db, "lostPhones", editId), data);
        } else {
          await addDoc(collection(db, "lostPhones"), data);
        }
        alert("Simu imeripotiwa! Admin anaiona kwenye Map sasa.");
        window.location.href = "/my-phones";
      } catch {
        alert("Imeshindikana kutuma. Jaribu tena.");
        setLoading(false);
      }
    };

    // Location ni muhimu, lakini kama user amekataa, ripoti bado itumwe bila location
    if (!navigator.geolocation) {
      await save(null, null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (p) => { await save(p.coords.latitude, p.coords.longitude); },
      async () => {
        const ok = window.confirm("Umekataa Location. Nitume ripoti bila Location? Admin hataiona kwenye Map, lakini ataihakiki.");
        if (ok) await save(null, null);
        else setLoading(false);
      }
    );
  };

  return (
    <div className="max-w-md mx-auto bg-white p-4 min-h-screen pb-24">
      <div className="flex justify-between items-center mt-4">
        <h1 className="text-xl font-bold text-red-600">📱 Ripoti Simu Iliopotea</h1>
        <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">← Dashboard</button>
      </div>
      <input value={phoneModel} onChange={e => setPhoneModel(e.target.value)} placeholder="Mfano: Samsung A32" className="w-full p-4 rounded-xl border-2 mt-4 mb-3 outline-none" />
      <input value={imei} onChange={e => setImei(e.target.value)} placeholder="IMEI ya simu" className="w-full p-4 rounded-xl border-2 mb-3 outline-none" />
      <input value={lastSeen} onChange={e => setLastSeen(e.target.value)} placeholder="Umeiona wapi mwisho? Mfano: Mwanza, Ilemela" className="w-full p-4 rounded-xl border-2 mb-3 outline-none" />
      <input value={reward} onChange={e => setReward(e.target.value)} placeholder="Zawadi (hiari) - Mf: 50000" className="w-full p-4 rounded-xl border-2 mb-3 outline-none" />
      <button onClick={report} disabled={loading} className="w-full bg-red-600 text-white font-bold py-4 rounded-xl disabled:opacity-50">
        {loading ? "Inatuma..." : "Tuma Ripoti + Location"}
      </button>
      <p className="text-xs text-gray-400 mt-3 text-center">Location yako itatumwa moja kwa moja kwa Admin kwenye Map. Ukikataa Location, ripoti bado itatumwa.</p>

      <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
    </div>
  );
}
