import React, { useState } from "react";

export default function IrisChat() {
  const [msg, setMsg] = useState("");
  const [chats, setChats] = useState([
    { from: "iris", text: "Karibu! Mimi ni Iris. Nikuwezeshe nini leo? Unaweza kuniuliza kuhusu simu iliyopotea." },
  ]);

  const send = () => {
    if (!msg) return;
    setChats([...chats, { from: "me", text: msg }, { from: "iris", text: "Nimepokea. Nitakusaidia kufuatilia simu yako. Weka IMEI ili nianze." }]);
    setMsg("");
  };

  return (
    <div className="min-h-screen bg-white p-4 flex flex-col">
      <div className="max-w-md mx-auto w-full flex-1 flex flex-col">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Iris - Msaidizi Wako</h1>
        <p className="text-center text-gray-500 text-sm">Uliza chochote kuhusu simu iliyopotea</p>

        <div className="flex-1 mt-6 space-y-3">
          {chats.map((c, i) => (
            <div key={i} className={`p-3 rounded-2xl max-w-[85%] ${c.from === "iris" ? "bg-blue-50 text-blue-900" : "bg-blue-700 text-white ml-auto"}`}>
              {c.text}
            </div>
          ))}
        </div>

        <div className="flex gap-2 mt-4">
          <input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Andika hapa..." className="flex-1 p-4 rounded-xl border-2 border-blue-200 outline-none" />
          <button onClick={send} className="bg-blue-700 text-white px-5 rounded-xl font-bold">Tuma</button>
        </div>
      </div>
    </div>
  );
}
