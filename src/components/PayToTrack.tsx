import { useState, useEffect } from "react";
import { doc, getDoc, addDoc, collection, serverTimestamp } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../firebase";

export default function PayToTrack({ phoneId }: { phoneId: string }) {
  const payNumber = "0758077649";
  const payName = "SIMU YANGU - Lipa kwa namba hii";
  const [payAmount, setPayAmount] = useState(5000);
  const [amount, setAmount] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    const load = async () => {
      const snap = await getDoc(doc(db, "settings", "payment"));
      if (snap.exists()) {
        setPayAmount(snap.data().amount || 5000);
      }
    };
    load();
    return () => unsub();
  }, []);

  const submitPay = async () => {
    if (!amount) return alert("Weka kiasi ulicholipa");
    if (!user) return alert("Ingia kwanza");
    setLoading(true);
    try {
      await addDoc(collection(db, "payments"), {
        phoneId, userId: user.uid, ownerId: user.uid, userEmail: user.email,
        phone: user.phoneNumber || "", amount: Number(amount), paymentNumber: payNumber,
        status: "pending", createdAt: serverTimestamp(),
      });
      setStatus("Ombi limetumwa. Subiri Admin athibitishe malipo.");
    } catch (error) {
      console.error("Could not submit payment for approval", error);
      setStatus(error instanceof Error ? error.message : "Imeshindikana kutuma ombi la malipo.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white p-4 rounded-2xl border-2 border-blue-100 shadow">
      <h1 className="text-lg font-bold text-blue-900">💳 Lipa Ili Tracking Ianze</h1>
      <p className="text-sm mt-2 text-gray-500">Tuma pesa kwenda:</p>
      <p className="text-2xl font-bold text-green-600">{payNumber}</p>
      <p className="text-sm text-gray-500">{payName}</p>
      <p className="text-xs text-gray-400">Bei: {payAmount} TZS</p>
      <input value={amount} onChange={e => setAmount(e.target.value)} placeholder="Kiasi ulicholipa" className="w-full p-4 rounded-xl border-2 mt-4 mb-3 outline-none" />
      <button onClick={submitPay} disabled={loading} className="w-full bg-green-600 text-white font-bold py-4 rounded-xl disabled:opacity-50">
        {loading ? "System ina-check..." : "Nimelipa"}
      </button>
      {status && <p className="text-center font-bold mt-3 text-sm">{status}</p>}
      <p className="text-xs text-gray-400 text-center mt-2">Usitumie namba nyingine - tumia hii tu</p>
    </div>
  );
}
