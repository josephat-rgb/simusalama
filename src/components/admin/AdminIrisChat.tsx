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
    { role: "ai", text: "Karibu Admin. Mimi ni Iris wako, msaidizi wako wa LostLink. Niko tayari kukusaidia ku-approve malipo, kufuatilia simu, na kukupa takwimu." }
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
        setChat(prev => [...prev, { role: "ai", text: "Admin, bado hujaweka API Key kwenye Admin Settings. Weka kwanza ili nianze kufanya kazi." }]);
        setLoading(false); return;
      }
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: SYSTEM_PROMPT + "\n\nSwali la Admin: " + userMsg }] }] })
      });
      const data = await res.json();
      const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "Samahani Admin, sijaelewa.";
      setChat(prev => [...prev, { role: "ai", text: reply }]);
    } catch {
      setChat(prev => [...prev, { role: "ai", text: "Kuna tatizo la mtandao." }]);
    } finally { setLoading(false); }
  };

  return (
    <div className="max-w-md mx-auto bg-white min-h-screen p-4 flex flex-col">
      <h1 className="text-xl font-bold text-blue-900 text-center">🤖 Iris wa Admin - AI</h1>
      <div className="flex-1 space-y-3 mt-4 overflow-y-auto pb-4">
        {chat.map((c, i) => (
          <div key={i} className={c.role === "ai" ? "bg-blue-50 p-3 rounded-2xl" : "bg-green-50 p-3 rounded-2xl ml-10 text-right"}>{c.text}</div>
        ))}
        {loading && <p className="text-center text-gray-400">Iris anaandika...</p>}
      </div>
      <div className="flex gap-2">
        <input value={msg} onChange={e => setMsg(e.target.value)} placeholder="Uliza Iris wa Admin..." className="flex-1 p-4 rounded-xl border-2" />
        <button onClick={send} className="bg-blue-700 text-white font-bold px-5 rounded-xl">Tuma</button>
      </div>
    </div>
  );
}
