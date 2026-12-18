import React, { useState } from "react";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc, getDoc } from "firebase/firestore";
import { auth, db } from "../../firebase";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

export default function Login() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [isNew, setIsNew] = useState(false);

  const handleLogin = async () => {
    if (!email || !password) {
      setError("Jaza Email na Password kwanza");
      return;
    }
    if (isNew && !name) {
      setError("Weka Jina lako kwanza");
      return;
    }
    setLoading(true);
    setError("");
    try {
      if (isNew) {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await setDoc(doc(db, "users", cred.user.uid), {
          name, email, phone,
          blocked: false,
          createdAt: new Date().toISOString()
        });
        if (email === ADMIN_EMAIL) window.location.href = "/admin";
        else window.location.href = "/dashboard";
      } else {
        const userCred = await signInWithEmailAndPassword(auth, email, password);
        // Angalia kama amefungiwa
        const snap = await getDoc(doc(db, "users", userCred.user.uid));
        if (snap.exists() && snap.data().blocked) {
          await auth.signOut();
          setError("Account yako imefungwa. Wasiliana na Admin.");
          setLoading(false);
          return;
        }
        // Kama ni Admin, mpeleke Admin Dashboard
        if (userCred.user.email === ADMIN_EMAIL) {
          window.location.href = "/admin";
        } else {
          window.location.href = "/dashboard";
        }
      }
    } catch (err: any) {
      if (err.code === "auth/email-already-in-use") setError("Hii Email imeshajisajili. Bonyeza Ingia badala yake.");
      else if (err.code === "auth/weak-password") setError("Password ni fupi. Weka angalau herufi 6.");
      else setError("Email au Password si sahihi");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Simu Yangu</h1>
        <p className="text-center text-gray-500 mt-1">{isNew ? "Jisajili - Tengeneza Akaunti Yako" : "Ingia Kwenye Akaunti Yako"}</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          {isNew && (
            <>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jina lako kamili" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Namba ya simu - 0755..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
            </>
          )}
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />

          {error && <p className="text-red-600 text-center text-sm font-bold mb-3">{error}</p>}

          <button onClick={handleLogin} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">
            {loading ? "Inaingia..." : isNew ? "Jisajili" : "Ingia"}
          </button>
          <p className="text-center text-sm text-gray-600 mt-4">
            {isNew ? "Una akaunti? " : "Huna akaunti? "}
            <span onClick={() => { setIsNew(!isNew); setError(""); }} className="text-blue-700 font-bold cursor-pointer">{isNew ? "Ingia" : "Jisajili"}</span>
          </p>
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
