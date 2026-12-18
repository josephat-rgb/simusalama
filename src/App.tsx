import React, { useState } from "react";
import Login from "./components/auth/Login";
import Register from "./components/auth/Register";
import Home from "./components/home/Home";
import CheckIMEI from "./components/phones/CheckIMEI";
import ReportLost from "./components/phones/ReportLost";
import ReportFound from "./components/phones/ReportFound";
import LostPhonesList from "./components/phones/LostPhonesList";
import FoundPhonesList from "./components/phones/FoundPhonesList";
import Tracking from "./components/phones/Tracking";
import MapView from "./components/phones/MapView";
import MyPhones from "./components/users/MyPhones";
import Profile from "./components/users/Profile";
import Notifications from "./components/users/Notifications";
import Settings from "./components/users/Settings";
import IrisChat from "./components/UserIrisChat";
import AdminGuard from "./components/admin/AdminGuard";
import Dashboard from "./components/users/Dashboard";
import Payment from "./components/payments/Payment";
import AdminPaySettings from "./components/admin/AdminPaySettings";

export default function App() {
  const [page, setPage] = useState("home");

  // Kama link ni /admin, fungua Admin moja kwa moja bila bottom nav
  if (window.location.pathname === "/admin") {
    return <AdminGuard />;
  }
  if (window.location.pathname === "/admin/pay-settings") {
    return <AdminPaySettings />;
  }

  return (
    <div>
      {page === "home" && <Home />}
      {page === "login" && <Login />}
      {page === "register" && <Register />}
      {page === "check" && <CheckIMEI />}
      {page === "lost" && <ReportLost />}
      {page === "found" && <ReportFound />}
      {page === "lostlist" && <LostPhonesList />}
      {page === "foundlist" && <FoundPhonesList />}
      {page === "track" && <Tracking />}
      {page === "map" && <MapView />}
      {page === "myphones" && <MyPhones />}
      {page === "profile" && <Profile />}
      {page === "notifs" && <Notifications />}
      {page === "settings" && <Settings />}
      {page === "iris" && <IrisChat />}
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
