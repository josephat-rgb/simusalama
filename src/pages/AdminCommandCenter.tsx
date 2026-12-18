import { useEffect, useMemo, useState } from "react";
import { collection, doc, onSnapshot, updateDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { MapContainer, Marker, Popup, TileLayer } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { auth, db } from "../firebase";
import AdminIrisChat from "../components/ai/AdminIrisChat";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

type Tab = "overview" | "live" | "cases" | "users" | "shops" | "iris";

const statusLabel = (status?: string) => {
  if (status === "tracking") return "tracking";
  if (status === "found" || status === "recovered") return "found";
  if (status === "pending" || status === "lost" || !status) return "lost";
  if (status === "safe" || status === "registered") return "registered";
  return status;
};

const isCoordinate = (value: unknown) =>
  value !== null && value !== undefined && String(value).trim() !== "" && Number.isFinite(Number(value));

const hasGps = (latitude: unknown, longitude: unknown) =>
  isCoordinate(latitude) && isCoordinate(longitude);

const markerIcon = (status: string) => {
  const color = status === "found" ? "#16a34a"
    : status === "tracking" ? "#2563eb"
      : status === "registered" ? "#7c3aed" : "#dc2626";
  return L.divIcon({
    className: "",
    html: `<span style="display:block;width:18px;height:18px;border:3px solid white;border-radius:50%;background:${color};box-shadow:0 1px 5px #000"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
};

export default function AdminCommandCenter() {
  const [users, setUsers] = useState<any[]>([]);
  const [phones, setPhones] = useState<any[]>([]);
  const [shops, setShops] = useState<any[]>([]);
  const [liveLocationDocs, setLiveLocationDocs] = useState<any[]>([]);
  const [tab, setTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [locationFilter, setLocationFilter] = useState<"all" | "lost" | "tracking" | "found" | "registered">("all");
  const [locationSearch, setLocationSearch] = useState("");
  const [caseFilter, setCaseFilter] = useState<"all" | "lost" | "tracking" | "found" | "recovered">("all");

  useEffect(() => {
    let unsubscribeData: (() => void) | undefined;
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeData?.();
      unsubscribeData = undefined;
      if (!user || user.email !== ADMIN_EMAIL) {
        window.location.href = "/login";
        return;
      }
      setIsAdmin(true);
      const unsubUsers = onSnapshot(collection(db, "users"), (snap) =>
        setUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      );
      const unsubPhones = onSnapshot(collection(db, "lostPhones"), (snap) => {
        setPhones(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      });
      const unsubShops = onSnapshot(collection(db, "blockedShops"), (snap) =>
        setShops(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      );
      const unsubLiveLocations = onSnapshot(collection(db, "live_locations"), (snap) =>
        setLiveLocationDocs(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      );
      unsubscribeData = () => {
        unsubUsers();
        unsubPhones();
        unsubShops();
        unsubLiveLocations();
      };
    });
    return () => {
      unsubscribeData?.();
      unsubAuth();
    };
  }, []);

  const recovered = phones.filter((p) => p.status === "found" || p.status === "recovered").length;
  const tracking = phones.filter((p) => p.status === "tracking").length;
  const threats = shops.filter((p) => p.blocked !== false).length;

  const phoneLocations = useMemo(() => phones.map((phone) => {
    const matchingUser = users.find((u) => u.id === phone.userId);
    const liveLocation = liveLocationDocs.find((live) => live.id === phone.userId);
    const latitude = phone.latitude ?? phone.lat ?? liveLocation?.latitude ?? liveLocation?.lat ?? matchingUser?.latitude ?? matchingUser?.lat;
    const longitude = phone.longitude ?? phone.lng ?? liveLocation?.longitude ?? liveLocation?.lng ?? matchingUser?.longitude ?? matchingUser?.lng;
    return {
      ...phone,
      userName: phone.userName || matchingUser?.name || phone.userEmail || "Mtumiaji",
      latitude,
      longitude,
      locationName: phone.location || phone.lastLocation || liveLocation?.locationName || liveLocation?.lastLocation || matchingUser?.lastLocation || matchingUser?.location || phone.lastSeen || "Location haijawekwa",
      lastSeen: phone.lastSeen || liveLocation?.updatedAt || matchingUser?.updatedAt || phone.updatedAt || phone.createdAt,
      normalizedStatus: statusLabel(phone.status),
    };
  }), [phones, users, liveLocationDocs]);
  const liveLocations = useMemo(() => {
    const userLocations = users
      .filter((user) => user.lastLocation || user.location || user.latitude || user.longitude)
      .filter((user) => !phones.some((phone) => phone.userId === user.id))
      .map((user) => ({
        id: `user-${user.id}`,
        userName: user.name || user.displayName || user.email || "Mtumiaji",
        brand: "",
        model: "",
        phoneModel: "",
        imei: "-",
        latitude: user.latitude ?? user.lat,
        longitude: user.longitude ?? user.lng,
        locationName: user.lastLocation || user.location || "Location haijawekwa",
        lastSeen: user.updatedAt || user.lastSeen,
        normalizedStatus: "tracking",
      }));
    const watchedLocations = liveLocationDocs
      .filter((live) => !phoneLocations.some((phone) => phone.userId === live.id))
      .map((live) => ({
        id: `live-${live.id}`,
        userName: live.name || "Mtumiaji",
        brand: "",
        model: "",
        phoneModel: "",
        imei: "-",
        latitude: live.latitude ?? live.lat,
        longitude: live.longitude ?? live.lng,
        locationName: live.locationName || live.lastLocation || "Live GPS",
        lastSeen: live.updatedAt,
        normalizedStatus: "tracking",
      }));
    return [...phoneLocations, ...userLocations, ...watchedLocations];
  }, [phoneLocations, phones, users, liveLocationDocs]);

  const filteredLocations = liveLocations.filter((phone) => {
    if (locationFilter !== "all" && phone.normalizedStatus !== locationFilter) return false;
    const search = locationSearch.trim().toLowerCase();
    if (!search) return true;
    return String(phone.imei || "").toLowerCase().includes(search)
      || String(phone.userName || "").toLowerCase().includes(search)
      || String(phone.brand || "").toLowerCase().includes(search)
      || String(phone.model || "").toLowerCase().includes(search);
  });

  const filteredCases = phones.filter((phone) => caseFilter === "all"
    || (caseFilter === "recovered" ? phone.status === "recovered" : statusLabel(phone.status) === caseFilter));

  const formatTime = (value: any) => {
    if (!value) return "-";
    const date = value.toDate ? value.toDate() : new Date(value);
    return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString("sw-TZ");
  };

  const toggleShop = async (shop: any) => {
    await updateDoc(doc(db, "blockedShops", shop.id), {
      blocked: !shop.blocked,
      updatedAt: serverTimestamp(),
    });
  };

  const blockShop = async () => {
    const name = window.prompt("Jina la duka la kufunga");
    if (!name?.trim()) return;
    await setDoc(doc(collection(db, "blockedShops")), {
      name: name.trim(),
      blocked: true,
      createdAt: serverTimestamp(),
    });
  };

  if (loading) return <div className="min-h-screen bg-black text-white p-6 text-center">Inapakia Command Center...</div>;
  if (!isAdmin) return <div className="min-h-screen bg-black text-red-500 p-6 text-center font-bold">Huna ruhusa. Admin tu.</div>;

  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "live", label: "Live Locations" },
    { id: "cases", label: "All Cases" },
    { id: "users", label: "Users" },
    { id: "shops", label: "Shops" },
    { id: "iris", label: "Iris Admin" },
  ];

  return (
    <div className="min-h-screen bg-black text-white p-4">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-wider">SIMUSALAMA <span className="text-red-500">COMMAND CENTER</span></h1>
            <p className="text-xs text-gray-400">{ADMIN_EMAIL} • LIVE</p>
          </div>
          <button onClick={async () => { await signOut(auth); window.location.href = "/login"; }} className="bg-red-600 px-4 py-2 rounded-xl font-bold text-sm">Toka</button>
        </div>

        <div className="flex gap-2 mt-5 overflow-x-auto pb-2">
          {tabs.map((item) => (
            <button key={item.id} onClick={() => setTab(item.id)} className={`whitespace-nowrap px-4 py-2 rounded-xl text-sm font-bold ${tab === item.id ? "bg-red-600" : "bg-zinc-900 border border-zinc-800"}`}>
              {item.label}
            </button>
          ))}
        </div>

        {tab === "overview" && (
          <div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-4">
              {[
                ["Total Cases", phones.length, "text-white"],
                ["Watumiaji", users.length, "text-white"],
                ["Recovered", recovered, "text-green-400"],
                ["Tracking", tracking, "text-blue-400"],
                ["Threats Blocked", threats, "text-red-400"],
              ].map(([label, value, color]) => (
                <div key={String(label)} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-center">
                  <p className={`text-3xl font-bold ${color}`}>{value}</p>
                  <p className="text-xs text-gray-400 mt-1">{label}</p>
                </div>
              ))}
            </div>
            <div className="grid md:grid-cols-2 gap-4 mt-4">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <h2 className="font-bold">Live locations</h2>
                <p className="text-3xl font-bold text-green-400 mt-2">{liveLocations.length}</p>
                <button onClick={() => setTab("live")} className="mt-3 bg-red-600 px-4 py-2 rounded-xl text-sm font-bold">Fungua Live Locations</button>
              </div>
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <h2 className="font-bold">Kesi za hivi karibuni</h2>
                <div className="mt-3 space-y-2 max-h-64 overflow-y-auto">
                  {phones.slice(0, 8).map((phone) => (
                    <div key={phone.id} className="bg-zinc-950 p-3 rounded-xl text-sm">
                      <p className="font-bold">{phone.brand || ""} {phone.model || phone.phoneModel || "Simu"}</p>
                      <p className="text-xs text-gray-400">IMEI: {phone.imei || "-"} • {statusLabel(phone.status)}</p>
                    </div>
                  ))}
                  {phones.length === 0 && <p className="text-sm text-gray-500">Hakuna kesi bado.</p>}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "live" && (
          <div className="mt-4">
            <div className="flex flex-col md:flex-row gap-3">
              <input value={locationSearch} onChange={(e) => setLocationSearch(e.target.value)} placeholder="Tafuta kwa IMEI, jina au modeli" className="flex-1 p-3 rounded-xl bg-zinc-950 border border-zinc-700 outline-none" />
              <div className="flex gap-2 overflow-x-auto">
                {(["all", "lost", "tracking", "found", "registered"] as const).map((filter) => (
                  <button key={filter} onClick={() => setLocationFilter(filter)} className={`px-3 py-2 rounded-xl text-xs font-bold ${locationFilter === filter ? "bg-red-600" : "bg-zinc-900 border border-zinc-800"}`}>
                    {filter === "all" ? "Show All" : filter === "lost" ? "Lost Only" : filter === "tracking" ? "Tracking Only" : filter === "found" ? "Found" : "Registered"}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 mt-4">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <h2 className="font-bold">Ramani ya maeneo ndani ya mfumo</h2>
                <p className="text-sm text-gray-400 mt-1">Lost: nyekundu • Tracking: bluu • Found: kijani • Registered: zambarau</p>
                <div className="h-[420px] mt-3 rounded-xl overflow-hidden">
                  <MapContainer center={[-6.7924, 39.2083]} zoom={6} style={{ height: "100%", width: "100%" }}>
                    <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
                    {filteredLocations.filter((phone) => hasGps(phone.latitude, phone.longitude)).map((phone) => (
                      <Marker key={phone.id} position={[Number(phone.latitude), Number(phone.longitude)]} icon={markerIcon(phone.normalizedStatus)}>
                        <Popup>
                          <strong>{phone.userName}</strong><br />
                          {phone.brand || ""} {phone.model || phone.phoneModel || "Simu"}<br />
                          IMEI: {phone.imei || "-"}<br />
                          Mahali: {phone.locationName}<br />
                          Hali: {phone.normalizedStatus}<br />
                          Mwisho: {formatTime(phone.lastSeen)}
                        </Popup>
                      </Marker>
                    ))}
                  </MapContainer>
                </div>
                <p className="text-xs text-gray-400 mt-2">{filteredLocations.filter((phone) => hasGps(phone.latitude, phone.longitude)).length} kati ya {filteredLocations.length} rekodi zina GPS. Rekodi zisizo na GPS bado zinaonekana kwenye orodha hapa chini.</p>
              </div>
              <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
                {filteredLocations.map((phone) => (
                  <div key={phone.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                    <div className="flex justify-between gap-3">
                      <div>
                        <p className="font-bold">{phone.userName}</p>
                        <p className="text-sm text-gray-300">{phone.brand || ""} {phone.model || phone.phoneModel || "Simu"}</p>
                      </div>
                      <span className="h-fit px-2 py-1 rounded-full text-xs font-bold bg-zinc-800">{phone.normalizedStatus}</span>
                    </div>
                    <p className="text-xs text-gray-400 mt-2">IMEI: {phone.imei || "-"}</p>
                    <p className="text-xs text-gray-400">Last Location: {phone.locationName}</p>
                    {hasGps(phone.latitude, phone.longitude) ? (
                      <p className="text-xs text-gray-400">Lat/Lng: {phone.latitude}, {phone.longitude}</p>
                    ) : <p className="text-xs text-yellow-400 mt-1">Location text only - no GPS yet</p>}
                    <p className="text-xs text-gray-500 mt-1">Last Seen: {formatTime(phone.lastSeen)}</p>
                  </div>
                ))}
                {filteredLocations.length === 0 && <p className="text-sm text-gray-500 text-center py-8">Hakuna location zinazolingana na kichujio.</p>}
              </div>
            </div>
          </div>
        )}

        {tab === "cases" && (
          <div className="mt-4">
            <div className="flex gap-2 overflow-x-auto">
              {(["all", "lost", "tracking", "found", "recovered"] as const).map((filter) => (
                <button key={filter} onClick={() => setCaseFilter(filter)} className={`px-3 py-2 rounded-xl text-xs font-bold ${caseFilter === filter ? "bg-red-600" : "bg-zinc-900 border border-zinc-800"}`}>{filter === "all" ? "All" : filter}</button>
              ))}
            </div>
            <div className="grid md:grid-cols-2 gap-3 mt-4">
              {filteredCases.map((phone) => (
                <div key={phone.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                  <p className="font-bold">{phone.brand || ""} {phone.model || phone.phoneModel || "Simu"}</p>
                  <p className="text-sm text-gray-400">IMEI: {phone.imei || "-"}</p>
                  <p className="text-sm text-gray-400">Mahali: {phone.location || phone.lastLocation || phone.lastSeen || "-"}</p>
                  <p className="text-sm text-gray-400">Status: {statusLabel(phone.status)}</p>
                  <p className="text-sm text-gray-400">User ID: {phone.userId || "-"}</p>
                </div>
              ))}
              {filteredCases.length === 0 && <p className="text-sm text-gray-500">Hakuna kesi.</p>}
            </div>
          </div>
        )}

        {tab === "users" && (
          <div className="grid md:grid-cols-2 gap-3 mt-4">
            {users.map((user) => (
              <div key={user.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
                <p className="font-bold">{user.name || user.displayName || "Hana jina"}</p>
                <p className="text-sm text-gray-400">{user.email || "-"}</p>
                <p className="text-sm text-gray-400">Phone: {user.phone || "-"}</p>
                <p className="text-sm text-gray-400">Role: {user.role || (user.email === ADMIN_EMAIL ? "admin" : "user")}</p>
                <p className="text-sm text-gray-400">Location: {user.lastLocation || user.location || "-"}</p>
                {user.latitude && user.longitude && <p className="text-xs text-gray-500">Lat/Lng: {user.latitude}, {user.longitude}</p>}
              </div>
            ))}
            {users.length === 0 && <p className="text-sm text-gray-500">Hakuna watumiaji.</p>}
          </div>
        )}

        {tab === "shops" && (
          <div className="mt-4">
            <button onClick={blockShop} className="bg-red-600 px-4 py-3 rounded-xl font-bold text-sm">+ Block Shop</button>
            <div className="grid md:grid-cols-2 gap-3 mt-4">
              {shops.map((shop) => (
                <div key={shop.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex justify-between items-center">
                  <div>
                    <p className="font-bold">{shop.name || "Duka lisilotajwa"}</p>
                    <p className="text-xs text-gray-400">{shop.blocked ? "Imefungwa" : "Haijafungwa"}</p>
                  </div>
                  <button onClick={() => toggleShop(shop)} className={`px-3 py-2 rounded-xl text-sm font-bold ${shop.blocked ? "bg-green-600" : "bg-red-600"}`}>{shop.blocked ? "Unblock" : "Block"}</button>
                </div>
              ))}
              {shops.length === 0 && <p className="text-sm text-gray-500">Hakuna maduka yaliyofungwa.</p>}
            </div>
          </div>
        )}

        {tab === "iris" && <AdminIrisChat phones={phones} users={users} shops={shops} />}
      </div>
    </div>
  );
}
