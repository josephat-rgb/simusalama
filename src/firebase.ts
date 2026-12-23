import { initializeApp } from "firebase/app";
import { getToken, initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from "firebase/app-check";
import { getAuth } from "firebase/auth";
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyCKb6VmKV3X5n16Gt8ChokuHlSd1FX4RC4",
  authDomain: "lostlink-e7f81.firebaseapp.com",
  projectId: "lostlink-e7f81",
  storageBucket: "lostlink-e7f81.firebasestorage.app",
  messagingSenderId: "842224886262",
  appId: "1:842224886262:web:54ac24b8426278cfdba7d7"
};

const app = initializeApp(firebaseConfig);

let appCheck: AppCheck | null = null;
const recaptchaSiteKey = import.meta.env.VITE_FIREBASE_RECAPTCHA_V3_SITE_KEY;

if (typeof window !== "undefined" && recaptchaSiteKey) {
  try {
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(recaptchaSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (error) {
    console.warn("Firebase App Check could not be initialized; PWA attestation remains weak.", error);
  }
} else if (typeof window !== "undefined") {
  console.warn("Firebase App Check is not configured. Set VITE_FIREBASE_RECAPTCHA_V3_SITE_KEY.");
}

export async function getAppCheckToken(timeoutMs = 2500): Promise<string | null> {
  if (!appCheck) return null;

  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const token = await Promise.race([
      getToken(appCheck, false).then((result) => result.token || null).catch((error) => {
        console.warn("Firebase App Check token unavailable; continuing with weak PWA attestation.", error);
        return null;
      }),
      new Promise<string | null>((resolve) => {
        timeout = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
    return token;
  } finally {
    if (timeout) clearTimeout(timeout);
  }

}

export async function hasAppCheckToken(timeoutMs = 2500): Promise<boolean> {
  return Boolean(await getAppCheckToken(timeoutMs));
}

export const auth = getAuth(app);
let firestore;
try {
  firestore = typeof window !== "undefined" ? initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }) : getFirestore(app);
} catch (error) {
  console.warn("Persistent offline cache unavailable; using standard Firestore cache.", error);
  firestore = getFirestore(app);
}
export const db = firestore;
export const storage = getStorage(app);
export default app;
