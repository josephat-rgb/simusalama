import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { onAuthStateChanged, reload } from "firebase/auth";
import { auth } from "../firebase";
import { apiUrl } from "../api";

async function callOtp(action: "send" | "verify", code?: string) {
  const user = auth.currentUser;
  if (!user) throw new Error("Session imeisha. Ingia tena.");
  const token = await user.getIdToken(true);
  const response = await fetch(apiUrl("/api/email-otp"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ action, ...(code ? { code } : {}) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(data.error || `Seva ya uthibitishaji haikujibu JSON sahihi (HTTP ${response.status}).`);
  return data;
}

export default function VerifyEmail() {
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(() =>
    sessionStorage.getItem("SIMUSALAMA_OTP_PENDING")
      ? "Akaunti imetengenezwa, lakini code haikutumwa kutokana na hitilafu ya mtandao. Bonyeza “Tuma code tena”."
      : "Ingiza code ya tarakimu 6 iliyotumwa kwenye email yako."
  );
  const [error, setError] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) window.location.replace("/login");
      else {
        setEmail(user.email || "");
        if (user.emailVerified) window.location.replace("/dashboard");
      }
    });
    return unsubscribe;
  }, []);

  const resend = async () => {
    setLoading(true); setError(""); setMessage("");
    try {
      const result = await callOtp("send");
      sessionStorage.removeItem("SIMUSALAMA_OTP_PENDING");
      setMessage(result.alreadyVerified ? "Email hii tayari imethibitishwa." : result.message);
    } catch (e: any) { setError(e.message || "Code haikutumwa."); }
    finally { setLoading(false); }
  };

  const verify = async () => {
    if (!/^\d{6}$/.test(code)) { setError("Weka code ya tarakimu 6."); return; }
    setLoading(true); setError("");
    try {
      await callOtp("verify", code);
      const user = auth.currentUser;
      if (user) await reload(user);
      if (auth.currentUser?.emailVerified) {
        setMessage("Email imethibitishwa. Tunaelekeza kwenye akaunti yako...");
        window.location.replace("/dashboard");
      } else {
        throw new Error("Firebase bado haijaonyesha uthibitisho. Jaribu tena.");
      }
    } catch (e: any) { setError(e.message || "Code haijathibitishwa."); }
    finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-white p-4 flex items-center justify-center">
      <div className="max-w-md w-full bg-blue-50 rounded-2xl p-6 shadow text-center">
        <h1 className="text-2xl font-bold text-blue-900">{t("Thibitisha Email Yako")}</h1>
        <p className="text-gray-700 mt-3">{t("Code imetumwa kwa:")}</p>
        <p className="font-bold text-blue-900 break-all mt-1">{email}</p>
        <p className="text-sm text-gray-600 mt-3">Fungua Gmail, angalia Inbox au Spam/Junk, kisha ingiza code hapa chini. Code inaisha baada ya dakika 5.</p>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="Ingiza code ya tarakimu 6"
          className="w-full mt-5 p-4 text-center text-2xl tracking-[0.4em] font-bold rounded-xl border-2 border-blue-200 bg-white"
        />
        {message && <p className="text-sm text-green-700 mt-3">{message}</p>}
        {error && <p className="text-sm text-red-600 font-bold mt-3">{error}</p>}
        <button onClick={verify} disabled={loading || code.length !== 6} className="w-full mt-4 bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50">
          {loading ? "Inathibitisha..." : "Thibitisha Email"}
        </button>
        <button onClick={resend} disabled={loading} className="w-full mt-3 border-2 border-blue-700 text-blue-800 font-bold py-3 rounded-xl disabled:opacity-50">
          Tuma code tena
        </button>
        <a href="https://mail.google.com/mail/u/0/#inbox" target="_blank" rel="noopener noreferrer" className="block mt-4 text-blue-700 font-bold underline">{t("Fungua Gmail")}</a>
      </div>
    </div>
  );
}
