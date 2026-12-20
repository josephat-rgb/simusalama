import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../firebase";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isAdmin: boolean;
  isBlocked: boolean;
}

const AuthContext = createContext<AuthContextType>({ user: null, loading: true, isAdmin: false, isBlocked: false });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setIsAdmin(false);
        setIsBlocked(false);
        setLoading(false);
        return;
      }
      setIsAdmin(currentUser.email === ADMIN_EMAIL);
      // Angalia kama user amefungiwa na Admin. Hakikisha loading inafungwa
      // hata kama Firestore haipatikani au ruhusa imekataliwa.
      try {
        const snap = await getDoc(doc(db, "users", currentUser.uid));
        setIsBlocked(snap.exists() && snap.data().blocked === true);
      } catch (error) {
        console.error("Could not load user access profile", error);
        setIsBlocked(false);
      } finally {
        setLoading(false);
      }
    });
    return () => unsub();
  }, []);

  return <AuthContext.Provider value={{ user, loading, isAdmin, isBlocked }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
