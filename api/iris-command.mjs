import {
  createDocument,
  getProjectId,
  getAdminApp,
  listDocuments,
  verifyAdminRequest,
  writeDocument,
} from "../server/iris-backend.mjs";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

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
  const created = await Promise.all(uniqueIds.map((userId) => createDocument(projectId, "notifications", {
    userId,
    ownerId: userId,
    title: "Tangazo kutoka SimuSalama",
    message: message.trim(),
    type: "announcement",
    source: "iris_admin_backend",
    sender: ADMIN_EMAIL,
    read: false,
    createdAt: now,
  })));
  await createDocument(projectId, "irisAgentLogs", {
    action: "send_announcement",
    reason: `Admin ametuma tangazo kwa watumiaji ${uniqueIds.length}.`,
    outcome: "success",
    source: "iris-admin-backend",
    adminUid,
    recipientCount: created.length,
    createdAt: now,
  });
  return { action: "send_announcement", sent: created.length };
}

async function deleteRegisteredPhone(projectId, phoneDocId, adminUid) {
  if (typeof phoneDocId !== "string" || !/^[A-Za-z0-9_-]{1,150}$/.test(phoneDocId)) {
    throw Object.assign(new Error("Rekodi ya simu haijatambulika."), { statusCode: 400 });
  }

  const db = getAdminApp().firestore();
  const phoneRef = db.collection("phones").doc(phoneDocId);
  const phoneSnapshot = await phoneRef.get();
  if (!phoneSnapshot.exists) {
    throw Object.assign(new Error("Simu hii haipo tena kwenye orodha."), { statusCode: 404 });
  }

  const phone = { id: phoneSnapshot.id, ...phoneSnapshot.data() };
  const imei = String(phone.imei || "").trim();
  const ownerId = String(phone.userId || phone.ownerId || "").trim();

  // Delete the primary registration first. Previously, related-history reads ran
  // before this write; a Firestore read/quota failure left the registered phone
  // untouched while the UI remained in its deleting state.
  await phoneRef.delete();

  const cleanupErrors = [];
  let deletedLostReports = 0;
  let deletedLocationPoints = 0;

  try {
    const [lostByPhone, lostByImei, history] = await Promise.all([
      db.collection("lostPhones").where("phoneId", "==", phoneDocId).get(),
      imei ? db.collection("lostPhones").where("imei", "==", imei).get() : Promise.resolve({ docs: [] }),
      db.collection("locationHistory").where("phoneId", "==", phoneDocId).get(),
    ]);

    const lostRefs = new Map();
    for (const item of [...lostByPhone.docs, ...lostByImei.docs]) {
      const data = item.data();
      const linkedByPhoneId = String(data.phoneId || "") === phoneDocId;
      const linkedByImeiAndOwner = Boolean(imei && ownerId)
        && String(data.imei || "").trim() === imei
        && String(data.userId || data.ownerId || "") === ownerId;
      if (linkedByPhoneId || linkedByImeiAndOwner) lostRefs.set(item.id, item.ref);
    }

    const refs = [...lostRefs.values(), ...history.docs.map((item) => item.ref)];
    for (let offset = 0; offset < refs.length; offset += 450) {
      const batch = db.batch();
      refs.slice(offset, offset + 450).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    deletedLostReports = lostRefs.size;
    deletedLocationPoints = history.size;
  } catch (cleanupError) {
    const message = cleanupError instanceof Error ? cleanupError.message : String(cleanupError || "Unknown cleanup error");
    cleanupErrors.push(message.slice(0, 300));
    console.error("Registered phone was deleted but linked-record cleanup was incomplete:", {
      phoneDocId,
      ownerId,
      error: message,
    });
  }

  try {
    await createDocument(projectId, "irisAgentLogs", {
      action: "delete_registered_phone",
      reason: `Admin ameondoa simu iliyosajiliwa (IMEI ya mwisho: ${imei ? imei.slice(-4) : "—"}); ripoti ${deletedLostReports} na location points ${deletedLocationPoints} zimeondolewa.`,
      outcome: cleanupErrors.length ? "partial_success" : "success",
      source: "iris-admin-backend",
      adminUid,
      ownerId,
      phoneDocId,
      deletedRecords: 1 + deletedLostReports + deletedLocationPoints,
      deletedLostReports,
      deletedLocationPoints,
      cleanupErrors,
      createdAt: new Date().toISOString(),
    });
  } catch (auditError) {
    console.error("Phone deletion audit log could not be written:", auditError);
  }

  return {
    action: "delete_registered_phone",
    phoneDocId,
    primaryDeleted: true,
    deletedRecords: 1 + deletedLostReports + deletedLocationPoints,
    deletedLostReports,
    deletedLocationPoints,
    cleanupComplete: cleanupErrors.length === 0,
    cleanupErrors,
  };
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

export default async function irisCommand(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { success: false, error: "Method not allowed." });
  }
  let admin;
  try {
    admin = await verifyAdminRequest(req);
  } catch (error) {
    return send(res, error.statusCode || 401, { success: false, error: error.message || "Unauthorized." });
  }

  try {
    const projectId = getProjectId();
    const action = req.body?.action;
    let result;
    if (action === "approve_tracking") {
      result = await approveTracking(projectId, String(req.body?.imei || "").trim(), admin.uid);
    } else if (action === "send_announcement") {
      result = await sendAnnouncement(projectId, req.body?.userIds, req.body?.message, admin.uid);
    } else if (action === "delete_registered_phone") {
      result = await deleteRegisteredPhone(projectId, String(req.body?.phoneDocId || ""), admin.uid);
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
