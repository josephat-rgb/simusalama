import { useState, useEffect } from "react";
import { doc, setDoc, getDoc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../../firebase";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

export default function AdminApiSettings() {
  const [key, setKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user || user.email !== ADMIN_EMAIL) {
        window.location.href = "/login";
        return;
      }
      setIsAdmin(true);
      const snap = await getDoc(doc(db, "settings", "ai"));
      if (snap.exists() && snap.data().geminiKey) setHasKey(true);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const save = async () => {
    if (!key.trim()) return alert("Weka API Key kwanza");
    setSaving(true);
    try {
      await setDoc(doc(db, "settings", "ai"), { geminiKey: key, updatedBy: ADMIN_EMAIL, updatedAt: new Date().toISOString() });
      alert("API Key imehifadhiwa salama kwenye Firebase!");
      setHasKey(true);
      setKey("");
    } catch (e: any) {
      alert(e.message);
    }
    setSaving(false);
  };

  if (loading) return <div className="min-h-screen bg-black text-white p-6 text-center">Inapakia Admin Settings...</div>;
  if (!isAdmin) return <div className="min-h-screen bg-black text-red-500 p-6 text-center font-bold">Huna ruhusa. Admin tu.</div>;

  return (
    <div className="min-h-screen bg-black text-white p-4">
      <div className="max-w-md mx-auto">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-xl font-bold tracking-wider">SIMUSALAMA <span className="text-red-500">COMMAND CENTER</span></h1>
            <p className="text-xs text-gray-400">Admin Level: OMEGA • Settings • LIVE</p>
          </div>
          <button onClick={() => window.location.href = "/admin"} className="bg-zinc-800 px-3 py-2 rounded-xl text-sm font-bold">← Rudi Admin</button>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 mt-6">
          <h2 className="font-bold">🔑 Weka Gemini API Key - Admin Tu</h2>
          <p className="text-sm text-gray-400 mt-2">Key hii haitakwenda GitHub, inakaa Firebase tu. Ni kwa Iris AI ya User na Iris Admin.</p>

          <div className="flex items-center gap-2 mt-4 bg-zinc-950 p-3 rounded-xl text-sm">
            <span className={`w-3 h-3 rounded-full ${hasKey ? "bg-green-400" : "bg-red-500"}`}></span>
            <span>{hasKey ? "API Key ipo - Iris inafanya kazi" : "Hakuna API Key bado - Iris haitafanya kazi"}</span>
          </div>

          <input value={key} onChange={e => setKey(e.target.value)} type="password" placeholder="Weka Gemini API Key hapa" className="w-full p-4 rounded-xl bg-zinc-950 border-2 border-zinc-800 outline-none mt-4 mb-3 text-white placeholder:text-gray-500" />
          <button onClick={save} disabled={saving} className="w-full bg-red-600 text-white font-bold py-4 rounded-xl">{saving ? "Inahifadhi..." : "Hifadhi Key"}</button>

          <p className="text-xs text-gray-500 mt-3 text-center">Key inahifadhiwa kwenye Firebase: settings / ai • Admin pekee anaiona</p>
        </div>

        <div className="bg-zinc-900 border border-red-900 rounded-2xl p-4 mt-4">
          <p className="text-sm font-bold text-red-400">🔴 Iris Admin</p>
          <p className="text-sm text-gray-300 mt-1">{hasKey ? "Boss, Key ipo. Niko tayari kukusaidia kuchunguza kesi." : "Boss, weka Key kwanza ili niweze kufanya kazi kama AI wa kweli."}</p>
        </div>
      </div>
    </div>
  );
}
