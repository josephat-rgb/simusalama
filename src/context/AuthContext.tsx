import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import { doc, getDoc, getDocFromCache } from "firebase/firestore";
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
    let active = true;
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      if (!active) return;
      setUser(currentUser);
      if (!currentUser) {
        setIsAdmin(false);
        setIsBlocked(false);
        setLoading(false);
        return;
      }
      setIsAdmin(currentUser.email === ADMIN_EMAIL);

      // Render the signed-in app immediately. Check cached access data first,
      // then refresh from the server without holding every route behind a
      // potentially slow mobile network request.
      try {
        const cached = await getDocFromCache(doc(db, "users", currentUser.uid));
        if (active) setIsBlocked(cached.exists() && cached.data().blocked === true);
      } catch {
        // A cache miss is normal on a fresh install or first sign-in.
      } finally {
        if (active) setLoading(false);
      }

      void getDoc(doc(db, "users", currentUser.uid)).then((snap) => {
        if (active) setIsBlocked(snap.exists() && snap.data().blocked === true);
      }).catch((error) => {
        console.error("Could not refresh user access profile", error);
      });
    });
    return () => { active = false; unsub(); };
  }, []);

  return <AuthContext.Provider value={{ user, loading, isAdmin, isBlocked }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
