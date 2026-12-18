import { useEffect, useState } from "react";
import { collection, getDocs, deleteDoc, doc, updateDoc } from "firebase/firestore";
import { signOut, onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../../firebase";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

export default function AdminDashboard() {
  const [users, setUsers] = useState<any[]>([]);
  const [phones, setPhones] = useState<any[]>([]);
  const [tab, setTab] = useState<"users" | "phones">("users");
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  const loadData = async () => {
    const usersSnap = await getDocs(collection(db, "users"));
    setUsers(usersSnap.docs.map(d => ({ id: d.id, ...d.data() })));
    const phonesSnap = await getDocs(collection(db, "lostPhones"));
    setPhones(phonesSnap.docs.map(d => ({ id: d.id, ...d.data() })));
    setLoading(false);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user || user.email !== ADMIN_EMAIL) {
        window.location.href = "/login";
        return;
      }
      setIsAdmin(true);
      loadData();
    });
    return () => unsub();
  }, []);

  const deletePhone = async (id: string) => {
    if (!confirm("Uhakika unataka kufuta hii simu?")) return;
    await deleteDoc(doc(db, "lostPhones", id));
    loadData();
  };

  const toggleBlock = async (user: any) => {
    await updateDoc(doc(db, "users", user.id), { blocked: !user.blocked });
    loadData();
  };

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  if (loading) return <div className="p-6 text-center">Inapakia Admin...</div>;
  if (!isAdmin) return <div className="p-6 text-center text-red-600 font-bold">Huna ruhusa. Hii ni kwa Admin tu.</div>;

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-3xl mx-auto">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">Admin - Simu Yangu</h1>
          <button onClick={handleLogout} className="bg-red-600 text-white px-4 py-2 rounded-xl font-bold text-sm">Toka</button>
        </div>

        <div className="grid grid-cols-2 gap-3 mt-5">
          <div className="bg-blue-50 rounded-2xl p-4 text-center shadow">
            <p className="text-3xl font-bold text-blue-900">{users.length}</p>
            <p className="text-sm text-gray-500">Watumiaji</p>
          </div>
          <div className="bg-blue-50 rounded-2xl p-4 text-center shadow">
            <p className="text-3xl font-bold text-blue-900">{phones.length}</p>
            <p className="text-sm text-gray-500">Simu Zilizoripotiwa</p>
          </div>
        </div>

        <div className="flex gap-2 mt-5">
          <button onClick={() => setTab("users")} className={`flex-1 py-3 rounded-xl font-bold ${tab === "users" ? "bg-blue-700 text-white" : "bg-gray-100"}`}>Watumiaji</button>
          <button onClick={() => setTab("phones")} className={`flex-1 py-3 rounded-xl font-bold ${tab === "phones" ? "bg-blue-700 text-white" : "bg-gray-100"}`}>Simu</button>
        </div>

        <div className="mt-4 space-y-3">
          {tab === "users" && users.map((u) => (
            <div key={u.id} className="bg-blue-50 rounded-2xl p-4 shadow flex justify-between items-center">
              <div>
                <p className="font-bold">{u.name || "Hana jina"}</p>
                <p className="text-sm text-gray-500">{u.email}</p>
                <p className="text-sm text-gray-500">{u.phone}</p>
                {u.blocked && <p className="text-red-600 text-xs font-bold">AMEFUNGWA</p>}
              </div>
              <button onClick={() => toggleBlock(u)} className={`px-3 py-2 rounded-xl text-white text-sm font-bold ${u.blocked ? "bg-green-600" : "bg-red-600"}`}>
                {u.blocked ? "Fungua" : "Fungia"}
              </button>
            </div>
          ))}

          {tab === "phones" && phones.map((p) => (
            <div key={p.id} className="bg-blue-50 rounded-2xl p-4 shadow flex justify-between items-center">
              <div>
                <p className="font-bold">{p.brand || ""} {p.model || "Simu"}</p>
                <p className="text-sm text-gray-500">IMEI: {p.imei || ""}</p>
                <p className="text-sm text-gray-500">Mahali: {p.location || ""}</p>
                <p className="text-sm text-gray-500">Mmiliki: {p.userEmail || ""}</p>
                <p className="text-sm text-gray-500">Status: {p.status || "lost"}</p>
              </div>
              <button onClick={() => deletePhone(p.id)} className="bg-red-600 text-white px-3 py-2 rounded-xl text-sm font-bold">Futa</button>
            </div>
          ))}

          {tab === "users" && users.length === 0 && <p className="text-center text-gray-500">Hakuna watumiaji bado</p>}
          {tab === "phones" && phones.length === 0 && <p className="text-center text-gray-500">Hakuna simu zilizoripotiwa bado</p>}
        </div>
      </div>
    </div>
  );
}
