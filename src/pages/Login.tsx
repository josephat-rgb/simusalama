import { useState } from "react";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile } from "firebase/auth";
import { doc, setDoc, getDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase";
import { notifySecurityEvent } from "../lib/notifications";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";
const FAILED_LOGIN_KEY = "SIMU_YANGU_FAILED_LOGINS_";
const DEVICE_KEY = "SIMU_YANGU_LOGIN_DEVICE_ID";

function getDeviceId() {
  let deviceId = localStorage.getItem(DEVICE_KEY);
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, deviceId);
  }
  return deviceId;
}

function recordFailedLogin(email: string) {
  const key = `${FAILED_LOGIN_KEY}${email.trim().toLowerCase()}`;
  const cutoff = Date.now() - 10 * 60 * 1000;
  const previous: number[] = JSON.parse(localStorage.getItem(key) || "[]");
  const attempts = [...previous.filter((time) => time >= cutoff), Date.now()];
  localStorage.setItem(key, JSON.stringify(attempts));
}

async function recordLoginSecurityEvents(user: any) {
  const profileRef = doc(db, "users", user.uid);
  const profileSnapshot = await getDoc(profileRef);
  const profile = profileSnapshot.data() || {};
  const deviceId = getDeviceId();
  const knownDevices: string[] = Array.isArray(profile.knownLoginDevices) ? profile.knownLoginDevices : [];
  const events: Array<() => Promise<void>> = [];

  if (knownDevices.length > 0 && !knownDevices.includes(deviceId)) {
    // REKEBISHO 1: Line 37 - tumia async wrapper ili irudishe void, sio {sent}
    events.push(async () => { await notifySecurityEvent(
      user.uid,
      profile,
      "Kuingia kutoka kifaa kipya",
      "Akaunti yako imeingia kutoka kifaa ambacho hakijawahi kutumika kwenye akaunti hii.",
    ); });
  }

  const failuresKey = `${FAILED_LOGIN_KEY}${(user.email || "").toLowerCase()}`;
  const attempts: number[] = JSON.parse(localStorage.getItem(failuresKey) || "[]");
  const recentAttempts = attempts.filter((time) => time >= Date.now() - 10 * 60 * 1000);
  if (recentAttempts.length >= 5) {
    // REKEBISHO 2: Line 49 - hapa pia
    events.push(async () => { await notifySecurityEvent(
      user.uid,
      profile,
      "Majaribio mengi ya kuingia",
      `Majaribio ${recentAttempts.length} yasiyofanikiwa yalionekana ndani ya dakika 10.`,
    ); });
  }
  localStorage.removeItem(failuresKey);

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
    // REKEBISHO 3: Line 77 - hapa pia
    events.push(async () => { await notifySecurityEvent(
      user.uid,
      profile,
      "Kuingia kutoka eneo jipya",
      "Akaunti yako imeingia kutoka eneo tofauti na login ya awali. Eneo halisi halijaambatanishwa na tahadhari.",
    ); });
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
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [isNew, setIsNew] = useState(false);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError("Jaza Email na Password kwanza");
      return;
    }
    if (isNew && !name.trim()) {
      setError("Weka Jina lako kwanza");
      return;
    }
    setLoading(true);
    setError("");
    try {
      if (isNew) {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: name.trim() });
        await setDoc(doc(db, "users", cred.user.uid), {
          name: name.trim(), email: email.trim(), phone,
          blocked: false,
          plan: "free",
          paymentStatus: "pending",
          securityAlertsOn: true,
          createdAt: serverTimestamp()
        });
        if (email.trim() === ADMIN_EMAIL) window.location.href = "/admin";
        else window.location.href = "/dashboard";
      } else {
        const userCred = await signInWithEmailAndPassword(auth, email.trim(), password);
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
          window.location.href = "/dashboard";
        }
      }
    } catch (err: any) {
      recordFailedLogin(email);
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
        <h1 className="text-2xl font-bold text-center text-blue-900 mt-8">Simu Yangu</h1>
        <p className="text-center text-gray-500 mt-1">{isNew ? "Jisajili - Tengeneza Akaunti Yako" : "Ingia Kwenye Akaunti Yako"}</p>

        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          {isNew && (
            <>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jina lako kamili" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Namba ya simu - 0755..." className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
            </>
          )}
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && handleLogin()} placeholder="Password" className="w-full p-4 rounded-xl border-2 border-blue-200 outline-none mb-3 bg-white" />

          {error && <p className="text-red-600 text-center text-sm font-bold mb-3">{error}</p>}

          <button onClick={handleLogin} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50">
            {loading ? "Inaingia..." : isNew ? "Jisajili" : "Ingia"}
          </button>
          <p className="text-center text-sm text-gray-600 mt-4">
            {isNew ? "Una akaunti? " : "Huna akaunti? "}
            <span onClick={() => { setIsNew(!isNew); setError(""); }} className="text-blue-700 font-bold cursor-pointer">{isNew ? "Ingia" : "Jisajili"}</span>
          </p>
        </div>

        <button onClick={() => window.location.href = "/iris"} className="fixed bottom-4 right-4 bg-blue-700 text-white w-14 h-14 rounded-full shadow-lg font-bold">Iris</button>
      </div>
    </div>
  );
}
