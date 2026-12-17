import React, { useState } from "react";

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Simu Yangu</h1>
        <p className="text-center text-gray-500 mt-1">Tengeneza Akaunti Mpya</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jina Kamili" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Namba ya Simu 07XX..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />

          <button className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">Jisajili</button>

          <p className="text-center text-sm text-gray-600 mt-4">Una akaunti? <span className="text-blue-700 font-bold">Ingia</span></p>
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
