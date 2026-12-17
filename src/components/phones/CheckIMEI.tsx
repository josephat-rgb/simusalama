import React, { useState } from "react";

export default function CheckIMEI() {
  const [imei, setImei] = useState("");
  const [result, setResult] = useState<"none" | "green" | "red" | "yellow">("none");

  const check = () => {
    if (imei.length !== 15) { setResult("yellow"); return; }
    if (imei.endsWith("1")) setResult("red");
    else if (imei.endsWith("2")) setResult("yellow");
    else setResult("green");
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-3xl font-bold text-center text-blue-900 mt-8">SimuSalama</h1>

        <div className="bg-blue-50 rounded-2xl p-6 mt-8 shadow">
          <input
            value={imei}
            onChange={(e) => setImei(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder="IMEI"
            maxLength={15}
            className="w-full p-4 rounded-xl border-2 border-blue-200 text-center text-lg font-bold tracking-widest outline-none"
          />
          <button onClick={check} className="w-full mt-3 bg-blue-700 text-white font-bold py-4 rounded-xl">
            Check
          </button>

          {result === "green" && <div className="mt-4 p-4 rounded-xl bg-green-100 text-green-800 text-center font-bold border-2 border-green-500">✅ SAFI - Nunua</div>}
          {result === "red" && <div className="mt-4 p-4 rounded-xl bg-red-100 text-red-800 text-center font-bold border-2 border-red-500">❌ YA WIZI - Usinunue</div>}
          {result === "yellow" && <div className="mt-4 p-4 rounded-xl bg-yellow-100 text-yellow-800 text-center font-bold border-2 border-yellow-500">⚠️ Andika IMEI 15</div>}
        </div>

        <div className="grid grid-cols-3 gap-3 mt-6 text-center">
          <div className="bg-gray-50 p-3 rounded-xl font-bold text-sm">🔍 Check</div>
          <div className="bg-gray-50 p-3 rounded-xl font-bold text-sm">📱 Ripoti</div>
          <div className="bg-gray-50 p-3 rounded-xl font-bold text-sm">🎁 Zawadi</div>
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
  }
