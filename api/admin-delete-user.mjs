import { getAdminApp, verifySystemRequest } from "../server/iris-backend.mjs";

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(payload));
}

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";
const RELATED_COLLECTIONS = [
  ["phones", ["userId", "ownerId"]],
  ["lostPhones", ["userId", "ownerId"]],
  ["foundPhones", ["userId", "ownerId"]],
  ["blockedShops", ["userId", "ownerId"]],
  ["notifications", ["userId", "ownerId"]],
  ["protectionRequests", ["userId", "ownerId"]],
  ["protectedAccounts", ["userId", "ownerId"]],
  ["protectedContacts", ["userId", "ownerId"]],
  ["alerts", ["userId", "ownerId"]],
  ["locationHistory", ["userId", "ownerId"]],
  ["payments", ["userId", "ownerId"]],
  ["pushTokens", ["userId"]],
  ["deviceAccessRequests", ["ownerId", "requesterId"]],
  ["trackingRequests", ["userId", "ownerId", "requesterId", "targetUserId"]],
];

async function collectMatchingDocs(db, collectionName, field, userId, refs) {
  let cursor = null;
  while (true) {
    let query = db.collection(collectionName).where(field, "==", userId).limit(200);
    if (cursor) query = query.startAfter(cursor);
    const snapshot = await query.get();
    for (const document of snapshot.docs) refs.set(document.ref.path, document.ref);
    if (snapshot.size < 200) break;
    cursor = snapshot.docs[snapshot.docs.length - 1];
  }
}

export default async function adminDeleteUser(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { success: false, error: "Method not allowed." });
  }

  let adminUser;
  try {
    adminUser = await verifySystemRequest(req);
  } catch (error) {
    return send(res, error.statusCode || 401, { success: false, error: error.message || "Unauthorized." });
  }
  if (adminUser.email !== ADMIN_EMAIL || adminUser.email_verified !== true) {
    return send(res, 403, { success: false, error: "Admin aliyethibitishwa pekee ndiye anayeruhusiwa." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const userId = String(body.userId || "").trim();
    const confirmEmail = String(body.confirmEmail || "").trim().toLowerCase();
    const deleteUnnamed = body.deleteUnnamed === true;
    if (!userId || userId.length > 128 || (!deleteUnnamed && (!confirmEmail || confirmEmail.length > 254))) {
      return send(res, 400, { success: false, error: "User ID na uthibitisho unaohitajika vinahitajika." });
    }
    if (userId === adminUser.uid || confirmEmail === ADMIN_EMAIL.toLowerCase()) {
      return send(res, 403, { success: false, error: "Akaunti ya Admin haiwezi kufutwa." });
    }

    const app = getAdminApp();
    const auth = app.auth();
    const db = app.firestore();
    let account = null;
    try {
      account = await auth.getUser(userId);
    } catch (error) {
      if (error?.code !== "auth/user-not-found") throw error;
    }
    const userDoc = db.collection("users").doc(userId);
    const userSnapshot = await userDoc.get();
    const authEmail = String(account?.email || "").trim().toLowerCase();
    const storedEmail = String(userSnapshot.get("email") || "").trim().toLowerCase();
    if (!account && !userSnapshot.exists) return send(res, 404, { success: false, error: "Akaunti haipo." });
    if (deleteUnnamed) {
      const authName = String(account?.displayName || "").trim();
      const storedName = String(userSnapshot.get("name") || userSnapshot.get("displayName") || "").trim();
      if (authName || storedName) {
        return send(res, 409, { success: false, error: "Uthibitisho wa moja kwa moja unaruhusiwa kwa akaunti zisizo na jina pekee." });
      }
    } else if ((authEmail && authEmail !== confirmEmail) || (storedEmail && storedEmail !== confirmEmail)) {
      return send(res, 409, { success: false, error: "Email haifanani na akaunti iliyochaguliwa." });
    }
    if (authEmail === ADMIN_EMAIL.toLowerCase() || storedEmail === ADMIN_EMAIL.toLowerCase()) {
      return send(res, 403, { success: false, error: "Akaunti ya Admin haiwezi kufutwa." });
    }

    const refs = new Map();
    refs.set(userDoc.path, userDoc);
    const liveLocation = db.collection("live_locations").doc(userId);
    const liveSnapshot = await liveLocation.get();
    if (liveSnapshot.exists) refs.set(liveLocation.path, liveLocation);
    for (const [collectionName, fields] of RELATED_COLLECTIONS) {
      for (const field of fields) await collectMatchingDocs(db, collectionName, field, userId, refs);
    }

    // Keep Auth active if Firestore cleanup fails so Admin can retry safely.
    let deletedDocuments = 0;
    for (const reference of refs.values()) {
      await db.recursiveDelete(reference);
      deletedDocuments += 1;
    }
    if (account) await auth.deleteUser(userId);

    console.info("Admin deleted a user account and associated SimuSalama records", {
      adminUid: adminUser.uid, targetUid: userId, deletedDocuments
    });
    return send(res, 200, { success: true, deletedDocuments });
  } catch (error) {
    console.error("Admin account deletion failed:", error?.code || error?.message || error);
    return send(res, 500, { success: false, error: "Kufuta akaunti hakukamilika. Kagua backend logs kabla ya kujaribu tena." });
  }
}
