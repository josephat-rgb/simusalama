import { useState, useEffect } from "react";
import { useLanguage } from "../context/LanguageContext";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../firebase";
import { notifyAdmin } from "../lib/notifications";
import { sendLostAlertEmail } from "../lib/email";

export default function ReportLostPhone() {
  const { t } = useLanguage();
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [imei, setImei] = useState("");
  const [lastSeen, setLastSeen] = useState("");
  const [reward, setReward] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [user, setUser] = useState<any>(null);
  const [phoneId, setPhoneId] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        window.location.href = "/login";
        return;
      }
      setUser(currentUser);
      const params = new URLSearchParams(window.location.search);
      const id = params.get("id");
      const source = params.get("source");
      if (!id) return;
      try {
        const snapshot = await getDoc(doc(db, source === "phones" ? "phones" : "lostPhones", id));
        if (!snapshot.exists()) return;
        const record = snapshot.data();
        if (record.userId !== currentUser.uid && record.ownerId !== currentUser.uid) {
          setError("Huna ruhusa ya kuripoti simu hii.");
          return;
        }
        setPhoneId(source === "phones" ? id : record.phoneId || null);
        setBrand(record.brand || "");
        setModel(record.model || record.phoneModel || "");
        setImei(record.imei || "");
        setLastSeen(record.location || record.lastLocation || "");
        setReward(record.reward || "");
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Imeshindikana kupakia taarifa za simu.");
      }
    });
    return () => unsubscribe();
  }, []);

  const report = async () => {
    if (!brand.trim() || !model.trim() || !imei.trim() || !lastSeen.trim()) {
      setError("Jaza brand, modeli, IMEI na mahali ilipoonekana mara ya mwisho.");
      return;
    }
    if (!user) {
      setError("Ingia kwanza.");
      return;
    }
    setLoading(true);
    setError("");

    const save = async (latitude: number | null, longitude: number | null, accuracy: number | null) => {
      try {
        const userId = user.uid;
        const phoneModel = `${brand.trim()} ${model.trim()}`;
        const existingByImei = await getDocs(query(
          collection(db, "lostPhones"),
          where("imei", "==", imei.trim()),
        ));
        const existing = existingByImei.docs.find((item) => {
          const record = item.data();
          return record.userId === userId || record.ownerId === userId;
        });
        const reportData = {
          brand: brand.trim(),
          model: model.trim(),
          phoneModel,
          imei: imei.trim(),
          lastSeen: lastSeen.trim(),
          location: lastSeen.trim(),
          lastLocation: lastSeen.trim(),
          reward: reward.trim(),
          latitude,
          longitude,
          accuracy,
          userId,
          ownerId: userId,
          userEmail: user.email || "",
          phoneId,
          trackingStatus: "pending",
          status: "pending",
          updatedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        };
        let reportId: string;
        if (existing) {
          reportId = existing.id;
          await updateDoc(doc(db, "lostPhones", reportId), { ...reportData, createdAt: existing.data().createdAt || serverTimestamp() });
        } else {
          const createdReport = await addDoc(collection(db, "lostPhones"), reportData);
          reportId = createdReport.id;
        }
        if (phoneId) {
          await updateDoc(doc(db, "phones", phoneId), {
            status: "lost",
            trackingStatus: "pending",
            lastLocation: lastSeen.trim(),
            updatedAt: serverTimestamp(),
          });
        }
        await addDoc(collection(db, "locationHistory"), {
          imei: imei.trim(),
          phoneId: phoneId || reportId,
          ownerId: userId,
          userId,
          latitude,
          longitude,
          locationText: lastSeen.trim(),
          battery: null,
          accuracy,
          createdAt: serverTimestamp(),
          source: "user-report",
          status: "sent",
        });
        await notifyAdmin("Simu mpya imeripotiwa kupotea", `${phoneModel} imewekwa kwenye foleni ya idhini ya tracking.`, {
          phoneId: reportId,
          ownerId: userId,
          userId,
        });
        // EMAIL AUTOMATIC - IMEONGEZWA - haitazuia kwenda dashboard hata ikishindwa
        try {
          await sendLostAlertEmail({
            to_name: user.displayName || user.email || "Mteja",
            userId: user.uid,
            to_email: user.email || "",
            phone_model: phoneModel,
            imei: imei.trim(),
            finder_name: user.displayName || "SimuSalama",
            finder_contact: user.email || "",
            location: lastSeen.trim(),
          });
        } catch (emailError) {
          console.log("Email imeshindwa lakini ripoti imeshahifadhiwa", emailError);
        }
        window.location.href = "/dashboard";
      } catch (saveError) {
        console.error("Lost phone report failed", saveError);
        setError(saveError instanceof Error ? saveError.message : "Imeshindikana kutuma. Jaribu tena.");
        setLoading(false);
      }
    };

    await save(null, null, null);
  };

  return (
    <div className="max-w-md mx-auto bg-white p-4 min-h-screen pb-24">
      <div className="flex justify-between items-center mt-4">
        <h1 className="text-xl font-bold text-red-600">{t("Ripoti Simu Iliopotea")}</h1>
        <button onClick={() => { window.location.href = "/dashboard"; }} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard")}</button>
      </div>
      <p className="text-sm text-gray-600 mt-2">{t("GPS hutumwa tu na app iliyo kwenye simu husika ikiwa online na ruhusa ya location ipo; hakuna tracking ya carrier.")}</p>
      <input value={brand} onChange={(event) => setBrand(event.target.value)} placeholder="Brand - Mfano Samsung" className="w-full p-4 rounded-xl border-2 mt-4 mb-3" />
      <input value={model} onChange={(event) => setModel(event.target.value)} placeholder="Model - Mfano A32" className="w-full p-4 rounded-xl border-2 mb-3" />
      <input value={imei} onChange={(event) => setImei(event.target.value)} placeholder="IMEI ya simu" className="w-full p-4 rounded-xl border-2 mb-3" />
      <input value={lastSeen} onChange={(event) => setLastSeen(event.target.value)} placeholder="Mahali ilipoonekana mwisho" className="w-full p-4 rounded-xl border-2 mb-3" />
      <input value={reward} onChange={(event) => setReward(event.target.value)} placeholder="Zawadi (hiari)" className="w-full p-4 rounded-xl border-2 mb-3" />
      {error && <p className="text-red-600 text-sm text-center font-bold mb-3">{error}</p>}
      <button onClick={report} disabled={loading} className="w-full bg-red-600 text-white font-bold py-4 rounded-xl disabled:opacity-50">
        {loading ? "Inatuma..." : "Tuma Ripoti"}
      </button>
    </div>
  );
}
