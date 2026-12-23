import { createHmac } from "node:crypto";
import { getAdminApp } from "../server/iris-backend.mjs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WINDOW_MS = 15 * 60 * 1000;
const ALERT_COOLDOWN_MS = 30 * 60 * 1000;
const MAX_ATTEMPTS_PER_WINDOW = 8;
const ALERT_THRESHOLD = 3;

function response(res, status, body) {
  res.status(status).setHeader("Cache-Control", "no-store");
  return res.json(body);
}

function digest(secret, value) {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export default async function securityFailedLogin(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return response(res, 405, { success: false });
  }

  // The endpoint intentionally accepts no password, UID, recipient, or alert text.
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return response(res, 202, { success: true });
  }

  const appCheckToken = req.headers["x-firebase-appcheck"];
  const hmacSecret = process.env.SECURITY_EVENT_HMAC_SECRET;
  if (typeof appCheckToken !== "string" || !hmacSecret) {
    return response(res, 202, { success: true });
  }

  try {
    const app = getAdminApp();
    await app.appCheck().verifyToken(appCheckToken);

    const db = app.firestore();
    const forwardedFor = req.headers["x-forwarded-for"];
    const clientIp = typeof forwardedFor === "string" ? forwardedFor.split(",")[0].trim() : "unknown";
    const rateId = digest(hmacSecret, `${email}| ${clientIp}`);
    const rateRef = db.collection("securityRateLimits").doc(rateId);

    // Find only active protected accounts. Both lookup paths are supported for
    // older and newer protection records.
    const [byArray, byPrimaryEmail] = await Promise.all([
      db.collection("protectedAccounts").where("emailsToProtect", "array-contains", email).limit(25).get(),
      db.collection("protectedAccounts").where("emailKulindwa", "==", email).limit(25).get(),
    ]);
    const accounts = new Map();
    for (const doc of [...byArray.docs, ...byPrimaryEmail.docs]) {\n      const data = doc.data();\n      if (data.status === "active") accounts.set(doc.id, { id: doc.id, ...data });\n    }

    // Do not reveal whether an address is protected.
    if (accounts.size === 0) return response(res, 202, { success: true });

    const now = Date.now();
    const windowEnd = now + WINDOW_MS;
    const rate = await db.runTransaction(async (tx) => {
      const snap = await tx.get(rateRef);
      const previous = snap.exists ? snap.data() : {};
      const activeWindow = Number(previous.windowStartedAt || 0) > now - WINDOW_MS;
      const count = activeWindow ? Number(previous.count || 0) + 1 : 1;
      tx.set(rateRef, {
        count,
        windowStartedAt: activeWindow ? previous.windowStartedAt : now,
        expiresAt: new Date(windowEnd + WINDOW_MS).toISOString(),
        updatedAt: new Date().toISOString(),
      });
      return { count, limited: count > MAX_ATTEMPTS_PER_WINDOW };
    });
    if (rate.limited || rate.count < ALERT_THRESHOLD) {
      return response(res, 202, { success: true });
    }

    for (const account of accounts.values()) {
      const userId = String(account.userId || "");
      const emergencyEmail = String(account.emailDharura || account.emergencyEmail || "").trim();
      if (!userId || !EMAIL_RE.test(emergencyEmail)) continue;

      const cooldownBucket = Math.floor(now / ALERT_COOLDOWN_MS);
      const alertId = `failed_login_${digest(hmacSecret, userId).slice(0, 20)}_${cooldownBucket}`;
      const alertRef = db.collection("alerts").doc(alertId);
      const notificationRef = db.collection("notifications").doc(alertId);

      await db.runTransaction(async (tx) => {
        const existing = await tx.get(alertRef);
        if (existing.exists) return;
        const title = "Majaribio mengi ya kuingia yaliyoshindikana";
        const message = "SimuSalama imegundua majaribio matatu au zaidi ya kuingia yaliyoshindikana kwa kutumia email yako iliyolindwa ndani ya muda mfupi. Kama si wewe, badilisha nenosiri lako kupitia huduma rasmi na washa uthibitishaji wa hatua mbili.";
        tx.create(alertRef, {
          userId,
          ownerId: userId,
          userName: String(account.userName || account.name || ""),
          type: "auto_protection",
          eventType: "failed_attempts",
          eventKey: alertId,
          source: "system",
          detectionConfidence: "high",
          signalOrigin: "browser_app",
          sender: "SimuSalama System",
          title,
          message,
          toEmail: emergencyEmail,
          emailDeliveryStatus: "pending",
          emailDeliveryAttempts: 0,
          createdAt: new Date().toISOString(),
          read: false,
        });
        tx.create(notificationRef, {
          userId,
          ownerId: userId,
          type: "security",
          source: "system",
          eventType: "failed_attempts",
          eventKey: alertId,
          detectionConfidence: "high",
          signalOrigin: "browser_app",
          sender: "SimuSalama System",
          title,
          message,
          relatedAlertId: alertId,
          createdAt: new Date().toISOString(),
          read: false,
        });
      });
    }

    return response(res, 202, { success: true });
  } catch (error) {
    // Fail closed and keep the response indistinguishable from an unprotected email.
    console.error("Security failed-login event rejected:", error?.code || "verification_error");
    return response(res, 202, { success: true });
  }
}
