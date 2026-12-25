import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { collection, onSnapshot } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const redIcon = new L.Icon({
  iconUrl: "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png",
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34], shadowSize: [41, 41]
});

const greenIcon = new L.Icon({
  iconUrl: "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png",
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34], shadowSize: [41, 41]
});

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

export default function AdminLostMap() {
  const { t } = useLanguage();
  const [phones, setPhones] = useState<any[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!user || user.email !== ADMIN_EMAIL) {
        window.location.href = "/login";
        return;
      }
      setIsAdmin(true);
      const unsub = onSnapshot(collection(db, "lostPhones"), (snap) => {
        setPhones(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        setLoading(false);
      });
      return () => unsub();
    });
    return () => unsubAuth();
  }, []);

  if (loading) return <SimuSalamaLoader />;
  if (!isAdmin) return <div className="min-h-screen bg-black text-red-500 p-6 text-center font-bold">{t("Huna ruhusa ya kufikia ukurasa huu.")}</div>;

  // Simu zenye location tu ndizo zinaonekana kwenye Map - zingine hazina lat/lng
  const withLocation = phones.filter(p => p.lat && p.lng);
  const tracking = phones.filter(p => p.status === "tracking").length;

  return (
    <div className="min-h-screen bg-black text-white p-4">
      <div className="max-w-5xl mx-auto pb-32">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-xl font-bold tracking-wider">SIMUSALAMA <span className="text-red-500">COMMAND CENTER</span></h1>
            <p className="text-xs text-gray-400">Access Level: OMEGA • Global Tracking Map LIVE</p>
          </div>
          <button onClick={() => window.location.href = "/command-center"} className="bg-zinc-800 px-3 py-2 rounded-xl text-sm font-bold">{t("← Rudi")}</button>
        </div>

        <div className="grid grid-cols-3 gap-3 mt-5">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-center">
            <p className="text-3xl font-bold">{phones.length}</p>
            <p className="text-xs text-gray-400">Total Cases</p>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-center">
            <p className="text-3xl font-bold text-green-400">{tracking}</p>
            <p className="text-xs text-gray-400">Tracking LIVE</p>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-center">
            <p className="text-3xl font-bold text-red-500">{withLocation.length}</p>
            <p className="text-xs text-gray-400">{t("Kwenye Map")}</p>
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mt-4">
          <div className="flex justify-between">
            <h2 className="font-bold">🌍 Global Tracking Map LIVE</h2>
            <span className="text-xs bg-red-600 px-2 py-1 rounded-full font-bold">LIVE</span>
          </div>
          <p className="text-sm text-gray-400 mt-1">Simu: {phones.length} - Nyekundu = iliyopotea, Kijani = inafuatiliwa</p>
          <div className="h-[500px] w-full rounded-2xl overflow-hidden border-2 border-zinc-800 mt-3">
            <MapContainer center={[-6.7924, 39.2083]} zoom={7} style={{ height: "100%", width: "100%" }}>
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              {withLocation.map(p => (
                <Marker key={p.id} position={[p.lat, p.lng]} icon={p.status === "tracking" ? greenIcon : redIcon}>
                  <Popup>
                    <b>{p.brand} {p.model || p.phoneModel}</b><br />IMEI: {p.imei}<br />Mwisho: {p.location || p.lastSeen}<br />Status: {p.status}<br />User: {p.userEmail}
                  </Popup>
                </Marker>
              ))}
            </MapContainer>
          </div>
          {withLocation.length === 0 && <p className="text-center text-gray-500 text-sm mt-3">{t("Hakuna simu yenye location bado. Simu zitaonekana hapa baada ya ku-approve na kuweka lat/lng.")}</p>}
        </div>

        <div className="fixed bottom-4 right-4 w-[320px] max-w-[90vw] bg-zinc-900 border-2 border-red-600 rounded-2xl shadow-2xl overflow-hidden">
          <div className="bg-red-600 p-3 font-bold text-sm">🔴 Iris AI</div>
          <div className="p-3 text-sm bg-zinc-950">Boss, simu {withLocation.length} ziko LIVE kwenye Map sasa. Nyekundu ni zilizopotea, kijani ni zinafuatiliwa.</div>
        </div>
      </div>
    </div>
  );
}
