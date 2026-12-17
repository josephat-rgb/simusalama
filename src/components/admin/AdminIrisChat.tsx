import { useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../firebase";

export default function AdminIrisChat() {
  const [msg, setMsg] = useState("");
  const [chat, setChat] = useState<{ role: string; text: string }[]>([
    { role: "ai", text: "Karibu Admin. Mimi ni Iris wa Admin, AI kamili. Niulize kuhusu users, malipo, simu, security." }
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
        setChat(prev => [...prev, { role: "ai", text: "Admin, bado hujaweka API Key kwenye Admin Settings. Weka kwanza." }]);
        setLoading(false); return;
      }
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `Wewe ni Iris AI wa Admin wa LostLink. Jibu mambo ya Admin tu: users, malipo, simu zilizopotea, security, takwimu. Usijibu mambo ya nje. Swali: ${userMsg}` }] }]
        })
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
