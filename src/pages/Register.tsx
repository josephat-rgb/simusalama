import React, { useState } from "react";
import {
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  reload,
} from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase";

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [verificationStep, setVerificationStep] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState("");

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

      setVerificationStep(true);
      try {
        await sendEmailVerification(userCred.user);
        setVerificationMessage("Ombi la uthibitisho limetumwa na Firebase. Fungua Gmail uangalie Inbox na Spam.");
      } catch (verificationError: any) {
        console.error("Verification email could not be sent", verificationError);
        setVerificationMessage("Akaunti imetengenezwa, lakini Firebase imeshindwa kutuma email ya uthibitisho. Unaweza kujaribu tena hapa chini.");
        setError("Kutuma kumeshindikana: " + (verificationError?.code || verificationError?.message || "Hitilafu isiyojulikana"));
      }
    } catch (e: any) {
      if (e.code === "auth/email-already-in-use") setError("Hii email imeshatumika, jaribu kuingia");
      else if (e.code === "auth/weak-password") setError("Password iwe angalau herufi 6");
      else if (e.code === "auth/invalid-email") setError("Email sio sahihi");
      else setError("Imeshindikana: " + (e.message || "Jaribu tena"));
    } finally {
      setLoading(false);
    }
  };

  const resendVerification = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setError("Tafadhali ingia tena ili tuweze kutuma link mpya ya uthibitisho.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await sendEmailVerification(currentUser);
      setVerificationMessage("Firebase imekubali ombi la kutuma link mpya. Angalia Gmail Inbox na Spam.");
    } catch (e: any) {
      console.error("Resending verification email failed", e);
      setError("Link haikutumwa: " + (e?.code || e?.message || "Hitilafu isiyojulikana"));
    } finally {
      setLoading(false);
    }
  };

  const checkVerification = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setError("Session imeisha. Ingia tena baada ya kuthibitisha email.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await reload(currentUser);
      if (auth.currentUser?.emailVerified) {
        window.location.href = "/dashboard";
      } else {
        setError("Bado hatujaona uthibitisho. Fungua email ya SimuSalama kwenye Gmail, bonyeza link, kisha ujaribu tena.");
      }
    } catch (e: any) {
      setError("Imeshindikana kuangalia uthibitisho: " + (e?.code || e?.message || "Jaribu tena"));
    } finally {
      setLoading(false);
    }
  };

  if (verificationStep) {
    return (
      <div className="min-h-screen bg-white p-4 flex items-center justify-center">
        <div className="max-w-md w-full bg-blue-50 rounded-2xl p-6 shadow text-center">
          <h1 className="text-2xl font-bold text-blue-900">Thibitisha Email Yako</h1>
          <p className="text-gray-700 mt-3">Tumetengeneza akaunti kwa:</p>
          <p className="font-bold text-blue-900 break-all mt-1">{email}</p>
          <p className="text-sm text-gray-600 mt-3">{verificationMessage}</p>
          <p className="text-sm text-gray-600 mt-3">Bonyeza kitufe hapa chini kufungua Gmail. Tafuta ujumbe wa SimuSalama, kisha bonyeza link ya kuthibitisha. Angalia pia Spam/Junk.</p>

          <a
            href="https://mail.google.com/mail/u/0/#inbox"
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full mt-5 bg-red-600 text-white font-bold py-4 rounded-xl"
          >
            Fungua Gmail
          </a>

          <button
            type="button"
            onClick={checkVerification}
            disabled={loading}
            className="w-full mt-3 bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50"
          >
            {loading ? "Inakagua..." : "Nimeverify, endelea"}
          </button>

          <button
            type="button"
            onClick={resendVerification}
            disabled={loading}
            className="w-full mt-3 border-2 border-blue-700 text-blue-800 font-bold py-3 rounded-xl disabled:opacity-50"
          >
            {loading ? "Inatuma..." : "Tuma link tena"}
          </button>

          {error && <p className="text-red-600 text-sm font-bold mt-4">{error}</p>}
          <p className="text-xs text-gray-500 mt-4">Kufungua Gmail hakumaanishi email imefika. SimuSalama itakubali kuendelea baada ya Firebase kuthibitisha email.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Simu Yangu</h1>
        <p className="text-center text-gray-500 mt-1">Tengeneza Akaunti Mpya</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jina Kamili" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Namba ya Simu 07XX..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />

          {error && <p className="text-red-600 text-sm text-center mb-3">{error}</p>}
          <button type="button" onClick={handleRegister} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50">
            {loading ? "Inasajili..." : "Jisajili"}
          </button>

          <p className="text-center text-sm text-gray-600 mt-4">Una akaunti? <button onClick={() => { window.location.href = "/login"; }} className="text-blue-700 font-bold">Ingia</button></p>
        </div>

        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
