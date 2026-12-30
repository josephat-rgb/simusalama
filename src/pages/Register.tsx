import React, { useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { createUserWithEmailAndPassword, updateProfile } from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase";
import { apiUrl } from "../api";

export default function Register() {
  const { t } = useLanguage();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleRegister = async () => {
    if (!name.trim() || !email.trim() || !phone.trim() || !password) {
      setError("Jaza sehemu zote kwanza"); return;
    }
    setLoading(true); setError("");
    let stage = "Firebase Authentication";
    try {
      const userCred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      stage = "Firebase profile";
      await updateProfile(userCred.user, { displayName: name.trim() });
      stage = "Firestore user profile";
      await setDoc(doc(db, "users", userCred.user.uid), {
        name: name.trim(), email: email.trim(), phone: phone.trim(),
        createdAt: serverTimestamp(), role: "user", blocked: false,
        plan: "free", paymentStatus: "pending", securityAlertsOn: true,
        emailVerified: false,
      });
      stage = "Firebase session";
      const token = await userCred.user.getIdToken(true);
      // Account creation and email delivery are separate operations. A temporary
      // network failure while sending the OTP must not make a created account look
      // like registration failed or leave the user on the registration form.
      try {
        const response = await fetch(apiUrl("/api/email-otp"), {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
          body: JSON.stringify({ action: "send" }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.success) {
          sessionStorage.setItem("SIMUSALAMA_OTP_PENDING", "true");
          console.warn("Account created; initial email verification code was not sent.", {
            status: response.status,
            reason: result.error || "OTP service unavailable",
          });
        } else {
          sessionStorage.removeItem("SIMUSALAMA_OTP_PENDING");
        }
      } catch (otpError) {
        // Do not log tokens, email addresses, or other account details.
        sessionStorage.setItem("SIMUSALAMA_OTP_PENDING", "true");
        console.warn("Account created; OTP request could not reach the API.", otpError);
      }
      // VerifyEmail includes a resend action, so the user can retry delivery.
      window.location.replace("/verify-email");
    } catch (e: any) {
      if (e.code === "auth/email-already-in-use") setError("Hii email imeshatumika, jaribu kuingia");
      else if (e.code === "auth/weak-password") setError("Password iwe angalau herufi 6");
      else if (e.code === "auth/invalid-email") setError("Email sio sahihi");
      else setError("Imeshindikana (" + stage + "): " + (e.code || e.message || "Jaribu tena"));
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">{t("Simu Yangu")}</h1>
        <p className="text-center text-gray-500 mt-1">{t("Tengeneza Akaunti Mpya")}</p>
        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jina Kamili" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Namba ya Simu 07XX..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          {error && <p className="text-red-600 text-sm text-center mb-3">{error}</p>}
          <button type="button" onClick={handleRegister} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50">
            {loading ? "Inasajili..." : "Jisajili"}
          </button>
          <p className="text-center text-sm text-gray-600 mt-4">Una akaunti? <button onClick={() => { window.location.href = "/login"; }} className="text-blue-700 font-bold">{t("Ingia")}</button></p>
        </div>
        <button className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
