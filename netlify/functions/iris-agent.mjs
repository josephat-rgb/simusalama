import { createSign } from "node:crypto";

const API_ROOT = "https://firestore.googleapis.com/v1";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9][0-9\s-]{7,14}$/;

function encodeFields(data) {
  const fields = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (value === null) fields[key] = { nullValue: null };
    else if (typeof value === "string") fields[key] = { stringValue: value };
    else if (typeof value === "boolean") fields[key] = { booleanValue: value };
    else if (typeof value === "number") fields[key] = { integerValue: String(value) };
    else if (Array.isArray(value)) fields[key] = { arrayValue: { values: value.map((v) => ({ stringValue: String(v) })) } };
    else fields[key] = { mapValue: { fields: encodeFields(value) } };
  }
  return fields;
}

function decodeValue(value) {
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

async function getAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claim = Buffer.from(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit",
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  })).toString("base64url");
  const unsigned = header + "." + claim;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const assertion = unsigned + "." + signer.sign(serviceAccount.private_key).toString("base64url");
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error(data.error_description || "Google OAuth token request failed.");
  return data.access_token;
}

async function firestoreRequest(projectId, token, path, options = {}) {
  const response = await fetch(`${API_ROOT}/projects/${projectId}/databases/(default)/documents/${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  if (response.status === 404) return null;
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message || `Firestore request failed (${response.status}).`);
  return body;
}

async function writeDocument(projectId, token, path, data) {
  const query = new URLSearchParams();
  for (const key of Object.keys(data)) query.append("updateMask.fieldPaths", key);
  return firestoreRequest(projectId, token, path + "?" + query.toString(), {
    method: "PATCH",
    body: JSON.stringify({ fields: encodeFields(data) }),
  });
}

async function lookupAuthUser(projectId, token, userId) {
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ localId: [userId] }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || "Firebase Auth verification lookup failed.");
  return data.users?.[0] || null;
}

async function addLog(projectId, token, requestId, action, reason, outcome) {
  await writeDocument(projectId, token, `irisAgentLogs/auto_${requestId}`, {
    requestId,
    action,
    reason,
    outcome,
    source: "iris-agent",
    updatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  });
}

function validEmail(value) {
  return typeof value === "string" && EMAIL_RE.test(value.trim());
}

export default async function handler() {
  const rawCredentials = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawCredentials) {
    console.error("Iris Agent: FIREBASE_SERVICE_ACCOUNT_JSON is not configured.");
    return new Response("Firebase service account is not configured.", { status: 503 });
  }

  try {
    const serviceAccount = JSON.parse(rawCredentials);
    const projectId = process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id;
    if (!projectId || !serviceAccount.client_email || !serviceAccount.private_key) {
      throw new Error("Firebase service account JSON is missing required fields.");
    }
    const token = await getAccessToken(serviceAccount);
    const list = await firestoreRequest(projectId, token, "protectionRequests?pageSize=100");
    const requests = (list?.documents || []).map((document) => ({
      id: document.name.split("/").pop(),
      ...decodeFields(document.fields || {}),
    }));

    let processed = 0;
    let held = 0;
    for (const request of requests) {
      if (request.status !== "pending") continue;
      const userId = typeof request.userId === "string" ? request.userId : "";
      if (!userId) {
        held++;
        await addLog(projectId, token, request.id, "review_required", "Ombi halina userId halali.", "held_for_admin");
        continue;
      }

      const userDoc = await firestoreRequest(projectId, token, `users/${encodeURIComponent(userId)}`);
      const user = userDoc ? decodeFields(userDoc.fields || {}) : null;
      let authUser = null;
      try {
        authUser = await lookupAuthUser(projectId, token, userId);
      } catch (error) {
        held++;
        await addLog(projectId, token, request.id, "review_required", "Firebase Authentication haikuweza kuthibitisha email ya mtumiaji; hakuna idhini iliyotolewa.", "held_for_admin");
        console.error("Iris Agent could not verify Firebase Auth user", error);
        continue;
      }
      const protectedEmail = String(request.emailKulindwa || request.email || request.emailsToProtect?.[0] || "").trim().toLowerCase();
      const accountEmail = String(authUser?.email || "").trim().toLowerCase();
      const emergencyEmail = String(request.emailDharura || request.emergencyEmail || "").trim();
      const phone = String(request.nambaKulindwa || "").trim();
      const verified = authUser?.emailVerified === true;
      const eligible = Boolean(
        user
        && authUser
        && !user.blocked
        && verified
        && validEmail(protectedEmail)
        && protectedEmail === accountEmail
        && validEmail(emergencyEmail)
        && PHONE_RE.test(phone)
      );

      if (!eligible) {
        held++;
        const reason = !user || !authUser ? "Akaunti ya mtumiaji haijapatikana."
          : user.blocked ? "Akaunti imezuiwa."
            : !verified ? "Email ya akaunti haijathibitishwa kupitia Firebase Authentication."
              : !validEmail(protectedEmail) || protectedEmail !== accountEmail ? "Email inayotakiwa kulindwa haijalingana na email iliyothibitishwa ya akaunti."
                : !validEmail(emergencyEmail) ? "Emergency email haijakamilika au si sahihi."
                  : "Namba ya simu haijakamilika au si sahihi.";
        await addLog(projectId, token, request.id, "review_required", reason, "held_for_admin");
        continue;
      }

      const accountId = `iris_auto_${request.id}`;
      const existing = await firestoreRequest(projectId, token, `protectedAccounts/${accountId}`);
      if (!existing) {
        await writeDocument(projectId, token, `protectedAccounts/${accountId}`, {
          userId,
          emailKulindwa: protectedEmail,
          emailsToProtect: [protectedEmail],
          nambaKulindwa: phone,
          emailDharura: emergencyEmail,
          status: "active",
          sourceRequestId: request.id,
          activationSource: "iris-agent",
          createdAt: new Date().toISOString(),
        });
      }
      await writeDocument(projectId, token, `protectionRequests/${request.id}`, {
        status: "approved",
        approvedBy: "Iris Agent (policy)",
        approvedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      await writeDocument(projectId, token, `notifications/iris_protection_${request.id}`, {
        userId,
        ownerId: userId,
        title: "Ombi la Ulinzi limeidhinishwa",
        message: "Iris Agent imeidhinisha ombi lako kwa kufuata sera za uthibitishaji wa SimuSalama.",
        type: "protection",
        source: "system",
        sender: "SimuSalama Iris Agent",
        read: false,
        createdAt: new Date().toISOString(),
      });
      await addLog(projectId, token, request.id, "protection_request_approved", "Email ya ulinzi inalingana na email ya akaunti iliyothibitishwa; taarifa za dharura zimekamilika.", "success");
      processed++;
    }

    console.log(`Iris Agent completed: approved=${processed}, held=${held}`);
    return new Response(JSON.stringify({ ok: true, approved: processed, held }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Iris Agent failed:", error);
    return new Response("Iris Agent execution failed. Check Netlify function logs.", { status: 500 });
  }
}

export const config = { schedule: "*/5 * * * *" };
