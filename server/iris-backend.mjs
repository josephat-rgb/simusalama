// FILE: server/iris-backend.mjs - VERCEL - MFUMO BACKEND - INAFANYA KAZI
import admin from "firebase-admin";
import jwt from "jsonwebtoken";

function parseServiceAccount(raw) {
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT missing");
  let text = String(raw).trim();
  if (!text.startsWith("{")) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end !== -1) text = text.slice(start, end + 1);
  }
  if (text.startsWith('"') && text.endsWith('"')) text = text.slice(1, -1);
  return JSON.parse(text);
}

let app = null;
function getApp() {
  if (app) return app;
  if (admin.apps.length === 0) {
    const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, "\n");
    const projectId = process.env.FIREBASE_PROJECT_ID || sa.project_id;
    if (!projectId) throw new Error("FIREBASE_PROJECT_ID missing from service-account configuration.");
    admin.initializeApp({
      credential: admin.credential.cert(sa),
      projectId,
    });
  }
  app = admin.app();
  return app;
}

export function getProjectId() {
  const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  return process.env.FIREBASE_PROJECT_ID || sa.project_id;
}

export async function verifySystemRequest(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization || "";
  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) {
    const e = new Error("Hakuna token. Ingia tena na jacobsilondwa10@gmail.com");
    e.statusCode = 401;
    throw e;
  }
  try {
    const decoded = await getApp().auth().verifyIdToken(token);
    // HAPA NDIYO FIX KUBWA: Tunacheki EMAIL, sio Admin claim
    if (decoded.email !== "jacobsilondwa10@gmail.com") {
      const e = new Error("Huna ruhusa. Akaunti hii sio ya Mfumo.");
      e.statusCode = 403;
      throw e;
    }
    return decoded;
  } catch (err) {
    if (err.statusCode) throw err;
    const code = typeof err?.code === "string" ? err.code : "auth/verification-failed";
    console.error("Firebase Admin could not verify the Admin ID token:", code, err?.message || "");
    const e = new Error(
      code === "auth/id-token-expired"
        ? "Kikao cha Admin kime-expire. Refresh ukurasa na ingia tena."
        : code === "auth/argument-error" || code === "auth/invalid-id-token"
          ? "Firebase haikutambua ID token. Thibitisha kuwa Firebase project ya browser na FIREBASE_SERVICE_ACCOUNT ni project moja."
          : `Firebase Admin imeshindwa kuthibitisha kikao (${code}). Kagua Firebase service account na project configuration.`
    );
    e.statusCode = 401;
    throw e;
  }
}

// Kwa ajili ya backwards compatibility kama code ya zamani inaita verifyAdminRequest
export const verifyAdminRequest = verifySystemRequest;

export async function listDocuments(projectId, collectionName, limit = 10) {
  const db = getApp().firestore();
  const snap = await db.collection(collectionName).limit(limit).get();
  return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}
