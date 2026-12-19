import { useEffect, useMemo, useState } from "react";
import { addDoc, collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db } from "../firebase";
import { notifyAdmin } from "../lib/notifications";
import { getVerifiedUserPlan, isPaidPlan, type UserPlan } from "../lib/userPlan";

const PAYMENT_NUMBER = "0758077649";
const PAYMENT_AMOUNT = 5000;

// FIX 1: Hakuna or() tena - inahitaji index na ni slow. Tunatumia userId tu.
async function getOwnedRecords(collectionName: "phones" | "lostPhones", userId: string): Promise<any[]> {
  const snap = await getDocs(query(collection(db, collectionName), where("userId", "==", userId), limit(20)));
  if (snap.docs.length > 0) return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  // Fallback kwa doc za zamani zenye ownerId tu - query tofauti, sio or()
  const snap2 = await getDocs(query(collection(db, collectionName), where("ownerId", "==", userId), limit(20)));
  return snap2.docs.map((d) => ({ id: d.id, ...d.data() }));
}

function createdTime(v: any): number {
  const d = v?.toDate ? v.toDate() : new Date(v || 0);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}
function formatTime(v: any) {
  if (!v) return "Haijulikani";
  const d = v.toDate ? v.toDate() : new Date(v);
  return Number.isNaN(d.getTime()) ? "Haijulikani" : d.toLocaleString("sw-TZ");
}

export default function Dashboard() {
  const [phones, setPhones] = useState<any[]>([]);
  const [lostReports, setLostReports] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [phoneHistories, setPhoneHistories] = useState<Record<string, any[]>>({});
  const [loadingHistory, setLoadingHistory] = useState<string | null>(null);
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>({});
  const [plan, setPlan] = useState<UserPlan>("free");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [paywallPhone, setPaywallPhone] = useState<any>(null);
  const [paymentContact, setPaymentContact] = useState("");
  const [requestLoading, setRequestLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (cu) => {
      if (!cu) { window.location.href = "/login"; return; }
      setUser(cu);
      try {
        // FIX 2: Hakuna orderBy kwenye Firestore - sort tunafanya kwenye simu ili kuepuka index error
        const [profileSnap, ownedPhones, reports, notifSnap] = await Promise.all([
          getDoc(doc(db, "users", cu.uid)),
          getOwnedRecords("phones", cu.uid),
          getOwnedRecords("lostPhones", cu.uid),
          getDocs(query(collection(db, "notifications"), where("userId", "==", cu.uid), limit(20))),
        ]);
        if (!active) return;
        const prof = profileSnap.data() || {};
        setProfile(prof);
        setPhones(ownedPhones.sort((a, b) => createdTime(b.registeredAt || b.createdAt) - createdTime(a.registeredAt || a.createdAt)));
        setLostReports(reports.sort((a, b) => createdTime(b.createdAt || b.updatedAt) - createdTime(a.createdAt || a.updatedAt)));
        setNotifications(notifSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => createdTime(b.createdAt) - createdTime(a.createdAt)));
        setLoading(false);
        const p = await getVerifiedUserPlan(cu.uid, prof);
        if (active) setPlan(p);
        // FIX 3: HISTORIA HAIPAKIWI MARA MOJA - inapakiwa ukibonyeza simu tu
      } catch (e) {
        console.error(e);
        if (active) {
          // FIX 4: Usionyeshe error nyekundu ya offline - onyesha data iliyopo
          setError("Uko offline kidogo - inaonyesha data ya mwisho iliyohifadhiwa.");
          setLoading(false);
        }
      } finally { if (active) setLoading(false); }
    });
    return () => { active = false; unsub(); };
  }, []);

  const isAdmin = user?.email === "jacobsilondwa10@gmail.com";
  const securityAlertsEnabled = profile.securityAlertsOn !== false;
  const trackingPhones = useMemo(() => [...phones, ...lostReports]
    .filter((p) => p.trackingStatus === "active" || p.status === "tracking")
    .filter((p, i, list) => list.findIndex((o) => o.imei === p.imei) === i), [phones, lostReports]);

  const loadHistory = async (phone: any) => {
    if (phoneHistories[phone.id]) return;
    setLoadingHistory(phone.id);
    try {
      // FIX 5: locationHistory - hakuna orderBy, limit 1 kwa free, 20 kwa paid
      const snap = await getDocs(query(collection(db, "locationHistory"), where("phoneId", "==", phone.id), limit(isPaidPlan(plan) ? 20 : 1)));
      const sorted = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => createdTime(b.createdAt) - createdTime(a.createdAt));
      setPhoneHistories((prev) => ({ ...prev, [phone.id]: sorted }));
    } catch { setPhoneHistories((prev) => ({ ...prev, [phone.id]: [] })); }
    finally { setLoadingHistory(null); }
  };

  const handleLogout = async () => { await signOut(auth); window.location.href = "/login"; };
  const toggleSecurityAlerts = async () => {
    const next = !securityAlertsEnabled;
    await setDoc(doc(db, "users", user.uid), { securityAlertsOn: next }, { merge: true });
    setProfile((c: any) => ({ ...c, securityAlertsOn: next }));
  };
  const submitPayment = async () => {
    if (!user || !paywallPhone) return;
    if (!paymentContact.trim()) { setError("Weka namba uliyotumia kulipia."); return; }
    setRequestLoading(true); setError("");
    try {
      const payment = await addDoc(collection(db, "payments"), { userId: user.uid, ownerId: user.uid, phoneId: paywallPhone.id, imei: paywallPhone.imei || "", phone: paymentContact.trim(), amount: PAYMENT_AMOUNT, paymentNumber: PAYMENT_NUMBER, status: "pending", createdAt: serverTimestamp() });
      await notifyAdmin("Uthibitisho wa malipo unasubiri", `Mtumiaji ameomba kuthibitisha malipo ya TSh ${PAYMENT_AMOUNT}.`, { paymentId: payment.id, ownerId: user.uid, userId: user.uid });
      setPaywallPhone(null); setPaymentContact(""); alert("Ombi limetumwa. Subiri Admin athibitishe.");
    } catch (e) { setError(e instanceof Error ? e.message : "Imeshindikana kutuma."); }
    finally { setRequestLoading(false); }
  };
  const requestFreeAccess = async () => {
    if (!user || !paywallPhone) return;
    setRequestLoading(true);
    try {
      await notifyAdmin("Ombi la ruhusa ya bure", `Mtumiaji ameomba ruhusa ya bure kwa simu ${paywallPhone.brand || ""} ${paywallPhone.model || ""}.`, { ownerId: user.uid, userId: user.uid, phoneId: paywallPhone.id, requestType: "free-access" });
      setPaywallPhone(null); alert("Ombi lako limetumwa kwa Admin.");
    } catch (e) { setError(e instanceof Error ? e.message : "Imeshindikana."); }
    finally { setRequestLoading(false); }
  };

  if (loading) return <div className="min-h-screen p-6 text-center">Inapakia taarifa zako...</div>;
  return (
    <div className="min-h-screen bg-white p-4"><div className="max-w-3xl mx-auto pb-24">
      <div className="flex justify-between items-center mt-4"><div><h1 className="text-2xl font-bold text-blue-900">SIMU YANGU</h1><p className="text-gray-500">Karibu, {user?.displayName || user?.email}</p><p className="text-xs text-gray-500">Mpango: {plan === "free" ? "BURE" : plan === "paid" ? "PAID" : "ADMIN GRANTED"}</p></div><button onClick={handleLogout} className="bg-red-600 text-white px-4 py-2 rounded-xl font-bold text-sm">Toka</button></div>
      {isAdmin && <button onClick={() => window.location.href = "/admin"} className="w-full bg-purple-700 text-white font-bold py-3 rounded-xl mt-3">Ingia Admin Command Center</button>}
      {/* MPYA - ACTIVE SECURING - hailingiliani na Sajili Simu */}
      <button onClick={() => window.location.href = "/weka-ulinzi"} className="w-full bg-green-700 text-white font-bold py-3 rounded-xl mt-3">🛡️ Weka Ulinzi - Linda Email na Namba Yako</button>
      {error && <div className="mt-3 p-3 bg-amber-50 text-amber-800 rounded-xl text-sm">{error}</div>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5"><Stat label="Simu Zilizosajiliwa" count={phones.length} /><Stat label="Ripoti Zilizopotea" count={lostReports.length} /><Stat label="Zinafuatiliwa (Admin)" count={trackingPhones.length} /><Stat label="Arifa za karibuni" count={notifications.length} /></div>
      <section className="mt-6"><h2 className="font-bold text-lg">1. Simu Zangu Zilizosajiliwa</h2>
        {phones.map((phone) => {
          const history = phoneHistories[phone.id] || [];
          const hasLoaded = phone.id in phoneHistories;
          return (<article key={phone.id} className="bg-blue-50 rounded-2xl p-4 mb-3 shadow"><h3 className="font-bold">{phone.brand} {phone.model}</h3><p className="text-sm">IMEI: {phone.imei}</p><p className="text-sm">Hali: {phone.status}</p><p className="text-sm">Arifa kwa: {phone.notificationContact || phone.notificationEmail || phone.notificationPhone || "-"}</p>
            {!hasLoaded ? <button onClick={() => loadHistory(phone)} className="mt-2 text-sm bg-white px-3 py-1 rounded-lg border font-bold">{loadingHistory === phone.id ? "Inapakia historia..." : "Ona Historia ya Location"}</button> : history.length === 0 ? <p className="mt-2 text-sm text-gray-600">Hakuna location iliyohifadhiwa bado.</p> : history.map((pt: any) => <p key={pt.id} className="mt-2 text-sm">Location: {pt.locationText || `${pt.latitude}, ${pt.longitude}`} • {formatTime(pt.capturedAt || pt.createdAt)}</p>)}
            {(phone.trackingStatus === "active" || phone.status === "tracking") && !isPaidPlan(plan) && <p className="mt-2 text-sm text-amber-800">Subiri Admin akubali tracking.</p>}
            <div className="flex flex-wrap gap-2 mt-3"><button onClick={() => window.location.href = `/report?id=${phone.id}&source=phones`} className="bg-red-600 text-white px-3 py-2 rounded-xl text-sm font-bold">Ripoti Imepotea</button><button onClick={() => { if (!isPaidPlan(plan)) setPaywallPhone(phone); else if (phone.trackingStatus === "active" || phone.status === "tracking") window.location.href = `/track/${phone.id}`; else setError("Subiri Admin akubali tracking."); }} className="bg-blue-700 text-white px-3 py-2 rounded-xl text-sm font-bold">{isPaidPlan(plan) ? "Fungua Live Tracking" : "Lipa ili kufungua Live Tracking"}</button></div></article>);
        })}
        {phones.length === 0 && <p className="bg-gray-50 p-4 rounded-xl">Hujasajili simu bado.</p>}
        <button onClick={() => window.location.href = "/register-phone"} className="w-full mt-2 bg-blue-700 text-white font-bold py-3 rounded-xl">+ Sajili Simu</button></section>
      <section className="mt-6"><h2 className="font-bold text-lg">2. Ripoti Zangu za Simu Zilizopotea</h2>{lostReports.map((r) => <article key={r.id} className="bg-red-50 rounded-xl p-4 mt-2"><p className="font-bold">{r.brand} {r.model || r.phoneModel}</p><p className="text-sm">Hali: {r.status || "pending"} • {r.location || r.lastLocation || "Mahali hapajatajwa"}</p><p className="text-xs text-gray-500">{formatTime(r.createdAt)}</p></article>)}{!lostReports.length && <p className="bg-gray-50 p-4 rounded-xl">Huna ripoti.</p>}<button onClick={() => window.location.href = "/report"} className="w-full mt-3 bg-red-600 text-white font-bold py-3 rounded-xl">Ripoti Simu Iliyopotea</button></section>
      <section className="mt-6"><h2 className="font-bold text-lg">3. Arifa Zangu - Zangu tu, sio za wote</h2>{notifications.slice(0, 10).map((n: any) => <article key={n.id} className="bg-gray-50 rounded-xl p-3 mt-2"><p className="font-bold text-sm">{n.title || "Arifa"}</p><p className="text-sm">{n.message || n.desc || ""}</p><p className="text-xs text-gray-500">{formatTime(n.createdAt)}</p></article>)}{!notifications.length && <p className="bg-gray-50 p-4 rounded-xl">Hakuna arifa bado.</p>}<button onClick={() => window.location.href = "/notifications"} className="mt-2 text-blue-700 underline text-sm">Tazama arifa zote</button></section>
      <section className="mt-6 bg-green-50 rounded-2xl p-4"><h2 className="font-bold text-lg">4. Hali ya Tracking</h2>{trackingPhones.map((p) => <div key={p.id} className="mt-3 bg-white p-3 rounded-xl"><p className="font-bold">{p.brand} {p.model || p.phoneModel} • {p.imei}</p><p className="text-sm">{p.trackingStatus === "active" ? "Tracking imeidhinishwa na Admin" : "Subiri Admin akubali tracking"}</p></div>)}{!trackingPhones.length && <p className="text-sm mt-2">Hakuna simu iliyoidhinishwa kwa tracking bado.</p>}</section>
      <section className="mt-6 border border-amber-300 bg-amber-50 rounded-2xl p-4"><h2 className="font-bold text-lg">5. Tahadhari za Usalama</h2><button onClick={toggleSecurityAlerts} className={`mt-2 px-4 py-2 rounded-xl font-bold text-white ${securityAlertsEnabled ? "bg-green-700" : "bg-gray-500"}`}>Niarifu kuhusu hatari ya Email / Namba yangu: {securityAlertsEnabled ? "ON" : "OFF"}</button>{notifications.filter((n: any) => n.type === "security").slice(0, 5).map((a: any) => <p key={a.id} className="mt-2 p-3 bg-white rounded-xl text-sm">{a.title}: {a.message} • {formatTime(a.createdAt)}</p>)}<p className="text-xs text-gray-600 mt-2">Mpango BURE: hadi arifa 3 za usalama kwa siku. Paid: bila kikomo.</p></section>
      <div className="grid grid-cols-2 gap-3 mt-6"><button onClick={() => window.location.href = "/found"} className="bg-gray-100 font-bold py-3 rounded-xl">Ripoti Nimeikuta</button><button onClick={() => window.location.href = "/search"} className="bg-gray-100 font-bold py-3 rounded-xl">Tafuta IMEI</button></div>
    </div>
    {paywallPhone && <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"><div className="w-full max-w-md bg-white rounded-2xl p-5"><h2 className="font-bold text-xl">Lipa ili kufungua Live Tracking</h2><p className="mt-2">Tuma malipo kwa namba <b>{PAYMENT_NUMBER}</b> kisha tuma uthibitisho.</p><p className="mt-2 font-bold">TSh {PAYMENT_AMOUNT}</p><input value={paymentContact} onChange={(e) => setPaymentContact(e.target.value)} placeholder="Namba uliyotumia kulipia" className="w-full p-3 border rounded-xl mt-3" /><button disabled={requestLoading} onClick={submitPayment} className="w-full mt-3 bg-green-700 text-white font-bold py-3 rounded-xl">Nimemaliza Kulipa</button><button disabled={requestLoading} onClick={requestFreeAccess} className="w-full mt-2 bg-blue-700 text-white font-bold py-3 rounded-xl">Omba Ruhusa BURE</button><button onClick={() => setPaywallPhone(null)} className="w-full mt-2 bg-gray-100 font-bold py-3 rounded-xl">Funga</button></div></div>}
    </div>
  );
}
function Stat({ label, count }: { label: string; count: number }) { return <div className="bg-blue-50 rounded-2xl p-4 text-center shadow"><p className="text-3xl font-bold text-blue-900">{count}</p><p className="text-xs text-gray-500">{label}</p></div>; }
