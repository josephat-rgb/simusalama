import React, { useState } from "react";

export default function ReportFound() {
  const [imei, setImei] = useState("");
  const [place, setPlace] = useState("");
  const [phone, setPhone] = useState("");

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Umeikuta Simu?</h1>
        <p className="text-center text-gray-500 mt-1">Msaidia Mwenyewe Aipate, Upate Zawadi</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={imei} onChange={(e) => setImei(e.target.value)} placeholder="IMEI ya Simu Uliyoikuta" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Umeikuta wapi? Mf: Mwanza, Buzuruga" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Namba Yako ya Simu 07XX..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />

          <button className="w-full bg-green-600 text-white font-bold py-4 rounded-xl">Ripoti Umeiikuta</button>
          <p className="text-center text-xs text-gray-500 mt-3">Mwenye simu atakupigia kupanga kukutana na zawadi</p>
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
