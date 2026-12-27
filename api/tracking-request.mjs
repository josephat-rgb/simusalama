import admin from "firebase-admin";
import { getAdminApp } from "../server/iris-backend.mjs";

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function authenticate(req, app) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    const error = new Error("Ingia tena kwenye SimuSalama.");
    error.statusCode = 401;
    throw error;
  }
  return app.auth().verifyIdToken(token, true);
}

export default async function trackingRequest(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { success: false, error: "Method not allowed." });
  }
  const app = getAdminApp();
  let identity;
  try {
    identity = await authenticate(req, app);
  } catch (error) {
    return send(res, error.statusCode || 401, { success: false, error: error.message || "Unauthorized." });
  }

  const db = app.firestore();
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const action = String(body.action || "");
    const deviceId = String(body.deviceId || "").trim();

    if (action === "request") {
      const phoneId = String(body.phoneId || "").trim();
      const phoneCollection = body.phoneCollection === "lostPhones" ? "lostPhones" : "phones";
      if (!phoneId || phoneId.length > 180 || deviceId.length < 8) return send(res, 400, { success: false, error: "Simu au kifaa cha mtumaji hakijachaguliwa." });
      const phoneRef = db.collection(phoneCollection).doc(phoneId);
      const phoneSnap = await phoneRef.get();
      if (!phoneSnap.exists) return send(res, 404, { success: false, error: "Rekodi ya simu haipo." });
      const phone = phoneSnap.data() || {};
      const ownerId = String(phone.ownerId || phone.userId || "");
      const targetDeviceId = String(phone.trackingDeviceId || "");
      if (!ownerId || ownerId !== identity.uid) return send(res, 403, { success: false, error: "Ni mmiliki wa simu pekee anayeweza kuomba ridhaa kwenye kifaa chake kilichosajiliwa." });
      if (!targetDeviceId || targetDeviceId === deviceId) return send(res, 409, { success: false, error: "Tuma ombi kutoka kifaa kingine. Kifaa kilichosajili simu kinaweza kutoa ridhaa moja kwa moja." });
      if (phone.trackingConsent === "granted" && phone.trackingStatus === "active") return send(res, 409, { success: false, error: "Live Location tayari imewashwa kwa ridhaa ya mmiliki." });

      const tokenDocs = await db.collection("users").doc(ownerId).collection("pushTokens")
        .where("deviceId", "==", targetDeviceId).limit(5).get();
      const tokenDoc = tokenDocs.docs.find((item) => item.get("active") === true && typeof item.get("token") === "string");
      if (!tokenDoc) return send(res, 409, { success: false, error: "Simu iliyosajili IMEI haijawasha Push Notifications. Fungua SimuSalama kwenye simu hiyo, nenda Simu Zangu, kisha washa Push Notifications." });

      const requestRef = db.collection("trackingRequests").doc();
      await requestRef.set({
        userId: ownerId, ownerId, requesterId: identity.uid, targetUserId: ownerId,
        phoneId, phoneCollection,
        phoneLabel: [phone.brand, phone.model || phone.phoneModel].filter(Boolean).join(" ").slice(0, 80) || "Simu iliyosajiliwa",
        targetDeviceId, status: "pending",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + 5 * 60 * 1000),
      });
      try {
        await app.messaging().send({
          token: tokenDoc.get("token"),
          notification: {
            title: "Ombi la Live Location — SimuSalama",
            body: "Fungua SimuSalama uchague Kubali au Kataa. GPS haitawashwa kabla hujakubali.",
          },
          data: {
            type: "tracking_consent_request",
            requestId: requestRef.id,
            phoneId,
            deepLink: "/tracking-consent?requestId=" + requestRef.id,
          },
          android: { priority: "high", notification: { channelId: "simusalama-security", sound: "default" } },
        });
      } catch (pushError) {
        await requestRef.update({ status: "delivery_failed", deliveryError: String(pushError?.code || "fcm-send-failed").slice(0, 100) });
        if (pushError?.code === "messaging/registration-token-not-registered" || pushError?.code === "messaging/invalid-registration-token") {
          await tokenDoc.ref.update({ active: false });
        }
        console.error("FCM delivery failed:", pushError?.code || pushError?.message || pushError);
        return send(res, 502, { success: false, error: "Firebase haikupeleka notification. Hakikisha simu lengwa ina intaneti na Push Notifications zimewashwa." });
      }
      return send(res, 200, { success: true, requestId: requestRef.id });
    }

    if (action === "inspect" || action === "respond") {
      const requestId = String(body.requestId || "").trim();
      if (!requestId || requestId.length > 180 || deviceId.length < 8) return send(res, 400, { success: false, error: "Ombi au utambulisho wa kifaa haupo." });
      const requestRef = db.collection("trackingRequests").doc(requestId);
      const requestSnap = await requestRef.get();
      if (!requestSnap.exists) return send(res, 404, { success: false, error: "Ombi halipo au limefutwa." });
      const request = requestSnap.data() || {};
      if (request.targetUserId !== identity.uid || request.ownerId !== identity.uid || request.targetDeviceId !== deviceId) {
        return send(res, 403, { success: false, error: "Ombi hili limeelekezwa kwenye akaunti na kifaa kingine." });
      }
      if (request.status !== "pending") return send(res, 409, { success: false, error: "Ombi hili tayari limejibiwa au limeisha muda." });
      if (request.expiresAt?.toMillis && request.expiresAt.toMillis() < Date.now()) {
        await requestRef.update({ status: "expired" });
        return send(res, 410, { success: false, error: "Muda wa ombi umeisha. Omba tena kutoka kifaa kingine." });
      }
      if (action === "inspect") {
        return send(res, 200, { success: true, request: {
          id: requestId, phoneLabel: request.phoneLabel || "Simu iliyosajiliwa",
          createdAt: request.createdAt?.toDate?.()?.toISOString?.() || null,
        } });
      }
      const decision = String(body.decision || "");
      if (decision !== "accept" && decision !== "decline") return send(res, 400, { success: false, error: "Chagua Kubali au Kataa." });
      const phoneRef = db.collection(request.phoneCollection === "lostPhones" ? "lostPhones" : "phones").doc(request.phoneId);
      await db.runTransaction(async (transaction) => {
        const [freshRequest, freshPhone] = await Promise.all([transaction.get(requestRef), transaction.get(phoneRef)]);
        if (!freshRequest.exists || !freshPhone.exists) throw new Error("Ombi au simu haipo tena.");
        const fresh = freshRequest.data() || {};
        const target = freshPhone.data() || {};
        if (fresh.status !== "pending" || fresh.targetUserId !== identity.uid || fresh.targetDeviceId !== deviceId) throw new Error("Ombi tayari limejibiwa au halielekezwi kwenye kifaa hiki.");
        if (fresh.expiresAt?.toMillis && fresh.expiresAt.toMillis() < Date.now()) throw new Error("Muda wa ombi umeisha.");
        if (String(target.trackingDeviceId || "") !== deviceId || String(target.ownerId || target.userId || "") !== identity.uid) throw new Error("Kifaa kilichosajili simu hakilingani tena.");
        if (decision === "accept") {
          transaction.update(phoneRef, {
            trackingConsent: "granted",
            trackingConsentAt: admin.firestore.FieldValue.serverTimestamp(),
            trackingConsentDeviceId: deviceId,
            trackingConsentBy: identity.uid,
            trackingStatus: "active",
          });
        }
        transaction.update(requestRef, {
          status: decision === "accept" ? "accepted" : "declined",
          respondedAt: admin.firestore.FieldValue.serverTimestamp(),
          respondedBy: identity.uid,
          respondedDeviceId: deviceId,
        });
      });
      return send(res, 200, { success: true, decision, trackingEnabled: decision === "accept" });
    }
    return send(res, 400, { success: false, error: "Kitendo hakitambuliki." });
  } catch (error) {
    console.error("Tracking consent request failed:", error?.code || error?.message || error);
    return send(res, 500, { success: false, error: "Ombi halikukamilika. Hakuna ruhusa ya GPS iliyowashwa." });
  }
}
