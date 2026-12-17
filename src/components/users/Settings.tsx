import React from "react";

export default function Settings() {
  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Mipangilio</h1>

        <div className="bg-blue-50 rounded-2xl p-4 mt-6 space-y-3 shadow">
          <div className="flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold">Arifa (Notifications)</span>
            <span className="bg-green-500 text-white text-xs px-3 py-1 rounded-full font-bold">ON</span>
          </div>
          <div className="flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold">Mahali (Location)</span>
            <span className="bg-green-500 text-white text-xs px-3 py-1 rounded-full font-bold">ON</span>
          </div>
          <div className="flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold">Lugha</span>
            <span className="font-bold text-blue-700">Kiswahili</span>
          </div>
          <div className="flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold">Badilisha Password</span>
            <span className="text-blue-700 font-bold">{">"}</span>
          </div>
        </div>

        <button className="w-full mt-4 bg-white border-2 border-blue-200 text-blue-800 font-bold py-4 rounded-xl">Msaada / Help</button>
        <button className="w-full mt-3 bg-white border-2 border-blue-200 text-blue-800 font-bold py-4 rounded-xl">Kuhusu LostLink</button>
        <button className="w-full mt-3 bg-red-50 text-red-600 font-bold py-4 rounded-xl">Futa Akaunti</button>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
