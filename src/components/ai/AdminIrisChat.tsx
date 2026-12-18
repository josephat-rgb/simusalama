import { useState } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "../../firebase";

type Props = {
  phones?: any[];
  users?: any[];
  shops?: any[];
};

export default function AdminIrisChat({ phones = [], users = [], shops = [] }: Props) {
  const [keyInput, setKeyInput] = useState("");
  const [apiKey, setApiKey] = useState(() => localStorage.getItem("IRIS_ADMIN_KEY") || "");
  const [msg, setMsg] = useState("");
  const [chat, setChat] = useState<{ role: string; text: string }[]>([
    { role: "ai", text: "Iris Admin iko tayari. Fungua API Key kwanza ili uchunguze kesi na maduka." },
  ]);
  const [loading, setLoading] = useState(false);

  const saveKey = () => {
    if (!keyInput.trim()) return alert("Weka Gemini API Key kwanza");
    localStorage.setItem("IRIS_ADMIN_KEY", keyInput.trim());
    setApiKey(keyInput.trim());
    setKeyInput("");
  };

  const summarize = async () => {
    const lost = phones.filter((p) => p.status === "lost" || p.status === "pending" || !p.status).length;
    const tracking = phones.filter((p) => p.status === "tracking").length;
    const found = phones.filter((p) => p.status === "found" || p.status === "recovered").length;
    setChat((prev) => [...prev, { role: "ai", text: `Muhtasari wa sasa: kesi ${phones.length}; lost ${lost}; tracking ${tracking}; found ${found}; watumiaji ${users.length}; maduka yaliyofungwa ${shops.filter((s) => s.blocked).length}.` }]);
  };

  const deepScan = async () => {
    setLoading(true);
    try {
      const foundSnap = await getDocs(collection(db, "foundPhones"));
      const foundPhones = foundSnap.docs.map((d) => d.data());
      const matches = phones.filter((phone) =>
        foundPhones.some((found: any) => found.imei && found.imei === phone.imei),
      );
      setChat((prev) => [...prev, { role: "ai", text: matches.length
        ? `Deep Scan imepatikana: IMEI ${matches.length} zinafanana kati ya lostPhones na foundPhones. Kesi: ${matches.map((p) => p.imei).join(", ")}`
        : "Deep Scan imekamilika: hakuna IMEI iliyofanana kati ya lostPhones na foundPhones." }]);
    } catch {
      setChat((prev) => [...prev, { role: "ai", text: "Deep Scan haijakamilika: ruhusa ya kusoma foundPhones hairuhusiwi au collection haipo." }]);
    } finally {
      setLoading(false);
    }
  };

  const send = async () => {
    if (!msg.trim()) return;
    const question = msg.trim();
    setMsg("");
    setChat((prev) => [...prev, { role: "user", text: question }]);
    setLoading(true);
    try {
      const context = `Umepewa data ya Simu Yangu: cases=${JSON.stringify(phones)}, users=${JSON.stringify(users)}, blockedShops=${JSON.stringify(shops)}. Jibu kwa Kiswahili rahisi.`;
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: `${context}\n\nSwali la Admin: ${question}` }] }] }),
      });
      const data = await res.json();
      const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "Samahani, Iris Admin haikupata jibu.";
      setChat((prev) => [...prev, { role: "ai", text: reply }]);
    } catch {
      setChat((prev) => [...prev, { role: "ai", text: "Tatizo la mtandao. Jaribu tena." }]);
    } finally {
      setLoading(false);
    }
  };

  if (!apiKey) {
    return (
      <div className="mt-4 max-w-md mx-auto bg-zinc-900 border border-red-700 rounded-2xl p-5">
        <h2 className="font-bold text-red-400">🔑 Weka Gemini API Key</h2>
        <p className="text-sm text-gray-400 mt-2">Iris Admin haianza bila API Key. Key huhifadhiwa kwenye localStorage ya kifaa hiki tu.</p>
        <input type="password" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="Gemini API Key" className="w-full p-4 rounded-xl bg-zinc-950 border border-zinc-700 mt-4" />
        <button onClick={saveKey} className="w-full bg-red-600 text-white font-bold py-3 rounded-xl mt-3">Fungua Iris</button>
      </div>
    );
  }

  return (
    <div className="mt-4 max-w-3xl bg-zinc-900 border border-red-700 rounded-2xl overflow-hidden">
      <div className="bg-red-600 p-3 font-bold">🔴 Iris Admin</div>
      <div className="flex gap-2 p-3 bg-zinc-950">
        <button onClick={summarize} className="flex-1 bg-zinc-800 px-3 py-2 rounded-xl text-xs font-bold">Summarize Cases</button>
        <button onClick={deepScan} className="flex-1 bg-zinc-800 px-3 py-2 rounded-xl text-xs font-bold">Run Deep Scan</button>
        <button onClick={() => setChat((prev) => [...prev, { role: "ai", text: "Fungua Shops tab ili kuona au kufunga maduka moja kwa moja." }])} className="flex-1 bg-zinc-800 px-3 py-2 rounded-xl text-xs font-bold">Suggest Block Shops</button>
        <button onClick={() => setChat((prev) => [...prev, { role: "ai", text: `Cases: ${phones.map((p) => `${p.imei || "-"} (${p.status || "lost"})`).join(", ") || "Hakuna kesi"}` }])} className="flex-1 bg-zinc-800 px-3 py-2 rounded-xl text-xs font-bold">Show Cases</button>
      </div>
      <div className="p-3 min-h-48 max-h-80 overflow-y-auto space-y-2">
        {chat.map((item, index) => (
          <div key={index} className={item.role === "ai" ? "bg-zinc-950 p-3 rounded-xl text-sm" : "bg-zinc-800 p-3 rounded-xl ml-12 text-sm"}>
            {item.text}
          </div>
        ))}
        {loading && <p className="text-xs text-gray-400 text-center">Iris Admin inaanda...</p>}
      </div>
      <div className="flex gap-2 p-3">
        <input value={msg} onChange={(e) => setMsg(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="Uliza Iris Admin..." className="flex-1 p-3 rounded-xl bg-zinc-950 border border-zinc-700" />
        <button onClick={send} className="bg-red-600 px-5 rounded-xl font-bold">Tuma</button>
      </div>
      <button onClick={() => { localStorage.removeItem("IRIS_ADMIN_KEY"); setApiKey(""); }} className="m-3 text-xs text-red-400 underline">Ondoa API Key</button>
    </div>
  );
}
