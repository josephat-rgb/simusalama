import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { doc, setDoc, collection, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { auth } from "../firebase";

// Fix icon ya Leaflet
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

type Loc = { id: string; lat: number; lng: number; name?: string; updatedAt?: any };

export default function LiveMap({ isAdmin = false }: { isAdmin?: boolean }) {
  const [pos, setPos] = useState<[number, number]>([-6.7924, 39.2083]);
  const [allLocs, setAllLocs] = useState<Loc[]>([]);

  // 1. Tuma location yako live kwenda Firebase kila unaposogea
  useEffect(() => {
    if (!navigator.geolocation) return;
    const watch = navigator.geolocation.watchPosition(
      async (p) => {
        const newPos: [number, number] = [p.coords.latitude, p.coords.longitude];
        setPos(newPos);
        const user = auth.currentUser;
        if (user) {
          await setDoc(doc(db, "live_locations", user.uid), {
            lat: p.coords.latitude,
            lng: p.coords.longitude,
            name: user.displayName || user.email || "User",
            updatedAt: new Date(),
          });
        }
      },
      () => {},
      { enableHighAccuracy: true }
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, []);

  // 2. Admin anaona location za watu wote live
  useEffect(() => {
    if (!isAdmin) return;
    const unsub = onSnapshot(collection(db, "live_locations"), (snap) => {
      setAllLocs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
    });
    return () => unsub();
  }, [isAdmin]);

  return (
    <div className="h-[400px] w-full rounded-2xl overflow-hidden border-2">
      <MapContainer center={pos} zoom={15} style={{ height: "100%", width: "100%" }}>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {!isAdmin && (
          <Marker position={pos}>
            <Popup>Uko hapa sasa - Live Location</Popup>
          </Marker>
        )}
        {isAdmin && allLocs.map((l) => (
          <Marker key={l.id} position={[l.lat, l.lng]}>
            <Popup>{l.name} - Yuko hapa live</Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
