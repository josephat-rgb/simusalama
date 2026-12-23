import { getProjectId, listDocuments, verifyAdminRequest } from "../server/iris-backend.mjs";

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

const COLLECTIONS = {
  users: 500,
  lostPhones: 500,
  phones: 500,
  blockedShops: 200,
  live_locations: 500,
  payments: 500,
  protectedAccounts: 500,
  foundPhones: 200,
  settings: 100,
  alerts: 200,
  protectionRequests: 200,
  notifications: 200,
  irisAgentLogs: 200,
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
    const projectId = getProjectId();
    const entries = await Promise.all(Object.entries(COLLECTIONS).map(async ([name, maxDocuments]) => {
      try {
        return [name, { documents: await listDocuments(projectId, name, maxDocuments), error: null }];
      } catch (error) {
        const message = error instanceof Error ? error.message : "Firestore read failed.";
        console.error(`Iris data endpoint could not read ${name}:`, message);
        return [name, { documents: [], error: message }];
      }
    }));
    const collections = Object.fromEntries(entries.map(([name, result]) => [name, result.documents]));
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
