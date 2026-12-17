import React from "react";

export default function Notifications() {
  const notifs = [
    { title: "Simu Yako Imeonekana!", desc: "Samsung A15 imeonekana Buzuruga, Mwanza", time: "Dakika 5 zilizopita", color: "bg-green-100" },
    { title: "Mtu Amekuta Simu", desc: "Mtu amedai ameiona iPhone 11 yako", time: "Saa 1 iliyopita", color: "bg-blue-100" },
    { title: "Karibu LostLink", desc: "Asante kwa kujiunga. Sajili simu yako sasa.", time: "Jana", color: "bg-gray-100" },
  ];

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Arifa</h1>
        <p className="text-center text-gray-500 mt-1">Taarifa Mpya Kuhusu Simu Zako</p>

        <div className="mt-6 space-y-3">
          {notifs.map((n) => (
            <div key={n.title} className={`${n.color} rounded-2xl p-4 shadow`}>
              <p className="font-bold text-blue-900">{n.title}</p>
              <p className="text-sm text-gray-700 mt-1">{n.desc}</p>
              <p className="text-xs text-gray-500 mt-1">{n.time}</p>
            </div>
          ))}
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
