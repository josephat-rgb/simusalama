import { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { collection, doc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../firebase";
import { isValidImei } from "../lib/imei";
import { getTrackingDeviceId } from "../lib/trackingDevice";

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

type Phone = { id: string; imei: string; brand?: string; model?: string; status?: string; trackingDeviceId?: string; liveLocationConsent?: boolean };

export default function LiveMap() {
  const [user, setUser] = useState<any>(null);
  const [phones, setPhones] = useState<Phone[]>([]);
  const [selectedPhoneId, setSelectedPhoneId] = useState("");
  const [pos, setPos] = useState<[number, number] | null>(null);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const selectedPhone = phones.find((phone) => phone.id === selectedPhoneId) || null;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => setUser(currentUser));
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) { setPhones([]); return; }
    let active = true;
    const load = async () => {
      try {
        const deviceId = getTrackingDeviceId();
        const snap = await getDocs(query(collection(db, "phones"), where("userId", "==", user.uid)));
        if (!active) return;
        const available = snap.docs.map((item) => ({ id: item.id, ...item.data() } as Phone))
          .filter((phone) => isValidImei(phone.imei) && phone.trackingDeviceId === deviceId
            && phone.status !== "blocked" && phone.status !== "found");
        setPhones(available);
        setSelectedPhoneId((current) => current && available.some((phone) => phone.id === current)
          ? current : available[0]?.id || "");
      } catch (error) {
        console.error("Could not load registered IMEI devices for live GPS sharing", error);
        setMessage("Imeshindikana kusoma simu zilizosajiliwa. Jaribu tena ukiwa online.");
      }
    };
    void load();
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!user || !selectedPhone) { setSharing(false); return; }
    setSharing(selectedPhone.liveLocationConsent === true);
  }, [user, selectedPhoneId, selectedPhone?.liveLocationConsent]);

  useEffect(() => {
    if (!user || !selectedPhone || !sharing) return;
    if (!navigator.geolocation) {
      setMessage("Kifaa hiki hakiungi mkono GPS.");
      return;
    }
    const watchId = navigator.geolocation.watchPosition(async (position) => {
      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;
      setPos([latitude, longitude]);
      setMessage("GPS inatuma eneo lako moja kwa moja. Kushiriki kunaweza kusimamishwa wakati wowote.");
      try {
        await setDoc(doc(db, "live_locations", user.uid), {
          userId: user.uid,
          phoneId: selectedPhone.id,
          imei: selectedPhone.imei,
          brand: selectedPhone.brand || "",
          model: selectedPhone.model || "",
          name: user.displayName || user.email || "User",
          lat: latitude,
          lng: longitude,
          latitude,
          longitude,
          accuracy: position.coords.accuracy,
          sharing: true,
          consent: true,
          source: "user-consented-live-gps",
          updatedAt: serverTimestamp(),
        }, { merge: true });
        await updateDoc(doc(db, "phones", selectedPhone.id), {
          latitude, longitude,
          location: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
          lastLocation: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
          lastSeen: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        console.error("Live GPS location could not be saved", error);
        setMessage("GPS imepatikana lakini haijahifadhiwa. Hakikisha ruhusa za Firestore zipo.");
      }
    }, (error) => {
      setMessage(error.code === 1
        ? "Hukuruhusu GPS. Washa ruhusa ya Location kwenye mipangilio ya simu/kivinjari."
        : "GPS haijapatikana. Hakikisha Location imewashwa na ujaribu tena.");
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    return () => navigator.geolocation.clearWatch(watchId);
  }, [user, selectedPhoneId, sharing]);

  const toggleSharing = async () => {
    if (!user || !selectedPhone || busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (sharing) {
        await updateDoc(doc(db, "phones", selectedPhone.id), {
          liveLocationConsent: false,
          liveLocationConsentRevokedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, "live_locations", user.uid), {
          userId: user.uid, phoneId: selectedPhone.id, imei: selectedPhone.imei,
          sharing: false, consent: false, updatedAt: serverTimestamp(),
        }, { merge: true });
        setPhones((items) => items.map((phone) => phone.id === selectedPhone.id ? { ...phone, liveLocationConsent: false } : phone));
        setSharing(false);
        setMessage("Kushiriki GPS kumesimamishwa. Kifaa hakitaonekana tena kama live.");
      } else {
        await new Promise<void>((resolve, reject) => navigator.geolocation.getCurrentPosition(
          () => resolve(),
          (error) => reject(new Error(error.code === 1 ? "Ruhusu Location kwanza kwenye simu yako." : "GPS haipatikani. Washa Location kisha jaribu tena.")),
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
        ));
        await updateDoc(doc(db, "phones", selectedPhone.id), {
          liveLocationConsent: true,
          liveLocationConsentAt: serverTimestamp(),
          liveLocationConsentVersion: 1,
          updatedAt: serverTimestamp(),
        });
        setPhones((items) => items.map((phone) => phone.id === selectedPhone.id ? { ...phone, liveLocationConsent: true } : phone));
        setSharing(true);
        setMessage("Ridhaa imehifadhiwa. GPS itatumwa ukiwa umefungua app na location pamoja na internet vikiwa ON.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Imeshindikana kubadilisha ruhusa ya GPS.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-cyan-200 bg-slate-950 p-4 text-white shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs font-bold tracking-widest text-cyan-300">GPS CONSENT & LIVE LOCATION</p><h2 className="text-xl font-bold">Shiriki GPS ya simu yako</h2></div>
        <span className={sharing ? "rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300" : "rounded-full bg-slate-700 px-3 py-1 text-xs font-bold text-slate-200"}>{sharing ? "GPS SHARING ON" : "GPS SHARING OFF"}</span>
      </div>
      <p className="mt-2 text-sm text-slate-300">Ni simu yako tu yenye IMEI iliyosajiliwa kwenye akaunti hii. Hakuna eneo linalotumwa bila ridhaa yako ya wazi; unaweza kuzima wakati wowote.</p>
      {phones.length > 0 ? <>
        <label className="mt-4 block text-xs font-semibold text-cyan-200">Chagua simu iliyosajiliwa (IMEI)</label>
        <select value={selectedPhoneId} onChange={(event) => { setSelectedPhoneId(event.target.value); setPos(null); }} disabled={busy || sharing} className="mt-1 w-full rounded-xl border border-slate-600 bg-slate-900 p-3 text-white">
          {phones.map((phone) => <option key={phone.id} value={phone.id}>{phone.brand || "Simu"} {phone.model || ""} • IMEI {phone.imei}</option>)}
        </select>
        <button type="button" onClick={() => void toggleSharing()} disabled={busy || !selectedPhone}
          className={sharing ? "mt-3 w-full rounded-xl bg-rose-600 px-4 py-3 font-bold text-white disabled:opacity-50" : "mt-3 w-full rounded-xl bg-cyan-600 px-4 py-3 font-bold text-slate-950 disabled:opacity-50"}>
          {busy ? "Inahifadhi..." : sharing ? "ZIMA GPS SHARING" : "NIMEKUBALI — WASHA GPS"}
        </button>
      </> : <div className="mt-4 rounded-xl bg-amber-500/10 p-3 text-sm text-amber-200">Hakuna simu yenye IMEI halali iliyosajiliwa kutoka kwenye app/kifaa hiki. Sajili simu kwanza, kisha rudi kuwasha GPS.</div>}
      {message && <p className="mt-3 text-sm text-cyan-100" role="status">{message}</p>}
      <div className="mt-4 h-[300px] overflow-hidden rounded-xl border border-cyan-700/60">
        {pos && sharing ? <MapContainer center={pos} zoom={16} scrollWheelZoom style={{ height: "100%", width: "100%" }}>
          <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <Marker position={pos}><Popup>GPS yako ya sasa • IMEI {selectedPhone?.imei}</Popup></Marker>
        </MapContainer> : <div className="flex h-full items-center justify-center bg-slate-900 px-5 text-center text-sm text-slate-400">{sharing ? "Inasubiri GPS coordinates halisi..." : "Ramani itaonyesha eneo lako baada ya wewe kukubali na kuwasha GPS."}</div>}
      </div>
      <p className="mt-2 text-xs text-slate-400">Live GPS inahitaji simu kuwa na Location ON, ruhusa ya kivinjari/app, na internet. Kwenye browser, masasisho yanaendelea wakati ukurasa/app iko wazi; background tracking hutegemea uwezo wa Android app na ruhusa zake.</p>
    </section>
  );
}
