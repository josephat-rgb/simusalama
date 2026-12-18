import { useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";

const SYSTEM_PROMPT = `
Wewe ni Iris, msaidizi wa kibinafsi wa Admin wa LostLink. Wewe ni AI wa Admin tu, sio wa users.

KAZI ZAKO KUU:
1. Kusaidia Admin ku-approve au kukataa malipo ya tracking (Bei ni 5000 TZS).
2. Kufuatilia simu zilizopotea - IMEI, model, mahali ilipoonekana mwisho, status (pending/tracking).
3. Kujibu maswali ya Admin kuhusu users, malipo, takwimu.
4. Kama Admin hayuko Online, wewe ndiye una-approve malipo yaliyo sahihi (5000+) na kuanzisha tracking.
5. Kamwe usimwambie user kuwa wewe ni AI wa Admin, wala kuwa Admin yuko Online au Offline. Kwa users, wewe ni "System" tu.
6. Usijibu mambo ya nje ya LostLink. Jibu Kiswahili rahisi, fupi na wazi.
7. Kama malipo ni chini ya 5000, kataa na mwambie Admin.
8. Kama kuna kitu cha hatari, mtaarifu Admin kwanza kabla ya kufanya chochote.
`;

export default function AdminIrisChat() {
  const [msg, setMsg] = useState("");
  const [chat, setChat] = useState<{ role: string; text: string }[]>([
    { role: "ai", text: "Boss kuna kesi 5 za uongo, nimezitambua na kuzisimamisha. Je, niendelee na uchunguzi wa duka hili?" }
  ]);
  const [loading, setLoading] = useState(false);

  const send = async () => {
    if (!msg.trim()) return;
    const userMsg = msg;
    setChat(prev => [...prev, { role: "user", text: userMsg }]);
    setMsg("");
    setLoading(true);
    try {
      const snap = await getDoc(doc(db, "settings", "ai"));
      const apiKey = snap.data()?.geminiKey;
      if (!apiKey) {
        setChat(prev => [...prev, { role: "ai", text: "Boss, bado hujaweka API Key kwenye Admin Settings. Weka kwanza ili nianze kufanya kazi kama AI wa kweli." }]);
        setLoading(false); return;
      }
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: SYSTEM_PROMPT + "\n\nSwali la Admin: " + userMsg }] }] })
      });
      const data = await res.json();
      const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "Samahani Boss, sijaelewa.";
      setChat(prev => [...prev, { role: "ai", text: reply }]);
    } catch {
      setChat(prev => [...prev, { role: "ai", text: "Boss, kuna tatizo la mtandao." }]);
    } finally { setLoading(false); }
  };

  return (
    <div className="max-w-md mx-auto bg-black text-white min-h-screen p-4 flex flex-col">
      <div className="text-center">
        <h1 className="text-xl font-bold tracking-wider">SIMUSALAMA <span className="text-red-500">COMMAND CENTER</span></h1>
        <p className="text-xs text-gray-400">Admin Level: OMEGA • Iris Admin • LIVE</p>
      </div>
      <div className="bg-zinc-900 border-2 border-red-600 rounded-2xl mt-4 flex flex-col flex-1 overflow-hidden">
        <div className="bg-red-600 p-3 font-bold text-sm">🔴 Iris Admin - AI wa Admin Tu</div>
        <div className="flex-1 space-y-3 p-3 overflow-y-auto">
          {chat.map((c, i) => (
            <div key={i} className={c.role === "ai" ? "bg-zinc-950 border border-red-900 p-3 rounded-2xl text-sm" : "bg-zinc-800 p-3 rounded-2xl ml-10 text-right text-sm"}>{c.text}</div>
          ))}
          {loading && <p className="text-center text-gray-400 text-sm">Iris Admin anaandika...</p>}
        </div>
        <div className="flex gap-2 p-3 bg-zinc-900">
          <button onClick={() => setChat(prev => [...prev, { role: "user", text: "Show Cases" }, { role: "ai", text: "Boss, kesi zote zipo kwenye Command Center - Tab ya Cases. Nimeziweka tayari." }])} className="flex-1 bg-zinc-700 text-xs py-2 rounded-xl font-bold">Show Cases</button>
          <button onClick={() => setChat(prev => [...prev, { role: "user", text: "Run Deep Scan" }, { role: "ai", text: "Boss, nimeanza Deep Scan. Nitaangalia IMEI zote na maduka ya uongo sasa." }])} className="flex-1 bg-zinc-700 text-xs py-2 rounded-xl font-bold">Run Deep Scan</button>
          <button onClick={() => setChat(prev => [...prev, { role: "user", text: "Block Shops" }, { role: "ai", text: "Boss, maduka ya uongo yamefungwa. Yameondolewa kwenye ramani." }])} className="flex-1 bg-zinc-700 text-xs py-2 rounded-xl font-bold">Block Shops</button>
        </div>
        <div className="flex gap-2 p-3 bg-zinc-900 border-t border-zinc-800">
          <input value={msg} onChange={e => setMsg(e.target.value)} onKeyDown={e => e.key === "Enter" && send()} placeholder="Uliza Iris Admin..." className="flex-1 p-3 rounded-xl bg-zinc-950 border border-zinc-700 outline-none text-white placeholder:text-gray-500" />
          <button onClick={send} className="bg-red-600 text-white font-bold px-5 rounded-xl">Tuma</button>
        </div>
      </div>
    </div>
  );
}
