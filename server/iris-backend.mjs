// FILE: server/iris-backend.mjs - VERCEL - MFUMO BACKEND
import admin from "firebase-admin";
import jwt from "jsonwebtoken";

function parseServiceAccount(raw) {
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT missing");
  let text = String(raw).trim();
  if (!text.startsWith("{")) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end !== -1) text = text.slice(start, end + 1);
  }
  if (text.startsWith('"') && text.endsWith('"')) text = text.slice(1, -1);
  return JSON.parse(text);
}

let app = null;
function getApp() {
  if (app) return app;
  if (admin.apps.length === 0) {
    const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, "\n");
    const projectId = process.env.FIREBASE_PROJECT_ID || sa.project_id;
    if (!projectId) throw new Error("FIREBASE_PROJECT_ID missing from service-account configuration.");
    admin.initializeApp({
      credential: admin.credential.cert(sa),
      projectId,
    });
  }
  app = admin.app();
  return app;
}

// Shared Firebase Admin app for trusted server-side endpoints.
export function getAdminApp() {
  return getApp();
}

export function getProjectId() {
  const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  return process.env.FIREBASE_PROJECT_ID || sa.project_id;
}


// Shared Firestore document helpers used by Iris Admin commands.
// Keep the projectId argument for compatibility with the existing command API;
// the initialized Admin SDK app is already pinned to the configured project.
export async function writeDocument(projectId, collectionName, documentId, data) {
  if (!collectionName || !documentId || !data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Invalid Firestore document update.");
  }
  const ref = getApp().firestore().collection(String(collectionName)).doc(String(documentId));
  await ref.set(data, { merge: true });
  return { id: ref.id };
}

export async function createDocument(projectId, collectionName, data, documentId = null) {
  if (!collectionName || !data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Invalid Firestore document creation.");
  }
  const collection = getApp().firestore().collection(String(collectionName));
  const ref = documentId ? collection.doc(String(documentId)) : collection.doc();
  await ref.set(data);
  return { id: ref.id };
}

// System automation remains restricted to the verified administrator identity.
export async function verifySystemRequest(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization || "";
  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) {
    const e = new Error("Hakuna token. Ingia tena na akaunti ya Admin.");
    e.statusCode = 401;
    throw e;
  }
  try {
    const decoded = await getApp().auth().verifyIdToken(token);
    if (
      decoded.email !== "jacobsilondwa10@gmail.com" ||
      decoded.email_verified !== true
    ) {
      const e = new Error("Akaunti ya Admin lazima iwe na email iliyothibitishwa.");
      e.statusCode = 403;
      throw e;
    }
    return decoded;
  } catch (err) {
    if (err.statusCode) throw err;
    const code = typeof err?.code === "string" ? err.code : "auth/verification-failed";
    console.error("Firebase Admin could not verify the Admin ID token:", code, err?.message || "");
    const e = new Error(
      code === "auth/id-token-expired"
        ? "Kikao cha Admin kime-expire. Refresh ukurasa na ingia tena."
        : code === "auth/argument-error" || code === "auth/invalid-id-token"
          ? "Firebase haikutambua ID token. Thibitisha kuwa Firebase project ya browser na FIREBASE_SERVICE_ACCOUNT ni project moja."
          : `Firebase Admin imeshindwa kuthibitisha kikao (${code}). Kagua Firebase service account na project configuration.`
    );
    e.statusCode = 401;
    throw e;
  }
}

// The Admin dashboard uses the same identity rule as firestore.rules:isSystem():
// a valid Firebase ID token for the one configured admin email. Email verification
// is still required for system automation endpoints via verifySystemRequest().
export async function verifyAdminRequest(req) {
  const authHeader = req.headers.authorization || req.headers.Authorization || "";
  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) {
    const e = new Error("Hakuna token. Ingia tena na akaunti ya Admin.");
    e.statusCode = 401;
    throw e;
  }
  try {
    const decoded = await getApp().auth().verifyIdToken(token);
    if (decoded.email !== "jacobsilondwa10@gmail.com") {
      const e = new Error("Akaunti hii haina ruhusa ya kufungua Admin Dashboard.");
      e.statusCode = 403;
      throw e;
    }
    return decoded;
  } catch (err) {
    if (err.statusCode) throw err;
    const code = typeof err?.code === "string" ? err.code : "auth/verification-failed";
    console.error("Firebase Admin could not verify the dashboard ID token:", code, err?.message || "");
    const e = new Error(
      code === "auth/id-token-expired"
        ? "Kikao cha Admin kime-expire. Refresh ukurasa na ingia tena."
        : code === "auth/argument-error" || code === "auth/invalid-id-token"
          ? "Firebase haikutambua ID token. Hakikisha Firebase project ya app na Service Account ni moja."
          : `Firebase Admin imeshindwa kuthibitisha kikao cha dashboard (${code}).`
    );
    e.statusCode = 401;
    throw e;
  }
}

// Read a bounded number of documents, paging by document ID instead of silently
// returning only the first Firestore page.
export async function listDocuments(projectId, collectionName, limit = 10) {
  const db = getApp().firestore();
  const maxDocuments = Math.max(0, Math.min(Number(limit) || 10, 5000));
  const pageSize = 250;
  if (collectionName === "locationHistory") {
    const snapshot = await db.collection(collectionName)
      .orderBy("createdAt", "desc")
      .limit(maxDocuments)
      .get();
    return snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
  }

  const documents = [];
  let lastDocument = null;

  while (documents.length < maxDocuments) {
    const batchSize = Math.min(pageSize, maxDocuments - documents.length);
    let query = db.collection(collectionName)
      .orderBy(admin.firestore.FieldPath.documentId())
      .limit(batchSize);
    if (lastDocument) query = query.startAfter(lastDocument);

    const snapshot = await query.get();
    if (snapshot.empty) break;

    documents.push(...snapshot.docs.map((document) => ({
      id: document.id,
      ...document.data(),
    })));
    lastDocument = snapshot.docs[snapshot.docs.length - 1];
    if (snapshot.size < batchSize) break;
  }

  return documents;
}

 
// Keep dashboard/report reads bounded and reuse successful snapshots briefly.
// A small worker pool prevents each endpoint from opening every collection stream
// at once. Failed reads are never cached, so a later manual refresh can recover.
const collectionReadCache = new Map();
const collectionReadInflight = new Map();
const STALE_CACHE_MAX_MS = 10 * 60 * 1000;

export async function readCollections(collectionLimits, options = {}) {
  const concurrency = Math.max(1, Math.min(Number(options.concurrency) || 1, 2));
  const cacheMs = Math.max(0, Number(options.cacheMs ?? 120000));
  const projectId = getProjectId();
  const entries = Object.entries(collectionLimits);
  const results = new Array(entries.length);
  let nextIndex = 0;

  async function readOne(name, maxDocuments) {
    const cacheKey = `${projectId}:${name}:${maxDocuments}`;
    const cached = collectionReadCache.get(cacheKey);
    const age = cached ? Date.now() - cached.cachedAt : Infinity;
    if (cached && cacheMs > 0 && age < cacheMs) {
      return { documents: cached.documents, error: null, cached: true, stale: false };
    }

    let pending = collectionReadInflight.get(cacheKey);
    if (!pending) {
      pending = listDocuments(projectId, name, maxDocuments)
        .then((documents) => {
          collectionReadCache.set(cacheKey, { documents, cachedAt: Date.now() });
          return documents;
        })
        .finally(() => collectionReadInflight.delete(cacheKey));
      collectionReadInflight.set(cacheKey, pending);
    }

    try {
      const documents = await pending;
      return { documents, error: null, cached: false, stale: false };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Firestore read failed.";
      // During a Firestore quota/rate-limit incident, serve a recent successful
      // snapshot rather than forcing every dashboard request to fail or retry.
      if (cached && age < STALE_CACHE_MAX_MS) {
        return { documents: cached.documents, error: null, cached: true, stale: true, warning: message };
      }
      return { documents: [], error: message, cached: false, stale: false };
    }
  }

  async function worker() {
    while (true) {
      const index = nextIndex++;
      if (index >= entries.length) return;
      const [name, maxDocuments] = entries[index];
      results[index] = [name, await readOne(name, maxDocuments)];
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, () => worker()));
  return results;
}

export async function readCollections(collectionLimits, options = {}) {
  const concurrency = Math.max(1, Math.min(Number(options.concurrency) || 2, 4));
  const cacheMs = Math.max(0, Number(options.cacheMs ?? 30000));
  const projectId = getProjectId();
  const entries = Object.entries(collectionLimits);
  const results = new Array(entries.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const index = nextIndex++;
      if (index >= entries.length) return;
      const [name, maxDocuments] = entries[index];
      const cacheKey = `${name}:${maxDocuments}`;
      const cached = collectionReadCache.get(cacheKey);
      if (cached && cacheMs > 0 && Date.now() - cached.cachedAt < cacheMs) {
        results[index] = [name, { documents: cached.documents, error: null, cached: true }];
        continue;
      }

      try {
        const documents = await listDocuments(projectId, name, maxDocuments);
        if (cacheMs > 0) collectionReadCache.set(cacheKey, { documents, cachedAt: Date.now() });
        results[index] = [name, { documents, error: null, cached: false }];
      } catch (error) {
        results[index] = [name, {
          documents: [],
          error: error instanceof Error ? error.message : "Firestore read failed.",
          cached: false,
        }];
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, () => worker()));
  return results;
}
