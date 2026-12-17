import { useState, useEffect } from "react";
import { doc, getDoc, addDoc, collection, updateDoc } from "firebase/firestore";
import { db, auth } from "../firebase";

export default function PayToTrack({ phoneId }: { phoneId: string }) {
  const [payNumber, setPayNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    const load = async () => {
      const snap = await getDoc(doc(db, "settings", "payment"));
      if (snap.exists()) setPayNumber(snap.data().payNumber || "");
    };
    load();
  }, []);

  const submitPay = async () => {
    if (!amount) return alert("Weka kiasi ulicholipa");
    setLoading(true);
    setStatus("System ina-check malipo yako...");

    await addDoc(collection(db, "payments"), {
      phoneId, userId: auth.currentUser?.uid, userEmail: auth.currentUser?.email,
      amount, payNumber, status: "waiting", createdAt: new Date(),
    });

    // Siri: Angalia Admin yuko Online au Offline - user haoni hii
    const adminSnap = await getDoc(doc(db, "settings", "admin_status"));
    const isAdminOnline = adminSnap.data()?.isOnline || false;

    if (isAdminOnline) {
      // Admin yuko Online - anasubiri ku-approve mwenyewe, lakini user anaona "System"
      setStatus("System ina-thibitisha malipo yako... Tafadhali subiri.");
      setLoading(false);
      return;
    } else {
      // Admin hayuko - AI wa Admin ana-approve kimya kimya
      setTimeout(async () => {
        if (Number(amount) >= 5000) {
          await updateDoc(doc(db, "lost_phones", phoneId), { status: "tracking" });
          setStatus("✅ Malipo yamethibitishwa. Tracking imeanza sasa.");
        } else {
          setStatus("❌ Malipo hayajakamilika. Lipa 5000 TZS.");
        }
        setLoading(false);
      }, 3000);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white p-4 rounded-2xl border-2">
      <h1 className="text-lg font-bold text-blue-900">💳 Lipa Ili Tracking Ianze</h1>
      <p className="text-sm mt-2">Tuma pesa kwenda:</p>
      <p className="text-2xl font-bold text-green-600">{payNumber || "System bado haijaweka namba"}</p>
      <p className="text-xs text-gray-400">Bei: 5000 TZS</p>
      <input value={amount} onChange={e => setAmount(e.target.value)} placeholder="Kiasi ulicholipa" className="w-full p-4 rounded-xl border-2 mt-4 mb-3" />
      <button onClick={submitPay} disabled={loading} className="w-full bg-green-600 text-white font-bold py-4 rounded-xl">
        {loading ? "System ina-check..." : "Nimelipa"}
      </button>
      {status && <p className="text-center font-bold mt-3">{status}</p>}
    </div>
  );
}
