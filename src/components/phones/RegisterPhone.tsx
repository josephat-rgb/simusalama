import React, { useState } from "react";

export default function RegisterPhone() {
  const [phoneName, setPhoneName] = useState("");
  const [imei, setImei] = useState("");
  const [color, setColor] = useState("");

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Sajili Simu</h1>
        <p className="text-center text-gray-500 mt-1">Weka Taarifa za Simu Yako</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={phoneName} onChange={(e) => setPhoneName(e.target.value)} placeholder="Jina la Simu - Mf: Samsung A15" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={imei} onChange={(e) => setImei(e.target.value)} placeholder="IMEI - Mf: 8675..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={color} onChange={(e) => setColor(e.target.value)} placeholder="Rangi ya Simu - Mf: Nyeusi" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />

          <button className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">Sajili Simu</button>
          <p className="text-center text-xs text-gray-500 mt-3">IMEI unapata kwa kupiga *#06#</p>
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
