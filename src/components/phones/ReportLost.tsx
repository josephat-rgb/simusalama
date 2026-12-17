import React, { useState } from "react";

export default function ReportLost() {
  const [imei, setImei] = useState("");
  const [place, setPlace] = useState("");
  const [reward, setReward] = useState("0");
  const [trackingId, setTrackingId] = useState("");

  const report = () => {
    const id = "TZ-2026-" + Math.floor(1000 + Math.random() * 9000);
    setTrackingId(id);
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Ripoti Simu</h1>
        <p className="text-center text-gray-500 mt-1">Simu Imepotea? Ripoti Sasa</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={imei} onChange={(e) => setImei(e.target.value)} placeholder="IMEI - Mf: 8675..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Ilipotea wapi? Mf: Kariakoo" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <select value={reward} onChange={(e) => setReward(e.target.value)} className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white">
            <option value="0">Zawadi: 0</option>
            <option value="20000">Zawadi: 20,000</option>
            <option value="50000">Zawadi: 50,000</option>
            <option value="100000">Zawadi: 100,000</option>
          </select>

          <button onClick={report} className="w-full bg-red-600 text-white font-bold py-4 rounded-xl">Ripoti Sasa</button>

          {trackingId && (
            <div className="mt-4 p-4 rounded-xl bg-green-100 text-green-800 text-center font-bold border-2 border-green-500">
              Tracking ID: {trackingId}
            </div>
          )}
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
