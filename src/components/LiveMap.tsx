import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { doc, setDoc, collection, onSnapshot, serverTimestamp } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../firebase";

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

type Loc = { id: string; lat: number; lng: number; name?: string; updatedAt?: any };

export default function LiveMap({ isAdmin = false }: { isAdmin?: boolean }) {
  const [pos, setPos] = useState<[number, number] | null>(null);
  const [allLocs, setAllLocs] = useState<Loc[]>([]);
  const [user, setUser] = useState<any>(null);
  const [locError, setLocError] = useState("");
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setUser(u));
    return () => unsub();
  }, []);

  // 1. Tuma location yako live kwenda Firebase kila unaposogea - kama umeingia tu
  useEffect(() => {
    if (!user || isAdmin || !sharing) return;
    if (!navigator.geolocation) {
      setLocError("Kifaa chako hakina GPS");
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      async (p) => {
        const newPos: [number, number] = [p.coords.latitude, p.coords.longitude];
        setPos(newPos);
        setLocError("");
        try {
          const updatedAt = serverTimestamp();
          await Promise.all([
            setDoc(doc(db, "live_locations", user.uid), {
              lat: p.coords.latitude,
              lng: p.coords.longitude,
              name: user.displayName || user.email || "User",
              sharing: true,
              updatedAt,
            }, { merge: true }),
            setDoc(doc(db, "users", user.uid), {
              latitude: p.coords.latitude,
              longitude: p.coords.longitude,
              lastLocation: `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`,
              updatedAt,
            }, { merge: true }),
          ]);
        } catch {
          setLocError("Eneo limepatikana lakini halijahifadhiwa. Ruhusa za Firestore zinahitajika.");
        }
      },
      () => { setLocError("Ruhusu Location kwenye kivinjari ili kushiriki eneo lako."); },
      { enableHighAccuracy: true }
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [user, isAdmin, sharing]);

  // 2. Admin anaona location za watu wote live
  useEffect(() => {
    if (!isAdmin) return;
    const unsub = onSnapshot(collection(db, "live_locations"), (snap) => {
      setAllLocs(snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })));
    });
    return () => unsub();
  }, [isAdmin]);

  return (
    <div>
      {!isAdmin && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-600">Ukiwasha, eneo lako la GPS litaonekana kwa Admin kwenye ramani ya mfumo.</p>
          <button onClick={() => setSharing((value) => !value)} className={`px-4 py-2 rounded-xl text-sm font-bold text-white ${sharing ? "bg-red-600" : "bg-blue-700"}`}>
            {sharing ? "Zima kushiriki eneo" : "Washa kushiriki eneo"}
          </button>
        </div>
      )}
      {locError && <p className="text-center text-sm text-red-600 mb-2">{locError}</p>}
      <div className="h-[400px] w-full rounded-2xl overflow-hidden border-2">
        {pos ? (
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
        ) : (
          <div className="h-full flex items-center justify-center bg-gray-100 text-sm text-gray-500">
            {isAdmin ? "Hakuna GPS ya kuonyesha." : "Washa kushiriki eneo ili kuona GPS yako kwenye ramani."}
          </div>
        )}
      </div>
      {isAdmin && <p className="text-xs text-gray-500 text-center mt-2">Watu Live sasa: {allLocs.length}</p>}
    </div>
  );
}
