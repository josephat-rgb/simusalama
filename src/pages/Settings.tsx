import { useEffect, useState } from "react";
import { onAuthStateChanged, sendPasswordResetEmail, deleteUser, signOut } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "../firebase";
import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater } from "@capgo/capacitor-updater";
import SimuSalamaLoader from "../components/SimuSalamaLoader";
import { useLanguage } from "../context/LanguageContext";

export default function Settings() {
  const [notifOn, setNotifOn] = useState(true);
  const [locOn, setLocOn] = useState(true);
  const { language, setLanguage, t } = useLanguage();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [appVersion, setAppVersion] = useState("Inasoma...");
  const [latestVersion, setLatestVersion] = useState("Inasoma...");
  const [updateStatus, setUpdateStatus] = useState("Inasoma hali ya masasisho...");

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user) { window.location.href = "/login"; return; }
      setEmail(user.email || "");
      // Show the settings controls immediately; load saved values in the background.
      setLoading(false);
      void getDoc(doc(db, "users", user.uid)).then((snap) => {
        if (!active || !snap.exists()) return;
        const d = snap.data();
        if (d.notifOn !== undefined) setNotifOn(d.notifOn);
        if (d.locOn !== undefined) setLocOn(d.locOn);
      }).catch((error) => console.error("Could not load saved settings", error));
    });
    return () => { active = false; unsub(); };
  }, []);

  useEffect(() => {
    let active = true;

    const readUpdateStatus = async () => {
      if (!Capacitor.isNativePlatform()) {
        if (active) {
          setAppVersion("Toleo la APK pekee");
          setLatestVersion("Haipatikani kwenye kivinjari");
          setUpdateStatus("Fungua APK ya SimuSalama kuona hali ya OTA.");
        }
        return;
      }

      try {
        const [current, builtin, next, response] = await Promise.all([
          CapacitorUpdater.current(),
          CapacitorUpdater.getBuiltinVersion(),
          CapacitorUpdater.getNextBundle(),
          fetch("https://raw.githubusercontent.com/josephat-rgb/simusalama/main/public/ota/manifest.json?v=" + Date.now(), {
            cache: "no-store",
            headers: { Accept: "application/json" }
          })
        ]);

        if (!response.ok) throw new Error("Manifest haipatikani");
        const manifest = await response.json();
        const installed = current.bundle.version === "builtin"
          ? builtin.version
          : current.bundle.version;
        const nativeReady = typeof builtin.version === "string" &&
          typeof manifest.nativeVersion === "string" &&
          builtin.version.localeCompare(manifest.nativeVersion, undefined, { numeric: true }) >= 0;

        if (!active) return;
        setAppVersion(installed || builtin.version || "Haijulikani");
        setLatestVersion(manifest.version || "Haijulikani");

        if (next?.version === manifest.version) {
          setUpdateStatus("Update imepakuliwa; fungua upya app ili itumike.");
        } else if (installed === manifest.version) {
          setUpdateStatus("Uko kwenye toleo jipya kabisa.");
        } else if (!nativeReady) {
          setUpdateStatus("APK mpya inahitajika kabla ya OTA hii.");
        } else {
          setUpdateStatus("Update mpya inapatikana; mfumo wa OTA utaipakua kiotomatiki.");
        }
      } catch {
        if (active) setUpdateStatus("Imeshindwa kusoma hali ya OTA. Hakikisha intaneti ipo.");
      }
    };

    void readUpdateStatus();
    return () => { active = false; };
  }, []);

  const save = async (key: string, val: any) => {
    if (!auth.currentUser) return;
    await setDoc(doc(db, "users", auth.currentUser.uid), { [key]: val }, { merge: true });
  };

  const toggleNotif = async () => {
    const v = !notifOn;
    setNotifOn(v);
    await save("notifOn", v);
  };

  const toggleLoc = async () => {
    const v = !locOn;
    setLocOn(v);
    await save("locOn", v);
  };

  const changeLang = async () => {
    try {
      await setLanguage(language === "Kiswahili" ? "English" : "Kiswahili");
    } catch (error) {
      console.error("Could not save language preference", error);
      alert("Imeshindwa kuhifadhi lugha. Jaribu tena.");
    }
  };

  const changePassword = async () => {
    if (!email) return;
    await sendPasswordResetEmail(auth, email);
    alert("Tumekutumia link ya kubadilisha password kwenye " + email);
  };

  const deleteAccount = async () => {
    const ok = window.confirm("Una uhakika unataka kufuta akaunti yako kabisa? Simu zako zote zitafutika. Hii haiwezi kutenduliwa.");
    if (!ok) return;
    const ok2 = window.confirm("Thibitisha tena: Futa akaunti yangu kabisa?");
    if (!ok2) return;
    try {
      if (!auth.currentUser) return;
      await deleteUser(auth.currentUser);
      window.location.href = "/login";
    } catch {
      alert("Tafadhali toka na uingie tena kwanza, kisha jaribu kufuta akaunti.");
      await signOut(auth);
      window.location.href = "/login";
    }
  };

  if (loading) return <SimuSalamaLoader />;

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">{t("Mipangilio") }</h1>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard") }</button>
        </div>

        <div className="bg-blue-50 rounded-2xl p-4 mt-6 space-y-3 shadow">
          <button onClick={toggleNotif} className="w-full flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold text-left">{t("Arifa (Notifications)") }</span>
            <span className={`${notifOn ? "bg-green-500" : "bg-gray-400"} text-white text-xs px-3 py-1 rounded-full font-bold`}>{notifOn ? "ON" : "OFF"}</span>
          </button>
          <button onClick={toggleLoc} className="w-full flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold text-left">{t("Mahali (Location)") }</span>
            <span className={`${locOn ? "bg-green-500" : "bg-gray-400"} text-white text-xs px-3 py-1 rounded-full font-bold`}>{locOn ? "ON" : "OFF"}</span>
          </button>
          <button onClick={changeLang} className="w-full flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold">{t("Lugha") }</span>
            <span className="font-bold text-blue-700">{language} • {t("Bonyeza kubadilisha")}</span>
          </button>
          <button onClick={changePassword} className="w-full flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold">{t("Badilisha Password") }</span>
            <span className="text-blue-700 font-bold">{">"}</span>
          </button>
        </div>

        <div className="bg-blue-50 rounded-2xl p-4 mt-4 shadow" aria-live="polite">
          <h2 className="font-bold text-blue-900">{t("Toleo na Masasisho") }</h2>
          <div className="mt-3 flex justify-between gap-3 text-sm">
            <span className="text-gray-600">{t("Toleo lililowekwa") }</span>
            <strong className="text-blue-900">{t(appVersion)}</strong>
          </div>
          <div className="mt-2 flex justify-between gap-3 text-sm">
            <span className="text-gray-600">{t("Toleo jipya") }</span>
            <strong className="text-blue-900">{t(latestVersion)}</strong>
          </div>
          <p className="mt-3 rounded-xl bg-white p-3 text-sm text-gray-700">{t(updateStatus)}</p>
          <p className="mt-2 text-xs text-gray-500">{t("Masasisho yaliyopakuliwa hutumika baada ya kufungua upya programu.") }</p>
        </div>

        <button onClick={() => window.location.href = "/iris"} className="w-full mt-4 bg-white border-2 border-blue-200 text-blue-800 font-bold py-4 rounded-xl">{t("Msaada / Help") }</button>
        <button onClick={() => alert("LostLink - SimuSalama\nToleo 1.0\nUkiripoti simu imepotea, timu ya SimuSalama inasaidia kuifuatilia. Bei ya tracking ni 5000 TZS.")} className="w-full mt-3 bg-white border-2 border-blue-200 text-blue-800 font-bold py-4 rounded-xl">About SimuSalama</button>
        <button onClick={deleteAccount} className="w-full mt-3 bg-red-50 text-red-600 font-bold py-4 rounded-xl">{t("Futa Akaunti") }</button>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
