import { useEffect, useState } from "react";
import { collection, onSnapshot, doc, updateDoc } from "firebase/firestore";
import { db } from "../../firebase";

export default function AdminApprovePayments() {
  const [phones, setPhones] = useState<any[]>([]);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, "lost_phones"), (snap) => {
      setPhones(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);

  const approve = async (id: string) => {
    await updateDoc(doc(db, "lost_phones", id), { status: "tracking" });
    alert("Umeapprove! Tracking imeanza sasa.");
  };

  const reject = async (id: string) => {
    await updateDoc(doc(db, "lost_phones", id), { status: "rejected" });
    alert("Umekataa ripoti hii.");
  };

  return (
    <div className="max-w-md mx-auto bg-white min-h-screen p-4">
      <h1 className="text-xl font-bold text-blue-900">✅ Approve Malipo + Tracking</h1>
      <p className="text-sm text-gray-500 mt-1">Ukishapprove, simu inaanza kufuatiliwa live kwenye Map.</p>
      <div className="space-y-3 mt-4">
        {phones.length === 0 && <p className="text-center text-gray-400 mt-10">Hakuna ripoti bado.</p>}
        {phones.map(p => (
          <div key={p.id} className="border-2 rounded-2xl p-3">
            <p className="font-bold">{p.phoneModel} - {p.imei}</p>
            <p className="text-sm text-gray-500">{p.lastSeen} | {p.userEmail}</p>
            <p className="text-sm font-bold mt-1">Status: <span className={p.status === "tracking" ? "text-green-600" : p.status === "pending" ? "text-yellow-600" : "text-red-600"}>{p.status}</span></p>
            {p.status === "pending" && (
              <div className="flex gap-2 mt-3">
                <button onClick={() => approve(p.id)} className="flex-1 bg-green-600 text-white font-bold py-3 rounded-xl">Approve + Anza Tracking</button>
                <button onClick={() => reject(p.id)} className="flex-1 bg-red-100 text-red-600 font-bold py-3 rounded-xl">Kataa</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
