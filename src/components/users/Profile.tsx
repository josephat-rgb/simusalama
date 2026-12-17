import React from "react";

export default function Profile() {
  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Wasifu Wangu</h1>

        <div className="flex flex-col items-center mt-6">
          <div className="w-24 h-24 bg-blue-700 rounded-full flex items-center justify-center text-white text-3xl font-bold">J</div>
          <p className="font-bold text-lg mt-3">Joesi Pog</p>
          <p className="text-gray-500 text-sm">joesi@gmail.com</p>
          <p className="text-gray-500 text-sm">Mwanza, Tanzania</p>
        </div>

        <div className="bg-blue-50 rounded-2xl p-4 mt-6 space-y-3 shadow">
          <div className="flex justify-between bg-white p-3 rounded-xl">
            <span>Simu Zangu</span><span className="font-bold">2</span>
          </div>
          <div className="flex justify-between bg-white p-3 rounded-xl">
            <span>Zilizopotea</span><span className="font-bold text-red-600">1</span>
          </div>
          <div className="flex justify-between bg-white p-3 rounded-xl">
            <span>Nimezisaidia</span><span className="font-bold text-green-600">0</span>
          </div>
        </div>

        <button className="w-full mt-4 bg-blue-700 text-white font-bold py-4 rounded-xl">Badilisha Wasifu</button>
        <button className="w-full mt-3 bg-red-50 text-red-600 font-bold py-4 rounded-xl">Toka (Logout)</button>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
