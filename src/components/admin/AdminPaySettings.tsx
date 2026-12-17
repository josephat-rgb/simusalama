import { useState, useEffect } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../../firebase";

export default function AdminPaySettings() {
  const [payNumber, setPayNumber] = useState("");
  const [payName, setPayName] = useState("");
  const [amount, setAmount] = useState("5000");

  useEffect(() => {
    const load = async () => {
      const snap = await getDoc(doc(db, "settings", "payment"));
      if (snap.exists()) {
        const d = snap.data();
        setPayNumber(d.payNumber || "");
        setPayName(d.payName || "");
        setAmount(String(d.amount || "5000"));
      }
    };
    load();
  }, []);

  const save = async () => {
    await setDoc(doc(db, "settings", "payment"), {
      payNumber, payName, amount: Number(amount)
    });
    alert("Namba ya malipo imehifadhiwa!");
  };

  return (
    <div className="max-w-md mx-auto bg-white p-4">
      <h1 className="text-xl font-bold text-blue-900">Weka Namba ya Malipo - Admin Tu</h1>
      <input value={payNumber} onChange={e => setPayNumber(e.target.value)} placeholder="Namba ya kupokea pesa 07XX..." className="w-full p-4 rounded-xl border-2 mt-4 mb-3" />
      <input value={payName} onChange={e => setPayName(e.target.value)} placeholder="Jina la kupokea pesa" className="w-full p-4 rounded-xl border-2 mb-3" />
      <input value={amount} onChange={e => setAmount(e.target.value)} placeholder="Bei 5000" className="w-full p-4 rounded-xl border-2 mb-3" />
      <button onClick={save} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">Hifadhi Namba</button>
      <p className="text-sm text-gray-500 mt-3 text-center">User ataona hii namba tu, hawezi kuibadilisha.</p>
    </div>
  );
}
