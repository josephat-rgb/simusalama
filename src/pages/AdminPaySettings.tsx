import { useState, useEffect } from "react";
import { useLanguage } from "../context/LanguageContext";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

export default function AdminPaySettings() {
  const { t } = useLanguage();
  const [payNumber, setPayNumber] = useState("");
  const [payName, setPayName] = useState("");
  const [amount, setAmount] = useState("5000");
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [irisMsg, setIrisMsg] = useState("Boss, hii ndiyo namba user ataona akilipa 5000 TZS. Ukibadilisha hapa, inabadilika kwa wote mara moja.");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user || user.email !== ADMIN_EMAIL) {
        window.location.href = "/login";
        return;
      }
      setIsAdmin(true);
      const snap = await getDoc(doc(db, "settings", "payment"));
      if (snap.exists()) {
        const d = snap.data();
        setPayNumber(d.payNumber || "");
        setPayName(d.payName || "");
        setAmount(String(d.amount || "5000"));
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const save = async () => {
    if (!payNumber.trim() || !payName.trim()) {
      setIrisMsg("Boss, jaza namba na jina kwanza, vinginevyo user hawezi kulipa.");
      return;
    }
    await setDoc(doc(db, "settings", "payment"), {
      payNumber, payName, amount: Number(amount)
    });
    setIrisMsg(`Boss, namba imehifadhiwa! Sasa user wataona ${payNumber} (${payName}) - Bei ${amount} TZS.`);
  };

  if (loading) return <SimuSalamaLoader />;
  if (!isAdmin) return <div className="min-h-screen bg-black text-red-500 p-6 text-center font-bold">{t("Huna ruhusa ya kufikia ukurasa huu.")}</div>;

  return (
    <div className="min-h-screen bg-black text-white p-4">
      <div className="max-w-md mx-auto pb-32">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-xl font-bold tracking-wider">SIMUSALAMA <span className="text-red-500">COMMAND CENTER</span></h1>
            <p className="text-xs text-gray-400">Access Level: OMEGA • Payment Settings • LIVE</p>
          </div>
          <button onClick={() => window.location.href = "/command-center"} className="bg-zinc-800 px-3 py-2 rounded-xl text-sm font-bold">{t("← Rudi")}</button>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mt-5">
          <h2 className="font-bold">{t("💳 Weka Namba ya Malipo - Msimamizi Pekee")}</h2>
          <p className="text-sm text-gray-400 mt-1">{t("User ataona hii namba tu, hawezi kuibadilisha.")}</p>

          <label className="text-xs text-gray-400 mt-4 block">{t("Namba ya kupokea pesa")}</label>
          <input value={payNumber} onChange={e => setPayNumber(e.target.value)} placeholder="07XX XXX XXX" className="w-full p-4 rounded-xl bg-zinc-950 border border-zinc-700 outline-none text-white placeholder:text-gray-500 mt-1" />

          <label className="text-xs text-gray-400 mt-3 block">{t("Jina la kupokea pesa")}</label>
          <input value={payName} onChange={e => setPayName(e.target.value)} placeholder="Jina la kupokea pesa" className="w-full p-4 rounded-xl bg-zinc-950 border border-zinc-700 outline-none text-white placeholder:text-gray-500 mt-1" />

          <label className="text-xs text-gray-400 mt-3 block">{t("Bei ya Tracking (TZS)")}</label>
          <input value={amount} onChange={e => setAmount(e.target.value)} placeholder="5000" className="w-full p-4 rounded-xl bg-zinc-950 border border-zinc-700 outline-none text-white placeholder:text-gray-500 mt-1" />

          <button onClick={save} className="w-full bg-red-600 text-white font-bold py-4 rounded-xl mt-4">{t("Hifadhi Namba")}</button>

          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 mt-4 text-sm">
            <p className="text-gray-400 text-xs">{t("Preview user ataona:")}</p>
            <p className="font-bold mt-1">{payNumber || "07XX XXX XXX"} • {payName || "Jina"}</p>
            <p className="text-green-400 font-bold">Bei: {amount || "5000"} TZS</p>
          </div>
        </div>

        <div className="fixed bottom-4 right-4 w-[320px] max-w-[90vw] bg-zinc-900 border-2 border-red-600 rounded-2xl shadow-2xl overflow-hidden">
          <div className="bg-red-600 p-3 font-bold text-sm">🔴 Iris AI</div>
          <div className="p-3 text-sm bg-zinc-950">{irisMsg}</div>
        </div>
      </div>
    </div>
  );
}
