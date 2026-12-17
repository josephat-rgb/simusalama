import { useEffect, useState } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { signOut } from "firebase/auth";
import { auth, db } from "../../firebase";

export default function Dashboard() {
  const [myPhones, setMyPhones] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const user = auth.currentUser;
      if (!user) { setLoading(false); return; }
      const q = query(collection(db, "phones"), where("userId", "==", user.uid));
      const snap = await getDocs(q);
      setMyPhones(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    };
    load();
  }, []);

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">Simu Yangu</h1>
          <button onClick={handleLogout} className="bg-red-600 text-white px-4 py-2 rounded-xl font-bold text-sm">Toka</button>
        </div>
        <p className="text-gray-500 mt-1">Karibu, {auth.currentUser?.displayName || auth.currentUser?.email}</p>

        <div className="grid grid-cols-2 gap-3 mt-5">
          <div className="bg-blue-50 rounded-2xl p-4 text-center shadow">
            <p className="text-3xl font-bold text-blue-900">{myPhones.length}</p>
            <p className="text-sm text-gray-500">Simu Zangu</p>
          </div>
          <div className="bg-blue-50 rounded-2xl p-4 text-center shadow">
            <p className="text-3xl font-bold text-blue-900">{myPhones.filter(p => p.status === "lost").length}</p>
            <p className="text-sm text-gray-500">Zilizopotea</p>
          </div>
        </div>

        <div className="mt-5 space-y-3">
          <button className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">📢 Ripoti Simu Imepotea</button>
          <button className="w-full bg-green-600 text-white font-bold py-4 rounded-xl">✅ Ripoti Simu Imepatikana</button>
          <button className="w-full bg-gray-100 font-bold py-4 rounded-xl">🔍 Tafuta kwa IMEI</button>
        </div>

        <h2 className="font-bold text-lg mt-6 mb-3">Simu Zangu</h2>
        {loading ? <p className="text-center text-gray-500">Inapakia...</p> : null}
        {!loading && myPhones.length === 0 && <p className="text-center text-gray-500 bg-blue-50 rounded-2xl p-4">Huna simu uliyoripoti bado</p>}
        <div className="space-y-3">
          {myPhones.map((p) => (
            <div key={p.id} className="bg-blue-50 rounded-2xl p-4 shadow">
              <p className="font-bold">{p.brand || p.model || "Simu"}</p>
              <p className="text-sm text-gray-500">{p.description || p.imei || ""}</p>
              <p className="text-sm font-bold text-blue-700">Status: {p.status || "lost"}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
