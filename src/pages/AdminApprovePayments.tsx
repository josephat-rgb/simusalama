import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { collection, onSnapshot, doc, updateDoc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

export default function AdminApprovePayments() {
  const { t } = useLanguage();
  const [phones, setPhones] = useState<any[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [irisMsg, setIrisMsg] = useState("Boss, kesi za pending ziko tayari kwa ku-approve. Nikianza tracking, zitaonekana LIVE kwenye Global Map.");

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!user || user.email !== ADMIN_EMAIL) {
        window.location.href = "/login";
        return;
      }
      setIsAdmin(true);
      const unsub = onSnapshot(collection(db, "lostPhones"), (snap) => {
        setPhones(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        setLoading(false);
      });
      return () => unsub();
    });
    return () => unsubAuth();
  }, []);

  const approve = async (id: string) => {
    await updateDoc(doc(db, "lostPhones", id), { status: "tracking" });
    setIrisMsg("Boss, ume-approve! Tracking imeanza sasa - simu inaonekana LIVE kwenye Global Map.");
  };

  const reject = async (id: string) => {
    await updateDoc(doc(db, "lostPhones", id), { status: "rejected" });
    setIrisMsg("Boss, umekataa ripoti hii. Nimeisimamisha na nimeimark kama ya uongo.");
  };

  if (loading) return <SimuSalamaLoader />;
  if (!isAdmin) return <div className="min-h-screen bg-black text-red-500 p-6 text-center font-bold">{t("Huna ruhusa ya kufikia ukurasa huu.")}</div>;

  const pending = phones.filter(p => p.status === "pending" || !p.status || p.status === "lost").length;
  const tracking = phones.filter(p => p.status === "tracking").length;

  return (
    <div className="min-h-screen bg-black text-white p-4">
      <div className="max-w-3xl mx-auto pb-32">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-xl font-bold tracking-wider">SIMUSALAMA <span className="text-red-500">COMMAND CENTER</span></h1>
            <p className="text-xs text-gray-400">{t("Access Level: OMEGA • Approve + Tracking • LIVE")}</p>
          </div>
          <button onClick={() => window.location.href = "/command-center"} className="bg-zinc-800 px-3 py-2 rounded-xl text-sm font-bold">{t("← Rudi")}</button>
        </div>

        <div className="grid grid-cols-3 gap-3 mt-5">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-center">
            <p className="text-3xl font-bold">{phones.length}</p>
            <p className="text-xs text-gray-400">Total Cases</p>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-center">
            <p className="text-3xl font-bold text-yellow-400">{pending}</p>
            <p className="text-xs text-gray-400">Pending</p>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-center">
            <p className="text-3xl font-bold text-green-400">{tracking}</p>
            <p className="text-xs text-gray-400">Tracking LIVE</p>
          </div>
        </div>

        <h2 className="font-bold mt-6">✅ Approve Malipo + Tracking</h2>
        <p className="text-sm text-gray-400 mt-1">{t("Ukishapprove, simu inaanza kufuatiliwa live kwenye Map.")}</p>

        <div className="space-y-3 mt-4">
          {phones.length === 0 && <p className="text-center text-gray-500 mt-10">{t("Hakuna ripoti bado.")}</p>}
          {phones.map(p => (
            <div key={p.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
              <p className="font-bold">{p.brand} {p.model || p.phoneModel} - {p.imei}</p>
              <p className="text-sm text-gray-400">{p.location || p.lastSeen} | {p.userEmail}</p>
              <p className="text-sm font-bold mt-1">Status: <span className={p.status === "tracking" ? "text-green-400" : p.status === "rejected" ? "text-red-500" : "text-yellow-400"}>{p.status || "pending"}</span></p>
              {(p.status === "pending" || p.status === "lost" || !p.status) && (
                <div className="flex gap-2 mt-3">
                  <button onClick={() => approve(p.id)} className="flex-1 bg-green-600 text-white font-bold py-3 rounded-xl">{t("Approve + Anza Tracking")}</button>
                  <button onClick={() => reject(p.id)} className="flex-1 bg-zinc-800 text-red-400 font-bold py-3 rounded-xl">{t("Kataa")}</button>
                </div>
              )}
              {p.status === "tracking" && <p className="text-xs text-green-400 mt-2">{t("● Tracking LIVE kwenye Global Map")}</p>}
            </div>
          ))}
        </div>

        <div className="fixed bottom-4 right-4 w-[320px] max-w-[90vw] bg-zinc-900 border-2 border-red-600 rounded-2xl shadow-2xl overflow-hidden">
          <div className="bg-red-600 p-3 font-bold text-sm">🔴 Iris AI</div>
          <div className="p-3 text-sm bg-zinc-950">{irisMsg}</div>
        </div>
      </div>
    </div>
  );
}
