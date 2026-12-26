import { lazy, Suspense, useEffect, type ReactElement } from "react";
import { Capacitor } from "@capacitor/core";
import { useAuth } from "./context/AuthContext";
import LocationHeartbeat from "./components/LocationHeartbeat";
import SimuSalamaLoader from "./components/SimuSalamaLoader";

const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail"));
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
const DeviceAccessRequest = lazy(() => import("./pages/DeviceAccessRequest"));
const RequestDeviceAccess = lazy(() => import("./pages/RequestDeviceAccess"));

function PageLoading() {
  return <SimuSalamaLoader />;
}

export default function App() {
  const { user, loading } = useAuth();
  const path = window.location.pathname;

  useEffect(() => {
    // Native APK updates are managed only by CapacitorUpdater; never register the PWA worker here.
    if (Capacitor.isNativePlatform()) return;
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

  if (loading) return <SimuSalamaLoader />;

  const withHeartbeat = (element: ReactElement) => (
    <Suspense fallback={<PageLoading />}>
      {user && <LocationHeartbeat />}
      {element}
    </Suspense>
  );

  // Neno "admin" LIMETOLEWA kwenye URL pia - sasa ni /command-center, sio /admin
  if (path === "/admin" || path === "/command-center") return <Suspense fallback={<PageLoading />}><AdminGuard /></Suspense>;
  if (path === "/command-center/map") return <Suspense fallback={<PageLoading />}><AdminLostMap /></Suspense>;
  if (path === "/command-center/pay") return <Suspense fallback={<PageLoading />}><AdminPaySettings /></Suspense>;
  if (path === "/command-center/api") return <Suspense fallback={<PageLoading />}><AdminApiSettings /></Suspense>;
  if (path === "/command-center/payments") return <Suspense fallback={<PageLoading />}><AdminApprovePayments /></Suspense>;

  if (path === "/verify-email") return user ? <Suspense fallback={<PageLoading />}><VerifyEmail /></Suspense> : <Suspense fallback={<PageLoading />}><Login /></Suspense>;
  if (path === "/login") return user ? withHeartbeat(<Dashboard />) : <Suspense fallback={<PageLoading />}><Login /></Suspense>;
  if (path === "/register") return <Suspense fallback={<PageLoading />}><Register /></Suspense>;
  if (!user) return <Suspense fallback={<PageLoading />}><Login /></Suspense>;
  if (path === "/dashboard") return withHeartbeat(<Dashboard />);
  if (path === "/profile") return withHeartbeat(<Profile />);
  if (path === "/settings") return withHeartbeat(<Settings />);
  if (path === "/notifications") return withHeartbeat(<Notifications />);
  if (path === "/device-access") return withHeartbeat(<DeviceAccessRequest />);
  if (path === "/request-access") return withHeartbeat(<RequestDeviceAccess />);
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
