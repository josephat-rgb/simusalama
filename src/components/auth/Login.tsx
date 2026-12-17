import React, { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../../firebase";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!email || !password) {
      setError("Jaza Email na Password kwanza");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const userCred = await signInWithEmailAndPassword(auth, email, password);
      // Kama ni Admin, mpeleke Admin Dashboard
      if (userCred.user.email === ADMIN_EMAIL) {
        window.location.href = "/admin";
      } else {
        window.location.href = "/dashboard";
      }
    } catch (err: any) {
      setError("Email au Password si sahihi");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Simu Yangu</h1>
        <p className="text-center text-gray-500 mt-1">Ingia Kwenye Akaunti Yako</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />

          {error && <p className="text-red-600 text-center text-sm font-bold mb-3">{error}</p>}

          <button onClick={handleLogin} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">
            {loading ? "Inaingia..." : "Ingia"}
          </button>
          <p className="text-center text-sm text-gray-600 mt-4">Huna akaunti? <span className="text-blue-700 font-bold">Jisajili</span></p>
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
