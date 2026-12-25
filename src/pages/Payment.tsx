import { useState, useEffect } from "react";
import { useLanguage } from "../context/LanguageContext";
import { collection, addDoc, doc, getDoc, serverTimestamp } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";

const PAYMENT_NUMBER = "0758077649";
const PAYMENT_NAME = "SIMU YANGU - Lipa kwa namba hii";

export default function Payment() {
  const { t } = useLanguage();
  const [phoneUsed, setPhoneUsed] = useState("");
  const [transId, setTransId] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [pay, setPay] = useState<any>({ amount: 5000 });
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      if (!u) { window.location.href = "/login"; return; }
      setUser(u);
    });
    const load = async () => {
      const snap = await getDoc(doc(db, "settings", "payment"));
      if (snap.exists()) setPay(snap.data());
    };
    load();
    return () => unsub();
  }, []);

  const handleSubmit = async () => {
    if (!phoneUsed.trim() || !transId.trim()) return alert("Jaza namba na Transaction ID");
    if (!user) return alert("Ingia kwanza");
    setLoading(true);
    try {
      await addDoc(collection(db, "payments"), {
        userId: user.uid,
        userEmail: user.email,
        phoneUsed: phoneUsed.trim(), transId: transId.trim(), amount: pay.amount,
        paymentNumber: PAYMENT_NUMBER,
        status: "pending", createdAt: serverTimestamp(),
      });
      setSent(true);
    } catch {
      alert("Imeshindikana kutuma. Jaribu tena.");
    } finally { setLoading(false); }
  };

  if (sent) return (
    <div className="min-h-screen bg-white p-6 flex flex-col items-center justify-center text-center">
      <h1 className="text-2xl font-bold text-green-600">{t("✅ Ombi Limetumwa!")}</h1>
      <p className="text-gray-500 mt-2">{t("Msimamizi atahakiki na kuanzisha tracking ya simu yako.")}</p>
      <p className="text-sm text-gray-400 mt-1">Transaction: {transId}</p>
      <button onClick={() => window.location.href = "/dashboard"} className="mt-5 bg-blue-700 text-white font-bold px-6 py-3 rounded-xl">{t("Rudi Dashboard")}</button>
    </div>
  );

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-10">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">{t("Lipia Tracking")}</h1>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard")}</button>
        </div>
        <p className="text-gray-500 text-sm mt-1">Bei ni moja tu - {pay.amount} TZS - Hakuna bei nyingine</p>

        <div className="bg-yellow-50 rounded-2xl p-5 mt-6 shadow border-2 border-yellow-200 text-center">
          <p className="font-bold">{t("HATUA 1: Tuma Pesa")}</p>
          <p className="mt-3">Tuma <b>TSh {pay.amount}</b> kwa:</p>
          <p className="text-xl font-bold text-blue-900 mt-2">{PAYMENT_NUMBER}</p>
          <p className="text-sm text-gray-500">{PAYMENT_NAME}</p>
          <p className="text-xs text-gray-400 mt-2">{t("Malipo yatafunguliwa baada ya msimamizi kuyathibitisha.")}</p>
        </div>
        <div className="bg-blue-50 rounded-2xl p-6 mt-4 shadow">
          <p className="font-bold text-center mb-4">{t("HATUA 2: Thibitisha Malipo")}</p>
          <input value={phoneUsed} onChange={e => setPhoneUsed(e.target.value)} placeholder="Namba uliyotumia kulipia" className="w-full p-4 rounded-xl border-2 mb-3 bg-white outline-none" />
          <input value={transId} onChange={e => setTransId(e.target.value)} placeholder="Transaction ID" className="w-full p-4 rounded-xl border-2 mb-3 bg-white outline-none" />
          <button onClick={handleSubmit} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50">{loading ? "Inatuma..." : "Nimelipia - Tuma"}</button>
          <p className="text-xs text-gray-500 text-center mt-3">{t("Baada ya kutuma, Msimamizi / Iris AI atahakiki na kuanzisha tracking.")}</p>
        </div>
      </div>
    </div>
  );
}
