import React from "react";

export default function LostPhonesList() {
  const lost = [
    { name: "Samsung A15", place: "Kariakoo, Dar", reward: "50,000", date: "17 Dec 2026" },
    { name: "iPhone 11", place: "Buzuruga, Mwanza", reward: "100,000", date: "15 Dec 2026" },
    { name: "Tecno Spark 10", place: "Mbagala, Dar", reward: "20,000", date: "12 Dec 2026" },
  ];

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Simu Zilizopotea</h1>
        <p className="text-center text-gray-500 mt-1">Umeona mojawapo? Msaidia Aipate</p>

        <div className="mt-6 space-y-3">
          {lost.map((p) => (
            <div key={p.name} className="bg-blue-50 rounded-2xl p-4 shadow">
              <div className="flex justify-between items-center">
                <p className="font-bold text-blue-900">{p.name}</p>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-red-100 text-red-800">Zawadi: {p.reward}</span>
              </div>
              <p className="text-sm text-gray-600 mt-1">Ilipotea: {p.place}</p>
              <p className="text-xs text-gray-500">Tarehe: {p.date}</p>
              <button className="w-full mt-3 bg-blue-700 text-white font-bold py-3 rounded-xl text-sm">Nimeiona Simu Hii</button>
            </div>
          ))}
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
