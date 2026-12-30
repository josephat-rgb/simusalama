import { getAdminApp } from "../server/iris-backend.mjs";

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

export default async function deleteMyPhone(req, res) {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { success: false, error: "Method not allowed." }); }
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
    const [lostByPhone, lostByImei, historyByPhone, historyByImei] = await Promise.all([
      db.collection("lostPhones").where("phoneId", "==", phoneDocId).get(),
      imei ? db.collection("lostPhones").where("imei", "==", imei).get() : Promise.resolve({ docs: [] }),
      db.collection("locationHistory").where("phoneId", "==", phoneDocId).get(),
      imei ? db.collection("locationHistory").where("imei", "==", imei).get() : Promise.resolve({ docs: [] }),
    ]);
    const refs = new Map([[phoneRef.path, phoneRef]]);
    for (const item of [...lostByPhone.docs, ...lostByImei.docs, ...historyByPhone.docs, ...historyByImei.docs]) {
      const data = item.data();
      const sameOwner = String(data.userId || data.ownerId || "") === ownerId;
      const linked = data.phoneId === phoneDocId || (imei && String(data.imei || "").trim() === imei);
      if (sameOwner && linked) refs.set(item.ref.path, item.ref);
    }
    const allRefs = [...refs.values()];
    for (let offset = 0; offset < allRefs.length; offset += 450) {
      const batch = db.batch();
      allRefs.slice(offset, offset + 450).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    return send(res, 200, { success: true, phoneDocId, deletedRecords: allRefs.length, deletedLocationPoints: [...historyByPhone.docs, ...historyByImei.docs].filter((item) => { const d = item.data(); return String(d.userId || d.ownerId || "") === ownerId && (d.phoneId === phoneDocId || (imei && String(d.imei || "").trim() === imei)); }).length });
  } catch (error) {
    console.error("User phone deletion failed:", error?.message || error);
    return send(res, error.statusCode || 500, { success: false, error: error.message || "Imeshindikana kufuta simu." });
  }
}