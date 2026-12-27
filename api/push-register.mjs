import admin from "firebase-admin";
import { createHash } from "node:crypto";
import { getAdminApp } from "../server/iris-backend.mjs";

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

export default async function pushRegister(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { success: false, error: "Method not allowed." });
  }
  try {
    const idToken = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
    if (!idToken) return send(res, 401, { success: false, error: "Ingia tena kwenye SimuSalama." });
    const app = getAdminApp();
    const identity = await app.auth().verifyIdToken(idToken, true);
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const token = String(body.token || "").trim();
    const deviceId = String(body.deviceId || "").trim();
    const platform = String(body.platform || "android").trim().toLowerCase();
    if (token.length < 40 || token.length > 4096 || deviceId.length < 8 || deviceId.length > 160 || platform !== "android") {
      return send(res, 400, { success: false, error: "Taarifa za kifaa au FCM token si sahihi." });
    }
    const db = app.firestore();
    const tokenCollection = db.collection("users").doc(identity.uid).collection("pushTokens");
    const existing = await tokenCollection.where("deviceId", "==", deviceId).get();
    const batch = db.batch();
    existing.docs.forEach((item) => batch.set(item.ref, { active: false, refreshedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true }));
    const tokenId = createHash("sha256").update(token).digest("hex");
    batch.set(tokenCollection.doc(tokenId), {
      token, tokenId, deviceId, platform, active: true,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    await batch.commit();
    return send(res, 200, { success: true });
  } catch (error) {
    console.error("Push token registration failed:", error?.code || error?.message || error);
    return send(res, 401, { success: false, error: "Imeshindikana kusajili notifications. Ingia tena na ujaribu." });
  }
}
