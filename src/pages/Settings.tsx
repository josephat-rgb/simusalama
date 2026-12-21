import { useEffect, useState } from "react";
import { onAuthStateChanged, sendPasswordResetEmail, deleteUser, signOut } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";

export default function Settings() {
  const [notifOn, setNotifOn] = useState(true);
  const [locOn, setLocOn] = useState(true);
  const [lang, setLang] = useState("Kiswahili");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) { window.location.href = "/login"; return; }
      setEmail(user.email || "");
      const snap = await getDoc(doc(db, "users", user.uid));
      if (snap.exists()) {
        const d = snap.data();
        if (d.notifOn !== undefined) setNotifOn(d.notifOn);
        if (d.locOn !== undefined) setLocOn(d.locOn);
        if (d.lang) setLang(d.lang);
      }
      setLoading(false);
    });
    return () => unsub();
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
    const v = lang === "Kiswahili" ? "English" : "Kiswahili";
    setLang(v);
    await save("lang", v);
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
          <h1 className="text-2xl font-bold text-blue-900">Mipangilio</h1>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">← Dashboard</button>
        </div>

        <div className="bg-blue-50 rounded-2xl p-4 mt-6 space-y-3 shadow">
          <button onClick={toggleNotif} className="w-full flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold text-left">Arifa (Notifications)</span>
            <span className={`${notifOn ? "bg-green-500" : "bg-gray-400"} text-white text-xs px-3 py-1 rounded-full font-bold`}>{notifOn ? "ON" : "OFF"}</span>
          </button>
          <button onClick={toggleLoc} className="w-full flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold text-left">Mahali (Location)</span>
            <span className={`${locOn ? "bg-green-500" : "bg-gray-400"} text-white text-xs px-3 py-1 rounded-full font-bold`}>{locOn ? "ON" : "OFF"}</span>
          </button>
          <button onClick={changeLang} className="w-full flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold">Lugha</span>
            <span className="font-bold text-blue-700">{lang} • Bonyeza kubadilisha</span>
          </button>
          <button onClick={changePassword} className="w-full flex justify-between items-center bg-white p-4 rounded-xl">
            <span className="font-bold">Badilisha Password</span>
            <span className="text-blue-700 font-bold">{">"}</span>
          </button>
        </div>

        <button onClick={() => window.location.href = "/iris"} className="w-full mt-4 bg-white border-2 border-blue-200 text-blue-800 font-bold py-4 rounded-xl">Msaada / Help</button>
        <button onClick={() => alert("LostLink - SimuSalama\nToleo 1.0\nUkiripoti simu imepotea, timu ya SimuSalama inasaidia kuifuatilia. Bei ya tracking ni 5000 TZS.")} className="w-full mt-3 bg-white border-2 border-blue-200 text-blue-800 font-bold py-4 rounded-xl">Kuhusu LostLink</button>
        <button onClick={deleteAccount} className="w-full mt-3 bg-red-50 text-red-600 font-bold py-4 rounded-xl">Futa Akaunti</button>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
