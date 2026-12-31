import { readCollections, verifyAdminRequest } from "../server/iris-backend.mjs";

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, max-age=30, stale-while-revalidate=60");
  res.end(JSON.stringify(payload));
}

const COLLECTIONS = {
  users: 2000,
  lostPhones: 2000,
  phones: 2000,
  blockedShops: 40,
  live_locations: 120,
  payments: 80,
  protectedAccounts: 80,
  foundPhones: 40,
  settings: 30,
  alerts: 80,
  protectionRequests: 80,
  notifications: 80,
  irisAgentLogs: 80,
};

export default async function irisAdminData(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(res, 405, { success: false, error: "Method not allowed." });
  }

  try {
    await verifyAdminRequest(req);
  } catch (error) {
    return send(res, error.statusCode || 401, {
      success: false,
      error: error.message || "Unauthorized.",
    });
  }

  if (!process.env.FIREBASE_SERVICE_ACCOUNT && !process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return send(res, 503, { success: false, error: "FIREBASE_SERVICE_ACCOUNT_JSON haijawekwa kwenye Vercel Environment Variables." });
  }

  try {
    // Reads are bounded and shared briefly within this serverless instance.
    const entries = await readCollections(COLLECTIONS, { concurrency: 1, cacheMs: 30000 });
    entries.filter(([, result]) => result.error).forEach(([name, result]) => {
      console.error(`Iris data endpoint could not read ${name}:`, result.error);
    });
    const collections = Object.fromEntries(entries.map(([name, result]) => [name, result.documents]));

    // Firebase Authentication is the canonical source for email verification.
    // Enrich each Firestore profile by its document ID (Firebase UID).
    try {
      const { getAdminApp } = await import("../server/iris-backend.mjs");
      const auth = getAdminApp().auth();
      const userRows = Array.isArray(collections.users) ? collections.users : [];
      const uniqueUids = [...new Set(userRows.map((row) => String(row.id || "")).filter(Boolean))];
      const authByUid = new Map();
      for (let i = 0; i < uniqueUids.length; i += 100) {
        const batch = uniqueUids.slice(i, i + 100);
        const result = await auth.getUsers(batch.map((uid) => ({ uid })));
        for (const authUser of result.users) {
          authByUid.set(authUser.uid, {
            emailVerified: authUser.emailVerified === true,
            authEmail: authUser.email || "",
            authDisplayName: authUser.displayName || "",
            authUserFound: true,
          });
        }
        for (const missing of result.notFound || []) {
          authByUid.set(missing.uid, { emailVerified: null, authUserFound: false });
        }
      }
      collections.users = userRows.map((row) => {
        const authState = authByUid.get(String(row.id || ""));
        return authState
          ? { ...row, ...authState, email: authState.authEmail || row.email || "", name: row.name || authState.authDisplayName || "" }
          : { ...row, emailVerified: null, authUserFound: false };
      });
    } catch (error) {
      console.error("Admin user verification enrichment failed:", error?.code || error?.message || "unknown");
      collections.users = (collections.users || []).map((row) => ({ ...row, emailVerified: null, authUserFound: null }));
    }

    const collectionErrors = entries
      .filter(([, result]) => result.error)
      .map(([name, result]) => ({ name, error: result.error }));
    const readableCollections = entries.length - collectionErrors.length;
    return send(res, 200, {
      success: true,
      health: collectionErrors.length ? "degraded" : "healthy",
      readableCollections,
      totalCollections: entries.length,
      collections,
      collectionErrors,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Backend data read failed.";
    console.error("Iris data endpoint failed:", message);
    const permissionDenied = /permission|forbidden|403|PERMISSION_DENIED/i.test(message);
    return send(res, 503, {
      success: false,
      error: permissionDenied
        ? "Service Account haina ruhusa ya kusoma Firestore. Mpe Cloud Datastore User (roles/datastore.user) kwenye Firebase project sahihi."
        : message,
    });
  }
}
