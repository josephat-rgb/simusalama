import {
  createDocument,
  getProjectId,
  getAdminApp,
  listDocuments,
  verifyAdminRequest,
  writeDocument,
} from "../server/iris-backend.mjs";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

function applyCors(req, res) {
  const origin = String(req.headers.origin || "");
  const allowedOrigins = new Set([
    "https://localhost",
    "http://localhost",
    "capacitor://localhost",
    "ionic://localhost",
    "https://simusalama-beta.vercel.app",
    "https://simusalama.vercel.app",
  ]);
  // Capacitor Android WebView commonly uses https://localhost. Only echo
  // explicitly trusted app/web origins; never use a wildcard with bearer tokens.
  if (allowedOrigins.has(origin) || /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Max-Age", "86400");
  }
}

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function approveTracking(projectId, imei, adminUid) {
  if (!/^\d{15}$/.test(imei)) throw Object.assign(new Error("IMEI lazima iwe na tarakimu 15."), { statusCode: 400 });
  const [phones, lostPhones] = await Promise.all([
    listDocuments(projectId, "phones", 10),
    listDocuments(projectId, "lostPhones", 10),
  ]);
  const phone = phones.find((item) => String(item.imei || "").trim() === imei);
  const reports = lostPhones.filter((item) => String(item.imei || "").trim() === imei);
  const record = phone || reports[0];
  if (!record) throw Object.assign(new Error("IMEI haipo kwenye rekodi za SimuSalama."), { statusCode: 404 });
  if (["found", "recovered", "blocked"].includes(String(record.status || "").toLowerCase())) {
    throw Object.assign(new Error("Simu imepatikana au imezuiwa; tracking haijaanzishwa."), { statusCode: 409 });
  }
  const ownerId = record.userId || record.ownerId;
  if (!ownerId) throw Object.assign(new Error("Rekodi haina mmiliki; ombi limezuiwa kwa usalama."), { statusCode: 409 });

  const now = new Date().toISOString();
  const fields = {
    status: "tracking",
    trackingStatus: "active",
    trackingApprovedAt: now,
    trackingApprovedBy: adminUid,
    updatedAt: now,
  };
  if (phone) await writeDocument(projectId, "phones", phone.id, fields);
  const matchingReports = reports.filter((item) => (item.userId || item.ownerId) === ownerId);
  await Promise.all(matchingReports.map((item) => writeDocument(projectId, "lostPhones", item.id, fields)));

  await createDocument(projectId, "notifications", {
    userId: ownerId,
    ownerId,
    phoneId: record.id,
    title: "Tracking imeidhinishwa",
    message: "Admin ameidhinisha tracking. Location itatumwa na app iliyo kwenye simu husika ikiwa online na GPS imewashwa.",
    type: "tracking",
    source: "iris_admin_backend",
    read: false,
    createdAt: now,
  }, `iris_tracking_${imei}_${Date.now()}`);

  await createDocument(projectId, "irisAgentLogs", {
    action: "approve_tracking",
    reason: `Admin ameidhinisha tracking ya IMEI ${imei}.`,
    outcome: "success",
    source: "iris-admin-backend",
    adminUid,
    ownerId,
    createdAt: now,
  });
  return { action: "approve_tracking", imei, ownerId, updatedPhoneRecords: (phone ? 1 : 0) + matchingReports.length };
}

async function sendAnnouncement(projectId, userIds, message, adminUid) {
  if (!Array.isArray(userIds) || userIds.length < 1 || userIds.length > 100) {
    throw Object.assign(new Error("Taja kati ya mtumiaji 1 hadi 100 kwa user ID."), { statusCode: 400 });
  }
  if (typeof message !== "string" || message.trim().length < 5 || message.length > 1500) {
    throw Object.assign(new Error("Ujumbe lazima uwe na herufi 5 hadi 1,500."), { statusCode: 400 });
  }
  const uniqueIds = [...new Set(userIds.map((id) => String(id).trim()).filter((id) => /^[A-Za-z0-9_-]{1,128}$/.test(id)))];
  if (!uniqueIds.length) throw Object.assign(new Error("Hakuna user ID halali iliyotolewa."), { statusCode: 400 });
  const users = await listDocuments(projectId, "users", 10);
  const existingIds = new Set(users.map((user) => user.id));
  const unknownIds = uniqueIds.filter((id) => !existingIds.has(id));
  if (unknownIds.length) throw Object.assign(new Error(`User ID hazipo: ${unknownIds.slice(0, 5).join(", ")}`), { statusCode: 404 });

  const now = new Date().toISOString();
  const recipientProfiles = users.filter((user) => uniqueIds.includes(user.id)).map((user) => ({
    userId: user.id,
    email: user.email || null,
    name: user.name || user.displayName || user.userName || user.username || null,
  }));
  const created = await Promise.all(uniqueIds.map((userId) => createDocument(projectId, "notifications", {
    userId,
    ownerId: userId,
    title: "Mwongozo kutoka SimuSalama",
    message: message.trim(),
    type: "announcement",
    source: "iris_admin_backend",
    sender: ADMIN_EMAIL,
    read: false,
    createdAt: now,
  })));
  await createDocument(projectId, "irisAgentLogs", {
    action: "send_announcement",
    reason: `Iris imetuma mwongozo kwa watumiaji ${uniqueIds.length}.`,
    outcome: "success",
    source: "iris-admin-backend",
    adminUid,
    recipientCount: created.length,
    recipients: recipientProfiles,
    message: message.trim(),
    createdAt: now,
  });
  return { action: "send_announcement", sent: created.length, recipients: recipientProfiles, message: message.trim(), deliveryStatus: "notification_saved" };
}

async function deleteRegisteredPhone(projectId, phoneDocId, adminUid) {
  if (typeof phoneDocId !== "string" || !/^[A-Za-z0-9_-]{1,150}$/.test(phoneDocId)) {
    throw Object.assign(new Error("Rekodi ya simu haijatambulika."), { statusCode: 400 });
  }
  const db = getAdminApp().firestore();
  const phoneRef = db.collection("phones").doc(phoneDocId);
  const phoneSnapshot = await phoneRef.get();
  if (!phoneSnapshot.exists) throw Object.assign(new Error("Simu hii haipo tena kwenye orodha."), { statusCode: 404 });
  const phone = { id: phoneSnapshot.id, ...phoneSnapshot.data() };
  const imei = String(phone.imei || "").trim();
  const ownerId = String(phone.userId || phone.ownerId || "").trim();

  // Only remove records tied to this exact registered phone. Keep the owner's
  // other registered devices, account, notifications, and unrelated history intact.
  const deviceId = String(phone.trackingDeviceId || phone.deviceId || "").trim();
  const [lostByPhone, lostByImei, historyByPhone, historyByImei, liveByPhone, liveByImei, liveByDevice, liveByUserDoc] = await Promise.all([
    db.collection("lostPhones").where("phoneId", "==", phoneDocId).get(),
    imei ? db.collection("lostPhones").where("imei", "==", imei).get() : Promise.resolve({ docs: [] }),
    db.collection("locationHistory").where("phoneId", "==", phoneDocId).get(),
    imei ? db.collection("locationHistory").where("imei", "==", imei).get() : Promise.resolve({ docs: [] }),
    db.collection("live_locations").where("phoneId", "==", phoneDocId).get(),
    imei ? db.collection("live_locations").where("imei", "==", imei).get() : Promise.resolve({ docs: [] }),
    deviceId ? db.collection("live_locations").where("trackingDeviceId", "==", deviceId).get() : Promise.resolve({ docs: [] }),
    ownerId ? db.collection("live_locations").doc(ownerId).get() : Promise.resolve({ exists: false, ref: null, data: () => ({}) }),
  ]);
  const lostRefs = new Map();
  for (const item of [...lostByPhone.docs, ...lostByImei.docs]) {
    const data = item.data();
    const sameOwner = !ownerId || String(data.userId || data.ownerId || "") === ownerId;
    const linkedToPhone = data.phoneId === phoneDocId || (imei && String(data.imei || "").trim() === imei);
    if (sameOwner && linkedToPhone) lostRefs.set(item.id, item.ref);
  }
  const historyRefs = new Map();
  for (const item of [...historyByPhone.docs, ...historyByImei.docs]) {
    const data = item.data();
    const sameOwner = !ownerId || String(data.userId || data.ownerId || "") === ownerId;
    const linkedToPhone = data.phoneId === phoneDocId || (imei && String(data.imei || "").trim() === imei);
    if (sameOwner && linkedToPhone) historyRefs.set(item.id, item.ref);
  }

  const liveRefs = new Map();
  for (const item of [...liveByPhone.docs, ...liveByImei.docs, ...liveByDevice.docs]) {
    const data = item.data();
    const sameOwner = !ownerId || String(data.userId || data.ownerId || "") === ownerId;
    const linkedToPhone = data.phoneId === phoneDocId
      || (imei && String(data.imei || "").trim() === imei)
      || (deviceId && String(data.trackingDeviceId || "") === deviceId);
    if (sameOwner && linkedToPhone) liveRefs.set(item.id, item.ref);
  }
  if (liveByUserDoc.exists) {
    const data = liveByUserDoc.data() || {};
    const linkedToPhone = data.phoneId === phoneDocId
      || (imei && String(data.imei || "").trim() === imei)
      || (deviceId && String(data.trackingDeviceId || "") === deviceId);
    if (linkedToPhone) liveRefs.set(liveByUserDoc.ref.id, liveByUserDoc.ref);
  }

  const refs = [phoneRef, ...[...lostRefs.values()], ...[...historyRefs.values()], ...[...liveRefs.values()]];
  // Firestore write batches are limited to 500 operations.
  for (let offset = 0; offset < refs.length; offset += 450) {
    const batch = db.batch();
    refs.slice(offset, offset + 450).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }

  try {
    await createDocument(projectId, "irisAgentLogs", {
    action: "delete_registered_phone",
    reason: `Admin ameondoa simu iliyosajiliwa (IMEI ya mwisho: ${imei ? imei.slice(-4) : "—"}); rekodi ${refs.length} zimeondolewa.`,
    outcome: "success",
    source: "iris-admin-backend",
    adminUid,
    ownerId,
    phoneDocId,
    deletedRecords: refs.length,
    deletedLostReports: lostRefs.size,
    deletedLocationPoints: historyRefs.size,
    deletedLiveLocations: liveRefs.size,
    createdAt: new Date().toISOString(),
    });
  } catch (auditError) {
    // The destructive action has already succeeded; never report it as failed
    // just because the audit collection is temporarily unavailable.
    console.error("Phone deletion audit log could not be written:", auditError);
  }
  return {
    action: "delete_registered_phone",
    phoneDocId,
    deletedRecords: refs.length,
    deletedLostReports: lostRefs.size,
    deletedLocationPoints: historyRefs.size,
    deletedLiveLocations: liveRefs.size,
  };
}


async function sendAnnouncementToAll(projectId, message, adminUid) {
  if (typeof message !== "string" || message.trim().length < 5 || message.length > 1500) throw Object.assign(new Error("Ujumbe lazima uwe na herufi 5 hadi 1,500."), { statusCode: 400 });
  const db = getAdminApp().firestore();
  const snapshot = await db.collection("users").select().get();
  if (snapshot.size > 5000) throw Object.assign(new Error("Watumiaji wamezidi kiwango cha tangazo moja (5,000); tumia makundi."), { statusCode: 413 });
  const now = new Date().toISOString();
  let sent = 0;
  for (let offset = 0; offset < snapshot.docs.length; offset += 400) {
    const batch = db.batch();
    for (const user of snapshot.docs.slice(offset, offset + 400)) {
      batch.set(db.collection("notifications").doc(), { userId: user.id, ownerId: user.id, title: "Tangazo kutoka SimuSalama", message: message.trim(), type: "announcement", source: "iris_admin_backend", sender: ADMIN_EMAIL, read: false, createdAt: now });
      sent += 1;
    }
    await batch.commit();
  }
  await createDocument(projectId, "irisAgentLogs", { action: "send_announcement_all", reason: "Admin ametuma tangazo kwa watumiaji wote.", outcome: "success", source: "iris-admin-backend", adminUid, recipientCount: sent, createdAt: now });
  return { action: "send_announcement_all", sent };
}

async function lookupPhone(projectId, imei, adminUid) {
  if (typeof imei !== "string" || !/^\\d{15}$/.test(imei)) throw Object.assign(new Error("IMEI lazima iwe na tarakimu 15."), { statusCode: 400 });
  const db = getAdminApp().firestore();
  const [registered, lost, found] = await Promise.all([
    db.collection("phones").where("imei", "==", imei).limit(5).get(),
    db.collection("lostPhones").where("imei", "==", imei).limit(5).get(),
    db.collection("foundPhones").where("imei", "==", imei).limit(5).get(),
  ]);
  const records = [...registered.docs.map((d) => ({ collection: "phones", id: d.id, ...d.data() })), ...lost.docs.map((d) => ({ collection: "lostPhones", id: d.id, ...d.data() })), ...found.docs.map((d) => ({ collection: "foundPhones", id: d.id, ...d.data() }))];
  await createDocument(projectId, "irisAgentLogs", { action: "lookup_phone", reason: `Admin ametafuta rekodi ya simu kwa IMEI inayoishia ${imei.slice(-4)}.`, outcome: "success", source: "iris-admin-backend", adminUid, matchCount: records.length, createdAt: new Date().toISOString() });
  return { action: "lookup_phone", records: records.map((r) => ({ collection: r.collection, documentId: r.id, brand: r.brand || null, model: r.model || r.phoneModel || null, imeiLast4: String(r.imei || "").slice(-4), status: r.status || null, ownerId: r.userId || r.ownerId || null, createdAt: r.createdAt || null, updatedAt: r.updatedAt || r.lastSeen || null })) };
}

async function lookupLocations(projectId, targetId, adminUid) {
  if (typeof targetId !== "string" || !/^[A-Za-z0-9_-]{1,150}$/.test(targetId)) throw Object.assign(new Error("Weka User ID au Phone document ID halali."), { statusCode: 400 });
  const db = getAdminApp().firestore();
  const [liveById, historyByPhone, historyByUser] = await Promise.all([
    db.collection("live_locations").doc(targetId).get(),
    db.collection("locationHistory").where("phoneId", "==", targetId).limit(100).get(),
    db.collection("locationHistory").where("userId", "==", targetId).limit(100).get(),
  ]);
  const history = new Map();
  for (const d of [...historyByPhone.docs, ...historyByUser.docs]) history.set(d.id, { id: d.id, ...d.data() });
  const live = liveById.exists ? liveById.data() : null;
  await createDocument(projectId, "irisAgentLogs", { action: "lookup_locations", reason: "Admin ametafuta location kwa rekodi iliyotajwa.", outcome: "success", source: "iris-admin-backend", adminUid, targetRef: targetId.slice(-6), historyCount: history.size, createdAt: new Date().toISOString() });
  return { action: "lookup_locations", liveLocation: live ? { latitude: live.latitude ?? live.lat ?? null, longitude: live.longitude ?? live.lng ?? null, accuracy: live.accuracy ?? null, updatedAt: live.updatedAt || live.timestamp || null } : null, history: [...history.values()].map((item) => ({ latitude: item.latitude ?? item.lat ?? null, longitude: item.longitude ?? item.lng ?? null, accuracy: item.accuracy ?? null, createdAt: item.createdAt || item.timestamp || null })) };
}

async function deepScan(projectId, adminUid) {
  const [lostPhones, foundPhones] = await Promise.all([
    listDocuments(projectId, "lostPhones", 10),
    listDocuments(projectId, "foundPhones", 10),
  ]);
  const foundImeis = new Set(foundPhones.map((phone) => String(phone.imei || "").trim()).filter(Boolean));
  const matches = lostPhones
    .filter((phone) => phone.imei && foundImeis.has(String(phone.imei).trim()))
    .slice(0, 100)
    .map((phone) => ({
      imei: String(phone.imei),
      brand: phone.brand || "",
      model: phone.model || phone.phoneModel || "",
      location: phone.location || phone.lastLocation || "Mahali hapajulikani",
      status: phone.status || "lost",
    }));
  await createDocument(projectId, "irisAgentLogs", {
    action: "deep_scan",
    reason: `Deep Scan imekagua rekodi ${lostPhones.length} za lostPhones na ${foundPhones.length} za foundPhones.`,
    outcome: "success",
    source: "iris-admin-backend",
    adminUid,
    matches: matches.length,
    createdAt: new Date().toISOString(),
  });
  return { action: "deep_scan", scannedLost: lostPhones.length, scannedFound: foundPhones.length, matches };
}


async function deleteMyPhoneForUser(req, res) {
  try {
    const header = req.headers.authorization || req.headers.Authorization || "";
    const token = String(header).replace(/^Bearer\s+/i, "").trim();
    if (!token) return send(res, 401, { success: false, error: "Ingia tena kwenye akaunti yako." });
    const admin = getAdminApp();
    const decoded = await admin.auth().verifyIdToken(token);
    const phoneDocId = req.body?.phoneDocId;
    if (typeof phoneDocId !== "string" || !/^[A-Za-z0-9_-]{1,150}$/.test(phoneDocId)) return send(res, 400, { success: false, error: "Kitambulisho cha simu si sahihi." });
    const db = admin.firestore();
    const phoneRef = db.collection("phones").doc(phoneDocId);
    const phoneSnapshot = await phoneRef.get();
    if (!phoneSnapshot.exists) return send(res, 404, { success: false, error: "Simu hii haipo tena kwenye orodha." });
    const phone = phoneSnapshot.data();
    const ownerId = String(phone.userId || phone.ownerId || "");
    if (!ownerId || decoded.uid !== ownerId) return send(res, 403, { success: false, error: "Huna ruhusa ya kufuta simu hii." });
    const imei = String(phone.imei || "").trim();
    const deviceId = String(phone.trackingDeviceId || phone.deviceId || "").trim();
    const [lostByPhone, lostByImei, historyByPhone, historyByImei, liveByPhone, liveByImei, liveByDevice, liveByUserDoc] = await Promise.all([
      db.collection("lostPhones").where("phoneId", "==", phoneDocId).get(),
      imei ? db.collection("lostPhones").where("imei", "==", imei).get() : Promise.resolve({ docs: [] }),
      db.collection("locationHistory").where("phoneId", "==", phoneDocId).get(),
      imei ? db.collection("locationHistory").where("imei", "==", imei).get() : Promise.resolve({ docs: [] }),
      db.collection("live_locations").where("phoneId", "==", phoneDocId).get(),
      imei ? db.collection("live_locations").where("imei", "==", imei).get() : Promise.resolve({ docs: [] }),
      deviceId ? db.collection("live_locations").where("trackingDeviceId", "==", deviceId).get() : Promise.resolve({ docs: [] }),
      db.collection("live_locations").doc(ownerId).get(),
    ]);
    const refs = new Map([[phoneRef.path, phoneRef]]);
    const locationRefs = new Set();
    const liveRefs = new Set();
    for (const item of [...lostByPhone.docs, ...lostByImei.docs, ...historyByPhone.docs, ...historyByImei.docs, ...liveByPhone.docs, ...liveByImei.docs, ...liveByDevice.docs]) {
      const data = item.data();
      const sameOwner = String(data.userId || data.ownerId || "") === ownerId;
      const linked = data.phoneId === phoneDocId
        || (imei && String(data.imei || "").trim() === imei)
        || (deviceId && String(data.trackingDeviceId || "") === deviceId);
      if (sameOwner && linked) {
        refs.set(item.ref.path, item.ref);
        if (item.ref.parent.id === "locationHistory") locationRefs.add(item.id);
        if (item.ref.parent.id === "live_locations") liveRefs.add(item.id);
      }
    }
    if (liveByUserDoc.exists) {
      const data = liveByUserDoc.data() || {};
      const linked = data.phoneId === phoneDocId
        || (imei && String(data.imei || "").trim() === imei)
        || (deviceId && String(data.trackingDeviceId || "") === deviceId);
      if (linked) {
        refs.set(liveByUserDoc.ref.path, liveByUserDoc.ref);
        liveRefs.add(liveByUserDoc.id);
      }
    }
    const allRefs = [...refs.values()];
    for (let offset = 0; offset < allRefs.length; offset += 450) {
      const batch = db.batch();
      allRefs.slice(offset, offset + 450).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    return send(res, 200, { success: true, phoneDocId, deletedRecords: allRefs.length, deletedLocationPoints: locationRefs.size, deletedLiveLocations: liveRefs.size });
  } catch (error) {
    console.error("User phone deletion failed:", error?.message || error);
    return send(res, error.statusCode || 500, { success: false, error: error.message || "Imeshindikana kufuta simu." });
  }
}

export default async function irisCommand(req, res) {
  applyCors(req, res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { success: false, error: "Method not allowed." });
  }
  const action = req.body?.action;
  if (action === "delete_my_phone" || String(req.url || "").startsWith("/api/delete-my-phone")) return deleteMyPhoneForUser(req, res);
  let admin;
  try {
    admin = await verifyAdminRequest(req);
  } catch (error) {
    return send(res, error.statusCode || 401, { success: false, error: error.message || "Unauthorized." });
  }

  try {
    const projectId = getProjectId();
    let result;
    if (action === "approve_tracking") {
      result = await approveTracking(projectId, String(req.body?.imei || "").trim(), admin.uid);
    } else if (action === "send_announcement") {
      result = await sendAnnouncement(projectId, req.body?.userIds, req.body?.message, admin.uid);
    } else if (action === "delete_registered_phone") {
      result = await deleteRegisteredPhone(projectId, String(req.body?.phoneDocId || ""), admin.uid);
    } else if (action === "send_announcement_all") {
      result = await sendAnnouncementToAll(projectId, req.body?.message, admin.uid);
    } else if (action === "lookup_phone") {
      result = await lookupPhone(projectId, String(req.body?.imei || "").trim(), admin.uid);
    } else if (action === "lookup_locations") {
      result = await lookupLocations(projectId, String(req.body?.targetId || "").trim(), admin.uid);
    } else if (action === "deep_scan") {
      result = await deepScan(projectId, admin.uid);
    } else {
      return send(res, 400, { success: false, error: "Command haipo kwenye allowlist ya Iris Admin." });
    }
    return send(res, 200, { success: true, ...result });
  } catch (error) {
    console.error("Iris Admin backend command failed:", error);
    return send(res, error.statusCode || 500, {
      success: false,
      error: error.message || "Command imeshindwa.",
    });
  }
}
