import { useState, useEffect } from "react";
import { collection, addDoc, doc, getDoc } from "firebase/firestore";
import { auth, db } from "../../firebase";

export default function Payment() {
  const [phoneUsed, setPhoneUsed] = useState("");
  const [transId, setTransId] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [pay, setPay] = useState<any>({ payNumber: "Inapakia...", payName: "", amount: 5000 });

  useEffect(() => {
    const load = async () => {
      const snap = await getDoc(doc(db, "settings", "payment"));
      if (snap.exists()) setPay(snap.data());
    };
    load();
  }, []);

  const handleSubmit = async () => {
    if (!phoneUsed || !transId) return alert("Jaza namba na Transaction ID");
    setLoading(true);
    await addDoc(collection(db, "payments"), {
      userId: auth.currentUser?.uid,
      userEmail: auth.currentUser?.email,
      phoneUsed, transId, amount: pay.amount,
      status: "pending", createdAt: new Date(),
    });
    setLoading(false); setSent(true);
  };

  if (sent) return <div className="p-6 text-center"><h1 className="text-2xl font-bold text-green-600">✅ Ombi Limetumwa!</h1><p>Admin atahakiki na kukupa Premium.</p></div>;

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Lipia Premium - LostLink</h1>
        <div className="bg-yellow-50 rounded-2xl p-5 mt-6 shadow border-2 border-yellow-200 text-center">
          <p className="font-bold">HATUA 1: Tuma Pesa</p>
          <p className="mt-3">Tuma <b>TSh {pay.amount}</b> kwa:</p>
          <p className="text-xl font-bold text-blue-900 mt-2">{pay.payNumber}</p>
          <p className="text-sm text-gray-500">Jina: {pay.payName}</p>
        </div>
        <div className="bg-blue-50 rounded-2xl p-6 mt-4 shadow">
          <p className="font-bold text-center mb-4">HATUA 2: Thibitisha Malipo</p>
          <input value={phoneUsed} onChange={e => setPhoneUsed(e.target.value)} placeholder="Namba uliyotumia kulipia" className="w-full p-4 rounded-xl border-2 mb-3 bg-white" />
          <input value={transId} onChange={e => setTransId(e.target.value)} placeholder="Transaction ID" className="w-full p-4 rounded-xl border-2 mb-3 bg-white" />
          <button onClick={handleSubmit} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">{loading ? "Inatuma..." : "Nimelipia - Tuma"}</button>
        </div>
      </div>
    </div>
  );
}
