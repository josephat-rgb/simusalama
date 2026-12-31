import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { collection, doc, onSnapshot } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../firebase";

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

type Loc = {
  id: string;
  lat?: number;
  lng?: number;
  latitude?: number;
  longitude?: number;
  name?: string;
  updatedAt?: any;
  sharing?: boolean;
};

export default function LiveMap({ isAdmin = false }: { isAdmin?: boolean }) {
  const [user, setUser] = useState<any>(null);
  const [myLocation, setMyLocation] = useState<Loc | null>(null);
  const [allLocs, setAllLocs] = useState<Loc[]>([]);
  const [locError, setLocError] = useState("");

  useEffect(() => {
    return onAuthStateChanged(auth, (currentUser) => setUser(currentUser));
  }, []);

  // Maps are read-only consumers of the canonical movement-gated GPS stream.
  // They never start a second GPS watcher or write locations when a page opens.
  useEffect(() => {
    if (!user || isAdmin) return;
    return onSnapshot(
      doc(db, "live_locations", user.uid),
      (snapshot) => {
        if (!snapshot.exists()) {
          setMyLocation(null);
          setLocError("Hakuna location iliyorekodiwa bado. Ruhusu ufuatiliaji wa kifaa na usogeze simu angalau mita 20.");
          return;
        }
        const data = snapshot.data() as Omit<Loc, "id">;
        setMyLocation({ id: snapshot.id, ...data });
        setLocError("");
      },
      (error) => setLocError("Location haikuweza kusomwa: " + error.message),
    );
  }, [user, isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    return onSnapshot(
      collection(db, "live_locations"),
      (snapshot) => setAllLocs(snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as any) }))),
      (error) => setLocError("Locations hazikuweza kusomwa: " + error.message),
    );
  }, [isAdmin]);

  const validMyLocation = myLocation
    && Number.isFinite(Number(myLocation.latitude ?? myLocation.lat))
    && Number.isFinite(Number(myLocation.longitude ?? myLocation.lng));
  const myPos: [number, number] | null = validMyLocation
    ? [Number(myLocation!.latitude ?? myLocation!.lat), Number(myLocation!.longitude ?? myLocation!.lng)]
    : null;

  const validAdminLocations = allLocs.filter((item) =>
    Number.isFinite(Number(item.latitude ?? item.lat))
    && Number.isFinite(Number(item.longitude ?? item.lng)),
  );

  return (
    <div>
      <div className="mb-3">
        <p className="text-sm text-gray-600">
          Ramani hutumia location zinazorekodiwa baada ya simu kusogea angalau mita 20. Ikiwa simu imesimama, inaonyesha location ya mwisho iliyothibitishwa bila kutengeneza rekodi mpya.
        </p>
      </div>
      {locError && <p className="text-center text-sm text-amber-600 mb-2">{locError}</p>}
      <div className="h-[400px] w-full rounded-2xl overflow-hidden border-2">
        {(isAdmin ? validAdminLocations.length > 0 : myPos !== null) ? (
          <MapContainer
            center={isAdmin
              ? [Number(validAdminLocations[0].latitude ?? validAdminLocations[0].lat), Number(validAdminLocations[0].longitude ?? validAdminLocations[0].lng)]
              : myPos!}
            zoom={isAdmin ? 6 : 15}
            style={{ height: "100%", width: "100%" }}
          >
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {!isAdmin && myPos && (
              <Marker position={myPos}>
                <Popup>Location ya mwisho iliyorekodiwa baada ya movement ya mita 20.</Popup>
              </Marker>
            )}
            {isAdmin && validAdminLocations.map((location) => (
              <Marker
                key={location.id}
                position={[Number(location.latitude ?? location.lat), Number(location.longitude ?? location.lng)]}
              >
                <Popup>{location.name || location.id} — Location ya mwisho iliyorekodiwa</Popup>
              </Marker>
            ))}
          </MapContainer>
        ) : (
          <div className="h-full flex items-center justify-center bg-gray-100 text-sm text-gray-500">
            {isAdmin ? "Hakuna location iliyorekodiwa." : "Location itaonekana baada ya movement ya mita 20 na ruhusa ya ufuatiliaji."}
          </div>
        )}
      </div>
      {isAdmin && <p className="text-xs text-gray-500 text-center mt-2">Locations zilizorekodiwa: {validAdminLocations.length}</p>}
    </div>
  );
}
