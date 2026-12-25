import { getAdminApp } from "../server/iris-backend.mjs";
import { countExistingSecurityAlertsForDay, tanzaniaDayKey } from "../server/security-alert-quota.mjs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}


function clean(value, max = 3000) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

export default async function createSecurityAlert(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { created: false, reason: "method_not_allowed" });
  }

  try {
    const app = getAdminApp();
    const authHeader = req.headers.authorization || "";
    const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!idToken) return send(res, 401, { created: false, reason: "unauthorized" });

    const decoded = await app.auth().verifyIdToken(idToken);
    if (!decoded.email_verified) return send(res, 403, { created: false, reason: "email_not_verified" });

    const appCheckToken = req.headers["x-firebase-appcheck"];
    if (typeof appCheckToken === "string" && appCheckToken) {
      await app.appCheck().verifyToken(appCheckToken);
    }

    const input = req.body?.data && typeof req.body.data === "object" ? req.body.data : {};
    const requestedId = clean(req.body?.alertId, 180);
    const alertId = /^[A-Za-z0-9_-]{1,180}$/.test(requestedId)
      ? requestedId
      : "security_" + decoded.uid + "_" + Date.now();

    const db = app.firestore();
    const userRef = db.collection("users").doc(decoded.uid);
    const userSnapshot = await userRef.get();
    const profile = userSnapshot.exists ? userSnapshot.data() : {};
    if (profile.securityAlertsOn === false) {
      return send(res, 200, { created: false, reason: "alerts_off" });
    }

    // Resolve the recipient from the user's active protection record only.
    // Never trust a browser-supplied email or fall back to the Firebase account email.
    const requestedProtectionId = clean(input.protectionId, 180);
    let selectedProtection = null;
    if (/^[A-Za-z0-9_-]{1,180}$/.test(requestedProtectionId)) {
      const protectionSnapshot = await db.collection("protectedAccounts").doc(requestedProtectionId).get();
      if (protectionSnapshot.exists) {
        const candidate = protectionSnapshot.data();
        if (candidate.userId === decoded.uid && candidate.status === "active") selectedProtection = candidate;
      }
    }
    if (!selectedProtection) {
      const activeProtections = await db.collection("protectedAccounts")
        .where("userId", "==", decoded.uid)
        .where("status", "==", "active")
        .limit(50)
        .get();
      selectedProtection = activeProtections.docs
        .map((document) => document.data())
        .find((protection) => EMAIL_RE.test(String(protection.emailDharura || protection.emergencyEmail || "").trim())) || null;
    }
    const emergencyCandidate = String(selectedProtection?.emailDharura || selectedProtection?.emergencyEmail || "").trim().toLowerCase();
    const recipient = EMAIL_RE.test(emergencyCandidate) ? emergencyCandidate : "";
    const payments = await db.collection("payments").where("userId", "==", decoded.uid).limit(100).get();
    const paid = profile.plan === "admin_granted" || payments.docs.some((payment) =>
      ["paid", "approved"].includes(String(payment.data().status || "").toLowerCase())
    );

    const day = tanzaniaDayKey();
    const quotaRef = db.collection("securityAlertQuotas").doc(decoded.uid + "_" + day);
    const quotaSnapshot = await quotaRef.get();
    const initialCount = quotaSnapshot.exists
      ? Number(quotaSnapshot.data().count || 0)
      : await countExistingSecurityAlertsForDay(db, decoded.uid, day);
    const alertRef = db.collection("alerts").doc(alertId);
    const result = await db.runTransaction(async (tx) => {
      const existing = await tx.get(alertRef);
      const quota = await tx.get(quotaRef);
      if (existing.exists) return { created: false, reason: "duplicate" };
      const count = Number(quota.exists ? quota.data().count || 0 : initialCount);
      if (!paid && count >= 3) return { created: false, reason: "free_limit" };

      const alert = {
        userId: decoded.uid,
        ownerId: decoded.uid,
        userName: clean(input.userName || profile.name || profile.displayName, 160),
        userEmail: clean(decoded.email, 254),
        type: clean(input.type, 80) || "security",
        eventType: clean(input.eventType, 80),
        eventKey: clean(input.eventKey, 180) || alertId,
        source: "system",
        signalOrigin: "browser_app",
        detectionConfidence: clean(input.detectionConfidence, 40) || "heuristic",
        sender: "SimuSalama System",
        title: clean(input.title, 240) || "Tahadhari ya usalama",
        message: clean(input.message, 5000) || "Tukio la usalama limegunduliwa.",
        toEmail: recipient,
        toPhone: clean(input.toPhone, 40),
        dangerType: clean(input.dangerType, 80),
        location: clean(input.location, 500),
        device: clean(input.device, 500),
        emailDeliveryStatus: recipient ? "pending" : "skipped",
        emailDeliveryAttempts: 0,
        createdAt: new Date().toISOString(),
        read: false,
      };
      tx.create(alertRef, alert);
      tx.set(quotaRef, {
        userId: decoded.uid, day, count: count + 1, updatedAt: new Date().toISOString(),
      });
      return { created: true, alertId };
    });

    return send(res, 200, result);
  } catch (error) {
    console.error("Security alert creation failed:", error?.code || error?.message || "unknown_error");
    return send(res, 503, { created: false, reason: "service_unavailable" });
  }
}
