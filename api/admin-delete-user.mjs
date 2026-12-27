import { getAdminApp, verifySystemRequest } from "../server/iris-backend.mjs";

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";
const RELATED_COLLECTIONS = [
  ["phones", ["userId", "ownerId"]],
  ["lostPhones", ["userId", "ownerId", "finderId"]],
  ["foundPhones", ["userId", "ownerId", "finderId"]],
  ["notifications", ["userId", "ownerId"]],
  ["protectionRequests", ["userId", "ownerId"]],
  ["protectedAccounts", ["userId", "ownerId"]],
  ["protectedContacts", ["userId", "ownerId"]],
  ["alerts", ["userId", "ownerId"]],
  ["locationHistory", ["userId", "ownerId"]],
  ["payments", ["userId", "ownerId"]],
  ["trackingRequests", ["userId", "ownerId", "requesterId", "targetUserId"]],
];

async function collectMatchingDocs(db, collectionName, field, userId, refs) {
  let cursor = null;
  while (true) {
    let query = db.collection(collectionName).where(field, "==", userId).limit(250);
    if (cursor) query = query.startAfter(cursor);
    const snapshot = await query.get();
    if (snapshot.empty) break;
    for (const document of snapshot.docs) refs.set(document.ref.path, document.ref);
    cursor = snapshot.docs[snapshot.docs.length - 1];
    if (snapshot.size < 250) break;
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
    return send(res, 403, { success: false, error: "Akaunti ya Admin iliyothibitishwa pekee ndiyo inaweza kufuta watumiaji." });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const userId = String(body.userId || "").trim();
    const confirmEmail = String(body.confirmEmail || "").trim().toLowerCase();
    if (!userId || userId.length > 128 || !confirmEmail) {
      return send(res, 400, { success: false, error: "User ID na uthibitisho wa email vinahitajika." });
    }
    if (userId === adminUser.uid || confirmEmail === ADMIN_EMAIL.toLowerCase()) {
      return send(res, 403, { success: false, error: "Akaunti ya Admin haiwezi kufutwa." });
    }

    const app = getAdminApp();
    const auth = app.auth();
    const db = app.firestore();
    const account = await auth.getUser(userId);
    if (!account.email || account.email.trim().toLowerCase() !== confirmEmail) {
      return send(res, 409, { success: false, error: "Email ya uthibitisho haifanani na akaunti iliyochaguliwa." });
    }
    if (account.email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
      return send(res, 403, { success: false, error: "Akaunti ya Admin haiwezi kufutwa." });
    }

    const userDoc = db.collection("users").doc(userId);
    const userSnapshot = await userDoc.get();
    if (!userSnapshot.exists) {
      return send(res, 404, { success: false, error: "Wasifu wa mtumiaji haupo. Hakuna kilichofutwa." });
    }
    const storedEmail = String(userSnapshot.get("email") || "").trim().toLowerCase();
    if (storedEmail && storedEmail !== confirmEmail) {
      return send(res, 409, { success: false, error: "Email ya Firebase na wasifu wa Firestore hazilingani." });
    }

    const refs = new Map();
    refs.set(userDoc.path, userDoc);
    const liveLocation = db.collection("live_locations").doc(userId);
    const liveSnapshot = await liveLocation.get();
    if (liveSnapshot.exists) refs.set(liveLocation.path, liveLocation);

    for (const [collectionName, fields] of RELATED_COLLECTIONS) {
      for (const field of fields) {
        await collectMatchingDocs(db, collectionName, field, userId, refs);
      }
    }

    // Remove the Auth identity first so the account cannot continue signing in.
    await auth.deleteUser(userId);
    let deletedDocuments = 0;
    for (const reference of refs.values()) {
      await db.recursiveDelete(reference);
      deletedDocuments += 1;
    }

    console.info("Admin deleted a user account and related records", {
      adminUid: adminUser.uid,
      targetUid: userId,
      relatedDocumentRoots: deletedDocuments,
    });
    return send(res, 200, { success: true, deletedDocuments });
  } catch (error) {
    console.error("Admin user deletion failed:", error?.message || error);
    return send(res, 500, {
      success: false,
      error: "Kufuta akaunti hakukukamilika. Angalia log za backend kabla ya kujaribu tena.",
    });
  }
}
