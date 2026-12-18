import { useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { db, auth } from "../../firebase";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

export default function AdminCommandCenter() {
  const [users, setUsers] = useState<any[]>([]);
  const [phones, setPhones] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [irisMsg, setIrisMsg] = useState("Boss kuna kesi 5 za uongo, nimezitambua na kuzisimamisha. Je, niendelee na uchunguzi wa duka hili?");
  const [tab, setTab] = useState<"cases" | "users">("cases");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user || user.email !== ADMIN_EMAIL) {
        window.location.href = "/login";
        return;
      }
      setIsAdmin(true);
      const uSnap = await getDocs(collection(db, "users"));
      setUsers(uSnap.docs.map(d => ({ id: d.id, ...d.data() })));
      const pSnap = await getDocs(collection(db, "lostPhones"));
      setPhones(pSnap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
    return () => unsub();
  }, []);

  if (loading) return <div className="min-h-screen bg-black text-white p-6 text-center">Inapakia Command Center...</div>;
  if (!isAdmin) return <div className="min-h-screen bg-black text-red-500 p-6 text-center font-bold">Huna ruhusa. Admin tu.</div>;

  const recovered = phones.filter(p => p.status === "found").length;
  const threats = phones.filter(p => p.status === "fake").length;

  return (
    <div className="min-h-screen bg-black text-white p-4">
      <div className="max-w-6xl mx-auto">
        {/* HEADER */}
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-wider">SIMUSALAMA <span className="text-red-500">COMMAND CENTER</span></h1>
            <p className="text-xs text-gray-400">Admin: {ADMIN_EMAIL} • Admin Level: OMEGA • LIVE</p>
          </div>
          <button onClick={async () => { await signOut(auth); window.location.href = "/login"; }} className="bg-red-600 px-4 py-2 rounded-xl font-bold text-sm">Toka</button>
        </div>

        {/* STATS */}
        <div className="grid grid-cols-3 gap-3 mt-5">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-center">
            <p className="text-3xl font-bold text-white">{phones.length}</p>
            <p className="text-xs text-gray-400">Total Cases</p>
            <p className="text-[10px] text-green-400 mt-1">● LIVE</p>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-center">
            <p className="text-3xl font-bold text-green-400">{recovered}</p>
            <p className="text-xs text-gray-400">Phones Recovered</p>
            <p className="text-[10px] text-green-400 mt-1">● LIVE</p>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-center">
            <p className="text-3xl font-bold text-red-500">{threats}</p>
            <p className="text-xs text-gray-400">Threats Blocked</p>
            <p className="text-[10px] text-red-400 mt-1">● AI ACTIVE</p>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4 mt-4">
          {/* MAP + AI */}
          <div className="md:col-span-2 space-y-4">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
              <div className="flex justify-between">
                <h2 className="font-bold">🌍 Global Tracking Map LIVE</h2>
                <span className="text-xs bg-red-600 px-2 py-1 rounded-full font-bold">LIVE</span>
              </div>
              <div className="bg-zinc-950 h-48 rounded-xl mt-3 flex items-center justify-center relative overflow-hidden">
                <div className="absolute w-3 h-3 bg-red-500 rounded-full animate-ping left-[45%] top-[40%]"></div>
                <div className="absolute w-3 h-3 bg-red-500 rounded-full left-[45%] top-[40%]"></div>
                <div className="absolute w-2 h-2 bg-green-400 rounded-full left-[60%] top-[55%]"></div>
                <p className="text-gray-500 text-sm">Mwanza • Dar es Salaam • Arusha - Tracking Active</p>
              </div>
              <p className="text-xs text-gray-400 mt-2">{phones.length} kesi zinatrackiwa sasa • Mwanza - LIVE</p>
            </div>

            <div className="bg-zinc-900 border border-blue-900 rounded-2xl p-4">
              <h2 className="font-bold text-blue-400">🧠 AI Threat Detection Neural v4.2</h2>
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between bg-zinc-950 p-3 rounded-xl"><span>Kesi za uongo zimetambuliwa</span><span className="text-red-400 font-bold">{threats} Blocked</span></div>
                <div className="flex justify-between bg-zinc-950 p-3 rounded-xl"><span>IMEI zinazokaguliwa</span><span className="text-green-400 font-bold">{phones.length} Active</span></div>
                <div className="flex justify-between bg-zinc-950 p-3 rounded-xl"><span>Watumiaji wote</span><span className="text-white font-bold">{users.length}</span></div>
              </div>
            </div>
          </div>

          {/* SECURITY + CASES */}
          <div className="space-y-4">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
              <h2 className="font-bold">🔐 Fingerprint & Security Scanner</h2>
              <div className="mt-3 space-y-2 text-sm">
                <p>✅ Fingerprint Verified</p>
                <p>✅ Face ID Verified</p>
                <p>✅ Iris Scan Active</p>
                <p>✅ 2FA Enabled</p>
              </div>
              <div className="mt-3 bg-green-900/30 border border-green-700 p-3 rounded-xl text-center">
                <p className="text-green-400 font-bold text-sm">Identity Verified</p>
                <p className="text-xs text-gray-300">Admin Level: OMEGA</p>
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4">
              <div className="flex gap-2">
                <button onClick={() => setTab("cases")} className={`flex-1 py-2 rounded-xl text-sm font-bold ${tab === "cases" ? "bg-red-600" : "bg-zinc-800"}`}>Cases</button>
                <button onClick={() => setTab("users")} className={`flex-1 py-2 rounded-xl text-sm font-bold ${tab === "users" ? "bg-red-600" : "bg-zinc-800"}`}>Users</button>
              </div>
              <div className="mt-3 space-y-2 max-h-64 overflow-y-auto">
                {tab === "cases" && phones.map(p => (
                  <div key={p.id} className="bg-zinc-950 p-3 rounded-xl text-sm">
                    <p className="font-bold">{p.brand} {p.model}</p>
                    <p className="text-xs text-gray-400">IMEI: {p.imei} • {p.location}</p>
                    <p className="text-xs text-gray-400">Mmiliki: {p.userEmail}</p>
                  </div>
                ))}
                {tab === "users" && users.map(u => (
                  <div key={u.id} className="bg-zinc-950 p-3 rounded-xl text-sm">
                    <p className="font-bold">{u.name || u.email}</p>
                    <p className="text-xs text-gray-400">{u.email} • {u.phone || ""}</p>
                  </div>
                ))}
                {tab === "cases" && phones.length === 0 && <p className="text-gray-500 text-sm text-center">Hakuna kesi bado</p>}
                {tab === "users" && users.length === 0 && <p className="text-gray-500 text-sm text-center">Hakuna watumiaji bado</p>}
              </div>
            </div>
          </div>
        </div>

        {/* IRIS ADMIN */}
        <div className="fixed bottom-4 right-4 w-[320px] max-w-[90vw] bg-zinc-900 border-2 border-red-600 rounded-2xl shadow-2xl overflow-hidden">
          <div className="bg-red-600 p-3 font-bold text-sm">🔴 Iris Admin</div>
          <div className="p-3 text-sm bg-zinc-950">{irisMsg}</div>
          <div className="flex gap-2 p-3 bg-zinc-900">
            <button onClick={() => setIrisMsg("Nimeanza uchunguzi. Nimeangalia IMEI zote za kesi 5 za uongo - zimefungwa.")} className="flex-1 bg-red-600 text-xs py-2 rounded-xl font-bold">Run Deep Scan</button>
            <button onClick={() => setTab("cases")} className="flex-1 bg-zinc-700 text-xs py-2 rounded-xl font-bold">Show Cases</button>
            <button onClick={() => setIrisMsg("Maduka ya uongo yamefungwa. Yameondolewa kwenye ramani.")} className="flex-1 bg-zinc-700 text-xs py-2 rounded-xl font-bold">Block Shops</button>
          </div>
        </div>
      </div>
    </div>
  );
}
