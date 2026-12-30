import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { useLanguage } from "../context/LanguageContext";
import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db, hasAppCheckToken } from "../firebase";
import { isValidImei } from "../lib/imei";
import { notifyAdmin } from "../lib/notifications";
import { getTrackingDeviceId } from "../lib/trackingDevice";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function getDeviceInfo(deviceId: string) {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  let timezone = "unknown";
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "unknown";
  } catch (error) {
    console.warn("Could not read device timezone for registration metadata.", error);
  }

  return {
    userAgent: navigator.userAgent || "unknown",
    platform: nav.userAgentData?.platform || navigator.platform || "unknown",
    screenSize: typeof screen === "undefined" ? "unknown" : `${screen.width}x${screen.height}`,
    language: navigator.language || "unknown",
    timezone,
    deviceId,
  };
}

export default function RegisterPhone() {
  const { t } = useLanguage();
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [imei, setImei] = useState("");
  const [contact, setContact] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [user, setUser] = useState<any>(null);
  const [registered, setRegistered] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [permissionAsked, setPermissionAsked] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (!currentUser) {
        window.location.href = "/login";
        return;
      }
      setUser(currentUser);
    });
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    return () => {
      unsubscribe();
      window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
    };
  }, []);

  const askLocationPermission = () => {
    if (!navigator.geolocation) {
      setLocationMessage("Kifaa hiki hakiungi mkono GPS.");
      return;
    }
    if (localStorage.getItem("SIMU_YANGU_LOCATION_PERMISSION_ASKED")) {
      setPermissionAsked(true);
      setLocationMessage("Ruhusa ya location ilishaombwa. Badilisha ruhusa kupitia mipangilio ya kivinjari ikiwa inahitajika.");
      return;
    }
    localStorage.setItem("SIMU_YANGU_LOCATION_PERMISSION_ASKED", "true");
    setPermissionAsked(true);
    navigator.geolocation.getCurrentPosition(
      () => setLocationMessage("Ruhusa ya GPS ya kifaa imetolewa. Hii peke yake haiwashi Live Location."),
      () => setLocationMessage("Ruhusa ya GPS haijatolewa. Unaweza kuendelea kutumia mfumo bila Live Location."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const installApp = async () => {
    if (!installPrompt) {
      setError("Fungua menyu ya kivinjari kisha chagua “Install app” au “Add to Home screen”.");
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstallPrompt(null);
      setError("");
    } else {
      setError("Bila ku-install App, location haita-update yenyewe.");
    }
  };

  const save = async () => {
    const cleanImei = imei.trim();
    const cleanContact = contact.trim();
    if (!brand.trim() || !model.trim() || !cleanImei || !cleanContact) {
      setError("Jaza brand, modeli, IMEI na barua pepe au namba ya simu.");
      return;
    }
    if (!isValidImei(cleanImei)) {
      setError("IMEI si sahihi");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanContact) && !/^\+?[\d\s()-]{9,18}$/.test(cleanContact)) {
      setError("Weka barua pepe au namba ya simu iliyo sahihi.");
      return;
    }
    if (!user) {
      setError("Ingia kwanza.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      // Prevent duplicate IMEI registration inside the current account before creating a new record.
      const ownedPhones = await getDocs(query(collection(db, "phones"), where("userId", "==", user.uid)));
      const duplicate = ownedPhones.docs.some((item) => String(item.data().imei || "").replace(/\D/g, "") === cleanImei);
      if (duplicate) {
        setError("IMEI hii tayari imesajiliwa kwenye akaunti yako. Fungua Simu Zangu badala ya kusajili tena.");
        return;
      }
      let deviceId: string;
      try {
        deviceId = getTrackingDeviceId();
      } catch (deviceIdError) {
        console.warn("Could not persist PWA device ID; using a temporary ID.", deviceIdError);
        deviceId = crypto.randomUUID();
      }
      const deviceInfo = getDeviceInfo(deviceId);
      // Keep the shared account profile canonical before writing a device.
      // Preserve an existing Firestore name when Firebase Auth has no displayName.
      const profileSnapshot = await getDoc(doc(db, "users", user.uid));
      const existingProfile = profileSnapshot.exists() ? profileSnapshot.data() : {};
      const ownerName = String(user.displayName || existingProfile.name || existingProfile.displayName || "").trim();
      const ownerEmail = String(user.email || existingProfile.email || "").trim();
      await setDoc(doc(db, "users", user.uid), {
        uid: user.uid,
        ...(!profileSnapshot.exists() ? { plan: "free", paymentStatus: "pending" } : {}),
        ...(ownerName ? { name: ownerName, displayName: ownerName } : {}),
        ...(ownerEmail ? { email: ownerEmail } : {}),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      const phoneRecord = await addDoc(collection(db, "phones"), {
        userId: user.uid,
        ownerId: user.uid,
        userEmail: ownerEmail,
        userName: ownerName,
        ownerName,
        registeredFrom: Capacitor.isNativePlatform() ? "android-app" : "web-app",
        schemaVersion: 2,
        brand: brand.trim(),
        model: model.trim(),
        phoneModel: `${brand.trim()} ${model.trim()}`,
        imei: cleanImei,
        notificationContact: cleanContact,
        notificationEmail: cleanContact.includes("@") ? cleanContact : "",
        notificationPhone: cleanContact.includes("@") ? "" : cleanContact,
        status: "registered",
        imeiVerifiedFormat: true,
        imeiVerifiedGSMA: false,
        trackingStatus: "inactive",
        trackingConsent: "not_granted",
        trackingDeviceId: deviceId,
        deviceId,
        deviceInfo,
        deviceAttestation: "weak - PWA",
        attestationType: "pwa-fingerprint",
        attestationLevel: "weak",
        attestationVerified: false,
        registeredAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
      void hasAppCheckToken().then(async (available) => {
        await updateDoc(doc(db, "phones", phoneRecord.id), {
          appCheckTokenAvailable: available,
        });
      }).catch((appCheckError) => {
        console.warn("Could not save App Check token status; registration remains successful.", appCheckError);
      });
      // Admin notification is secondary: it must never turn a successful Firestore
      // registration into a visible failure for the user.
      void notifyAdmin(
        "Simu mpya imesajiliwa",
        `${brand.trim()} ${model.trim()} imesajiliwa. Hali: Registered - Real Format. GSMA haijathibitishwa.`,
        { phoneId: phoneRecord.id, ownerId: user.uid, userId: user.uid },
      ).catch((notificationError) => console.warn("Phone registered; admin notification failed.", notificationError));
      setRegistered(true);
    } catch (saveError) {
      console.error("Phone registration failed", saveError);
      setError(saveError instanceof Error ? saveError.message : "Imeshindikana kuhifadhi. Jaribu tena.");
    } finally {
      setLoading(false);
    }
  };

  if (registered) {
    return (
      <main className="min-h-screen bg-white p-4">
        <div className="max-w-md mx-auto pt-8 space-y-4">
          <h1 className="text-2xl font-bold text-green-700">{t("Simu imesajiliwa")}</h1>
          <p className="bg-green-50 p-4 rounded-xl">{t("IMEI imethibitishwa kwa muundo wa tarakimu 15 na Luhn. Hii si uthibitisho wa GSMA.")}</p>
          <button onClick={installApp} className="w-full bg-blue-800 text-white font-bold text-lg py-5 rounded-2xl">{t("Install SIMU YANGU App - BURE")}</button>
          <p className="text-sm text-gray-700">Kwenye menyu ya kivinjari chagua “Install app” au “Add to Home screen”. App hii hutumia akaunti na Firebase ileile ya tovuti.</p>
          <div className="bg-amber-50 p-4 rounded-xl">
            <p className="font-bold">Hatua ya hiari: Ruhusa ya GPS ya kifaa</p>
            <button disabled={permissionAsked} onClick={askLocationPermission} className="w-full mt-3 bg-amber-600 text-white font-bold py-3 rounded-xl disabled:opacity-60">
              {permissionAsked ? "Ruhusa imeombwa" : "Ruhusu Location"}
            </button>
            {locationMessage && <p className="text-sm mt-2">{locationMessage}</p>}
          </div>
          {error && <p className="text-sm text-amber-800">{error}</p>}
          <p className="text-sm text-gray-600">Muhimu: usajili na ruhusa ya GPS ya kivinjari havimaanishi umekubali kufuatiliwa. Ili simu ionekane kwenye ramani, fungua Simu Zangu na ukubali Live Location kwa simu hii. Unaweza kuizima wakati wowote.</p>
          <button onClick={() => { window.location.href = "/my-phones"; }} className="w-full bg-cyan-800 text-white font-bold py-3 rounded-xl">Simu Zangu — Kagua na ukubali Live Location</button>
          <button onClick={() => { window.location.href = "/dashboard"; }} className="w-full bg-gray-100 font-bold py-3 rounded-xl">{t("Rudi Dashboard")}</button>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-md mx-auto pb-24">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">{t("Sajili Simu")}</h1>
          <button onClick={() => { window.location.href = "/dashboard"; }} className="bg-gray-100 px-3 py-2 rounded-xl text-sm font-bold">{t("← Dashboard")}</button>
        </div>
        <p className="text-gray-500 mt-1">{t("Hakuna uthibitisho wa GSMA unaofanywa na mfumo huu.")}</p>
        <p className="text-xs text-gray-500 mt-2">Taarifa za kivinjari na kifaa huhifadhiwa kama fingerprint dhaifu tu; si uthibitisho wa utambulisho wa simu.</p>
        <div className="bg-blue-50 rounded-2xl p-6 mt-6 shadow">
          <input value={brand} onChange={(event) => setBrand(event.target.value)} placeholder="Brand - Mfano Samsung" className="w-full p-4 rounded-xl border-2 border-blue-200 mb-3 bg-white" />
          <input value={model} onChange={(event) => setModel(event.target.value)} placeholder="Model - Mfano A15" className="w-full p-4 rounded-xl border-2 border-blue-200 mb-3 bg-white" />
          <input value={imei} onChange={(event) => setImei(event.target.value.replace(/\D/g, "").slice(0, 15))} inputMode="numeric" maxLength={15} placeholder="IMEI (tarakimu 15)" className="w-full p-4 rounded-xl border-2 border-blue-200 mb-3 bg-white" />
          <input value={contact} onChange={(event) => setContact(event.target.value)} placeholder="Email au namba ya simu ya arifa" className="w-full p-4 rounded-xl border-2 border-blue-200 mb-3 bg-white" />
          {error && <p className="text-red-600 text-sm text-center font-bold mb-3">{error}</p>}
          <button onClick={save} disabled={loading} className="w-full bg-blue-700 text-white font-bold py-4 rounded-xl disabled:opacity-50">{loading ? "Inahifadhi..." : "Sajili Simu"}</button>
        </div>
      </div>
    </div>
  );
}
