import { useEffect, useState, type ReactElement } from "react";
import { useAuth } from "./context/AuthContext";
import LocationHeartbeat from "./components/LocationHeartbeat";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Home from "./pages/Home";
import CheckIMEI from "./pages/CheckIMEI";
import ReportLostPhone from "./pages/ReportLostPhone";
import ReportFound from "./pages/ReportFound";
import LostPhonesList from "./pages/LostPhonesList";
import FoundPhonesList from "./pages/FoundPhonesList";
import Tracking from "./pages/Tracking";
import MapView from "./pages/MapView";
import MyPhones from "./pages/MyPhones";
import Profile from "./pages/Profile";
import Notifications from "./pages/Notifications";
import Settings from "./pages/Settings";
import UserIrisChat from "./components/ai/UserIrisChat";
import AdminGuard from "./pages/AdminGuard";
import AdminLostMap from "./pages/AdminLostMap";
import AdminApiSettings from "./pages/AdminApiSettings";
import AdminApprovePayments from "./pages/AdminApprovePayments";
import Dashboard from "./pages/Dashboard";
import Payment from "./pages/Payment";
import AdminPaySettings from "./pages/AdminPaySettings";
import RegisterPhone from "./pages/RegisterPhone";

export default function App() {
  const [page, setPage] = useState("home");
  const { user, loading } = useAuth();

  const path = window.location.pathname;
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      const register = () => {
      void navigator.serviceWorker.register("/sw.js").catch((error) => {
        console.error("Service worker registration failed", error);
      });
      };
      if (document.readyState === "complete") register();
      else window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);

  if (loading) return <div className="min-h-screen flex items-center justify-center">Inapakia...</div>;
  const withHeartbeat = (element: ReactElement) => <>{user && <LocationHeartbeat />}{element}</>;

  // Admin - fungua moja kwa moja bila bottom nav ya User
  if (path === "/admin") return <AdminGuard />;
  if (path === "/admin/map") return <AdminLostMap />;
  if (path === "/admin/pay") return <AdminPaySettings />;
  if (path === "/admin/api") return <AdminApiSettings />;
  if (path === "/admin/payments") return <AdminApprovePayments />;
  if (path === "/login") return user ? withHeartbeat(<Dashboard />) : <Login />;
  if (path === "/register") return user ? withHeartbeat(<Dashboard />) : <Register />;
  if (!user) return <Login />;
  if (path === "/dashboard") return withHeartbeat(<Dashboard />);
  if (path === "/profile") return withHeartbeat(<Profile />);
  if (path === "/settings") return withHeartbeat(<Settings />);
  if (path === "/notifications") return withHeartbeat(<Notifications />);
  if (path === "/my-phones") return withHeartbeat(<MyPhones />);
  if (path === "/register-phone") return withHeartbeat(<RegisterPhone />);
  if (path === "/report") return withHeartbeat(<ReportLostPhone />);
  if (path === "/found") return withHeartbeat(<ReportFound />);
  if (path === "/lost-list") return withHeartbeat(<LostPhonesList />);
  if (path === "/found-list") return withHeartbeat(<FoundPhonesList />);
  if (path === "/search" || path === "/check-imei") return withHeartbeat(<CheckIMEI />);
  if (path.startsWith("/track")) return withHeartbeat(<Tracking />);
  if (path === "/map") return withHeartbeat(<MapView />);
  if (path === "/payment") return withHeartbeat(<Payment />);
  if (path === "/iris") return withHeartbeat(<UserIrisChat />);
  if (path === "/") return withHeartbeat(<Dashboard />);

  return (
    <div>
      {page === "home" && <Home />}
      {page === "login" && <Login />}
      {page === "register" && <Register />}
      {page === "check" && <CheckIMEI />}
      {page === "lost" && <ReportLostPhone />}
      {page === "found" && <ReportFound />}
      {page === "lostlist" && <LostPhonesList />}
      {page === "foundlist" && <FoundPhonesList />}
      {page === "track" && <Tracking />}
      {page === "map" && <MapView />}
      {page === "myphones" && <MyPhones />}
      {page === "profile" && <Profile />}
      {page === "notifs" && <Notifications />}
      {page === "settings" && <Settings />}
      {page === "iris" && <UserIrisChat />}
      {page === "admin" && <AdminGuard />}
      {page === "dashboard" && <Dashboard />}
      {page === "payment" && <Payment />}

      <div className="fixed bottom-0 left-0 right-0 bg-white border-t shadow flex justify-around py-3 max-w-md mx-auto">
        <button onClick={() => setPage("home")} className="font-bold text-blue-800">🏠 Nyumbani</button>
        <button onClick={() => setPage("lostlist")} className="font-bold text-blue-800">📢 Zilizopotea</button>
        <button onClick={() => setPage("map")} className="font-bold text-blue-800">🗺️ Ramani</button>
        <button onClick={() => setPage("payment")} className="font-bold text-yellow-600">💰 Lipia</button>
        <button onClick={() => setPage("profile")} className="font-bold text-blue-800">👤 Mimi</button>
      </div>
    </div>
  );
}
