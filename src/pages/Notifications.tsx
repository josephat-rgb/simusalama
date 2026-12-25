import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { collection, query, where, orderBy, getDocs, updateDoc, doc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";
import { localizeNotification } from "../lib/notificationLanguage";

export default function Notifications() {
  const { t, language } = useLanguage();
  const [notifs, setNotifs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) { window.location.href = "/login"; return; }
      const q = query(collection(db, "notifications"), where("userId", "==", user.uid), orderBy("createdAt", "desc"));
      const snap = await getDocs(q);
      const list: any[] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setNotifs(list);
      setLoading(false);
      // Zote zinazoletwa hapa ni zimesomwa
      for (const n of list) {
        if (!n.read) {
          await updateDoc(doc(db, "notifications", n.id), { read: true });
        }
      }
    });
    return () => unsub();
  }, []);

  const getTime = (n: any) => {
    if (!n.createdAt) return "";
    const d = n.createdAt.toDate ? n.createdAt.toDate() : new Date(n.createdAt);
    return d.toLocaleString(language === "English" ? "en-GB" : "sw-TZ", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dar_es_Salaam" });
  };

  const getColor = (type: string) => {
    if (type === "found") return "bg-green-100";
    if (type === "tracking") return "bg-blue-100";
    if (type === "payment") return "bg-yellow-100";
    return "bg-gray-100";
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">{t("Arifa")}</h1>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard")}</button>
        </div>
        <p className="text-sm text-gray-500 mt-1">{t("Taarifa Mpya Kuhusu Simu Zako")}</p>

        {loading && <SimuSalamaLoader />}
        {!loading && notifs.length === 0 && (
          <div className="text-center bg-blue-50 rounded-2xl p-6 mt-6">
            <p className="text-4xl">🔔</p>
            <p className="font-bold mt-2">{t("Hakuna arifa bado")}</p>
            <p className="text-sm text-gray-500 mt-1">{t("Ukiripoti simu na timu ya SimuSalama ikichukua hatua, arifa zitakuja hapa.")}</p>
          </div>
        )}

        <div className="mt-6 space-y-3">
          {notifs.map((raw) => { const n = localizeNotification(raw, language); return (
            <div key={n.id} className={`${getColor(n.type)} rounded-2xl p-4 shadow`}>
              <p className="font-bold text-blue-900">{n.title}</p>
              <p className="text-sm text-gray-700 mt-1">{n.message || n.desc}</p>
              <p className="text-xs text-gray-500 mt-1">{getTime(n)}</p>
              {n.type === "found" && n.emailDeliveryStatus === "sent" && (
                <p className="text-xs font-bold text-green-700 mt-1">{t("Email imetumwa kwa mwenye simu.")}</p>
              )}
              {n.type === "found" && n.emailDeliveryStatus === "failed" && (
                <p className="text-xs font-bold text-amber-700 mt-1">{t("Email haikuweza kutumwa; arifa ya ndani imehifadhiwa.")}</p>
              )}
              {n.type === "found" && n.emailDeliveryStatus === "pending" && (
                <p className="text-xs text-gray-600 mt-1">{t("Email inasubiri matokeo ya kutumwa.")}</p>
              )}
              {n.type === "found" && n.emailDeliveryStatus === "not_configured" && (
                <p className="text-xs text-gray-600 mt-1">{t("Hakuna email ya mmiliki iliyosajiliwa.")}</p>
              )}
              {n.phoneId && <button onClick={() => window.location.href = `/track/${n.phoneId}`} className="mt-2 bg-blue-700 text-white text-xs font-bold px-3 py-2 rounded-xl">{t("Fuatilia Simu")}</button>}
            </div>
          ); })}
        </div>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
