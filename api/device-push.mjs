import { createHash } from "node:crypto";
import { getMessaging } from "firebase-admin/messaging";
import { getAdminApp } from "../server/iris-backend.mjs";

const APP_ID = "tz.simusalama.app";
const TOKEN_COLLECTION = "pushTokens";
const REQUEST_COLLECTION = "deviceAccessRequests";
const clean = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";
const send = (res, status, data) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(data));
};
const tokenId = (token) => createHash("sha256").update(token).digest("hex");

async function deliver(app, tokens, notification, data) {
  const unique = [...new Set(tokens.filter(Boolean))].slice(0, 500);
  if (!unique.length) return { sent: 0, failed: 0 };
  const result = await getMessaging(app).sendEachForMulticast({
    tokens: unique,
    notification,
    data: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value ?? "")])),
    android: {
      priority: "high",
      notification: { channelId: "simusalama_requests", sound: "default", clickAction: "FCM_PLUGIN_ACTIVITY" }
    }
  });
  const invalid = [];
  result.responses.forEach((item, index) => {
    if (!item.success && ["messaging/registration-token-not-registered", "messaging/invalid-registration-token"].includes(item.error?.code)) {
      invalid.push(unique[index]);
    }
  });
  if (invalid.length) {
    const batch = app.firestore().batch();
    for (const token of invalid) batch.delete(app.firestore().collection(TOKEN_COLLECTION).doc(tokenId(token)));
    await batch.commit();
  }
  return { sent: result.successCount, failed: result.failureCount };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "method_not_allowed" });
  }
  try {
    const app = getAdminApp();
    const authorization = req.headers.authorization || "";
    const idToken = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
    if (!idToken) return send(res, 401, { ok: false, error: "unauthorized" });
    const user = await app.auth().verifyIdToken(idToken);
    if (!user.email_verified) return send(res, 403, { ok: false, error: "email_not_verified" });
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const operation = clean(body.operation, 40);
    const db = app.firestore();
    const now = new Date();

    if (operation === "register-token" || operation === "unregister-token") {
      const token = clean(body.token, 4096);
      const deviceId = clean(body.deviceId, 180);
      if (token.length < 40 || !/^[A-Za-z0-9_-]{12,180}$/.test(deviceId)) {
        return send(res, 400, { ok: false, error: "invalid_token_or_device" });
      }
      const ref = db.collection(TOKEN_COLLECTION).doc(tokenId(token));
      if (operation === "unregister-token") {
        const snap = await ref.get();
        if (snap.exists && snap.data().userId === user.uid) await ref.delete();
        return send(res, 200, { ok: true });
      }
      await ref.set({
        userId: user.uid, token, deviceId, platform: "android", appId: APP_ID,
        active: true, updatedAt: now, createdAt: now
      }, { merge: true });
      return send(res, 200, { ok: true });
    }

    if (operation === "create-gps-command") {
      const phoneId = clean(body.phoneId, 180);
      const command = clean(body.command, 40);
      if (!/^[A-Za-z0-9_-]{1,180}$/.test(phoneId) || command !== "ENABLE_GPS") {
        return send(res, 400, { ok: false, error: "invalid_gps_command" });
      }
      const phoneRef = db.collection("phones").doc(phoneId);
      const phoneSnap = await phoneRef.get();
      if (!phoneSnap.exists) return send(res, 404, { ok: false, error: "phone_not_found" });
      const phone = phoneSnap.data();
      const ownerId = clean(phone.ownerId || phone.userId, 180);
      const targetDeviceId = clean(phone.trackingDeviceId, 180);
      if (ownerId !== user.uid) return send(res, 403, { ok: false, error: "not_phone_owner" });
      if (!targetDeviceId) return send(res, 409, { ok: false, error: "target_device_not_registered" });
      const tokenSnap = await db.collection(TOKEN_COLLECTION).where("userId", "==", user.uid).limit(50).get();
      const tokens = tokenSnap.docs.filter((item) => item.data().deviceId === targetDeviceId && item.data().active === true)
        .map((item) => clean(item.data().token, 4096)).filter(Boolean).slice(0, 5);
      if (!tokens.length) return send(res, 409, { ok: false, error: "target_app_not_registered_for_push" });
      const commandRef = db.collection("gpsRemoteCommands").doc();
      const expiresAt = new Date(now.getTime() + 2 * 60 * 1000);
      await commandRef.set({
        command: "ENABLE_GPS", ownerId: user.uid, phoneId, targetDeviceId,
        status: "pending", createdAt: now, expiresAt, updatedAt: now,
        requestedByEmail: clean(user.email, 254), appId: APP_ID
      });
      const delivery = await getMessaging(app).sendEachForMulticast({
        tokens,
        data: { type: "remote_gps_command", commandId: commandRef.id, command: "ENABLE_GPS", phoneId, targetDeviceId },
        android: { priority: "high", ttl: 120000 }
      });
      const invalid = [];
      delivery.responses.forEach((item, index) => {
        if (!item.success && ["messaging/registration-token-not-registered", "messaging/invalid-registration-token"].includes(item.error?.code)) invalid.push(tokens[index]);
      });
      if (invalid.length) {
        const batch = db.batch();
        invalid.forEach((token) => batch.delete(db.collection(TOKEN_COLLECTION).doc(tokenId(token))));
        await batch.commit();
      }
      await commandRef.update({ pushSentCount: delivery.successCount, pushFailedCount: delivery.failureCount, updatedAt: new Date() });
      if (!delivery.successCount) {
        await commandRef.update({ status: "delivery_failed", failureReason: "push_delivery_failed", updatedAt: new Date() });
        return send(res, 502, { ok: false, error: "push_delivery_failed", commandId: commandRef.id });
      }
      return send(res, 200, { ok: true, commandId: commandRef.id, status: "pending", expiresAt: expiresAt.toISOString(), delivery: { sent: delivery.successCount, failed: delivery.failureCount } });
    }

    if (operation === "complete-gps-command" || operation === "get-gps-command") {
      const commandId = clean(body.commandId, 180);
      const deviceId = clean(body.deviceId, 180);
      if (!/^[A-Za-z0-9_-]{1,180}$/.test(commandId)) return send(res, 400, { ok: false, error: "invalid_command_id" });
      const commandRef = db.collection("gpsRemoteCommands").doc(commandId);
      const commandSnap = await commandRef.get();
      if (!commandSnap.exists) return send(res, 404, { ok: false, error: "command_not_found" });
      const commandData = commandSnap.data();
      if (commandData.ownerId !== user.uid) return send(res, 403, { ok: false, error: "forbidden" });
      if (operation === "get-gps-command") {
        return send(res, 200, { ok: true, command: {
          id: commandSnap.id, status: commandData.status, result: commandData.result || null,
          reason: commandData.reason || null, locationEnabled: commandData.locationEnabled ?? null,
          createdAt: commandData.createdAt?.toDate?.()?.toISOString?.() || null,
          completedAt: commandData.completedAt?.toDate?.()?.toISOString?.() || null
        }});
      }
      if (commandData.targetDeviceId !== deviceId) return send(res, 403, { ok: false, error: "wrong_target_device" });
      if (commandData.status !== "pending") return send(res, 409, { ok: false, error: "command_already_handled" });
      const result = clean(body.result, 20);
      const reason = clean(body.reason, 160);
      const locationEnabled = body.locationEnabled === true;
      if (!["success", "failed"].includes(result) || (result === "success" && !locationEnabled)) {
        return send(res, 400, { ok: false, error: "invalid_execution_result" });
      }
      await commandRef.update({
        status: result, result, reason: reason || null, locationEnabled,
        completedAt: new Date(), updatedAt: new Date()
      });
      return send(res, 200, { ok: true, status: result });
    }

    if (operation === "create-device-request" || operation === "create-device-request-by-imei") {
      let phoneId = clean(body.phoneId, 180);
      if (operation === "create-device-request-by-imei") {
        const imei = clean(body.imei, 15);
        if (!/^\d{15}$/.test(imei)) return send(res, 400, { ok: false, error: "invalid_imei" });
        const matches = await db.collection("phones").where("imei", "==", imei).limit(2).get();
        if (matches.empty) return send(res, 404, { ok: false, error: "phone_not_found" });
        if (matches.size > 1) return send(res, 409, { ok: false, error: "phone_record_ambiguous" });
        phoneId = matches.docs[0].id;
      }
      const requestType = clean(body.requestType, 60) || "live-location";
      if (requestType !== "live-location") return send(res, 400, { ok: false, error: "unsupported_request_type" });
      if (!/^[A-Za-z0-9_-]{1,180}$/.test(phoneId)) return send(res, 400, { ok: false, error: "invalid_phone_id" });
      const phoneRef = db.collection("phones").doc(phoneId);
      const phoneSnap = await phoneRef.get();
      if (!phoneSnap.exists) return send(res, 404, { ok: false, error: "phone_not_found" });
      const phone = phoneSnap.data();
      const ownerId = clean(phone.ownerId || phone.userId, 180);
      const targetDeviceId = clean(phone.trackingDeviceId, 180);
      if (!ownerId || !targetDeviceId) return send(res, 409, { ok: false, error: "target_device_not_registered" });
      if (ownerId === user.uid) return send(res, 400, { ok: false, error: "cannot_request_own_device" });
      const tokenSnap = await db.collection(TOKEN_COLLECTION)
        .where("userId", "==", ownerId).limit(50).get();
      const tokens = tokenSnap.docs
        .filter((doc) => doc.data().deviceId === targetDeviceId && doc.data().active === true)
        .map((doc) => clean(doc.data().token, 4096)).filter(Boolean).slice(0, 5);
      if (!tokens.length) return send(res, 409, { ok: false, error: "target_app_not_registered_for_push" });
      const requestRef = db.collection(REQUEST_COLLECTION).doc();
      const request = {
        requesterId: user.uid, requesterEmail: clean(user.email, 254),
        ownerId, phoneId, targetDeviceId, requestType, appId: APP_ID,
        status: "pending", createdAt: now, updatedAt: now
      };
      await requestRef.set(request);
      const delivery = await deliver(app, tokens, {
        title: "Ombi la SimuSalama",
        body: "Kuna ombi jipya la ruhusa ya Live Location. Fungua ili ukubali au ukatae."
      }, { type: "device_access_request", requestId: requestRef.id, phoneId, route: "/device-access" });
      await requestRef.update({ pushSent: delivery.sent > 0, pushSentCount: delivery.sent, pushFailedCount: delivery.failed });
      return send(res, 200, { ok: true, requestId: requestRef.id, delivery });
    }

    if (operation === "get-device-request" || operation === "respond-device-request") {
      const requestId = clean(body.requestId, 180);
      if (!/^[A-Za-z0-9_-]{1,180}$/.test(requestId)) return send(res, 400, { ok: false, error: "invalid_request_id" });
      const requestRef = db.collection(REQUEST_COLLECTION).doc(requestId);
      const requestSnap = await requestRef.get();
      if (!requestSnap.exists) return send(res, 404, { ok: false, error: "request_not_found" });
      const request = requestSnap.data();
      if (operation === "get-device-request") {
        if (request.ownerId !== user.uid && request.requesterId !== user.uid) return send(res, 403, { ok: false, error: "forbidden" });
        return send(res, 200, { ok: true, request: {
          id: requestSnap.id, phoneId: request.phoneId, requesterEmail: request.requesterEmail,
          requestType: request.requestType, status: request.status, createdAt: request.createdAt?.toDate?.()?.toISOString?.() || null
        }});
      }
      const decision = clean(body.decision, 20);
      const deviceId = clean(body.deviceId, 180);
      if (request.ownerId !== user.uid || request.targetDeviceId !== deviceId) return send(res, 403, { ok: false, error: "wrong_owner_or_device" });
      if (!["accept", "reject"].includes(decision)) return send(res, 400, { ok: false, error: "invalid_decision" });
      if (request.status !== "pending") return send(res, 409, { ok: false, error: "request_already_handled" });
      const phoneRef = db.collection("phones").doc(request.phoneId);
      await db.runTransaction(async (transaction) => {
        const [currentRequest, currentPhone] = await Promise.all([
          transaction.get(requestRef),
          transaction.get(phoneRef)
        ]);
        if (!currentRequest.exists || currentRequest.data().status !== "pending") {
          throw new Error("request_already_handled");
        }
        if (!currentPhone.exists) throw new Error("phone_not_found");
        const current = currentPhone.data();
        if ((current.ownerId || current.userId) !== user.uid || current.trackingDeviceId !== deviceId) {
          throw new Error("device_ownership_changed");
        }
        transaction.update(requestRef, {
          status: decision === "accept" ? "accepted" : "rejected",
          respondedAt: now, updatedAt: now
        });
        if (decision === "accept") {
          transaction.update(phoneRef, {
            trackingConsent: "granted", trackingConsentAt: now,
            trackingConsentDeviceId: deviceId, trackingStatus: "active"
          });
        }
      });
      const requesterTokens = await db.collection(TOKEN_COLLECTION)
        .where("userId", "==", request.requesterId).limit(50).get();
      await deliver(app, requesterTokens.docs.filter((doc) => doc.data().active === true).map((doc) => clean(doc.data().token, 4096)), {
        title: decision === "accept" ? "Ombi limekubaliwa" : "Ombi limekataliwa",
        body: decision === "accept" ? "Mmiliki amekubali ombi la Live Location." : "Mmiliki amekataa ombi la Live Location."
      }, { type: "device_access_response", requestId, status: decision === "accept" ? "accepted" : "rejected", route: "/notifications" });
      return send(res, 200, { ok: true, status: decision === "accept" ? "accepted" : "rejected" });
    }

    return send(res, 400, { ok: false, error: "unknown_operation" });
  } catch (error) {
    console.error("FCM endpoint failed:", error?.code || error?.message || "unknown_error");
    const known = ["request_already_handled", "phone_not_found", "device_ownership_changed"].includes(error?.message);
    if (known) return send(res, error.message === "request_already_handled" ? 409 : error.message === "phone_not_found" ? 404 : 403, { ok: false, error: error.message });
    return send(res, Number(error?.statusCode) || 503, { ok: false, error: "push_service_unavailable" });
  }
}
