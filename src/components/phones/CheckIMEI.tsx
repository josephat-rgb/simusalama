import React, { useState } from "react";

export default function CheckIMEI() {
  const [imei, setImei] = useState("");
  const [result, setResult] = useState("");

  const check = () => {
    if (imei.length < 10) {
      setResult("Weka IMEI sahihi - tarakimu 15");
      return;
    }
    // Kwa sasa tunacheki kwa mfano, Firebase itaunganisha hapa mwishoni
    setResult("IMEI hii haijaripotiwa kupotea. Simu ni Salama.");
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Angalia IMEI</h1>
        <p className="text-center text-gray-500 mt-1">Kabla Hujainunua Simu, Iangalie Kwanza</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={imei} onChange={(e) => setImei(e.target.value)} placeholder="Weka IMEI - Mf: 8675..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />

          <button onClick={check} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">Angalia Sasa</button>

          {result && (
            <div className="mt-4 p-4 rounded-xl bg-green-100 text-green-800 text-center font-bold border-2 border-green-500">
              {result}
            </div>
          )}

          <p className="text-center text-xs text-gray-500 mt-3">Ili kupata IMEI, piga *#06# kwenye simu</p>
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
