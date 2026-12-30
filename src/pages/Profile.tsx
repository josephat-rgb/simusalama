import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { collection, query, where, getDocs, doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { onAuthStateChanged, signOut, updateProfile, reload } from "firebase/auth";
import { auth, db } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";
import { apiUrl } from "../api";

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
  const [emailVerified, setEmailVerified] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState("");
  const [verificationError, setVerificationError] = useState("");

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user) { window.location.href = "/login"; return; }
      setName(user.displayName || "");
      setEmail(user.email || "");
      setEmailVerified(user.emailVerified);
      // Do not hold the whole profile screen while secondary Firestore data loads.
      setLoading(false);

      const profileTask = getDoc(doc(db, "users", user.uid)).then((profileSnap) => {
        if (!active || !profileSnap.exists()) return;
        const profile = profileSnap.data();
        setLocation(profile.lastLocation || profile.location || "Mwanza, Tanzania");
        if (profile.name) setName(profile.name);
      }).catch((error) => console.error("Could not load profile details", error));

      const statsTask = getDocs(query(collection(db, "lostPhones"), where("userId", "==", user.uid))).then((snap) => {
        if (!active) return;
        const phones = snap.docs.map(d => d.data());
        setTotal(phones.length);
        setLost(phones.filter((p: any) => p.status === "lost" || p.status === "pending").length);
        setFound(phones.filter((p: any) => p.status === "found").length);
      }).catch((error) => console.error("Could not load profile phone stats", error));

      void Promise.allSettled([profileTask, statsTask]);
    });
    return () => { active = false; unsub(); };
  }, []);

  const requestVerificationCode = async () => {
    const user = auth.currentUser;
    if (!user) return;
    setVerificationBusy(true); setVerificationError(""); setVerificationMessage("");
    try {
      const token = await user.getIdToken(true);
      const response = await fetch(apiUrl("/api/email-otp"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ action: "send" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || `Seva ya uthibitishaji haikujibu JSON sahihi (HTTP ${response.status}).`);
      if (data.alreadyVerified) {
        await reload(user); setEmailVerified(user.emailVerified);
        setVerificationMessage("Email hii tayari imethibitishwa.");
      } else setVerificationMessage(data.message || "Code imetumwa. Angalia Inbox na Spam/Junk.");
    } catch (error: any) { setVerificationError(error.message || "Imeshindikana kutuma code."); }
    finally { setVerificationBusy(false); }
  };

  const confirmVerificationCode = async () => {
    const user = auth.currentUser;
    if (!user || !/^\d{6}$/.test(verificationCode)) {
      setVerificationError("Weka code sahihi ya tarakimu 6."); return;
    }
    setVerificationBusy(true); setVerificationError(""); setVerificationMessage("");
    try {
      const token = await user.getIdToken(true);
      const response = await fetch(apiUrl("/api/email-otp"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ action: "verify", code: verificationCode }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || `Seva ya uthibitishaji haikujibu JSON sahihi (HTTP ${response.status}).`);
      await reload(user);
      setEmailVerified(user.emailVerified);
      if (!user.emailVerified) throw new Error("Firebase bado haijaonyesha uthibitisho. Jaribu tena.");
      setVerificationCode("");
      setVerificationMessage("Hongera! Email yako imethibitishwa kikamilifu.");
    } catch (error: any) { setVerificationError(error.message || "Code haijathibitishwa."); }
    finally { setVerificationBusy(false); }
  };

  const saveProfile = async () => {
    if (!auth.currentUser) return;
    await updateProfile(auth.currentUser, { displayName: name });
    await setDoc(doc(db, "users", auth.currentUser.uid), {
      uid: auth.currentUser.uid,
      name: name.trim(),
      displayName: name.trim(),
      email: auth.currentUser.email || email,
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

        <section className={`mt-6 rounded-2xl border p-4 shadow-sm ${emailVerified ? "border-green-200 bg-green-50" : "border-amber-200 bg-amber-50"}`}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-gray-900">Uthibitisho wa Email</h2>
              <p className="mt-1 text-sm break-all text-gray-700">{email}</p>
            </div>
            <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${emailVerified ? "bg-green-700 text-white" : "bg-amber-700 text-white"}`}>
              {emailVerified ? "VERIFIED" : "NOT VERIFIED"}
            </span>
          </div>
          {emailVerified ? (
            <p className="mt-3 text-sm font-medium text-green-800">Email yako imethibitishwa. Hakuna hatua nyingine inayohitajika.</p>
          ) : (
            <>
              <p className="mt-3 text-sm text-amber-950">Thibitisha email yako ili kulinda akaunti na kuhakikisha mawasiliano muhimu ya SimuSalama yanakufikia.</p>
              <p className="mt-3 text-sm font-semibold text-amber-950">Hujapokea code? Bonyeza kitufe hiki kwanza ili tutume code kwenye email iliyoonyeshwa hapo juu.</p>
              <button type="button" onClick={requestVerificationCode} disabled={verificationBusy} className="mt-2 w-full rounded-xl bg-blue-700 px-4 py-3 font-extrabold text-white shadow disabled:opacity-50">
                {verificationBusy ? "Inatuma code..." : "✉ TUMA CODE KWENYE EMAIL YANGU"}
              </button>
              <label className="mt-3 block text-sm font-semibold text-gray-800">Code ya tarakimu 6 iliyotumwa kwenye email</label>
              <input value={verificationCode} onChange={e => setVerificationCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Ingiza code uliyotumiwa" className="mt-1 w-full rounded-xl border bg-white p-3 text-center text-xl tracking-[0.4em]" />
              <button type="button" onClick={confirmVerificationCode} disabled={verificationBusy || verificationCode.length !== 6} className="mt-2 w-full rounded-xl bg-green-700 px-4 py-3 font-bold text-white disabled:opacity-50">
                {verificationBusy ? "Inathibitisha..." : "Thibitisha email sasa"}
              </button>
            </>
          )}
          {verificationMessage && <p role="status" className="mt-3 text-sm font-semibold text-green-800">{verificationMessage}</p>}
          {verificationError && <p role="alert" className="mt-3 text-sm font-semibold text-red-700">{verificationError}</p>}
        </section>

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
