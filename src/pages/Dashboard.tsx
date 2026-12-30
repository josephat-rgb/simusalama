import { useEffect, useMemo, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { addDoc, collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db } from "../firebase";
import { notifyAdmin } from "../lib/notifications";
import { getVerifiedUserPlan, isPaidPlan, type UserPlan } from "../lib/userPlan";
import SimuSalamaLoader from "../components/SimuSalamaLoader";
import { localizeNotification } from "../lib/notificationLanguage";
import InstallAppButton from "../components/InstallAppButton";

const PAYMENT_NUMBER = "0758077649";
const PAYMENT_AMOUNT = 5000;
const DASHBOARD_CACHE_PREFIX = "SIMU_YANGU_DASHBOARD_CACHE_";
function readDashboardCache(userId: string) { try { return JSON.parse(localStorage.getItem(`${DASHBOARD_CACHE_PREFIX}${userId}`) || "null"); } catch { return null; } }
function writeDashboardCache(userId: string, value: any) { try { localStorage.setItem(`${DASHBOARD_CACHE_PREFIX}${userId}`, JSON.stringify(value, (_key, item) => item && typeof item.toDate === "function" ? item.toDate().toISOString() : item)); } catch (error) { console.warn("Dashboard cache could not be saved", error); } }

async function getOwnedRecords(collectionName: "phones" | "lostPhones", userId: string): Promise<any[]> {
  const snap = await getDocs(query(collection(db, collectionName), where("userId", "==", userId), limit(20)));
  if (snap.docs.length > 0) return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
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
  const { t, language } = useLanguage();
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
    const phoneByUser = new Map<string, any>();
    const phoneByOwner = new Map<string, any>();
    const phoneListeners: Array<() => void> = [];
    const publishPhones = (uid: string) => {
      if (!active) return;
      const merged = new Map([...phoneByUser, ...phoneByOwner]);
      const ownedPhones = [...merged.values()].sort((x: any, y: any) =>
        createdTime(y.registeredAt || y.createdAt) - createdTime(x.registeredAt || x.createdAt));
      setPhones(ownedPhones);
      writeDashboardCache(uid, { ...(readDashboardCache(uid) || {}), phones: ownedPhones, savedAt: Date.now() });
    };
    const unsub = onAuthStateChanged(auth, async (cu) => {
      if (!cu) { window.location.href = "/login"; return; }
      setUser(cu);
      phoneListeners.splice(0).forEach((stop) => stop());
      phoneByUser.clear();
      phoneByOwner.clear();
      phoneListeners.push(onSnapshot(query(collection(db, "phones"), where("userId", "==", cu.uid)), (snapshot) => {
        phoneByUser.clear();
        snapshot.docs.forEach((item) => phoneByUser.set(item.id, { id: item.id, ...item.data() }));
        publishPhones(cu.uid);
      }, (snapshotError) => {
        console.error("Dashboard phone listener (userId) failed", snapshotError);
        if (active) setError("Imeshindikana kusasisha simu zilizosajiliwa. Jaribu kuunganisha intaneti.");
      }));
      phoneListeners.push(onSnapshot(query(collection(db, "phones"), where("ownerId", "==", cu.uid)), (snapshot) => {
        phoneByOwner.clear();
        snapshot.docs.forEach((item) => phoneByOwner.set(item.id, { id: item.id, ...item.data() }));
        publishPhones(cu.uid);
      }, (snapshotError) => {
        console.error("Dashboard phone listener (ownerId) failed", snapshotError);
        if (active) setError("Imeshindikana kusasisha simu zilizosajiliwa. Jaribu kuunganisha intaneti.");
      }));
      const cached = readDashboardCache(cu.uid);
      if (cached) {
        setProfile(cached.profile || {});
        setPhones(cached.phones || []);
        setLostReports(cached.lostReports || []);
        setNotifications(cached.notifications || []);
        setPhoneHistories(cached.phoneHistories || {});
        setPlan(cached.plan || "free");
        setLoading(false);
        setError("Unaangalia taarifa zilizohifadhiwa kwenye kifaa. Zitasasishwa mtandao ukipatikana.");
      }
      try {
        const [profileSnap, reports, notifSnap] = await Promise.all([
          getDoc(doc(db, "users", cu.uid)),
          getOwnedRecords("lostPhones", cu.uid),
          getDocs(query(collection(db, "notifications"), where("userId", "==", cu.uid), limit(20))),
        ]);
        if (!active) return;
        const prof = profileSnap.data() || {};
        setProfile(prof);
        setLostReports(reports.sort((a, b) => createdTime(b.createdAt || b.updatedAt) - createdTime(a.createdAt || a.updatedAt)));
        const freshNotifications = notifSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => createdTime(b.createdAt) - createdTime(a.createdAt));
        setNotifications(freshNotifications);
        setLoading(false);
        const p = await getVerifiedUserPlan(cu.uid, prof);
        if (active) {
          setPlan(p);
          writeDashboardCache(cu.uid, { ...(readDashboardCache(cu.uid) || {}), profile: prof, lostReports: reports, notifications: freshNotifications, phoneHistories: readDashboardCache(cu.uid)?.phoneHistories || {}, plan: p, savedAt: Date.now() });
          setError(navigator.onLine ? "" : "Unaonyesha taarifa zilizohifadhiwa. Baadhi ya taarifa zinaweza kuwa za zamani.");
        }
      } catch (e) {
        console.error(e);
        if (active) {
          setError("Uko offline kidogo - inaonyesha data ya mwisho iliyohifadhiwa.");
          setLoading(false);
        }
      } finally { if (active) setLoading(false); }
    });
    return () => {
      active = false;
      phoneListeners.forEach((stop) => stop());
      unsub();
    };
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
      const snap = await getDocs(query(collection(db, "locationHistory"), where("phoneId", "==", phone.id), limit(isPaidPlan(plan) ? 20 : 1)));
      const sorted = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a: any, b: any) => createdTime(b.createdAt) - createdTime(a.createdAt));
      setPhoneHistories((prev) => {
        const next = { ...prev, [phone.id]: sorted };
        if (user?.uid) writeDashboardCache(user.uid, { ...(readDashboardCache(user.uid) || {}), profile, phones, lostReports, notifications, phoneHistories: next, plan, savedAt: Date.now() });
        return next;
      });
    } catch {
      const cachedHistory = readDashboardCache(user?.uid || "")?.phoneHistories?.[phone.id];
      setPhoneHistories((prev) => ({ ...prev, [phone.id]: cachedHistory || [] }));
      if (!cachedHistory) setError("Historia hii haijahifadhiwa kwenye kifaa. Unganisha intaneti ili kuipakua kwanza.");
    }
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
       await addDoc(collection(db, "notifications"), { userId: user.uid, ownerId: user.uid, type: "payment", source: "system", title: "Uthibitisho wa malipo umetumwa", message: "Tumepokea taarifa yako ya malipo. Timu itahakiki malipo na kukujulisha yakithibitishwa.", paymentId: payment.id, read: false, createdAt: serverTimestamp() });
      setPaywallPhone(null); setPaymentContact(""); alert(t("Ombi limepokelewa. Mfumo unahakiki malipo yako - utapata taarifa mara ukihakikiwa."));
    } catch (e) { setError(e instanceof Error ? e.message : "Imeshindikana kutuma."); }
    finally { setRequestLoading(false); }
  };
  const requestFreeAccess = async () => {
    if (!user || !paywallPhone) return;
    setRequestLoading(true);
    try {
      // Persist a first-class request so Iris can process and audit it automatically.
      const requestRef = await addDoc(collection(db, "trackingRequests"), {
        userId: user.uid,
        ownerId: user.uid,
        userEmail: user.email || "",
        phoneId: paywallPhone.id,
        imei: paywallPhone.imei || "",
        requestType: "free-access",
        accessType: "live-location",
        status: "pending",
        createdAt: serverTimestamp(),
      });
      await notifyAdmin("Ombi la ufikiaji wa bure", `Mtumiaji ameomba ufikiaji wa bure kwa simu ${paywallPhone.brand || ""} ${paywallPhone.model || ""}.`, { ownerId: user.uid, userId: user.uid, phoneId: paywallPhone.id, requestType: "free-access", requestId: requestRef.id });
      await addDoc(collection(db, "notifications"), { userId: user.uid, ownerId: user.uid, type: "tracking", source: "system", title: "Ombi la ufikiaji wa bure limepokelewa", message: "Tumepokea ombi lako la ufikiaji wa tracking bila malipo. Mfumo utalikagua na kukujulisha uamuzi utakapofanyika.", requestId: requestRef.id, phoneId: paywallPhone.id, read: false, createdAt: serverTimestamp() });
      setPaywallPhone(null); alert(t("Ombi limepokelewa. Iris italikagua na kutoa ruhusa likitimiza masharti."));
    } catch (e) { setError(e instanceof Error ? e.message : "Imeshindikana."); }
    finally { setRequestLoading(false); }
  };

  if (loading) return <SimuSalamaLoader />;
  return (
    <div className="simu-user-dashboard min-h-screen bg-white p-4"><div className="max-w-3xl mx-auto pb-24">
      <div className="flex justify-between items-center mt-4"><div><h1 className="text-2xl font-bold text-blue-900">{t("SIMU YANGU")}</h1><p className="text-gray-500">{t("Karibu, ")}{user?.displayName || user?.email}</p><p className="text-xs text-gray-500">Mpango: {plan === "free" ? "BURE" : plan === "paid" ? "PAID" : "MFUMO - IMERUHUSIWA"}</p></div><button onClick={handleLogout} className="bg-red-600 text-white px-4 py-2 rounded-xl font-bold text-sm">{t("Toka")}</button></div>
      <InstallAppButton />
      {isAdmin && <button onClick={() => window.location.href = "/admin"} className="w-full bg-purple-700 text-white font-bold py-3 rounded-xl mt-3">{t("Ingia Command Center")}</button>}
      <button onClick={() => window.location.href = "/weka-ulinzi"} className="w-full bg-green-700 text-white font-bold py-3 rounded-xl mt-3">🛡️ Weka Ulinzi - Linda Email na Namba Yako</button>
      <nav aria-label="Huduma za akaunti" className="dashboard-shortcuts grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4">
        <DashboardLink href="/profile" icon="👤" title={t("Wasifu Wangu")} detail={t("Taarifa za akaunti")} />
        <DashboardLink href="/settings" icon="⚙️" title={t("Mipangilio")} detail={t("Chagua mapendeleo")} />
        <DashboardLink href="/my-phones" icon="📱" title={t("Simu Zangu")} detail={t("Simu ulizosajili")} />
        <DashboardLink href="/request-access" icon="📲" title="Omba Live Location" detail="Tuma ombi moja kwa moja kwenye simu lengwa" />
        <DashboardLink href="/notifications" icon="🔔" title={t("Arifa Zangu")} detail={t("Taarifa za akaunti yako")} />
        <DashboardLink href="/iris" icon="🤖" title="Iris AI" detail={t("Msaada wa SimuSalama")} />
        <DashboardLink href="/map" icon="🗺️" title={t("Ramani")} detail={t("Tazama ramani inayopatikana")} />
        <DashboardLink href="/lost-list" icon="🔎" title={t("Simu Zilizopotea")} detail={t("Tafuta taarifa za simu")} />
        <DashboardLink href="/found" icon="📍" title={t("Ripoti Nimeikuta")} detail={t("Toa taarifa ya simu")} />
        <DashboardLink href="/search" icon="🛡️" title={t("Kagua IMEI")} detail={t("Angalia taarifa za IMEI")} />
      </nav>
      <style>{`.dashboard-shortcuts a{display:flex;align-items:center;gap:12px;min-height:76px;padding:12px;border:1px solid #e1e9f4;border-radius:16px;background:#fff;text-decoration:none;box-shadow:0 7px 20px rgba(15,35,70,.055);transition:transform .16s ease,box-shadow .16s ease}.dashboard-shortcuts a:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(37,99,235,.11)}.dashboard-shortcuts a:focus-visible{outline:3px solid rgba(37,99,235,.5);outline-offset:3px}.dashboard-shortcuts a>span:first-child{display:grid;place-items:center;flex:0 0 40px;width:40px;height:40px;border-radius:13px;background:#eff6ff;font-size:20px}@media(max-width:390px){.dashboard-shortcuts{gap:8px}.dashboard-shortcuts a{gap:8px;padding:10px}.dashboard-shortcuts a>span:first-child{flex-basis:34px;width:34px;height:34px;font-size:17px}}`}</style>
      {error && <div className="mt-3 p-3 bg-amber-50 text-amber-800 rounded-xl text-sm">{error}</div>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5"><Stat label={t("Simu Zilizosajiliwa")} count={phones.length} /><Stat label={t("Ripoti Zilizopotea")} count={lostReports.length} /><Stat label={t("Zinafuatiliwa na Mfumo")} count={trackingPhones.length} /><Stat label={t("Arifa za karibuni")} count={notifications.length} /></div>
      <section className="mt-6"><h2 className="font-bold text-lg">{t("1. Simu Zangu Zilizosajiliwa")}</h2>
        {phones.map((phone) => {
          const history = phoneHistories[phone.id] || [];
          const hasLoaded = phone.id in phoneHistories;
          return (<article key={phone.id} className="bg-blue-50 rounded-2xl p-4 mb-3 shadow"><h3 className="font-bold">{phone.brand} {phone.model}</h3><p className="text-sm">IMEI: {phone.imei}</p><p className="text-sm">Hali: {phone.status}</p><p className="text-sm">Arifa kwa: {phone.notificationContact || phone.notificationEmail || phone.notificationPhone || "-"}</p>
            {!hasLoaded ? <button onClick={() => loadHistory(phone)} className="mt-2 text-sm bg-white px-3 py-1 rounded-lg border font-bold">{loadingHistory === phone.id ? <SimuSalamaLoader /> : "Ona Historia ya Location"}</button> : history.length === 0 ? <p className="mt-2 text-sm text-gray-600">{t("Hakuna location iliyohifadhiwa bado.")}</p> : history.map((pt: any) => <p key={pt.id} className="mt-2 text-sm">Location: {pt.locationText || `${pt.latitude}, ${pt.longitude}`} • {formatTime(pt.capturedAt || pt.createdAt)}</p>)}
            {(phone.trackingStatus === "active" || phone.status === "tracking") && !isPaidPlan(plan) && <p className="mt-2 text-sm text-amber-800">Mfumo unahakiki tracking...</p>}
            <div className="flex flex-wrap gap-2 mt-3"><button onClick={() => window.location.href = `/report?id=${phone.id}&source=phones`} className="bg-red-600 text-white px-3 py-2 rounded-xl text-sm font-bold">Ripoti Imepotea</button><button onClick={() => { if (!isPaidPlan(plan)) setPaywallPhone(phone); else if (phone.trackingStatus === "active" || phone.status === "tracking") window.location.href = `/track/${phone.id}`; else setError("Mfumo unahakiki tracking - subiri kidogo."); }} className="bg-blue-700 text-white px-3 py-2 rounded-xl text-sm font-bold">{isPaidPlan(plan) ? "Fungua Live Tracking" : "Lipa ili kufungua Live Tracking"}</button></div></article>);
        })}
        {phones.length === 0 && <p className="bg-gray-50 p-4 rounded-xl">{t("Hujasajili simu bado.")}</p>}
        <button onClick={() => window.location.href = "/register-phone"} className="w-full mt-2 bg-blue-700 text-white font-bold py-3 rounded-xl">{t("+ Sajili Simu")}</button></section>
      <section className="mt-6"><h2 className="font-bold text-lg">{t("2. Ripoti Zangu za Simu Zilizopotea")}</h2>{lostReports.map((r) => <article key={r.id} className="bg-red-50 rounded-xl p-4 mt-2"><p className="font-bold">{r.brand} {r.model || r.phoneModel}</p><p className="text-sm">Hali: {r.status || "pending"} • {r.location || r.lastLocation || "Mahali hapajatajwa"}</p><p className="text-xs text-gray-500">{formatTime(r.createdAt)}</p></article>)}{!lostReports.length && <p className="bg-gray-50 p-4 rounded-xl">{t("Huna ripoti.")}</p>}<button onClick={() => window.location.href = "/report"} className="w-full mt-3 bg-red-600 text-white font-bold py-3 rounded-xl">{t("Ripoti Simu Iliyopotea")}</button></section>
      <section className="mt-6"><h2 className="font-bold text-lg">{t("3. Arifa Zangu - Zangu tu, sio za wote")}</h2>{notifications.slice(0, 10).map((raw: any) => { const n = localizeNotification(raw, language); return <article key={n.id} className="bg-gray-50 rounded-xl p-3 mt-2"><p className="font-bold text-sm">{n.title || "Arifa"}</p><p className="text-sm">{n.message || n.desc || ""}</p><p className="text-xs text-gray-500">{formatTime(n.createdAt)}</p></article>; })}{!notifications.length && <p className="bg-gray-50 p-4 rounded-xl">{t("Hakuna arifa bado.")}</p>}<button onClick={() => window.location.href = "/notifications"} className="mt-2 text-blue-700 underline text-sm">{t("Tazama arifa zote")}</button></section>
      <section className="mt-6 bg-green-50 rounded-2xl p-4"><h2 className="font-bold text-lg">{t("4. Hali ya Tracking")}</h2>{trackingPhones.map((p) => <div key={p.id} className="mt-3 bg-white p-3 rounded-xl"><p className="font-bold">{p.brand} {p.model || p.phoneModel} • {p.imei}</p><p className="text-sm">{p.trackingStatus === "active" ? "Tracking imewashwa na Mfumo" : "Mfumo unahakiki tracking..."}</p></div>)}{!trackingPhones.length && <p className="text-sm mt-2">Hakuna simu iliyoidhinishwa kwa tracking bado.</p>}</section>
      <section className="mt-6 border border-amber-300 bg-amber-50 rounded-2xl p-4"><h2 className="font-bold text-lg">{t("5. Tahadhari za Usalama")}</h2><button onClick={toggleSecurityAlerts} className={`mt-2 px-4 py-2 rounded-xl font-bold text-white ${securityAlertsEnabled ? "bg-green-700" : "bg-gray-500"}`}>Niarifu kuhusu hatari ya Email / Namba yangu: {securityAlertsEnabled ? "ON" : "OFF"}</button>{notifications.filter((n: any) => n.type === "security").slice(0, 5).map((raw: any) => { const a = localizeNotification(raw, language); return <p key={a.id} className="mt-2 p-3 bg-white rounded-xl text-sm">{a.title}: {a.message} • {formatTime(a.createdAt)}</p>; })}<p className="text-xs text-gray-600 mt-2">Mpango BURE: hadi arifa 3 za usalama kwa siku. Paid: bila kikomo.</p></section>
      <div className="grid grid-cols-2 gap-3 mt-6"><button onClick={() => window.location.href = "/found"} className="bg-gray-100 font-bold py-3 rounded-xl">Ripoti Nimeikuta</button><button onClick={() => window.location.href = "/search"} className="bg-gray-100 font-bold py-3 rounded-xl">Tafuta IMEI</button></div>
    </div>
    {paywallPhone && <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"><div className="w-full max-w-md bg-white rounded-2xl p-5"><h2 className="font-bold text-xl">Lipa ili kufungua Live Tracking</h2><p className="mt-2">Tuma malipo kwa namba <b>{PAYMENT_NUMBER}</b> kisha tuma uthibitisho.</p><p className="mt-2 font-bold">TSh {PAYMENT_AMOUNT}</p><input value={paymentContact} onChange={(e) => setPaymentContact(e.target.value)} placeholder="Namba uliyotumia kulipia" className="w-full p-3 border rounded-xl mt-3" /><button disabled={requestLoading} onClick={submitPayment} className="w-full mt-3 bg-green-700 text-white font-bold py-3 rounded-xl">Nimemaliza Kulipa</button><button disabled={requestLoading} onClick={requestFreeAccess} className="w-full mt-2 bg-blue-700 text-white font-bold py-3 rounded-xl">Omba Ufikiaji BURE - Mfumo Utahakiki</button><button onClick={() => setPaywallPhone(null)} className="w-full mt-2 bg-gray-100 font-bold py-3 rounded-xl">Funga</button></div></div>}
    </div>
  );
}
function DashboardLink({ href, icon, title, detail }: { href: string; icon: string; title: string; detail: string }) {
  return <a href={href} className="min-w-0"><span aria-hidden="true">{icon}</span><span className="min-w-0"><span className="block font-bold text-sm text-slate-800">{title}</span><span className="block text-xs text-slate-500 mt-1">{detail}</span></span></a>;
}
function Stat({ label, count }: { label: string; count: number }) { return <div className="bg-blue-50 rounded-2xl p-4 text-center shadow"><p className="text-3xl font-bold text-blue-900">{count}</p><p className="text-xs text-gray-500">{label}</p></div>; }
