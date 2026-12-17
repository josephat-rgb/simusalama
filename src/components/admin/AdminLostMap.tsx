import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../../firebase";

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

export default function AdminLostMap() {
  const [phones, setPhones] = useState<any[]>([]);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, "lost_phones"), (snap) => {
      setPhones(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);

  return (
    <div className="max-w-md mx-auto bg-white min-h-screen p-4">
      <h1 className="text-xl font-bold text-red-600">🗺️ Map ya Simu Zilizopotea</h1>
      <p className="text-sm text-gray-500">Simu: {phones.length} - Nyekundu = iliyopotea</p>
      <div className="h-[500px] w-full rounded-2xl overflow-hidden border-2 mt-3">
        <MapContainer center={[-6.7924, 39.2083]} zoom={7} style={{ height: "100%", width: "100%" }}>
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {phones.map(p => (
            <Marker key={p.id} position={[p.lat, p.lng]} icon={redIcon}>
              <Popup>
                <b>{p.phoneModel}</b><br />IMEI: {p.imei}<br />Mwisho: {p.lastSeen}<br />Status: {p.status}<br />User: {p.userEmail}
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
    </div>
  );
}
