import React, { useState } from "react";

export default function Tracking() {
  const [imei, setImei] = useState("");
  const [show, setShow] = useState(false);

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Tafuta Simu Yako</h1>
        <p className="text-center text-gray-500 mt-1">Weka IMEI ya simu yako uliyopoteza</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={imei} onChange={(e) => setImei(e.target.value)} placeholder="IMEI mf: 358..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <button onClick={() => setShow(true)} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">Fuatilia Sasa</button>
        </div>

        {show && (
          <div className="bg-green-50 rounded-2xl p-6 mt-4 shadow border-2 border-green-200">
            <p className="font-bold text-green-800">✅ Simu imeonekana!</p>
            <p className="text-sm text-gray-700 mt-2">Mahali: Buzuruga, Mwanza</p>
            <p className="text-sm text-gray-700">Muda: Leo, Saa 4 asubuhi</p>
            <p className="text-sm text-gray-700">Hali: Iko ON</p>
            <button className="w-full mt-4 bg-green-600 text-white font-bold py-3 rounded-xl">Nione Mahali Ilipo</button>
          </div>
        )}

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
