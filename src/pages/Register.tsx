import React, { useState } from "react";
import { createUserWithEmailAndPassword, updateProfile, sendEmailVerification } from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase";

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleRegister = async () => {
    if (!name.trim() || !email.trim() || !phone.trim() || !password) {
      setError("Jaza sehemu zote kwanza");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const userCred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(userCred.user, { displayName: name.trim() });
      let verificationSent = false;
      try {
        await sendEmailVerification(userCred.user);
        verificationSent = true;
        window.alert("Tumekutumia link ya kuthibitisha email yako. Angalia Inbox au Spam kisha bonyeza link.");
      } catch (verificationError: any) {
        console.error("Verification email could not be sent", verificationError);
        setError("Akaunti imetengenezwa lakini verification email haikutumwa. Hitilafu: " + (verificationError?.code || verificationError?.message || "unknown") + ". Tafadhali wasiliana na Admin.");
      }
      await setDoc(doc(db, "users", userCred.user.uid), {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        createdAt: serverTimestamp(),
        role: "user",
        blocked: false,
        plan: "free",
        paymentStatus: "pending",
        securityAlertsOn: true,
      });
      if (verificationSent) window.location.href = "/dashboard";
    } catch (e: any) {
      if (e.code === "auth/email-already-in-use") setError("Hii email imeshatumika, jaribu kuingia");
      else if (e.code === "auth/weak-password") setError("Password iwe angalau herufi 6");
      else if (e.code === "auth/invalid-email") setError("Email sio sahihi");
      else setError("Imeshindikana: " + e.message);
    } finally {
      setLoading(false);
    }
  };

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

          {error && <p className="text-red-600 text-sm text-center mb-3">{error}</p>}
          {error.startsWith("Akaunti imetengenezwa") && (
            <button
              type="button"
              disabled={loading}
              onClick={async () => {
                if (!auth.currentUser) return;
                setLoading(true);
                try {
                  await sendEmailVerification(auth.currentUser);
                  setError("Verification email imetumwa sasa. Angalia Inbox au Spam.");
                } catch (e: any) {
                  setError("Bado haijatumwa: " + (e?.code || e?.message || "unknown"));
                } finally {
                  setLoading(false);
                }
              }}
              className="w-full mb-3 bg-amber-600 text-white font-bold py-3 rounded-xl"
            >
              {loading ? "Inatuma..." : "Tuma tena verification email"}
            </button>
          )}

          <button type="button" onClick={handleRegister} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl">
            {loading ? "Inasajili..." : "Jisajili"}
          </button>

          <p className="text-center text-sm text-gray-600 mt-4">Una akaunti? <button onClick={() => window.location.href = "/login"} className="text-blue-700 font-bold">Ingia</button></p>
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
