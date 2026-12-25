import { useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "../firebase";

export default function CheckIMEI() {
  const { t } = useLanguage();
  const [imei, setImei] = useState("");
  const [result, setResult] = useState("");
  const [isLost, setIsLost] = useState(false);
  const [loading, setLoading] = useState(false);
  const [foundPhone, setFoundPhone] = useState<any>(null);

  const check = async () => {
    const clean = imei.trim();
    if (clean.length < 10) {
      setResult("Weka IMEI sahihi - tarakimu 15");
      setIsLost(false);
      setFoundPhone(null);
      return;
    }
    setLoading(true);
    setResult("");
    try {
      const q = query(collection(db, "lostPhones"), where("imei", "==", clean));
      const snap = await getDocs(q);
      if (snap.empty) {
        setResult("✅ IMEI hii haijaripotiwa kupotea. Simu ni Salama - unaweza kuinunua.");
        setIsLost(false);
        setFoundPhone(null);
      } else {
        const p = snap.docs[0].data();
        setFoundPhone(p);
        if (p.status === "found") {
          setResult("✅ Simu hii iliripotiwa kupotea lakini IMEPATIKANA. Uliza muuzaji uthibitisho.");
          setIsLost(false);
        } else {
          setResult("⛔ USINUNUE! Simu hii IMERIPOTIWA KUPOTEA!");
          setIsLost(true);
        }
      }
    } catch {
      setResult("Kuna tatizo la mtandao. Jaribu tena.");
    } finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">{t("Angalia IMEI")}</h1>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard")}</button>
        </div>
        <p className="text-gray-500 mt-1">{t("Kabla Hujainunua Simu, Iangalie Kwanza")}</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={imei} onChange={(e) => setImei(e.target.value)} onKeyDown={(e) => e.key === "Enter" && check()} placeholder="Weka IMEI - Mf: 8675..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />

          <button onClick={check} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50">{loading ? "Inaangalia..." : "Angalia Sasa"}</button>

          {result && (
            <div className={`mt-4 p-4 rounded-xl text-center font-bold border-2 ${isLost ? "bg-red-100 text-red-800 border-red-500" : "bg-green-100 text-green-800 border-green-500"}`}>
              {result}
            </div>
          )}

          {foundPhone && (
            <div className="mt-3 bg-white rounded-xl p-4 text-sm space-y-1">
              <p><b>Simu:</b> {foundPhone.brand || ""} {foundPhone.model || ""}</p>
              <p><b>Mahali ilipopotea:</b> {foundPhone.location || "-"}</p>
              <p><b>Status:</b> {foundPhone.status}</p>
              <button onClick={() => window.location.href = "/found"} className="w-full mt-3 bg-green-600 text-white font-bold py-3 rounded-xl text-sm">{t("Nimeikuta Simu Hii - Ripoti")}</button>
            </div>
          )}

          <p className="text-center text-xs text-gray-500 mt-3">{t("Ili kupata IMEI, piga *#06# kwenye simu")}</p>
        </div>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
