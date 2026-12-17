import React, { useState } from "react";

export default function Register() {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-3xl font-bold text-center text-blue-900 mt-8">SimuSalama</h1>
        <h2 className="text-center text-gray-600 mt-1">Jiunge</h2>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3"
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Namba ya Simu"
            className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3"
          />

          <label className="flex items-center gap-2 text-sm text-gray-600">
            <input type="checkbox" /> Ninaridhia kufuatiliwa simu yangu ikipotea
          </label>

          <button onClick={() => setDone(true)} className="w-full mt-4 bg-blue-700 text-white font-bold py-4 rounded-xl">
            Jiunge
          </button>

          {done && <div className="mt-4 p-3 rounded-xl bg-green-100 text-green-800 text-center font-bold">✅ Karibu! Ingia sasa</div>}
        </div>

        <p className="text-center mt-4 text-blue-700 font-bold">Una akaunti? Ingia</p>
      </div>
    </div>
  );
}
