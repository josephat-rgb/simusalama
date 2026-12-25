import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { collection, query, where, getDocs, doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { onAuthStateChanged, signOut, updateProfile } from "firebase/auth";
import { auth, db } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";

export default function Profile() {
  const { t } = useLanguage();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [location, setLocation] = useState("Mwanza, Tanzania");
  const [editing, setEditing] = useState(false);
  const [total, setTotal] = useState(0);
  const [lost, setLost] = useState(0);
  const [found, setFound] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) { window.location.href = "/login"; return; }
      setName(user.displayName || "");
      setEmail(user.email || "");
      const profileSnap = await getDoc(doc(db, "users", user.uid));
      if (profileSnap.exists()) {
        const profile = profileSnap.data();
        setLocation(profile.lastLocation || profile.location || "Mwanza, Tanzania");
        if (profile.name) setName(profile.name);
      }
      const q = query(collection(db, "lostPhones"), where("userId", "==", user.uid));
      const snap = await getDocs(q);
      const phones = snap.docs.map(d => d.data());
      setTotal(phones.length);
      setLost(phones.filter((p: any) => p.status === "lost" || p.status === "pending").length);
      setFound(phones.filter((p: any) => p.status === "found").length);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const saveProfile = async () => {
    if (!auth.currentUser) return;
    await updateProfile(auth.currentUser, { displayName: name });
    await setDoc(doc(db, "users", auth.currentUser.uid), {
      name,
      email: auth.currentUser.email,
      lastLocation: location,
      location,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    setEditing(false);
    alert("Wasifu umehifadhiwa!");
  };

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  if (loading) return <SimuSalamaLoader />;

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">{t("Wasifu Wangu")}</h1>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard")}</button>
        </div>

        <div className="flex flex-col items-center mt-6">
          <div className="w-24 h-24 bg-blue-700 rounded-full flex items-center justify-center text-white text-3xl font-bold">{name ? name.charAt(0).toUpperCase() : "U"}</div>
          <p className="font-bold text-lg mt-3">{name || "User"}</p>
          <p className="text-gray-500 text-sm">{email}</p>
          <p className="text-gray-500 text-sm">{location}</p>
        </div>

        <div className="bg-blue-50 rounded-2xl p-4 mt-6 space-y-3 shadow">
          <div className="flex justify-between bg-white p-3 rounded-xl">
            <span>Simu Zangu</span><span className="font-bold">{total}</span>
          </div>
          <div className="flex justify-between bg-white p-3 rounded-xl">
            <span>Zilizopotea</span><span className="font-bold text-red-600">{lost}</span>
          </div>
          <div className="flex justify-between bg-white p-3 rounded-xl">
            <span>Zilizopatikana</span><span className="font-bold text-green-600">{found}</span>
          </div>
        </div>

        {editing ? (
          <div className="bg-blue-50 rounded-2xl p-4 mt-4 space-y-3">
            <label className="text-xs text-gray-500">Jina lako</label>
            <input value={name} onChange={e => setName(e.target.value)} className="w-full p-3 rounded-xl border-2 bg-white outline-none" placeholder="Jina lako" />
            <label className="text-xs text-gray-500">Mahali</label>
            <input value={location} onChange={e => setLocation(e.target.value)} className="w-full p-3 rounded-xl border-2 bg-white outline-none" placeholder="Mwanza, Tanzania" />
            <button onClick={saveProfile} className="w-full bg-blue-700 text-white font-bold py-3 rounded-xl">Hifadhi</button>
            <button onClick={() => setEditing(false)} className="w-full bg-white font-bold py-3 rounded-xl">Ghairi</button>
          </div>
        ) : (
          <button onClick={() => setEditing(true)} className="w-full mt-4 bg-blue-700 text-white font-bold py-4 rounded-xl">Badilisha Wasifu</button>
        )}

        <button onClick={handleLogout} className="w-full mt-3 bg-red-50 text-red-600 font-bold py-4 rounded-xl">Toka (Logout)</button>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
