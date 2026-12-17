import React, { useState } from "react";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-3xl font-bold text-center text-blue-900 mt-8">SimuSalama</h1>
        <h2 className="text-center text-gray-600 mt-1">Ingia</h2>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3"
          />
          <button className="w-full mt-2 bg-blue-700 text-white font-bold py-4 rounded-xl">
            Ingia
          </button>
          <p className="text-center mt-3 text-sm text-blue-700 font-bold">Umesahau Password?</p>
        </div>

        <p className="text-center mt-4 text-gray-600">Huna akaunti? <span className="text-blue-700 font-bold">Jiunge</span></p>
      </div>
    </div>
  );
}
