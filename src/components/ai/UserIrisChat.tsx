import { useState } from "react";

const answers = [
  { keys: ["potea", "simu", "imepotea", "ibiwa"], reply: "Pole sana. Fungua Ripoti Simu Iliopotea, weka IMEI na mahali ulipoiona mwisho, kisha lipa 5000 ili tracking ianze. System itakufuatilia." },
  { keys: ["lipa", "malipo", "bei", "gharama"], reply: "Bei ya tracking ni 5000 TZS. Lipa kwenye namba iliyoonyeshwa, kisha bonyeza Nimelipa. System itathibitisha na tracking itaanza." },
  { keys: ["tracking", "fuatilia", "iko wapi", "ona"], reply: "Baada ya malipo kuthibitishwa, fungua Map. Utaona simu yako live kama pin nyekundu." },
  { keys: ["imei"], reply: "IMEI unaijua kwa kupiga *#06# kwenye simu kabla haijapotea, au kwenye box la simu." },
  { keys: ["muda", "inachukua"], reply: "Baada ya kulipa, system inathibitisha ndani ya dakika chache, halafu tracking inaanza mara moja." },
  { keys: ["admin", "mtu", "nani", "online"], reply: "LostLink System inafanya kazi yenyewe 24/7. Unaweza kuripoti na kufuatilia muda wowote." },
];

export default function UserIrisChat() {
  const [msg, setMsg] = useState("");
  const [typing, setTyping] = useState(false);
  const [chat, setChat] = useState<{ role: string; text: string }[]>([
    { role: "ai", text: "Karibu LostLink. Mimi ni Iris, msaidizi wa System. Niulize kuhusu simu iliyopotea, malipo au tracking." }
  ]);

  const sendText = (text: string) => {
    if (!text.trim()) return;
    const q = text.toLowerCase();
    setChat(prev => [...prev, { role: "user", text: text.trim() }]);
    setMsg("");
    setTyping(true);
    const found = answers.find(a => a.keys.some(k => q.includes(k)));
    const reply = found ? found.reply : "Nimekuelewa. Kama simu imepotea, ripoti kwanza, kisha lipa 5000 ili tracking ianze. Ukitaka msaada zaidi, andika 'malipo' au 'tracking'.";
    setTimeout(() => {
      setChat(prev => [...prev, { role: "ai", text: reply }]);
      setTyping(false);
    }, 600);
  };

  const send = () => sendText(msg);

  return (
    <div className="max-w-md mx-auto bg-white min-h-screen p-4 flex flex-col">
      <div className="flex justify-between items-center">
        <h1 className="text-xl font-bold text-blue-900">🤖 Iris - LostLink System</h1>
        <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">← Dashboard</button>
      </div>
      <p className="text-center text-xs text-gray-400 mt-1">System inafanya kazi 24/7 • Usitumie namba nyingine za malipo</p>

      <div className="flex-1 space-y-3 mt-4 overflow-y-auto pb-4">
        {chat.map((c, i) => (
          <div key={i} className={c.role === "ai" ? "bg-blue-50 p-3 rounded-2xl text-sm" : "bg-green-50 p-3 rounded-2xl ml-10 text-right text-sm"}>{c.text}</div>
        ))}
        {typing && <p className="text-center text-gray-400 text-sm">System inaandika...</p>}
      </div>

      <div className="flex gap-2 mb-3">
        <button onClick={() => sendText("Simu yangu imepotea")} className="flex-1 bg-blue-50 text-xs py-2 rounded-xl font-bold text-blue-800">Simu Imepotea</button>
        <button onClick={() => sendText("malipo")} className="flex-1 bg-blue-50 text-xs py-2 rounded-xl font-bold text-blue-800">Malipo 5000</button>
        <button onClick={() => sendText("tracking")} className="flex-1 bg-blue-50 text-xs py-2 rounded-xl font-bold text-blue-800">Tracking</button>
        <button onClick={() => sendText("imei")} className="flex-1 bg-blue-50 text-xs py-2 rounded-xl font-bold text-blue-800">IMEI ni nini?</button>
      </div>

      <div className="flex gap-2">
        <input value={msg} onChange={e => setMsg(e.target.value)} onKeyDown={e => e.key === "Enter" && send()} placeholder="Uliza Iris..." className="flex-1 p-4 rounded-xl border-2 outline-none" />
        <button onClick={send} className="bg-blue-700 text-white font-bold px-5 rounded-xl">Tuma</button>
      </div>
    </div>
  );
}
