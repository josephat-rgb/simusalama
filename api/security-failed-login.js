import { createHmac } from "node:crypto";
import { getAdminApp } from "../server/iris-backend.mjs";
import { countExistingSecurityAlertsForDay, tanzaniaDayKey } from "../server/security-alert-quota.mjs";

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
  const serviceAccountSecret = process.env.FIREBASE_SERVICE_ACCOUNT_JSON || process.env.FIREBASE_SERVICE_ACCOUNT || "";
  const hmacSecret = process.env.SECURITY_EVENT_HMAC_SECRET || serviceAccountSecret;
  if (!hmacSecret) return response(res, 202, { success: true });

  try {
    const app = getAdminApp();
    if (typeof appCheckToken === "string" && appCheckToken) await app.appCheck().verifyToken(appCheckToken);

    const db = app.firestore();
    // Aggregate attempts across IP addresses so distributed retries still trigger detection.
    // The email itself is never stored in the rate-limit document.
    const rateId = digest(hmacSecret, email);
    const rateRef = db.collection("securityRateLimits").doc(rateId);

    // Resolve the submitted login email to its Firebase Auth identity first.
    // Protection belongs to the account owner, even when the protected email
    // is a different address from the email used to sign in.
    const accounts = new Map();
    let authUser = null;
    try {
      authUser = await app.auth().getUserByEmail(email);
    } catch (lookupError) {
      if (lookupError?.code !== "auth/user-not-found") throw lookupError;
    }

    const queries = [
      db.collection("protectedAccounts").where("emailsToProtect", "array-contains", email).limit(25).get(),
      ...["emailKulindwa", "protectedEmail", "email", "emailAddress", "emailToProtect"]
        .map((field) => db.collection("protectedAccounts").where(field, "==", email).limit(25).get()),
    ];
    if (authUser?.uid) {
      queries.push(
        db.collection("protectedAccounts").where("userId", "==", authUser.uid).where("status", "==", "active").limit(25).get()
      );
    }
    const matches = await Promise.all(queries);
    for (const snapshot of matches) {
      for (const accountDoc of snapshot.docs) {
        const data = accountDoc.data();
        const protectedValues = [
          ...(Array.isArray(data.emailsToProtect) ? data.emailsToProtect : []),
          data.emailKulindwa, data.protectedEmail, data.email, data.emailAddress, data.emailToProtect,
        ].map((value) => String(value || "").trim().toLowerCase());
        if (data.status === "active" && protectedValues.includes(email)) {
          accounts.set(accountDoc.id, { id: accountDoc.id, ...data });
        }
      }
    }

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
        expiresAt: new Date(windowEnd + WINDOW_MS),
        updatedAt: new Date().toISOString(),
      });
      return { count, limited: count > MAX_ATTEMPTS_PER_WINDOW };
    });
    if (rate.limited || rate.count < ALERT_THRESHOLD) {
      return response(res, 202, { success: true });
    }

    for (const account of accounts.values()) {
      const userId = String(account.userId || "");
      const emergencyEmail = String(account.emailDharura || account.emergencyEmail || account.emergencyContactEmail || "").trim().toLowerCase();
      if (!userId || !EMAIL_RE.test(emergencyEmail)) continue;

      const userSnapshot = await db.collection("users").doc(userId).get();
      const userProfile = userSnapshot.exists ? userSnapshot.data() : {};
      if (userProfile?.securityAlertsOn === false) continue;

      let paidPlan = userProfile?.plan === "admin_granted";
      if (!paidPlan) {
        const payments = await db.collection("payments").where("userId", "==", userId).limit(100).get();
        paidPlan = payments.docs.some((payment) =>
          ["paid", "approved"].includes(String(payment.data().status || "").toLowerCase())
        );
      }

      const cooldownBucket = Math.floor(now / ALERT_COOLDOWN_MS);
      const alertId = `failed_login_${digest(hmacSecret, userId).slice(0, 20)}_${cooldownBucket}`;
      const alertRef = db.collection("alerts").doc(alertId);
      const notificationRef = db.collection("notifications").doc(alertId);
      const day = tanzaniaDayKey(new Date(now));
      const quotaRef = db.collection("securityAlertQuotas").doc(`${userId}_${day}`);
      const quotaSnapshot = await quotaRef.get();
      const initialCount = quotaSnapshot.exists
        ? Number(quotaSnapshot.data().count || 0)
        : await countExistingSecurityAlertsForDay(db, userId, day);

      await db.runTransaction(async (tx) => {
        const [existing, quota] = await Promise.all([tx.get(alertRef), tx.get(quotaRef)]);
        if (existing.exists) return;
        const count = Number(quota.exists ? quota.data().count || 0 : initialCount);
        if (!paidPlan && count >= 3) return;

        const isEnglish = userProfile?.lang === "English";
        const title = isEnglish
          ? "Multiple failed sign-in attempts detected"
          : "Majaribio mengi ya kuingia yaliyoshindikana";
        const message = isEnglish
          ? "SimuSalama detected three or more failed sign-in attempts using your protected email within a short period. If this was not you, change your password through the official service and enable two-step verification."
          : "SimuSalama imegundua majaribio matatu au zaidi ya kuingia yaliyoshindikana kwa kutumia email yako iliyolindwa ndani ya muda mfupi. Kama si wewe, badilisha nenosiri lako kupitia huduma rasmi na washa uthibitishaji wa hatua mbili.";
        tx.create(alertRef, {
          userId, ownerId: userId,
          userName: String(account.userName || account.name || userProfile?.name || userProfile?.displayName || userProfile?.email?.split("@")[0] || ""),
          userEmail: String(userProfile?.email || account.userEmail || ""),
          type: "auto_protection", eventType: "failed_attempts", eventKey: alertId,
          source: "system", detectionConfidence: "high",
          signalOrigin: "browser_app", sender: "SimuSalama System",
          title, message, toEmail: emergencyEmail,
          emailDeliveryStatus: "pending", emailDeliveryAttempts: 0,
          createdAt: new Date().toISOString(), read: false,
        });
        tx.create(notificationRef, {
          userId, ownerId: userId, type: "security", source: "system",
          eventType: "failed_attempts", eventKey: alertId,
          detectionConfidence: "high", signalOrigin: "browser_app",
          sender: "SimuSalama System", title, message,
          relatedAlertId: alertId, createdAt: new Date().toISOString(), read: false,
        });
        tx.set(quotaRef, {
          userId, day, count: count + 1, updatedAt: new Date().toISOString(),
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
