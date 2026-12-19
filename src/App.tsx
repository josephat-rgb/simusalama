import { lazy, Suspense, useEffect, useState, type ReactElement } from "react";
import { useAuth } from "./context/AuthContext";
import LocationHeartbeat from "./components/LocationHeartbeat";

const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const Home = lazy(() => import("./pages/Home"));
const CheckIMEI = lazy(() => import("./pages/CheckIMEI"));
const ReportLostPhone = lazy(() => import("./pages/ReportLostPhone"));
const ReportFound = lazy(() => import("./pages/ReportFound"));
const LostPhonesList = lazy(() => import("./pages/LostPhonesList"));
const FoundPhonesList = lazy(() => import("./pages/FoundPhonesList"));
const Tracking = lazy(() => import("./pages/Tracking"));
const MapView = lazy(() => import("./pages/MapView"));
const MyPhones = lazy(() => import("./pages/MyPhones"));
const Profile = lazy(() => import("./pages/Profile"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Settings = lazy(() => import("./pages/Settings"));
const UserIrisChat = lazy(() => import("./components/ai/UserIrisChat"));
const AdminGuard = lazy(() => import("./pages/AdminGuard"));
const AdminLostMap = lazy(() => import("./pages/AdminLostMap"));
const AdminApiSettings = lazy(() => import("./pages/AdminApiSettings"));
const AdminApprovePayments = lazy(() => import("./pages/AdminApprovePayments"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Payment = lazy(() => import("./pages/Payment"));
const AdminPaySettings = lazy(() => import("./pages/AdminPaySettings"));
const RegisterPhone = lazy(() => import("./pages/RegisterPhone"));
const WekaUlinzi = lazy(() => import("./pages/WekaUlinzi"));

function PageLoading() {
  return <div className="min-h-screen flex items-center justify-center">Inapakia ukurasa...</div>;
}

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
  const withHeartbeat = (element: ReactElement) => (
    <Suspense fallback={<PageLoading />}>
      {user && <LocationHeartbeat />}
      {element}
    </Suspense>
  );

  // Admin - fungua moja kwa moja bila bottom nav ya User
  if (path === "/admin") return <Suspense fallback={<PageLoading />}><AdminGuard /></Suspense>;
  if (path === "/admin/map") return <Suspense fallback={<PageLoading />}><AdminLostMap /></Suspense>;
  if (path === "/admin/pay") return <Suspense fallback={<PageLoading />}><AdminPaySettings /></Suspense>;
  if (path === "/admin/api") return <Suspense fallback={<PageLoading />}><AdminApiSettings /></Suspense>;
  if (path === "/admin/payments") return <Suspense fallback={<PageLoading />}><AdminApprovePayments /></Suspense>;
  if (path === "/login") return user ? withHeartbeat(<Dashboard />) : <Suspense fallback={<PageLoading />}><Login /></Suspense>;
  if (path === "/register") return user ? withHeartbeat(<Dashboard />) : <Suspense fallback={<PageLoading />}><Register /></Suspense>;
  if (!user) return <Suspense fallback={<PageLoading />}><Login /></Suspense>;
  if (path === "/dashboard") return withHeartbeat(<Dashboard />);
  if (path === "/profile") return withHeartbeat(<Profile />);
  if (path === "/settings") return withHeartbeat(<Settings />);
  if (path === "/notifications") return withHeartbeat(<Notifications />);
  if (path === "/my-phones") return withHeartbeat(<MyPhones />);
  if (path === "/register-phone") return withHeartbeat(<RegisterPhone />);
  if (path === "/weka-ulinzi") return withHeartbeat(<WekaUlinzi />);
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
