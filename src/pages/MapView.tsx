import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../firebase";
import SimuSalamaLoader from "../components/SimuSalamaLoader";
import LiveMap from "../components/LiveMap";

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

export default function MapView() {
  const { t } = useLanguage();
  const [phones, setPhones] = useState<any[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const snap = await getDocs(collection(db, "lostPhones"));
      setPhones(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter((p: any) => p.lat && p.lng));
      setLoading(false);
    };
    load();
  }, []);

  const shown = phones.filter(p => {
    if (filter === "lost") return p.status === "lost" || p.status === "pending";
    if (filter === "found") return p.status === "found";
    return true;
  });

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">{t("Ramani ya Simu")}</h1>
          <button onClick={() => window.location.href = "/dashboard"} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard")}</button>
        </div>
        <p className="text-gray-500 mt-1">Simu Zilizopotea na Zilizopatikana - {shown.length} kwenye Ramani</p>

        <div className="mt-5"><LiveMap /></div>

        <div className="rounded-2xl h-[400px] mt-6 shadow overflow-hidden border-2 border-blue-100">
          {loading ? <SimuSalamaLoader /> : (
            <MapContainer center={[-6.7924, 39.2083]} zoom={7} style={{ height: "100%", width: "100%" }}>
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              {shown.map(p => (
                <Marker key={p.id} position={[p.lat, p.lng]} icon={p.status === "found" ? greenIcon : redIcon}>
                  <Popup>
                    <b>{p.brand || ""} {p.model || "Simu"}</b><br />Mahali: {p.location || "-"}<br />Status: {p.status}<br />{p.reward ? `Zawadi: ${p.reward} TZS` : ""}
                  </Popup>
                </Marker>
              ))}
            </MapContainer>
          )}
        </div>

        <div className="flex gap-3 mt-4">
          <button onClick={() => setFilter("all")} className={`flex-1 font-bold py-3 rounded-xl text-sm ${filter === "all" ? "bg-blue-700 text-white" : "bg-blue-50 text-blue-900"}`}>{t("Zote")}</button>
          <button onClick={() => setFilter("lost")} className={`flex-1 font-bold py-3 rounded-xl text-sm ${filter === "lost" ? "bg-red-600 text-white" : "bg-red-100 text-red-800"}`}>{t("Zilizopotea")}</button>
          <button onClick={() => setFilter("found")} className={`flex-1 font-bold py-3 rounded-xl text-sm ${filter === "found" ? "bg-green-600 text-white" : "bg-green-100 text-green-800"}`}>{t("Zilizopatikana")}</button>
        </div>

        <p className="text-xs text-gray-500 text-center mt-3">🔴 Nyekundu = Imepotea • 🟢 Kijani = Imepatikana</p>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
