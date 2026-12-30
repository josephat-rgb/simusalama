import { useEffect, useState } from "react";
import { apiUrl } from "../api";
import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { auth, db, getAppCheckToken } from "../firebase";
import { MapContainer, Marker, Popup, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";

type Phone = { id: string; userId?: string; ownerId?: string; imei?: string; brand?: string; model?: string; phoneModel?: string; trackingConsent?: string; trackingStatus?: string; trackingDeviceId?: string; trackingConsentDeviceId?: string; latitude?: number; longitude?: number; location?: string; lastSeen?: any; status?: string };
type Point = { id: string; phoneId?: string; latitude?: number; longitude?: number; locationText?: string; battery?: number | null; accuracy?: number | null; createdAt?: any; capturedAt?: any; trackingDeviceId?: string; trackingConsent?: string; trackingConsentDeviceId?: string; trackingStatus?: string };

const timeValue = (value: any) => {
  const date = value?.toDate ? value.toDate() : new Date(value || 0);
  return Number.isFinite(date.getTime()) ? date.getTime() : 0;
};
const formatTime = (value: any) => value
  ? new Date(timeValue(value)).toLocaleString("sw-TZ", { timeZone: "Africa/Dar_es_Salaam" })
  : "Muda haujulikani";

export default function RequestDeviceAccess() {
  const [imei, setImei] = useState("");
  const [phones, setPhones] = useState<Phone[]>([]);
  const [phone, setPhone] = useState<Phone | null>(null);
  const [history, setHistory] = useState<Point[]>([]);
  const [busy, setBusy] = useState(true);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState("");
  const [showExternalRequest, setShowExternalRequest] = useState(false);
  const [externalImei, setExternalImei] = useState("");
  const [requestBusy, setRequestBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const user = auth.currentUser;
      if (!user) { window.location.href = "/login"; return; }
      try {
        const [byUser, byOwner] = await Promise.all([
          getDocs(query(collection(db, "phones"), where("userId", "==", user.uid))),
          getDocs(query(collection(db, "phones"), where("ownerId", "==", user.uid))),
        ]);
        const unique = new Map<string, Phone>();
        [...byUser.docs, ...byOwner.docs].forEach((item) => unique.set(item.id, { id: item.id, ...item.data() } as Phone));
        if (active) setPhones([...unique.values()]);
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Imeshindikana kupakia vifaa vyako.");
      } finally { if (active) setBusy(false); }
    };
    void load();
    return () => { active = false; };
  }, []);

  const latest = history[0] || null;
  const hasPoint = Boolean(latest && Number.isFinite(Number(latest.latitude)) && Number.isFinite(Number(latest.longitude))
    && Math.abs(Number(latest.latitude)) <= 90 && Math.abs(Number(latest.longitude)) <= 180);
  const activeConsent = phone?.trackingConsent === "granted"
    && phone?.trackingStatus === "active"
    && Boolean(phone?.trackingDeviceId)
    && phone?.trackingConsentDeviceId === phone?.trackingDeviceId;

  const searchPhone = async () => {
    setSearching(true); setMessage(""); setPhone(null); setHistory([]);
    try {
      const match = phones.find((item) => String(item.imei || "").replace(/\D/g, "") === imei.trim());
      if (!match) { setMessage("IMEI hii haipo kwenye simu ulizosajili kwenye akaunti yako."); return; }
      setPhone(match);
      const ownerId = auth.currentUser?.uid;
      if (!ownerId) throw new Error("Kikao kimeisha. Ingia tena.");
      const snapshot = await getDocs(query(
        collection(db, "locationHistory"),
        where("phoneId", "==", match.id),
        where("userId", "==", ownerId),
        limit(100)
      ));
      const points = snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as Point))
        .filter((point) => Number.isFinite(Number(point.latitude)) && Number.isFinite(Number(point.longitude)))
        .sort((a, b) => timeValue(b.capturedAt || b.createdAt) - timeValue(a.capturedAt || a.createdAt));
      setHistory(points);
      if (!points.length) setMessage("Simu imesajiliwa, lakini bado hakuna GPS location iliyohifadhiwa kwa kifaa hiki.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Imeshindikana kusoma location history.");
    } finally { setSearching(false); }
  };

  const requestPermissionFromAnotherOwner = async () => {
    setRequestBusy(true); setMessage("");
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Ingia kwanza kwenye SimuSalama.");
      if (!/^\d{15}$/.test(externalImei)) throw new Error("IMEI lazima iwe na tarakimu 15.");
      const idToken = await user.getIdToken();
      let appCheck = "";
      try { appCheck = await getAppCheckToken() || ""; } catch { /* backend still applies identity and request checks */ }
      const response = await fetch(apiUrl("/api/device-push"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}`, ...(appCheck ? { "X-Firebase-AppCheck": appCheck } : {}) },
        body: JSON.stringify({ operation: "create-device-request-by-imei", imei: externalImei, requestType: "live-location" })
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        const errors: Record<string, string> = {
          phone_not_found: "Hakuna simu iliyosajiliwa yenye IMEI hiyo.",
          target_device_not_registered: "Kifaa lengwa hakijasajiliwa kwa usahihi.",
          target_app_not_registered_for_push: "Simu lengwa haijaunganisha au kuruhusu push notifications.",
          cannot_request_own_device: "Kwa simu yako mwenyewe, tumia historia ya location hapo juu; huhitaji kutuma ombi."
        };
        throw new Error(errors[result.error] || "Imeshindikana kutuma ombi.");
      }
      setMessage(result.delivery?.sent
        ? "Ombi la hiari limetumwa kwenye kifaa cha mmiliki. Location haitaanza hadi mmiliki akubali."
        : "Ombi limehifadhiwa, lakini push haijafika. Mmiliki atahitaji kufungua app.");
      setExternalImei("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Hitilafu imetokea.");
    } finally { setRequestBusy(false); }
  };

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white">
      <section className="mx-auto mt-8 max-w-3xl rounded-3xl border border-cyan-500/30 bg-slate-900 p-5 sm:p-7 shadow-2xl">
        <p className="text-sm font-bold tracking-widest text-cyan-300">SIMUSALAMA • LIVE LOCATION</p>
        <h1 className="mt-3 text-2xl font-extrabold">Taarifa za Location za Simu Zangu</h1>
        <p className="mt-2 text-slate-300">Weka IMEI ya simu iliyosajiliwa kwenye akaunti yako. Hapa unaona location zilizorekodiwa na mfumo; hakuna ombi jipya linalotumwa kwenye simu iliyopotea.</p>
        <form className="mt-6 flex flex-col gap-3 sm:flex-row" onSubmit={(event) => { event.preventDefault(); void searchPhone(); }}>
          <input inputMode="numeric" autoComplete="off" maxLength={15} value={imei} onChange={(event) => setImei(event.target.value.replace(/\D/g, "").slice(0, 15))} className="min-w-0 flex-1 rounded-xl border border-slate-600 bg-slate-800 p-4 text-white outline-none focus:border-cyan-400" placeholder="IMEI ya simu (tarakimu 15)" />
          <button disabled={busy || searching || imei.length !== 15} className="rounded-xl bg-cyan-500 px-6 py-4 font-bold text-slate-950 disabled:opacity-50">{searching ? "Inatafuta..." : "Angalia Location"}</button>
        </form>
        {busy && <p className="mt-4 text-cyan-200">Inapakia simu zilizosajiliwa...</p>}
        {message && <p role="status" className="mt-4 rounded-xl bg-slate-800 p-3 text-sm text-cyan-100">{message}</p>}
        {phone && (
          <div className="mt-6 space-y-4">
            <article className="rounded-2xl border border-slate-700 bg-slate-800 p-4">
              <h2 className="text-lg font-bold">{phone.brand || ""} {phone.model || phone.phoneModel || "Simu iliyosajiliwa"}</h2>
              <p className="mt-1 text-sm text-slate-300">IMEI: {phone.imei}</p>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-slate-400">Usajili</span><p className="font-semibold">{phone.status || "registered"}</p></div>
                <div><span className="text-slate-400">Ruhusa ya GPS</span><p className="font-semibold">{activeConsent ? "Imewashwa" : "Haijawashwa / imezimwa"}</p></div>
                <div><span className="text-slate-400">Location ya mwisho</span><p className="font-semibold">{latest ? formatTime(latest.capturedAt || latest.createdAt) : "Haijarekodiwa"}</p></div>
                <div><span className="text-slate-400">Idadi ya rekodi</span><p className="font-semibold">{history.length}</p></div>
              </div>
              {!activeConsent && <p className="mt-3 rounded-xl bg-amber-950/60 p-3 text-sm text-amber-200">GPS haitatuma location mpya kwa sasa. Ruhusa inapaswa kutolewa mapema kwenye simu yenyewe kupitia Simu Zangu; unaweza kuizima wakati wowote.</p>}
              {activeConsent && !hasPoint && <p className="mt-3 text-sm text-amber-200">Ruhusa ipo, lakini bado hakuna point mpya iliyopokelewa.</p>}
            </article>
            {hasPoint && (
              <div className="overflow-hidden rounded-2xl border border-cyan-500/30">
                <MapContainer center={[Number(latest!.latitude), Number(latest!.longitude)]} zoom={15} scrollWheelZoom className="h-72 w-full">
                  <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  <Marker position={[Number(latest!.latitude), Number(latest!.longitude)]}>
                    <Popup>{phone.brand} {phone.model}<br />{latest!.locationText || "Location ya mwisho"}<br />{formatTime(latest!.capturedAt || latest!.createdAt)}</Popup>
                  </Marker>
                </MapContainer>
              </div>
            )}
            <section className="space-y-2">
              <h3 className="font-bold text-cyan-200">Location History</h3>
              {history.map((point) => (
                <article key={point.id} className="rounded-xl bg-slate-800 p-3 text-sm">
                  <p className="font-semibold">{formatTime(point.capturedAt || point.createdAt)}</p>
                  <p className="text-slate-300">{point.locationText || "Location"}</p>
                  <p className="text-xs text-slate-400">Lat/Lng: {point.latitude}, {point.longitude} • Usahihi: {point.accuracy ?? "—"} m • Betri: {point.battery == null ? "—" : point.battery + "%"}</p>
                </article>
              ))}
              {!history.length && <p className="text-sm text-slate-400">Hakuna rekodi za location zilizohifadhiwa.</p>}
            </section>
          </div>
        )}
        <button type="button" onClick={() => setShowExternalRequest((value) => !value)} className="mt-5 w-full rounded-xl border border-cyan-700 p-3 font-semibold text-cyan-200">
          {showExternalRequest ? "Ficha ombi la kifaa cha mtu mwingine" : "Omba ruhusa kwa kifaa cha mtu mwingine (hiari)"}
        </button>
        {showExternalRequest && (
          <form className="mt-3 space-y-3 rounded-2xl border border-slate-700 bg-slate-800 p-4" onSubmit={(event) => { event.preventDefault(); void requestPermissionFromAnotherOwner(); }}>
            <p className="text-sm text-slate-300">Sehemu hii ni kwa kifaa cha mtu mwingine pekee. Kwa simu yako iliyosajiliwa na kuidhinishwa mapema, tumia historia ya location hapo juu—hakuna ombi jipya linalohitajika.</p>
            <input inputMode="numeric" maxLength={15} value={externalImei} onChange={(event) => setExternalImei(event.target.value.replace(/\D/g, "").slice(0, 15))} placeholder="IMEI ya kifaa kingine" className="w-full rounded-xl border border-slate-600 bg-slate-900 p-3 text-white" />
            <button disabled={requestBusy || externalImei.length !== 15} className="w-full rounded-xl bg-slate-700 p-3 font-bold disabled:opacity-50">{requestBusy ? "Inatuma..." : "Tuma ombi la hiari kwa mmiliki"}</button>
          </form>
        )}
        <button onClick={() => { window.location.href = "/dashboard"; }} className="mt-6 w-full rounded-xl border border-slate-600 p-3 font-semibold">Rudi Dashboard</button>
      </section>
    </main>
  );
}
