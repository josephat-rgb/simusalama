import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

export default function AdminApiSettings() {
  const { t } = useLanguage();
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  // EmailJS - IMEONGEZWA
  const [serviceId, setServiceId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [publicKey, setPublicKey] = useState("");
  const [hasEmail, setHasEmail] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user || user.email !== ADMIN_EMAIL) {
        window.location.href = "/login";
        return;
      }
      setIsAdmin(true);
      // Soma EmailJS iliyohifadhiwa
      setHasEmail(Boolean(localStorage.getItem("EMAILJS_SERVICE_ID")));
      setServiceId(localStorage.getItem("EMAILJS_SERVICE_ID") || "");
      setTemplateId(localStorage.getItem("EMAILJS_TEMPLATE_ID") || "");
      setPublicKey(localStorage.getItem("EMAILJS_PUBLIC_KEY") || "");
      setLoading(false);
    });
    return () => unsub();
  }, []);

  // Hifadhi EmailJS - USALAMA
  const saveEmail = () => {
    if (!serviceId.trim() || !templateId.trim() || !publicKey.trim()) {
      return alert("Weka Service ID, Template ID na Public Key zote tatu");
    }
    localStorage.setItem("EMAILJS_SERVICE_ID", serviceId.trim());
    localStorage.setItem("EMAILJS_TEMPLATE_ID", templateId.trim());
    localStorage.setItem("EMAILJS_PUBLIC_KEY", publicKey.trim());
    setHasEmail(true);
    alert("EmailJS imehifadhiwa salama - sasa email zitatumwa automatically.");
  };

  const removeEmail = () => {
    localStorage.removeItem("EMAILJS_SERVICE_ID");
    localStorage.removeItem("EMAILJS_TEMPLATE_ID");
    localStorage.removeItem("EMAILJS_PUBLIC_KEY");
    setHasEmail(false);
    setServiceId("");
    setTemplateId("");
    setPublicKey("");
  };

  if (loading) return <SimuSalamaLoader />;
  if (!isAdmin) return <div className="min-h-screen bg-black text-red-500 p-6 text-center font-bold">{t("Huna ruhusa ya kufikia ukurasa huu.")}</div>;

  return (
    <div className="min-h-screen bg-black text-white p-4">
      <div className="max-w-md mx-auto">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-xl font-bold tracking-wider">SIMUSALAMA <span className="text-red-500">COMMAND CENTER</span></h1>
            <p className="text-xs text-gray-400">Access Level: OMEGA • Settings • LIVE</p>
          </div>
          <button onClick={() => window.location.href = "/command-center"} className="bg-zinc-800 px-3 py-2 rounded-xl text-sm font-bold">{t("← Rudi")}</button>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 mt-6">
          <h2 className="font-bold">🔐 Gemini AI • Server-side</h2>
          <p className="text-sm text-gray-300 mt-2">{t("Gemini API Key inasomwa na backend kutoka Vercel Environment Variables. Haihitaji kuwekwa kwenye simu, localStorage, au frontend.")}</p>
        </div>

        {/* EMAILJS - MPYA, KWA USALAMA WA EMAIL */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 mt-4">
          <h2 className="font-bold">{t("📧 EmailJS - Kutuma Email Automatically")}</h2>
          <p className="text-sm text-gray-400 mt-2">{t("Hizi zinakaa kwenye localStorage ya kifaa hiki tu, si GitHub. Usiziweke kwenye code.")}</p>
          <div className="flex items-center gap-2 mt-4 bg-zinc-950 p-3 rounded-xl text-sm">
            <span className={`w-3 h-3 rounded-full ${hasEmail ? "bg-green-400" : "bg-red-500"}`}></span>
            <span>{hasEmail ? "EmailJS ipo - Email zitatumwa automatically" : "Hakuna EmailJS bado"}</span>
          </div>
          <input value={serviceId} onChange={(e) => setServiceId(e.target.value)} placeholder="Service ID - service_b9hqnt4" className="w-full p-4 rounded-xl bg-zinc-950 border-2 border-zinc-800 outline-none mt-4 mb-3 text-white placeholder:text-gray-500" />
          <input value={templateId} onChange={(e) => setTemplateId(e.target.value)} placeholder="Template ID - ejs-test-mail-service" className="w-full p-4 rounded-xl bg-zinc-950 border-2 border-zinc-800 outline-none mb-3 text-white placeholder:text-gray-500" />
          <input value={publicKey} onChange={(e) => setPublicKey(e.target.value)} type="password" placeholder="Public Key" className="w-full p-4 rounded-xl bg-zinc-950 border-2 border-zinc-800 outline-none mb-3 text-white placeholder:text-gray-500" />
          <button onClick={saveEmail} className="w-full bg-green-600 text-white font-bold py-4 rounded-xl">Hifadhi EmailJS</button>
          {hasEmail && <button onClick={removeEmail} className="w-full mt-3 bg-zinc-800 text-red-400 font-bold py-3 rounded-xl">Ondoa EmailJS</button>}
        </div>
      </div>
    </div>
  );
}
