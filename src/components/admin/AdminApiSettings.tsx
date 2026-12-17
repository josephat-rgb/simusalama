import { useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { db } from "../../firebase";

export default function AdminApiSettings() {
  const [key, setKey] = useState("");

  const save = async () => {
    if (!key.trim()) return alert("Weka API Key kwanza");
    await setDoc(doc(db, "settings", "ai"), { geminiKey: key });
    alert("API Key imehifadhiwa salama kwenye Firebase!");
    setKey("");
  };

  return (
    <div className="max-w-md mx-auto bg-white p-4 min-h-screen">
      <h1 className="text-xl font-bold text-blue-900">Weka Gemini API Key - Admin Tu</h1>
      <p className="text-sm text-gray-500 mt-2">Key hii haitakwenda GitHub, inakaa Firebase tu.</p>
      <input value={key} onChange={e => setKey(e.target.value)} placeholder="Weka Gemini API Key hapa" className="w-full p-4 rounded-xl border-2 mt-4 mb-3" />
      <button onClick={save} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">Hifadhi Key</button>
    </div>
  );
}
