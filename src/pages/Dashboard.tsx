import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  or,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db } from "../firebase";
import { notifyAdmin } from "../lib/notifications";
import { getVerifiedUserPlan, isPaidPlan, type UserPlan } from "../lib/userPlan";

const PAYMENT_NUMBER = "0758077649";
const PAYMENT_AMOUNT = 5000;

async function getOwnedRecords(collectionName: "phones" | "lostPhones", userId: string): Promise<any[]> {
  const records = await getDocs(query(
    collection(db, collectionName),
    or(where("userId", "==", userId), where("ownerId", "==", userId)),
  ));
  return records.docs.map((item) => ({ id: item.id, ...item.data() }));
}

function createdTime(value: any): number {
  const date = value?.toDate ? value.toDate() : new Date(value || 0);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function formatTime(value: any) {
  if (!value) return "Haijulikani";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "Haijulikani" : date.toLocaleString("sw-TZ");
}

export default function Dashboard() {
  const [phones, setPhones] = useState<any[]>([]);
  const [lostReports, setLostReports] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [phoneHistories, setPhoneHistories] = useState<Record<string, any[]>>({});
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
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        window.location.href = "/login";
        return;
      }
      setUser(currentUser);
      try {
        const [profileSnapshot, ownedPhones, reports, notificationSnapshot] = await Promise.all([
          getDoc(doc(db, "users", currentUser.uid)),
          getOwnedRecords("phones", currentUser.uid),
          getOwnedRecords("lostPhones", currentUser.uid),
          getDocs(query(
            collection(db, "notifications"),
            where("userId", "==", currentUser.uid),
            orderBy("createdAt", "desc"),
            limit(10),
          )),
        ]);
        if (!active) return;
        const userProfile = profileSnapshot.data() || {};
        const sortedPhones = ownedPhones.sort((a, b) => createdTime(b.registeredAt || b.createdAt) - createdTime(a.registeredAt || a.createdAt));
        const sortedReports = reports.sort((a, b) => createdTime(b.createdAt || b.updatedAt) - createdTime(a.createdAt || a.updatedAt));
        const sortedNotifications = notificationSnapshot.docs
          .map((item) => ({ id: item.id, ...item.data() }))
          .sort((a: any, b: any) => createdTime(b.createdAt) - createdTime(a.createdAt));
        setProfile(userProfile);
        setPhones(sortedPhones);
        setLostReports(sortedReports);
        setNotifications(sortedNotifications);
        setLoading(false);

        const currentPlan = await getVerifiedUserPlan(currentUser.uid, userProfile);
        if (!active) return;
        setPlan(currentPlan);

        const histories = await Promise.all(sortedPhones.map(async (phone) => {
          try {
            const history = await getDocs(query(
              collection(db, "locationHistory"),
              where("phoneId", "==", phone.id),
              orderBy("createdAt", "desc"),
              limit(isPaidPlan(currentPlan) ? 20 : 1),
            ));
            return [phone.id, history.docs.map((item) => ({ id: item.id, ...item.data() }))] as const;
          } catch (historyError) {
            console.error(`Unable to load location history for phone ${phone.id}`, historyError);
            return [phone.id, []] as const;
          }
        }));
        if (active) setPhoneHistories(Object.fromEntries(histories));
      } catch (loadError) {
        console.error("Could not load user dashboard data", loadError);
        if (active) setError(loadError instanceof Error ? loadError.message : "Imeshindikana kupakia taarifa.");
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const isAdmin = user?.email === "jacobsilondwa10@gmail.com";
  const firestoreIndexUrl = error.match(/https:\/\/console\.firebase\.google\.com\/[^\s)]+/)?.[0];
  const securityAlertsEnabled = profile.securityAlertsOn !== false;
  const trackingPhones = useMemo(() => [...phones, ...lostReports]
    .filter((phone) => phone.trackingStatus === "active" || phone.status === "tracking")
    .filter((phone, index, list) => list.findIndex((other) => other.imei === phone.imei) === index), [phones, lostReports]);

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  const toggleSecurityAlerts = async () => {
    const next = !securityAlertsEnabled;
    await setDoc(doc(db, "users", user.uid), { securityAlertsOn: next }, { merge: true });
    setProfile((current: any) => ({ ...current, securityAlertsOn: next }));
  };

  const submitPayment = async () => {
    if (!user || !paywallPhone) return;
    if (!paymentContact.trim()) {
      setError("Weka namba ya simu uliyotumia kulipia.");
      return;
    }
    setRequestLoading(true);
    setError("");
    try {
      const payment = await addDoc(collection(db, "payments"), {
        userId: user.uid,
        ownerId: user.uid,
        phoneId: paywallPhone.id,
        imei: paywallPhone.imei || "",
        phone: paymentContact.trim(),
        amount: PAYMENT_AMOUNT,
        paymentNumber: PAYMENT_NUMBER,
        status: "pending",
        createdAt: serverTimestamp(),
      });
      await notifyAdmin("Uthibitisho wa malipo unasubiri", `Mtumiaji ameomba kuthibitisha malipo ya TSh ${PAYMENT_AMOUNT}.`, {
        paymentId: payment.id,
        ownerId: user.uid,
        userId: user.uid,
      });
      setPaywallPhone(null);
      setPaymentContact("");
      alert("Ombi limetumwa. Subiri Admin athibitishe malipo.");
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : "Imeshindikana kutuma uthibitisho wa malipo.");
    } finally {
      setRequestLoading(false);
    }
  };

  const requestFreeAccess = async () => {
    if (!user || !paywallPhone) return;
    setRequestLoading(true);
    try {
      await notifyAdmin("Ombi la ruhusa ya bure", `Mtumiaji ameomba ruhusa ya bure kwa simu ${paywallPhone.brand || ""} ${paywallPhone.model || ""}.`, {
        ownerId: user.uid,
        userId: user.uid,
        phoneId: paywallPhone.id,
        requestType: "free-access",
      });
      setPaywallPhone(null);
      alert("Ombi lako la ruhusa ya bure limetumwa kwa Admin.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Imeshindikana kutuma ombi.");
    } finally {
      setRequestLoading(false);
    }
  };

  if (loading) return <div className="min-h-screen p-6 text-center">Inapakia taarifa zako...</div>;

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-3xl mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <div>
            <h1 className="text-2xl font-bold text-blue-900">SIMU YANGU</h1>
            <p className="text-gray-500">Karibu, {user?.displayName || user?.email}</p>
            <p className="text-xs text-gray-500">Mpango: {plan === "free" ? "BURE" : plan === "paid" ? "PAID" : "ADMIN GRANTED"}</p>
          </div>
          <button onClick={handleLogout} className="bg-red-600 text-white px-4 py-2 rounded-xl font-bold text-sm">Toka</button>
        </div>
        {isAdmin && <button onClick={() => { window.location.href = "/admin"; }} className="w-full bg-purple-700 text-white font-bold py-3 rounded-xl mt-3">Ingia Admin Command Center</button>}
        {error && (
          <div className="mt-3 p-3 bg-red-50 text-red-700 rounded-xl text-sm">
            <p>{firestoreIndexUrl ? error.replace(firestoreIndexUrl, "").trim() : error}</p>
            {firestoreIndexUrl && (
              <a href={firestoreIndexUrl} target="_blank" rel="noreferrer" className="inline-block mt-2 underline font-bold">
                Fungua Firebase Console ili kuunda index inayohitajika
              </a>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5">
          <Stat label="Simu Zilizosajiliwa" count={phones.length} />
          <Stat label="Ripoti Zilizopotea" count={lostReports.length} />
          <Stat label="Zinafuatiliwa (Admin)" count={trackingPhones.length} />
          <Stat label="Arifa za karibuni" count={notifications.length} />
        </div>

        <section className="mt-6">
          <h2 className="font-bold text-lg">1. Simu Zangu Zilizosajiliwa</h2>
          <p className="text-xs text-gray-500 mb-3">IMEI huangaliwa kwa muundo wa tarakimu 15 na Luhn; hakuna uthibitisho wa GSMA.</p>
          {phones.map((phone) => {
            const history = phoneHistories[phone.id] || [];
            return (
              <article key={phone.id} className="bg-blue-50 rounded-2xl p-4 mb-3 shadow">
                <h3 className="font-bold">{phone.brand} {phone.model}</h3>
                <p className="text-sm">IMEI: {phone.imei}</p>
                <p className="text-sm">Hali: {phone.status === "registered" ? "Imesajiliwa - muundo halisi" : phone.status}</p>
                <p className="text-sm">Arifa kwa: {phone.notificationContact || phone.notificationEmail || phone.notificationPhone || "-"}</p>
                <p className="text-xs text-gray-600">Uthibitisho wa muundo: {phone.imeiVerifiedFormat ? "Ndiyo" : "Hapana"} • GSMA: Haijathibitishwa</p>
                {history.slice(0, isPaidPlan(plan) ? 20 : 1).map((point: any) => (
                  <p key={point.id} className="mt-2 text-sm">Location: {point.locationText || `${point.latitude}, ${point.longitude}`} • {formatTime(point.capturedAt || point.createdAt)}</p>
                ))}
                {history.length === 0 && <p className="mt-2 text-sm text-gray-600">Hakuna location iliyohifadhiwa bado.</p>}
                {(phone.trackingStatus === "active" || phone.status === "tracking") && !isPaidPlan(plan) && <p className="mt-2 text-sm text-amber-800">Subiri Admin akubali tracking. Fungua kwa malipo au omba ruhusa.</p>}
                <div className="flex flex-wrap gap-2 mt-3">
                  <button onClick={() => { window.location.href = `/report?id=${phone.id}&source=phones`; }} className="bg-red-600 text-white px-3 py-2 rounded-xl text-sm font-bold">Ripoti Imepotea</button>
                  <button onClick={() => {
                    if (!isPaidPlan(plan)) setPaywallPhone(phone);
                    else if (phone.trackingStatus === "active" || phone.status === "tracking") window.location.href = `/track/${phone.id}`;
                    else setError("Subiri Admin akubali tracking.");
                  }} className="bg-blue-700 text-white px-3 py-2 rounded-xl text-sm font-bold">{isPaidPlan(plan) ? "Fungua Live Tracking" : "Lipa ili kufungua Live Tracking"}</button>
                  {isPaidPlan(plan) && <button onClick={() => { window.location.href = "/my-phones"; }} className="bg-gray-700 text-white px-3 py-2 rounded-xl text-sm font-bold">Historia Kamili</button>}
                </div>
              </article>
            );
          })}
          {phones.length === 0 && <p className="bg-gray-50 p-4 rounded-xl">Hujasajili simu bado.</p>}
          <button onClick={() => { window.location.href = "/register-phone"; }} className="w-full mt-2 bg-blue-700 text-white font-bold py-3 rounded-xl">+ Sajili Simu</button>
        </section>

        <section className="mt-6">
          <h2 className="font-bold text-lg">2. Ripoti Zangu za Simu Zilizopotea</h2>
          <div className="space-y-2 mt-3">
            {lostReports.map((report) => (
              <article key={report.id} className="bg-red-50 rounded-xl p-4">
                <p className="font-bold">{report.brand} {report.model || report.phoneModel}</p>
                <p className="text-sm">Hali: {report.status || "pending"} • {report.location || report.lastLocation || "Mahali hapajatajwa"}</p>
                <p className="text-xs text-gray-500">{formatTime(report.createdAt)}</p>
              </article>
            ))}
            {!lostReports.length && <p className="bg-gray-50 p-4 rounded-xl">Huna ripoti ya simu iliyopotea.</p>}
          </div>
          <button onClick={() => { window.location.href = "/report"; }} className="w-full mt-3 bg-red-600 text-white font-bold py-3 rounded-xl">Ripoti Simu Iliyopotea</button>
        </section>

        <section className="mt-6">
          <h2 className="font-bold text-lg">3. Arifa Zangu</h2>
          <div className="space-y-2 mt-3">
            {notifications.slice(0, 10).map((notification: any) => (
              <article key={notification.id} className="bg-gray-50 rounded-xl p-3">
                <p className="font-bold text-sm">{notification.title || "Arifa"}</p>
                <p className="text-sm">{notification.message || notification.desc || ""}</p>
                <p className="text-xs text-gray-500">{formatTime(notification.createdAt)}</p>
              </article>
            ))}
            {!notifications.length && <p className="bg-gray-50 p-4 rounded-xl">Hakuna arifa bado.</p>}
          </div>
          <button onClick={() => { window.location.href = "/notifications"; }} className="mt-2 text-blue-700 underline text-sm">Tazama arifa zote</button>
        </section>

        <section className="mt-6 bg-green-50 rounded-2xl p-4">
          <h2 className="font-bold text-lg">4. Hali ya Tracking</h2>
          <p className="text-xs text-gray-700 mt-1">Tracking hutuma location kutoka app iliyosakinishwa kwenye simu husika; si ufuatiliaji wa mtandao wa simu/carrier.</p>
          {trackingPhones.map((phone) => (
            <div key={phone.id} className="mt-3 bg-white p-3 rounded-xl">
              <p className="font-bold">{phone.brand} {phone.model || phone.phoneModel} • {phone.imei}</p>
              <p className="text-sm">{phone.trackingStatus === "active" ? "Tracking imeidhinishwa na Admin" : "Subiri Admin akubali tracking"}</p>
              {(phoneHistories[phone.id] || []).slice(0, isPaidPlan(plan) ? 20 : 1).map((point: any) => (
                <p key={point.id} className="text-xs mt-1">{formatTime(point.createdAt)} • {point.locationText || `${point.latitude}, ${point.longitude}`} • Betri: {point.battery ?? "-"}%</p>
              ))}
            </div>
          ))}
          {!trackingPhones.length && <p className="text-sm mt-2">Hakuna simu iliyoidhinishwa kwa tracking bado.</p>}
        </section>

        <section className="mt-6 border border-amber-300 bg-amber-50 rounded-2xl p-4">
          <h2 className="font-bold text-lg">5. Tahadhari za Usalama</h2>
          <button onClick={toggleSecurityAlerts} className={`mt-2 px-4 py-2 rounded-xl font-bold text-white ${securityAlertsEnabled ? "bg-green-700" : "bg-gray-500"}`}>
            Niarifu kuhusu hatari ya Email / Namba yangu: {securityAlertsEnabled ? "ON" : "OFF"}
          </button>
          {notifications.filter((notification: any) => notification.type === "security").slice(0, 5).map((alert: any) => (
            <p key={alert.id} className="mt-2 p-3 bg-white rounded-xl text-sm">{alert.title}: {alert.message} • {formatTime(alert.createdAt)}</p>
          ))}
          <p className="text-xs text-gray-600 mt-2">Mpango BURE: hadi arifa 3 za usalama kwa siku. Paid/Admin granted: bila kikomo. Hizi ni tahadhari za login za app hii tu.</p>
        </section>

        <div className="grid grid-cols-2 gap-3 mt-6">
          <button onClick={() => { window.location.href = "/found"; }} className="bg-gray-100 font-bold py-3 rounded-xl">Ripoti Nimeikuta</button>
          <button onClick={() => { window.location.href = "/search"; }} className="bg-gray-100 font-bold py-3 rounded-xl">Tafuta IMEI</button>
        </div>

        <div className="bg-gray-100 rounded-xl p-3 mt-5 text-xs text-gray-700">
          Akaunti + App iliyosakinishwa kwenye simu husika + Location Permission + Internet vinahitajika kwa heartbeat. App kuzimwa, kufutwa, simu kuzimwa au GPS kuzimwa huzuia location mpya kutumwa.
        </div>
      </div>

      {paywallPhone && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-5">
            <h2 className="font-bold text-xl">Lipa ili kufungua Live Tracking</h2>
            <p className="mt-2">Tuma malipo kwa namba <b>{PAYMENT_NUMBER}</b> (SIMU YANGU) kisha tuma uthibitisho hapa.</p>
            <p className="mt-2 font-bold">TSh {PAYMENT_AMOUNT}</p>
            <input value={paymentContact} onChange={(event) => setPaymentContact(event.target.value)} placeholder="Namba uliyotumia kulipia" className="w-full p-3 border rounded-xl mt-3" />
            <button disabled={requestLoading} onClick={submitPayment} className="w-full mt-3 bg-green-700 text-white font-bold py-3 rounded-xl">Nimemaliza Kulipa</button>
            <button disabled={requestLoading} onClick={requestFreeAccess} className="w-full mt-2 bg-blue-700 text-white font-bold py-3 rounded-xl">Omba Ruhusa BURE</button>
            <button onClick={() => setPaywallPhone(null)} className="w-full mt-2 bg-gray-100 font-bold py-3 rounded-xl">Funga</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, count }: { label: string; count: number }) {
  return <div className="bg-blue-50 rounded-2xl p-4 text-center shadow"><p className="text-3xl font-bold text-blue-900">{count}</p><p className="text-xs text-gray-500">{label}</p></div>;
}
