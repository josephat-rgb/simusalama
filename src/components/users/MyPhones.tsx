import React from "react";

export default function MyPhones() {
  const myPhones = [
    { name: "Samsung A15", imei: "358...123", status: "Imepotea" },
    { name: "Tecno Spark 10", imei: "358...456", status: "Salama" },
  ];

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Simu Zangu</h1>
        <p className="text-center text-gray-500 mt-1">Simu Ulizosajili Kwenye Akaunti Yako</p>

        <div className="mt-6 space-y-3">
          {myPhones.map((p) => (
            <div key={p.imei} className="bg-blue-50 rounded-2xl p-4 shadow">
              <div className="flex justify-between items-center">
                <p className="font-bold text-blue-900">{p.name}</p>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${p.status === "Imepotea" ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800"}`}>{p.status}</span>
              </div>
              <p className="text-sm text-gray-600 mt-1">IMEI: {p.imei}</p>
              <div className="flex gap-2 mt-3">
                <button className="flex-1 bg-blue-700 text-white font-bold py-2 rounded-xl text-sm">Fuatilia</button>
                <button className="flex-1 bg-white border-2 border-blue-200 text-blue-800 font-bold py-2 rounded-xl text-sm">Ripoti Imepotea</button>
              </div>
            </div>
          ))}
        </div>

        <button className="w-full mt-4 bg-blue-700 text-white font-bold py-4 rounded-xl">+ Sajili Simu Mpya</button>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
