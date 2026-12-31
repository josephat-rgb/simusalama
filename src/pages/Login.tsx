import { useState } from "react";
import { apiUrl } from "../api";
import { useLanguage } from "../context/LanguageContext";
import { reload, signInWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc, getDoc, serverTimestamp } from "firebase/firestore";
import { auth, db, getAppCheckToken } from "../firebase";
import { runAutoProtectionCheck } from "../lib/autoProtection";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";
const DEVICE_KEY = "SIMU_YANGU_LOGIN_DEVICE_ID";

async function reportFailedLoginAttempt(email: string) {
  try {
    let appCheckToken = "";
    try { appCheckToken = await getAppCheckToken() || ""; }
    catch (tokenError) { console.warn("App Check token unavailable for failed-login telemetry.", tokenError); }
    await fetch(apiUrl("/api/security-failed-login"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(appCheckToken ? { "X-Firebase-AppCheck": appCheckToken } : {}),
      },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
      keepalive: true,
    });
  } catch (securityError) {
    console.warn("Failed-login security telemetry could not be submitted.", securityError);
  }
}

function getDeviceId() {
  let deviceId = localStorage.getItem(DEVICE_KEY);
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, deviceId);
  }
  return deviceId;
}

async function recordLoginSecurityEvents(user: any) {
  const profileRef = doc(db, "users", user.uid);
  const profileSnapshot = await getDoc(profileRef);
  const savedProfile = profileSnapshot.data() || {};
  const profile: any = {
    ...savedProfile,
    name: savedProfile.name || savedProfile.displayName || user.displayName || user.email?.split("@")[0] || "Mteja",
    displayName: savedProfile.displayName || user.displayName || savedProfile.name || user.email?.split("@")[0] || "Mteja",
    email: savedProfile.email || user.email || "",
  };
  const deviceId = getDeviceId();
  const knownDevices: string[] = Array.isArray(profile.knownLoginDevices) ? profile.knownLoginDevices : [];
  const events: Array<() => Promise<void>> = [];

  if (knownDevices.length > 0 && !knownDevices.includes(deviceId)) {
    events.push(async () => { await runAutoProtectionCheck(user.uid, profile, "new_device", "Browser au app fingerprint ambayo haikuwahi kuonekana kwenye akaunti hii. Hii ni ishara ya kifaa kipya, si uthibitisho wa kifaa halisi."); });
  }

  let loginCoordinates: { latitude: number; longitude: number } | null = null;
  if (navigator.geolocation && navigator.permissions) {
    try {
      const permission = await navigator.permissions.query({ name: "geolocation" });
      if (permission.state === "granted") {
        loginCoordinates = await new Promise((resolve) => navigator.geolocation.getCurrentPosition(
          (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
          () => resolve(null),
          { maximumAge: 60_000, timeout: 5000 },
        ));
      }
    } catch (error) {
      console.warn("Could not check login location", error);
    }
  }
  const isNewLocation = loginCoordinates && profile.lastLoginLatitude !== undefined
    && (Math.abs(loginCoordinates.latitude - profile.lastLoginLatitude) > 0.1
      || Math.abs(loginCoordinates.longitude - profile.lastLoginLongitude) > 0.1);
  if (isNewLocation) {
    events.push(async () => { await runAutoProtectionCheck(user.uid, profile, "new_location", "Kuingia kutoka eneo tofauti na login ya awali. Eneo halisi halijaambatanishwa na tahadhari."); });
  }

  await setDoc(profileRef, {
    knownLoginDevices: [...new Set([...knownDevices, deviceId])],
    lastLoginAt: serverTimestamp(),
    ...(loginCoordinates ? {
      lastLoginLatitude: loginCoordinates.latitude,
      lastLoginLongitude: loginCoordinates.longitude,
    } : {}),
  }, { merge: true });

  for (const createEvent of events) {
    try {
      await createEvent();
    } catch (securityError) {
      console.error("Could not create security alert", securityError);
    }
  }
}

export default function Login() {
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError("Jaza Email na Password kwanza");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const userCred = await signInWithEmailAndPassword(auth, email.trim(), password);
        // Firebase Authentication is the canonical verification source. Refresh it
        // after sign-in so a verification completed in the Android app is not
        // judged from a stale cached User object on another client.
        await reload(userCred.user);
        await userCred.user.getIdToken(true);
        if (!userCred.user.emailVerified) {
          window.location.href = "/verify-email";
          return;
        }
        // Repair older/stale Firestore profile mirrors from the trusted Auth state.
        await setDoc(doc(db, "users", userCred.user.uid), {
          uid: userCred.user.uid,
          email: userCred.user.email || email.trim(),
          emailVerified: true,
          emailVerifiedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }, { merge: true });
        const snap = await getDoc(doc(db, "users", userCred.user.uid));
        if (snap.exists() && snap.data().blocked) {
          await auth.signOut();
          setError("Account yako imefungwa. Wasiliana na Admin.");
          setLoading(false);
          return;
        }
        await recordLoginSecurityEvents(userCred.user).catch((securityError) => {
          console.error("Security event recording failed", securityError);
        });
      if (userCred.user.email === ADMIN_EMAIL) {
        window.location.href = "/admin";
      } else {
        const pendingPushRoute = sessionStorage.getItem("SIMUSALAMA_PENDING_PUSH_ROUTE");
        if (pendingPushRoute?.startsWith("/device-access?requestId=")) {
          sessionStorage.removeItem("SIMUSALAMA_PENDING_PUSH_ROUTE");
          window.location.href = pendingPushRoute;
        } else {
          window.location.href = "/dashboard";
        }
      }
    } catch (err: any) {
      if (["auth/invalid-credential", "auth/invalid-login-credentials", "auth/wrong-password", "auth/user-not-found"].includes(err?.code)) {
        await reportFailedLoginAttempt(email);
      }
      if (err.code === "auth/email-already-in-use") setError("Hii Email imeshajisajili. Bonyeza Ingia badala yake.");
      else if (err.code === "auth/weak-password") setError("Password ni fupi. Weka angalau herufi 6.");
      else if (err.code === "auth/invalid-credential") setError("Email au Password si sahihi");
      else if (err.code === "auth/invalid-email") setError("Email si sahihi. Angalia umeandika vizuri.");
      else setError("Email au Password si sahihi");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">{t("Simu Yangu")}</h1>
        <p className="text-center text-gray-500 mt-1">{t("Ingia Kwenye Akaunti Yako")}</p>
        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleLogin()} placeholder="Password" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          {error && <p className="text-red-600 text-center text-sm font-bold mb-3">{error}</p>}
          <button onClick={handleLogin} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50">
            {loading ? "Inaingia..." : "Ingia"}
          </button>
          <button
            type="button"
            onClick={() => { window.location.href = "/register"; }}
            className="w-full mt-4 border-2 border-blue-700 text-blue-800 font-bold py-3 rounded-xl bg-white"
          >
            Huna akaunti? Jisajili hapa
          </button>
        </div>
        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
