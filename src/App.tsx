import { lazy, Suspense, useEffect, type ReactElement } from "react";
import { useAuth } from "./context/AuthContext";
import LocationHeartbeat from "./components/LocationHeartbeat";
import { runAutoProtection } from "./lib/autoProtection";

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

  // MFUMO UNAFANYA KAZI KIUKWELI: Kila App ikifunguka na user ameingia, Mfumo unajihakiki wenyewe
  // Hata kama user hakutoka na kuingia tena - Login pekee haitoshi
  useEffect(() => {
    if (!user) return;
    // Mfumo unahakiki: kifaa kipya? eneo jipya? majaribio mengi? - bila kubonyeza chochote
    runAutoProtection(user).catch((e) => console.log("AutoProtection:", e));
  }, [user]);

  if (loading) return <div className="min-h-screen flex items-center justify-center">Inapakia...</div>;

  const withHeartbeat = (element: ReactElement) => (
    <Suspense fallback={<PageLoading />}>
      {user && <LocationHeartbeat />}
      {element}
    </Suspense>
  );

  // Neno "admin" LIMETOLEWA kwenye URL pia - sasa ni /command-center, sio /admin
  if (path === "/command-center") return <Suspense fallback={<PageLoading />}><AdminGuard /></Suspense>;
  if (path === "/command-center/map") return <Suspense fallback={<PageLoading />}><AdminLostMap /></Suspense>;
  if (path === "/command-center/pay") return <Suspense fallback={<PageLoading />}><AdminPaySettings /></Suspense>;
  if (path === "/command-center/api") return <Suspense fallback={<PageLoading />}><AdminApiSettings /></Suspense>;
  if (path === "/command-center/payments") return <Suspense fallback={<PageLoading />}><AdminApprovePayments /></Suspense>;
  // Redirect ya zamani - mtu akija na /admin, mpeleke /command-center kimya kimya
  if (path === "/admin" || path.startsWith("/admin/")) {
    window.location.href = path.replace("/admin", "/command-center");
    return <div className="min-h-screen flex items-center justify-center">Mfumo unahakiki...</div>;
  }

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

  return withHeartbeat(<Dashboard />);
}
