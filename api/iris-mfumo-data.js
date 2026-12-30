// FILE: api/iris-mfumo-data.js - VERCEL - INAFANYA KAZI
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
  alerts: 80,
  protectionRequests: 80,
  notifications: 80,
  irisAgentLogs: 50,
};

export default async function irisMfumoData(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(res, 405, { success: false, error: "Method not allowed." });
  }

  try {
    // Match AdminGuard and firestore.rules:isSystem(): the configured admin email
    // is the authorization boundary; do not silently hide all Command Center
    // inventory/history behind a separate email_verified requirement.
    await verifyAdminRequest(req);
  } catch (error) {
    return send(res, error.statusCode || 401, {
      success: false,
      error: error.message || "Unauthorized.",
    });
  }

  if (!process.env.FIREBASE_SERVICE_ACCOUNT && !process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return send(res, 503, { success: false, error: "FIREBASE_SERVICE_ACCOUNT haijawekwa kwenye Vercel Environment Variables." });
  }

  try {
    // Reads are bounded and shared briefly within this serverless instance.
    const entries = await readCollections(COLLECTIONS, { concurrency: 1, cacheMs: 120000 });
    entries.filter(([, result]) => result.error).forEach(([name, result]) => {
      console.error(`Iris data endpoint could not read ${name}:`, result.error);
    });
    const collections = Object.fromEntries(entries.map(([name, result]) => [name, result.documents]));
    const collectionErrors = entries
      .filter(([, result]) => result.error)
      .map(([name, result]) => ({ name, error: result.error }));
    return send(res, 200, { success: true, collections, collectionErrors, updatedAt: new Date().toISOString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Backend data read failed.";
    console.error("Iris data endpoint failed:", message);
    const permissionDenied = /permission|forbidden|403/i.test(message);
    return send(res, 503, {
      success: false,
      error: permissionDenied
        ? "Service account haina ruhusa ya kusoma Firestore. Inahitaji IAM role ya Cloud Datastore User kwenye Firebase project."
        : message,
    });
  }
}
