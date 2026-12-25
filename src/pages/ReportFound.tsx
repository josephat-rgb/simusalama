import { useState, useEffect } from "react";
import { useLanguage } from "../context/LanguageContext";
import { collection, addDoc, query, where, getDocs, updateDoc, doc, serverTimestamp } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";
import { sendFoundEmail } from "../lib/email";

export default function ReportFound() {
  const { t } = useLanguage();
  const [imei, setImei] = useState("");
  const [place, setPlace] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      if (!u) { window.location.href = "/login"; return; }
      setUser(u);
    });
    // Kama umetoka kwenye Lost List, IMEI inajazwa yenyewe
    const params = new URLSearchParams(window.location.search);
    const qImei = params.get("imei");
    if (qImei) setImei(qImei);
    return () => unsub();
  }, []);

  const save = async () => {
    if (!imei.trim() || !place.trim() || !phone.trim()) {
      setError("Jaza sehemu zote kwanza");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const q = query(collection(db, "lostPhones"), where("imei", "==", imei.trim()));
      const snap = await getDocs(q);
      if (!snap.empty) {
        // Simu ilisharipotiwa kupotea - ibadilishe kuwa Imepatikana
        const phoneDoc = snap.docs[0];
        const ownerData = phoneDoc.data();
        await updateDoc(doc(db, "lostPhones", phoneDoc.id), {
          status: "found",
          foundAt: serverTimestamp(),
          foundLocation: place.trim(),
          finderPhone: phone.trim(),
          finderId: user.uid,
        });
        // Mmiliki apokee arifa ya ndani na status ya email iliyo sahihi.
        const notificationRef = await addDoc(collection(db, "notifications"), {
          userId: ownerData.userId,
          title: "Simu Yako Imepatikana!",
          message: `Simu yako imepatikana ${place.trim()}. Mpigie aliyeikuta: ${phone.trim()}`,
          type: "found",
          phoneId: phoneDoc.id,
          read: false,
          emailDeliveryStatus: ownerData.userEmail ? "pending" : "not_configured",
          createdAt: serverTimestamp(),
        });
        if (ownerData.userEmail) {
          try {
            const emailResult = await sendFoundEmail({
              to_name: ownerData.ownerName || ownerData.userEmail,
              userId: ownerData.userId,
              to_email: ownerData.userEmail,
              phone_model: ownerData.phoneModel || `${ownerData.brand || ""} ${ownerData.model || ""}`.trim() || "Simu yako",
              imei: imei.trim(),
              finder_name: user.displayName || "Mpataji",
              finder_contact: phone.trim(),
              location: place.trim(),
            });
            await updateDoc(notificationRef, {
              emailDeliveryStatus: emailResult.success ? "sent" : "failed",
              emailDeliveryCheckedAt: serverTimestamp(),
            });
          } catch (emailError) {
            console.log("Email imeshindwa lakini ripoti imeshahifadhiwa", emailError);
            await updateDoc(notificationRef, {
              emailDeliveryStatus: "failed",
              emailDeliveryCheckedAt: serverTimestamp(),
            }).catch(() => undefined);
          }
        }
      } else {
        // Simu haijaripotiwa kupotea - iingize kama iliyopatikana
        await addDoc(collection(db, "lostPhones"), {
          imei: imei.trim(),
          location: place.trim(),
          finderPhone: phone.trim(),
          finderId: user.uid,
          userId: user.uid,
          userEmail: user.email,
          status: "found",
          brand: "", model: "",
          createdAt: serverTimestamp(),
        });
      }
      setSent(true);
    } catch {
      setError("Imeshindikana kutuma. Jaribu tena.");
    } finally { setLoading(false); }
  };

  if (sent) return (
    <div className="min-h-screen bg-white p-6 flex flex-col items-center justify-center text-center">
      <h1 className="text-2xl font-bold text-green-600">{t("✅ Asante Sana!")}</h1>
      <p className="text-gray-500 mt-2">{t("Umeripoti umeikuta simu. Mwenyewe ametumiwa taarifa na atakupigia kupanga kukutana na zawadi.")}</p>
      <button onClick={() => window.location.href = "/dashboard"} className="mt-5 bg-blue-700 text-white font-bold px-6 py-3 rounded-xl">{t("Rudi Dashboard")}</button>
    </div>
  );

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">{t("Umeikuta Simu?")}</h1>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard")}</button>
        </div>
        <p className="text-gray-500 mt-1">{t("Msaidia Mwenyewe Aipate, Upate Zawadi")}</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={imei} onChange={(e) => setImei(e.target.value)} placeholder="IMEI ya Simu Uliyoikuta" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Umeikuta wapi? Mf: Mwanza, Buzuruga" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Namba Yako ya Simu 07XX..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />

          {error && <p className="text-red-600 text-sm text-center font-bold mb-3">{error}</p>}

          <button onClick={save} disabled={loading} className="w-full bg-green-600 text-white font-bold py-4 rounded-xl disabled:opacity-50">{loading ? "Inatuma..." : "Ripoti Umeiikuta"}</button>
          <p className="text-center text-xs text-gray-500 mt-3">{t("Mwenye simu atakupigia kupanga kukutana na zawadi")}</p>
        </div>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
