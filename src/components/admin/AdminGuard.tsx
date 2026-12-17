import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../../firebase";
import AdminDashboard from "./AdminDashboard";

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

  if (checking) return <div className="p-6 text-center">Inahakiki ruhusa...</div>;

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-white p-6 flex flex-col items-center justify-center">
        <h1 className="text-2xl font-bold text-red-600">Huna Ruhusa!</h1>
        <p className="text-gray-500 mt-2 text-center">Ukurasa huu ni wa Admin pekee.</p>
        <button onClick={() => (window.location.href = "/login")} className="mt-4 bg-blue-700 text-white px-6 py-3 rounded-xl font-bold">
          Rudi Login
        </button>
      </div>
    );
  }

  return <AdminDashboard />;
}
