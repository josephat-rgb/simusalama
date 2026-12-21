import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../firebase";
import AdminCommandCenter from "./AdminCommandCenter";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

export default function AdminGuard() {
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user && user.email === ADMIN_EMAIL) {
        setIsAdmin(true);
      } else {
        setIsAdmin(false);
      }
      setChecking(false);
    });
    return () => unsub();
  }, []);

  if (checking) return <div className="min-h-screen bg-black text-white p-6 text-center">Inahakiki ruhusa... • Identity verification...</div>;

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-black text-white p-6 flex flex-col items-center justify-center">
        <div className="bg-zinc-900 border border-red-900 rounded-2xl p-6 max-w-md w-full text-center">
          <h1 className="text-2xl font-bold text-red-500">⛔ Huna Ruhusa!</h1>
          <p className="text-gray-400 mt-2 text-center text-sm">Ukurasa huu umewekewa ruhusa maalum.<br/>Akaunti yenye ruhusa maalum pekee ndiyo inayoweza kuingia.</p>
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 mt-4 text-left text-sm">
            <p className="font-bold text-red-400">🔴 Iris AI</p>
            <p className="text-gray-300 mt-1">Boss sio wewe. Nime-mzuia mtu asiye na ruhusa kuingia Command Center.</p>
          </div>
          <button onClick={() => (window.location.href = "/login")} className="mt-4 bg-red-600 text-white px-6 py-3 rounded-xl font-bold w-full">
            Rudi Login
          </button>
        </div>
      </div>
    );
  }

  return <AdminCommandCenter />;
}
