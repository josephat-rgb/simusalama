import { useState } from "react";
import { addDoc, collection } from "firebase/firestore";
import { db, auth } from "../../firebase";

export default function ReportLostPhone() {
  const [phoneModel, setPhoneModel] = useState("");
  const [imei, setImei] = useState("");
  const [lastSeen, setLastSeen] = useState("");
  const [loading, setLoading] = useState(false);

  const report = async () => {
    if (!phoneModel || !imei || !lastSeen) return alert("Jaza zote kwanza");
    setLoading(true);
    navigator.geolocation.getCurrentPosition(async (p) => {
      await addDoc(collection(db, "lost_phones"), {
        phoneModel, imei, lastSeen,
        lat: p.coords.latitude,
        lng: p.coords.longitude,
        userId: auth.currentUser?.uid,
        userEmail: auth.currentUser?.email,
        status: "pending",
        createdAt: new Date(),
      });
      alert("Simu imeripotiwa! Admin anaiona kwenye Map sasa.");
      setPhoneModel(""); setImei(""); setLastSeen("");
      setLoading(false);
    }, () => { alert("Ruhusu Location kwanza"); setLoading(false); });
  };

  return (
    <div className="max-w-md mx-auto bg-white p-4 min-h-screen">
      <h1 className="text-xl font-bold text-red-600">📱 Ripoti Simu Iliopotea</h1>
      <input value={phoneModel} onChange={e => setPhoneModel(e.target.value)} placeholder="Mfano: Samsung A32" className="w-full p-4 rounded-xl border-2 mt-4 mb-3" />
      <input value={imei} onChange={e => setImei(e.target.value)} placeholder="IMEI ya simu" className="w-full p-4 rounded-xl border-2 mb-3" />
      <input value={lastSeen} onChange={e => setLastSeen(e.target.value)} placeholder="Umeiona wapi mwisho? Mfano: Mwanza, Ilemela" className="w-full p-4 rounded-xl border-2 mb-3" />
      <button onClick={report} disabled={loading} className="w-full bg-red-600 text-white font-bold py-4 rounded-xl">
        {loading ? "Inatuma..." : "Tuma Ripoti + Location"}
      </button>
      <p className="text-xs text-gray-400 mt-3 text-center">Location yako itatumwa moja kwa moja kwa Admin kwenye Map.</p>
    </div>
  );
}
