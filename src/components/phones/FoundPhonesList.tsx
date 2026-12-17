import React from "react";

export default function FoundPhonesList() {
  const found = [
    { name: "Infinix Hot 30", place: "Ilemela, Mwanza", date: "17 Dec 2026" },
    { name: "Redmi Note 12", place: "Posta, Dar", date: "16 Dec 2026" },
  ];

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Simu Zilizopatikana</h1>
        <p className="text-center text-gray-500 mt-1">Angalia Kama Simu Yako Ipo Hapa</p>

        <div className="mt-6 space-y-3">
          {found.map((p) => (
            <div key={p.name} className="bg-blue-50 rounded-2xl p-4 shadow">
              <div className="flex justify-between items-center">
                <p className="font-bold text-blue-900">{p.name}</p>
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-green-100 text-green-800">Imepatikana</span>
              </div>
              <p className="text-sm text-gray-600 mt-1">Imepatikana: {p.place}</p>
              <p className="text-xs text-gray-500">Tarehe: {p.date}</p>
              <button className="w-full mt-3 bg-blue-700 text-white font-bold py-3 rounded-xl text-sm">Hii ni Simu Yangu</button>
            </div>
          ))}
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
