import React from "react";

export default function MyPhones() {
  const phones = [
    { name: "Samsung A15", imei: "8675...12345", status: "Inatafutwa", color: "bg-red-100 text-red-800" },
    { name: "Tecno Spark 10", imei: "3598...67890", status: "Salama", color: "bg-green-100 text-green-800" },
  ];

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Simu Zangu</h1>
        <p className="text-center text-gray-500 mt-1">Orodha ya Simu Ulizosajili</p>

        <div className="mt-6 space-y-3">
          {phones.map((p) => (
            <div key={p.name} className="bg-blue-50 rounded-2xl p-4 shadow flex justify-between items-center">
              <div>
                <p className="font-bold text-blue-900">{p.name}</p>
                <p className="text-sm text-gray-600">IMEI: {p.imei}</p>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-bold ${p.color}`}>{p.status}</span>
            </div>
          ))}
        </div>

        <button className="w-full mt-6 bg-blue-700 text-white font-bold py-4 rounded-xl">+ Sajili Simu Mpya</button>
        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
