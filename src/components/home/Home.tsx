import React from "react";

export default function Home() {
  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-blue-900 mt-8">Karibu, Joesi</h1>
        <p className="text-gray-500">Simu yako iko salama nasi</p>

        <div className="bg-blue-700 rounded-2xl p-6 mt-6 text-white shadow">
          <p className="text-sm opacity-80">Simu Zilizopotea Leo</p>
          <p className="text-4xl font-bold mt-1">12</p>
          <p className="text-sm mt-2">Zilizopatikana Leo: 5</p>
        </div>

        <div className="grid grid-cols-2 gap-3 mt-4">
          <button className="bg-blue-50 p-4 rounded-2xl font-bold text-blue-900 shadow">🔍 Angalia IMEI</button>
          <button className="bg-red-50 p-4 rounded-2xl font-bold text-red-800 shadow">📢 Ripoti Imepotea</button>
          <button className="bg-green-50 p-4 rounded-2xl font-bold text-green-800 shadow">✅ Nimeikuta</button>
          <button className="bg-blue-50 p-4 rounded-2xl font-bold text-blue-900 shadow">📍 Fuatilia</button>
        </div>

        <div className="bg-blue-50 rounded-2xl p-4 mt-4 shadow">
          <p className="font-bold text-blue-900">Simu Zilizopotea Karibu Nawe</p>
          <p className="text-sm text-gray-600 mt-1">Samsung A15 - Buzuruga, Mwanza - Zawadi 50,000</p>
          <p className="text-sm text-gray-600 mt-1">iPhone 11 - Ilemela, Mwanza - Zawadi 100,000</p>
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
