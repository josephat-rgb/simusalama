import React from "react";

export default function MapView() {
  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Ramani ya Simu</h1>
        <p className="text-center text-gray-500 mt-1">Simu Zilizopotea na Zilizopatikana</p>

        <div className="bg-blue-100 rounded-2xl h-[400px] mt-6 shadow flex flex-col items-center justify-center p-6 relative">
          <p className="text-4xl">🗺️</p>
          <p className="font-bold text-blue-900 mt-2 text-center">Ramani Itaonekana Hapa</p>
          <p className="text-sm text-gray-600 text-center mt-1">Baadaye hapa kutakuwa na Google Map ya kweli</p>
          
          <div className="absolute top-10 left-10 bg-red-500 text-white text-xs px-3 py-1 rounded-full font-bold">📍 Simu Imepotea</div>
          <div className="absolute bottom-20 right-10 bg-green-500 text-white text-xs px-3 py-1 rounded-full font-bold">📍 Simu Imepatikana</div>
        </div>

        <div className="flex gap-3 mt-4">
          <button className="flex-1 bg-red-100 text-red-800 font-bold py-3 rounded-xl text-sm">Simu Zilizopotea</button>
          <button className="flex-1 bg-green-100 text-green-800 font-bold py-3 rounded-xl text-sm">Zilizopatikana</button>
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
