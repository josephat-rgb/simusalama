import { createSign, createVerify, createPublicKey, randomUUID } from "node:crypto";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const FIRESTORE_ROOT = "https://firestore.googleapis.com/v1";
const FIREBASE_JWK_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

let cachedKeys = null;
let cachedKeysAt = 0;
let cachedAccessToken = null;
let cachedAccessTokenAt = 0;

function decodeSegment(value) {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
}

export function getProjectId() {
  // Firebase ID-token verification needs only the public project ID.
  // Service-account credentials are required separately for privileged Firestore REST access.
  let serviceProjectId = "";
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw) {
    try {
      serviceProjectId = JSON.parse(raw).project_id || "";
    } catch {
      // getServiceAccount() reports malformed credentials when privileged access is attempted.
    }
  }
  const projectId = process.env.FIREBASE_PROJECT_ID || serviceProjectId || "lostlink-e7f81";
  if (!projectId) throw new Error("FIREBASE_PROJECT_ID is missing.");
  return projectId;
}

function getServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT is not configured.");
  let account;
  try {
    account = JSON.parse(raw);
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT must contain valid JSON.");
  }
  if (!account.client_email || !account.private_key || !account.project_id) {
    throw new Error("Service account is missing client_email, private_key, or project_id.");
  }
  return account;
}

export async function verifyAdminRequest(req) {
  const authorization = req.headers?.authorization || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) throw Object.assign(new Error("Unauthorized."), { statusCode: 401 });

  const token = match[1];
  const parts = token.split(".");
  if (parts.length !== 3) throw Object.assign(new Error("Invalid Firebase ID token."), { statusCode: 401 });

  let header;
  let claims;
  try {
    header = decodeSegment(parts[0]);
    claims = decodeSegment(parts[1]);
  } catch {
    throw Object.assign(new Error("Invalid Firebase ID token."), { statusCode: 401 });
  }

  const projectId = getProjectId();
  const now = Math.floor(Date.now() / 1000);
  if (
    header.alg !== "RS256" ||
    !header.kid ||
    claims.aud !== projectId ||
    claims.iss !== `https://securetoken.google.com/${projectId}` ||
    typeof claims.sub !== "string" ||
    !claims.sub ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= now ||
    !Number.isFinite(claims.iat) ||
    claims.iat > now + 300 ||
    claims.email !== ADMIN_EMAIL ||
    claims.email_verified !== true
  ) {
    throw Object.assign(new Error("Admin authentication failed."), { statusCode: 403 });
  }

  if (!cachedKeys || Date.now() - cachedKeysAt > 60 * 60 * 1000) {
    const response = await fetch(FIREBASE_JWK_URL);
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(data.keys)) throw new Error("Could not load Firebase signing certificates.");
    cachedKeys = data.keys;
    cachedKeysAt = Date.now();
  }
  const jwk = cachedKeys.find((key) => key.kid === header.kid);
  if (!jwk) {
    cachedKeys = null;
    throw Object.assign(new Error("Firebase signing key is not recognized."), { statusCode: 401 });
  }

  const publicKey = createPublicKey({ key: jwk, format: "jwk" });
  const verifier = createVerify("RSA-SHA256");
  verifier.update(parts[0] + "." + parts[1]);
  verifier.end();
  const signature = Buffer.from(parts[2], "base64url");
  if (!verifier.verify(publicKey, signature)) {
    throw Object.assign(new Error("Firebase ID token signature is invalid."), { statusCode: 401 });
  }
  return { uid: claims.sub, email: claims.email, projectId };
}

async function getServiceAccessToken() {
  if (cachedAccessToken && Date.now() - cachedAccessTokenAt < 50 * 60 * 1000) return cachedAccessToken;
  const account = getServiceAccount();
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claim = Buffer.from(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  })).toString("base64url");
  const unsigned = header + "." + claim;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const privateKey = String(account.private_key).replace(/\\n/g, "\n");
  const assertion = unsigned + "." + signer.sign(privateKey).toString("base64url");
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error(data.error_description || data.error || "Google OAuth failed.");
  cachedAccessToken = data.access_token;
  cachedAccessTokenAt = Date.now();
  return cachedAccessToken;
}

function encodeValue(value) {
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === "object") return { mapValue: { fields: encodeFields(value) } };
  return { nullValue: null };
}

function encodeFields(value) {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, encodeValue(item)]));
}

function decodeValue(value = {}) {
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(decodeValue);
  if ("mapValue" in value) return decodeFields(value.mapValue.fields || {});
  return null;
}

function decodeFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]));
}

export async function firestoreRequest(projectId, path, options = {}) {
  const token = await getServiceAccessToken();
  const response = await fetch(`${FIRESTORE_ROOT}/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(options.headers || {}) },
  });
  if (response.status === 404) return null;
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message || `Firestore request failed (${response.status}).`);
  return body;
}

export async function listDocuments(projectId, collectionName, maxPages = 3) {
  const documents = [];
  let pageToken = "";
  let pages = 0;
  do {
    const query = new URLSearchParams({ pageSize: "100" });
    if (pageToken) query.set("pageToken", pageToken);
    const result = await firestoreRequest(projectId, `${collectionName}?${query}`);
    if (!result) break;
    for (const document of result.documents || []) {
      documents.push({ id: document.name.split("/").pop(), ...decodeFields(document.fields || {}) });
    }
    pageToken = result.nextPageToken || "";
    pages += 1;
  } while (pageToken && pages < maxPages);
  return documents;
}

export async function getDocument(projectId, collectionName, documentId) {
  const result = await firestoreRequest(projectId, `${collectionName}/${encodeURIComponent(documentId)}`);
  return result ? { id: documentId, ...decodeFields(result.fields || {}) } : null;
}

export async function writeDocument(projectId, collectionName, documentId, data) {
  const params = new URLSearchParams();
  for (const key of Object.keys(data)) params.append("updateMask.fieldPaths", key);
  return firestoreRequest(projectId, `${collectionName}/${encodeURIComponent(documentId)}?${params}`, {
    method: "PATCH",
    body: JSON.stringify({ fields: encodeFields(data) }),
  });
}

export async function createDocument(projectId, collectionName, data, documentId = randomUUID()) {
  await writeDocument(projectId, collectionName, documentId, data);
  return documentId;
}
