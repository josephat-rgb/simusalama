import { createSign } from "node:crypto";

const API_ROOT = "https://firestore.googleapis.com/v1";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9][0-9\s-]{7,14}$/;

function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
    body: JSON.stringify(payload),
  };
}

function encodeFields(data) {
  const fields = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (value === null) fields[key] = { nullValue: null };
    else if (typeof value === "string") fields[key] = { stringValue: value };
    else if (typeof value === "boolean") fields[key] = { booleanValue: value };
    else if (typeof value === "number") {
      fields[key] = Number.isInteger(value)
        ? { integerValue: String(value) }
        : { doubleValue: value };
    } else if (Array.isArray(value)) {
      fields[key] = { arrayValue: { values: value.map((item) => encodeValue(item)) } };
    } else {
      fields[key] = { mapValue: { fields: encodeFields(value) } };
    }
  }
  return fields;
}

function encodeValue(value) {
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(encodeValue) } };
  }
  if (typeof value === "object") {
    return { mapValue: { fields: encodeFields(value) } };
  }
  return { nullValue: null };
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
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]),
  );
}

async function getAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claim = Buffer.from(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  })).toString("base64url");
  const unsigned = header + "." + claim;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const privateKey = String(serviceAccount.private_key || "").replace(/\\n/g, "\n");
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
  if (!response.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "Google OAuth token request failed.");
  }
  return data.access_token;
}

async function firestoreRequest(projectId, token, path, options = {}) {
  const response = await fetch(
    `${API_ROOT}/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${path}`,
    {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    },
  );
  if (response.status === 404) return null;
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error?.message || `Firestore request failed (${response.status}).`);
  }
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
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:lookup`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ localId: [userId] }),
    },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error?.message || "Firebase Authentication lookup failed.");
  }
  return data.users?.[0] || null;
}

async function addLog(projectId, token, requestId, action, reason, outcome, context = {}) {
  const now = new Date().toISOString();
  const runId = context.runId || "unassigned";
  const subjectId = context.subjectId || requestId;
  const dedupeKey = context.details?.reasonCode || outcome;
  const logId = `event_${encodeURIComponent(action)}_${encodeURIComponent(subjectId)}_${encodeURIComponent(dedupeKey)}`;
  await writeDocument(projectId, token, `irisAgentLogs/${logId}`, {
    requestId, runId, action,
    category: context.category || "protection_request",
    reason, outcome, source: "iris-agent", actor: "iris-agent",
    subjectType: context.subjectType || "protection_request",
    subjectId, userId: context.userId || null,
    details: context.details || {},
    reportData: context.reportData || {},
    createdAt: now, updatedAt: now,
  });
}

async function recordRun(projectId, token, stats, run = {}) {
  const finishedAt = new Date().toISOString();
  const startedAt = run.startedAt || finishedAt;
  const durationMs = Math.max(0, Date.parse(finishedAt) - Date.parse(startedAt));
  await writeDocument(projectId, token, `irisAgentLogs/run_${run.runId || Date.now()}`, {
    action: "scheduled_agent_run", category: "scheduled_run",
    runId: run.runId || null,
    reason: run.reason || `Ukaguzi wa kiotomatiki umekamilika: maombi ${stats.scanned}, yaliyoidhinishwa ${stats.approved}, yaliyosimamishwa ${stats.held}, alerts zilizotumwa ${stats.alertsSent}, zilizoshindwa ${stats.alertsFailed}, zilizorukwa ${stats.alertsSkipped || 0}.`,
    outcome: run.outcome || "success", source: "iris-agent-auto", actor: "iris-agent",
    startedAt, finishedAt, durationMs,
    scanned: stats.scanned || 0, approved: stats.approved || 0, held: stats.held || 0,
    alertsScanned: stats.alertsScanned || 0, alertsQueued: stats.alertsQueued || 0,
    alertsSent: stats.alertsSent || 0, alertsFailed: stats.alertsFailed || 0,
    alertsSkipped: stats.alertsSkipped || 0,
    trackingScanned: stats.trackingScanned || 0, trackingApproved: stats.trackingApproved || 0,
    trackingHeld: stats.trackingHeld || 0, paymentReviews: stats.paymentReviews || 0,
    phoneRegistrationsApproved: stats.phoneRegistrationsApproved || 0,
    createdAt: finishedAt, updatedAt: finishedAt,
  });
}

function validEmail(value) {
  return typeof value === "string" && EMAIL_RE.test(value.trim());
}

async function listCollectionDocuments(projectId, token, collectionName) {
  const documents = [];
  let pageToken = "";
  let pages = 0;
  do {
    const query = new URLSearchParams({ pageSize: "100" });
    if (pageToken) query.set("pageToken", pageToken);
    const result = await firestoreRequest(
      projectId,
      token,
      `${collectionName}?${query.toString()}`,
    );
    if (!result) break;
    documents.push(...(result.documents || []));
    pageToken = result.nextPageToken || "";
    pages += 1;
  } while (pageToken && pages < 5);
  return documents;
}

async function listProtectionRequests(projectId, token) {
  return listCollectionDocuments(projectId, token, "protectionRequests");
}

async function processPendingSecurityAlerts(projectId, token, runId) {
  const documents = [];
  let pageToken = "";
  let pages = 0;
  do {
    const query = new URLSearchParams({ pageSize: "100" });
    if (pageToken) query.set("pageToken", pageToken);
    const result = await firestoreRequest(projectId, token, `alerts?${query.toString()}`);
    if (!result) break;
    documents.push(...(result.documents || []));
    pageToken = result.nextPageToken || "";
    pages += 1;
  } while (pageToken && pages < 5);

  const now = Date.now();
  const shapeSummary = {};
  for (const document of documents) {
    const alert = decodeFields(document.fields || {});
    const key = `${alert.source || "(missing-source)"}|${alert.signalOrigin || "(missing-origin)"}|${alert.emailDeliveryStatus || "(missing-status)"}`;
    shapeSummary[key] = (shapeSummary[key] || 0) + 1;
  }
  console.log("Iris alert queue diagnostics:", JSON.stringify({
    scanned: documents.length,
    groups: shapeSummary,
  }));
  // Permanently remove exhausted legacy alerts so the queue does not retain
  // records that have already failed the maximum number of delivery attempts.
  for (const document of documents) {
    const alert = decodeFields(document.fields || {});
    const attempts = Number(alert.emailDeliveryAttempts || 0);
    if (attempts >= 5 && ["failed_final", "failed"].includes(String(alert.emailDeliveryStatus || ""))) {
      const id = document.name.split("/").pop();
      await firestoreRequest(projectId, token, `alerts/${encodeURIComponent(id)}`, { method: "DELETE" });
      console.log("Iris removed exhausted security alert:", id);
    }
  }

  const candidates = documents.map((document) => ({
    id: document.name.split("/").pop(),
    ...decodeFields(document.fields || {}),
  })).filter((alert) => {
    const status = alert.emailDeliveryStatus;
    const attempts = Number(alert.emailDeliveryAttempts || 0);
    const lastAttempt = Date.parse(alert.emailDeliveryLastAttemptAt || "");
    const staleProcessing = status === "processing" && (!lastAttempt || now - lastAttempt > 15 * 60 * 1000);
    const retryable = status === "pending" || status === "failed" || staleProcessing;
    const backoffElapsed = !lastAttempt || now - lastAttempt >= 15 * 60 * 1000;
    return alert.source === "system" && alert.signalOrigin === "browser_app" && retryable && backoffElapsed && attempts < 5;
  }).slice(0, 100);

  const stats = { scanned: documents.length, queued: candidates.length, sent: 0, failed: 0, skipped: 0 };
  const serviceId = process.env.EMAILJS_SERVICE_ID || "service_b9hqnt4";
  const templateId = process.env.EMAILJS_TEMPLATE_ID || "template_jqn8uhe";
  const publicKey = process.env.EMAILJS_PUBLIC_KEY || "";
  const privateKey = process.env.EMAILJS_PRIVATE_KEY || "";
  if (candidates.length && (!publicKey || !privateKey)) {
    throw new Error("EmailJS server credentials are incomplete: set EMAILJS_PUBLIC_KEY and EMAILJS_PRIVATE_KEY in Vercel.");
  }

  for (const alert of candidates) {
    const email = String(alert.toEmail || "").trim();
    if (!validEmail(email)) {
      await writeDocument(projectId, token, `alerts/${encodeURIComponent(alert.id)}`, {
        emailDeliveryStatus: "skipped",
        emailDeliveryLastError: "Emergency email is missing or invalid.",
        emailDeliveryUpdatedAt: new Date().toISOString(),
      });
      stats.skipped += 1;
      await addLog(projectId, token, alert.id, "security_alert_skipped",
        "Alert imeachwa kwa sababu email ya mpokeaji haipo au si sahihi.", "skipped", {
          runId, category: "security_alert", subjectType: "security_alert", subjectId: alert.id,
          userId: alert.userId || alert.ownerId || null,
          details: { alertId: alert.id, deliveryStatus: "skipped", attempt: Number(alert.emailDeliveryAttempts || 0) },
        });
      continue;
    }

    const attempts = Number(alert.emailDeliveryAttempts || 0) + 1;
    const attemptedAt = new Date().toISOString();
    await writeDocument(projectId, token, `alerts/${encodeURIComponent(alert.id)}`, {
      emailDeliveryStatus: "processing",
      emailDeliveryAttempts: attempts,
      emailDeliveryLastAttemptAt: attemptedAt,
      emailDeliveryUpdatedAt: attemptedAt,
    });

    try {
      const alertOwnerId = String(alert.userId || alert.ownerId || "").trim();
      const ownerDocument = alertOwnerId ? await firestoreRequest(projectId, token, "users/" + encodeURIComponent(alertOwnerId)) : null;
      const ownerProfile = ownerDocument ? decodeFields(ownerDocument.fields || {}) : {};
      const english = ownerProfile.lang === "English";
      const alertTitle = english && alert.eventType === "failed_attempts" ? "Multiple failed sign-in attempts detected" : (alert.title || (english ? "SimuSalama security alert" : "Tahadhari ya usalama ya SimuSalama"));
      const alertMessage = english && alert.eventType === "failed_attempts" ? "SimuSalama detected three or more failed sign-in attempts using your protected email within a short period. If this was not you, change your password through the official service and enable two-step verification." : (alert.message || (english ? "A security event was detected on your account." : "Tukio la usalama limegunduliwa kwenye akaunti yako."));
      const response = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          service_id: serviceId,
          template_id: templateId,
          user_id: publicKey,
          private_key: privateKey,
          template_params: {
            to_email: email,
            title: alertTitle,
            message: alertMessage,
            name: alert.userName || (english ? "Customer" : "Mtumiaji"),
            alert_id: alert.id,
          },
        }),
      });
      const responseText = await response.text();
      if (!response.ok) throw new Error(`EmailJS HTTP ${response.status}: ${responseText.slice(0, 300)}`);
      await writeDocument(projectId, token, `alerts/${encodeURIComponent(alert.id)}`, {
        emailDeliveryStatus: "sent",
        emailDeliverySentAt: new Date().toISOString(),
        emailDeliveryLastError: null,
        emailDeliveryUpdatedAt: new Date().toISOString(),
      });
      stats.sent += 1;
      await addLog(projectId, token, alert.id, "security_alert_email_sent",
        "EmailJS imekubali ombi la kutuma tahadhari.", "success", {
          runId, category: "security_alert", subjectType: "security_alert", subjectId: alert.id,
          userId: alert.userId || alert.ownerId || null,
          details: { alertId: alert.id, deliveryStatus: "sent", attempt: attempts, recipient: email.replace(/^(.).+(@.+)$/, "$1***$2") },
        });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Email delivery failed.";
      await writeDocument(projectId, token, `alerts/${encodeURIComponent(alert.id)}`, {
        emailDeliveryStatus: attempts >= 5 ? "failed_final" : "failed",
        emailDeliveryLastError: message.slice(0, 500),
        emailDeliveryUpdatedAt: new Date().toISOString(),
      });
      stats.failed += 1;
      await addLog(projectId, token, alert.id, "security_alert_email_failed", message.slice(0, 500), "error", {
        runId, category: "security_alert", subjectType: "security_alert", subjectId: alert.id,
        userId: alert.userId || alert.ownerId || null,
        details: { alertId: alert.id, deliveryStatus: attempts >= 5 ? "failed_final" : "failed", attempt: attempts, recipient: email.replace(/^(.).+(@.+)$/, "$1***$2"), error: message.slice(0, 500) },
      });
      if (attempts >= 5) {
        await firestoreRequest(projectId, token, `alerts/${encodeURIComponent(alert.id)}`, { method: "DELETE" });
        console.log("Iris removed security alert after five failed attempts:", alert.id);
      }
      console.error("Iris security alert delivery failed:", alert.id, message);
    }
  }
  return stats;
}


async function processPendingTrackingRequests(projectId, token, runId) {
  const [lostDocuments, trackingDocuments, paymentDocuments, phoneDocuments] = await Promise.all([
    listCollectionDocuments(projectId, token, "lostPhones"),
    listCollectionDocuments(projectId, token, "trackingRequests"),
    listCollectionDocuments(projectId, token, "payments"),
    listCollectionDocuments(projectId, token, "phones"),
  ]);
  const records = [
    ...lostDocuments.map((document) => ({
      collection: "lostPhones",
      id: document.name.split("/").pop(),
      ...decodeFields(document.fields || {}),
    })),
    ...trackingDocuments.map((document) => ({
      collection: "trackingRequests",
      id: document.name.split("/").pop(),
      ...decodeFields(document.fields || {}),
    })),
  ];
  const candidates = records.filter((record) =>
    record.status === "pending" ||
    (record.status === "lost" && record.trackingStatus === "pending")
  ).slice(0, 100);
  const registeredPhones = phoneDocuments.map((document) => ({
    id: document.name.split("/").pop(),
    ...decodeFields(document.fields || {}),
  }));
  const payments = paymentDocuments.map((document) => ({
    id: document.name.split("/").pop(),
    ...decodeFields(document.fields || {}),
  }));
  const stats = { scanned: records.length, queued: candidates.length, approved: 0, held: 0, paymentReviews: 0, phoneRegistrationsApproved: 0 };

  // Phone registration is a separate permission from live tracking. Iris may
  // approve the registration record without silently enabling GPS tracking.
  for (const phone of registeredPhones.filter((item) =>
    String(item.status || "").toLowerCase() === "registered" &&
    item.registrationStatus !== "approved"
  ).slice(0, 100)) {
    const ownerId = String(phone.userId || phone.ownerId || "").trim();
    if (!ownerId || !/^\\d{15}$/.test(String(phone.imei || "").replace(/\\D/g, ""))) continue;
    const ownerDoc = await firestoreRequest(projectId, token, `users/${encodeURIComponent(ownerId)}`);
    const owner = ownerDoc ? decodeFields(ownerDoc.fields || {}) : null;
    let ownerAuth = null;
    try { ownerAuth = await lookupAuthUser(projectId, token, ownerId); } catch { /* hold silently; next run can retry */ }
    if (!owner || owner.blocked === true || !ownerAuth || ownerAuth.emailVerified !== true) continue;
    const approvedAt = new Date().toISOString();
    await writeDocument(projectId, token, `phones/${encodeURIComponent(phone.id)}`, {
      registrationStatus: "approved",
      registrationApprovedAt: approvedAt,
      registrationApprovedBy: "iris-agent-policy",
      registrationAccess: "active",
      updatedAt: approvedAt,
    });
    await writeDocument(projectId, token, `notifications/iris_phone_registration_${encodeURIComponent(phone.id)}`, {
      userId: ownerId, ownerId,
      title: owner?.lang === "English" ? "Phone registration approved by Iris" : "Usajili wa simu umeidhinishwa na Iris",
      message: owner?.lang === "English" ? "SimuSalama has approved your device registration. Live location/tracking permission is separate from registration and must be requested separately." : "Mfumo wa SimuSalama umeidhinisha usajili wa kifaa. Ruhusa ya live location/tracking ni tofauti na usajili na itawashwa kupitia ombi lake.",
      type: "device_registration", source: "system", sender: "SimuSalama System",
      read: false, createdAt: approvedAt,
    });
    await addLog(projectId, token, phone.id, "phone_registration_approved",
      "Usajili wa simu umeidhinishwa baada ya kuthibitisha akaunti, IMEI na hali ya akaunti.", "success", {
        runId, category: "permission", subjectType: "phone", subjectId: phone.id, userId: ownerId,
        details: { decision: "approved", permission: "device_registration", imeiLast4: String(phone.imei).replace(/\\D/g, "").slice(-4) },
        reportData: { accountEmail: ownerAuth.email || phone.userEmail || null, requestStatus: "approved", agentProcessedAt: approvedAt, requiredAdminAction: "Hakuna; usajili wa simu umeidhinishwa. Tracking inahitaji ombi tofauti." },
      });
    stats.phoneRegistrationsApproved += 1;
  }

  for (const record of candidates) {
    const requestId = record.id;
    const userId = String(record.userId || record.ownerId || "").trim();
    const imei = String(record.imei || "").replace(/\D/g, "");
    const requestedPhoneId = String(record.phoneId || "").trim();
    const matchedPhone = registeredPhones.find((item) =>
      String(item.userId || item.ownerId || "") === userId &&
      String(item.imei || "").replace(/\D/g, "") === imei
    );
    const phoneId = requestedPhoneId || matchedPhone?.id || "";
    const hold = async (reasonCode, reason, requiredAdminAction) => {
      stats.held += 1;
      await addLog(projectId, token, requestId, "tracking_review_required", reason, "held_for_admin", {
        runId, category: "permission", subjectType: "tracking_request", subjectId: requestId, userId: userId || null,
        details: { decision: "held", reasonCode, requestCollection: record.collection, imeiLast4: imei.slice(-4) || null },
        reportData: {
          userName: record.userName || null,
          accountEmail: record.userEmail || null,
          requestStatus: record.status || "pending",
          submittedAt: record.createdAt || null,
          agentProcessedAt: new Date().toISOString(),
          requiredAdminAction,
        },
      });
    };

    if (!userId) {
      await hold("missing_owner", "Ombi la tracking halina mmiliki aliyethibitishwa.", "Admin athibitishe mmiliki wa simu kabla ya kuidhinisha tracking.");
      continue;
    }
    if (!/^\d{15}$/.test(imei)) {
      await hold("invalid_imei", "IMEI haijakamilika au si halali.", "Admin athibitishe IMEI ya tarakimu 15 kwenye rekodi ya simu.");
      continue;
    }

    const userDocument = await firestoreRequest(projectId, token, `users/${encodeURIComponent(userId)}`);
    const user = userDocument ? decodeFields(userDocument.fields || {}) : null;
    let authUser = null;
    try {
      authUser = await lookupAuthUser(projectId, token, userId);
    } catch (error) {
      await hold("auth_lookup_failed", "Firebase Authentication haikuweza kuthibitisha mmiliki; tracking haijaidhinishwa.", "Admin akague Firebase Authentication na ruhusa za service account.");
      console.error("Iris could not verify tracking owner:", error.message);
      continue;
    }
    if (!user || !authUser || authUser.emailVerified !== true || user.blocked === true) {
      await hold("owner_not_eligible", "Akaunti ya mmiliki haipo, haijathibitishwa au imezuiwa.", "Admin athibitishe akaunti na hali ya mmiliki kabla ya kutoa ruhusa ya tracking.");
      continue;
    }

    let phoneDocument = null;
    let phone = null;
    if (phoneId) {
      phoneDocument = requestedPhoneId
        ? await firestoreRequest(projectId, token, `phones/${encodeURIComponent(phoneId)}`)
        : null;
      phone = phoneDocument ? decodeFields(phoneDocument.fields || {}) : (matchedPhone || null);
      if (!phone || String(phone.userId || phone.ownerId || "") !== userId || String(phone.imei || "").replace(/\D/g, "") !== imei) {
        await hold("phone_owner_mismatch", "Rekodi ya simu haijalingana na mmiliki au IMEI ya ombi.", "Admin alinganishe rekodi ya simu, IMEI na akaunti ya mmiliki.");
        continue;
      }
    }

    const alreadyClosed = ["found", "recovered", "blocked", "rejected"].includes(String(record.status || "").toLowerCase())
      || ["found", "recovered", "blocked", "rejected"].includes(String(phone?.status || "").toLowerCase());
    if (alreadyClosed) {
      await hold("case_not_trackable", "Simu imepatikana, imezuiwa au ombi limekataliwa; tracking haijawashwa.", "Hakuna hatua ya tracking inayohitajika; Admin akague hali ya kesi.");
      continue;
    }

    const hasPaidTracking = payments.some((payment) => {
      const paymentOwner = String(payment.userId || payment.ownerId || "");
      const paymentStatus = String(payment.status || "").toLowerCase();
      const linked = String(payment.phoneId || payment.lostPhoneId || "") === (phoneId || requestId)
        || String(payment.imei || "").replace(/\D/g, "") === imei;
      return paymentOwner === userId && linked && ["paid", "approved"].includes(paymentStatus);
    });
    const requestKind = String(record.requestType || record.type || record.accessType || "").toLowerCase();
    const isFreeAccessRequest = ["free-access", "free_access", "tracking-free", "free-tracking", "live-location-free"].includes(requestKind);
    const hasAdminGrant = user.plan === "admin_granted" || user.trackingAccess === "admin_granted";
    if (!hasPaidTracking && !hasAdminGrant && !isFreeAccessRequest) {
      await hold("payment_not_verified", "Tracking inahitaji malipo yaliyothibitishwa au ombi la ufikiaji wa bure lililosajiliwa.", "Malipo yakamilishwe au mtumiaji atume ombi rasmi la ufikiaji wa bure.");
      continue;
    }

    const now = new Date().toISOString();
    const grantType = hasPaidTracking ? "paid" : hasAdminGrant ? "admin" : "free";
    const approvedFields = {
      status: "tracking",
      trackingStatus: "active",
      trackingAccess: grantType,
      trackingAccessStatus: "active",
      trackingApprovedAt: now,
      trackingApprovedBy: "iris-agent-policy",
      updatedAt: now,
    };
    await writeDocument(projectId, token, `${record.collection}/${encodeURIComponent(requestId)}`, approvedFields);
    await writeDocument(projectId, token, `users/${encodeURIComponent(userId)}`, {
      liveLocationAccess: true,
      trackingAccess: grantType,
      trackingAccessStatus: "active",
      trackingAccessGrantedAt: now,
      trackingAccessGrantedBy: "iris-agent-policy",
      updatedAt: now,
    });
    if (phoneId && phone) {
      await writeDocument(projectId, token, `phones/${encodeURIComponent(phoneId)}`, approvedFields);
    }
    if (record.collection === "trackingRequests") {
      const linkedReport = lostDocuments.map((document) => ({
        id: document.name.split("/").pop(), ...decodeFields(document.fields || {}),
      })).find((item) => item.id === record.lostPhoneId || item.phoneId === phoneId || String(item.imei || "").replace(/\D/g, "") === imei);
      if (linkedReport) {
        await writeDocument(projectId, token, `lostPhones/${encodeURIComponent(linkedReport.id)}`, approvedFields);
      }
    }

    await writeDocument(projectId, token, `notifications/iris_tracking_${encodeURIComponent(requestId)}`, {
      userId, ownerId: userId,
      title: user.lang === "English" ? "Tracking permission approved" : "Ruhusa ya ufuatiliaji imeidhinishwa",
      message: user.lang === "English" ? "SimuSalama Security Center approved tracking permission after verifying the owner, device, and payment or access grant. GPS updates are sent only when the device is online and location permission is enabled." : "SimuSalama Security Center imeidhinisha ruhusa ya ufuatiliaji baada ya kuthibitisha mmiliki, kifaa na malipo/ruhusa. GPS itatumwa tu kifaa kikiwa online na ruhusa ya location ipo.",
      type: "tracking", source: "system", sender: "SimuSalama Security Center",
      read: false, createdAt: now,
    });
    await addLog(projectId, token, requestId, "tracking_request_approved",
      "Tracking imeidhinishwa baada ya kuthibitisha mmiliki, IMEI na malipo, ruhusa ya Admin au ombi la bure.", "success", {
        runId, category: "permission", subjectType: "tracking_request", subjectId: requestId, userId,
        details: { decision: "approved", permission: "tracking_activation", grantType, requestCollection: record.collection, imeiLast4: imei.slice(-4), paymentVerified: hasPaidTracking, adminGrant: hasAdminGrant, freeAccessRequest: isFreeAccessRequest },
        reportData: {
          userName: record.userName || user.displayName || user.name || null,
          accountEmail: authUser.email || record.userEmail || null,
          requestStatus: "approved",
          submittedAt: record.createdAt || null,
          agentProcessedAt: now,
          requiredAdminAction: "Hakuna hatua inayohitajika; tracking imewashwa. Upatikanaji wa GPS unategemea simu kuwa online na location permission.",
        },
      });
    stats.approved += 1;
  }

  for (const payment of payments.filter((item) => String(item.status || "").toLowerCase() === "pending").slice(0, 100)) {
    stats.paymentReviews += 1;
    await addLog(projectId, token, payment.id, "payment_verification_required",
      "Ombi la malipo linasubiri uthibitisho wa muamala; Iris haiwezi kuthibitisha kupokelewa kwa fedha.", "held_for_admin", {
        runId, category: "payment", subjectType: "payment", subjectId: payment.id,
        userId: payment.userId || payment.ownerId || null,
        details: { decision: "held", reasonCode: "manual_payment_review", paymentStatus: "pending" },
        reportData: {
          accountEmail: payment.userEmail || null,
          requestStatus: payment.status || "pending",
          submittedAt: payment.createdAt || null,
          agentProcessedAt: new Date().toISOString(),
          requiredAdminAction: "Admin athibitishe muamala kwenye chanzo cha malipo kabla ya kubadilisha status kuwa paid.",
        },
      });
  }
  return stats;
}

export const handler = async (event, context) => {
  let projectIdForFailureLog = "";
  let tokenForFailureLog = "";
  const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const runStartedAt = new Date().toISOString();
  try {
    // Keep the existing Netlify variable name. The JSON-suffixed name is
    // accepted only as a backwards-compatible fallback.
    const rawCredentials =
      process.env.FIREBASE_SERVICE_ACCOUNT ||
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

    if (!rawCredentials) {
      throw new Error("FIREBASE_SERVICE_ACCOUNT is not configured for this function.");
    }

    let serviceAccount;
    try {
      serviceAccount = JSON.parse(rawCredentials);
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT must contain valid service-account JSON.");
    }

    const projectId = process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id;
    if (!projectId || !serviceAccount.client_email || !serviceAccount.private_key) {
      throw new Error("Service-account JSON is missing project_id, client_email, or private_key.");
    }

    const token = await getAccessToken(serviceAccount);
    projectIdForFailureLog = projectId;
    tokenForFailureLog = token;
    // Alert email delivery is an independent queue. A delivery/configuration
    // failure must never prevent the Agent from reviewing protection requests.
    let alertDelivery = { scanned: 0, queued: 0, sent: 0, failed: 0, skipped: 0 };
    try {
      alertDelivery = await processPendingSecurityAlerts(projectId, token, runId);
    } catch (alertError) {
      alertDelivery.failed = 1;
      alertDelivery.error = alertError instanceof Error ? alertError.message.slice(0, 500) : "Alert delivery processing failed.";
      console.error("Iris alert delivery queue failed independently:", alertDelivery.error);
    }
    let trackingReview = { scanned: 0, queued: 0, approved: 0, held: 0, paymentReviews: 0 };
    try {
      trackingReview = await processPendingTrackingRequests(projectId, token, runId);
    } catch (trackingError) {
      trackingReview.error = trackingError instanceof Error ? trackingError.message.slice(0, 500) : "Tracking request review failed.";
      console.error("Iris tracking request review failed independently:", trackingReview.error);
    }
    const documents = await listProtectionRequests(projectId, token);
    const requests = documents.map((document) => ({
      id: document.name.split("/").pop(),
      ...decodeFields(document.fields || {}),
    }));
    const pending = requests.filter((request) => request.status === "pending");

    let approved = 0;
    let held = 0;

    for (const request of pending) {
      const requestId = request.id;
      const userId = typeof request.userId === "string" ? request.userId : "";

      if (!userId) {
        held += 1;
        await addLog(
          projectId, token, requestId, "review_required",
          "Ombi halina userId halali.", "held_for_admin",
          { runId, details: { decision: "held", reasonCode: "missing_user_id" }, reportData: {
            userName: request.userName || request.name || null,
            accountEmail: request.userEmail || null,
            protectedEmail: request.emailKulindwa || request.email || request.emailsToProtect?.[0] || null,
            requestStatus: request.status || "pending",
            submittedAt: request.createdAt || null,
            agentProcessedAt: new Date().toISOString(),
            requiredAdminAction: "Kagua taarifa za ombi na uhusiano wake na akaunti ya mtumiaji.",
          } },
        );
        continue;
      }

      const userDocument = await firestoreRequest(
        projectId, token, `users/${encodeURIComponent(userId)}`,
      );
      const user = userDocument ? decodeFields(userDocument.fields || {}) : null;

      let authUser = null;
      try {
        authUser = await lookupAuthUser(projectId, token, userId);
      } catch (authError) {
        held += 1;
        await addLog(
          projectId, token, requestId, "review_required",
          "Firebase Authentication haikuweza kuthibitisha email ya mtumiaji; hakuna idhini iliyotolewa.",
          "held_for_admin", { runId, userId, details: { decision: "held", reasonCode: "auth_lookup_failed" }, reportData: {
            userName: request.userName || request.name || null,
            accountEmail: request.userEmail || null,
            protectedEmail: request.emailKulindwa || request.email || request.emailsToProtect?.[0] || null,
            requestStatus: request.status || "pending",
            submittedAt: request.createdAt || null,
            agentProcessedAt: new Date().toISOString(),
            requiredAdminAction: "Kagua Firebase Authentication na ruhusa za service account; Iris haikutoa idhini.",
          } },
        );
        console.error("Iris Agent could not verify Firebase Auth user:", authError.message);
        continue;
      }

      const protectedEmail = String(
        request.emailKulindwa || request.email || request.emailsToProtect?.[0] || "",
      ).trim().toLowerCase();
      const accountEmail = String(authUser?.email || "").trim().toLowerCase();
      const emergencyEmail = String(
        request.emailDharura || request.emergencyEmail || "",
      ).trim();
      const phone = String(request.nambaKulindwa || "").trim();
      const verified = authUser?.emailVerified === true;

      const eligible = Boolean(
        user &&
        authUser &&
        !user.blocked &&
        verified &&
        validEmail(protectedEmail) &&
        validEmail(emergencyEmail) &&
        PHONE_RE.test(phone)
      );

      if (!eligible) {
        held += 1;
        const reason = !user || !authUser
          ? "Akaunti ya mtumiaji haijapatikana."
          : user.blocked
            ? "Akaunti imezuiwa."
            : !verified
              ? "Email ya akaunti haijathibitishwa kupitia Firebase Authentication."
              : !validEmail(protectedEmail)
                ? "Email inayotakiwa kulindwa haijakamilika au si sahihi."
                : !validEmail(emergencyEmail)
                  ? "Emergency email haijakamilika au si sahihi."
                  : "Namba ya simu haijakamilika au si sahihi.";
        await addLog(
          projectId, token, requestId, "review_required", reason, "held_for_admin",
          { runId, userId, details: { decision: "held", reasonCode: "policy_check_failed", emailVerified: verified, accountBlocked: Boolean(user?.blocked) }, reportData: {
            userName: request.userName || user?.displayName || user?.name || null,
            accountEmail: accountEmail || request.userEmail || null,
            protectedEmail,
            emergencyEmail,
            protectedPhoneLast4: phone.replace(/\D/g, "").slice(-4) || null,
            emailVerified: verified,
            accountBlocked: Boolean(user?.blocked),
            requestStatus: request.status || "pending",
            submittedAt: request.createdAt || null,
            agentProcessedAt: new Date().toISOString(),
            requiredAdminAction: !verified
              ? "Mtumiaji athibitishe email ya akaunti kupitia Firebase Authentication kisha ombi likaguliwe tena."
              : !validEmail(protectedEmail)
                ? "Admin athibitishe kuwa email ya kulindwa imeandikwa kwa usahihi kwenye ombi."
                : !validEmail(emergencyEmail)
                  ? "Admin aombe email ya dharura iliyo sahihi."
                  : "Admin akague namba ya simu iliyosajiliwa.",
          } },
        );
        continue;
      }

      const accountId = `iris_auto_${requestId}`;
      const existing = await firestoreRequest(
        projectId, token, `protectedAccounts/${encodeURIComponent(accountId)}`,
      );

      if (!existing) {
        await writeDocument(projectId, token, `protectedAccounts/${encodeURIComponent(accountId)}`, {
          userId,
          emailKulindwa: protectedEmail,
          emailsToProtect: [protectedEmail],
          nambaKulindwa: phone,
          emailDharura: emergencyEmail,
          status: "active",
          sourceRequestId: requestId,
          activationSource: "iris-agent",
          createdAt: new Date().toISOString(),
        });
      }

      await writeDocument(
        projectId, token, `notifications/iris_protection_${encodeURIComponent(requestId)}`,
        {
          userId,
          ownerId: userId,
          title: user?.lang === "English" ? "Protection request approved" : "Ombi la Ulinzi limeidhinishwa",
          message: user?.lang === "English" ? "SimuSalama Security Center approved your protection request after completing the security review." : "SimuSalama Security Center imeidhinisha ombi lako la ulinzi baada ya kukamilisha ukaguzi wa usalama.",
          type: "protection",
          source: "system",
          sender: "SimuSalama Security Center",
          read: false,
          createdAt: new Date().toISOString(),
        },
      );

      await writeDocument(projectId, token, `protectionRequests/${encodeURIComponent(requestId)}`, {
        status: "approved",
        approvedBy: "Iris Agent (policy)",
        approvedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      await addLog(
        projectId, token, requestId, "protection_request_approved",
        "Ombi la ulinzi limeidhinishwa baada ya kuthibitisha email, hali ya akaunti na taarifa za dharura.",
        "success",
        { runId, category: "permission", subjectType: "user", subjectId: userId, userId,
          details: { decision: "approved", permission: "protected_account_activation", requestId, emailVerified: true, accountBlocked: false },
          reportData: {
            userName: request.userName || user?.displayName || user?.name || null,
            accountEmail,
            protectedEmail,
            emailVerified: true,
            accountBlocked: false,
            requestStatus: "approved",
            submittedAt: request.createdAt || null,
            agentProcessedAt: new Date().toISOString(),
            requiredAdminAction: "Hakuna hatua inayohitajika; ombi limeidhinishwa na ulinzi umewezeshwa.",
          } },
      );
      approved += 1;
    }

    await recordRun(projectId, token, {
      scanned: requests.length, approved, held,
      alertsScanned: alertDelivery.scanned, alertsQueued: alertDelivery.queued,
      alertsSent: alertDelivery.sent, alertsFailed: alertDelivery.failed, alertsSkipped: alertDelivery.skipped,
      trackingScanned: trackingReview.scanned, trackingApproved: trackingReview.approved,
      trackingHeld: trackingReview.held, paymentReviews: trackingReview.paymentReviews,
      phoneRegistrationsApproved: trackingReview.phoneRegistrationsApproved,
    }, {
      runId,
      startedAt: runStartedAt,
      outcome: alertDelivery.failed > 0 || trackingReview.error ? "partial" : "success",
      reason: `Uendeshaji umekamilika: protection approved=${approved}, held=${held}; tracking approved=${trackingReview.approved}, held=${trackingReview.held}; alerts sent=${alertDelivery.sent}, failed=${alertDelivery.failed}.`,
    });
    console.log(`Iris Agent completed: protectionApproved=${approved}, protectionHeld=${held}, trackingApproved=${trackingReview.approved}, trackingHeld=${trackingReview.held}, paymentReviews=${trackingReview.paymentReviews}, phoneRegistrationsApproved=${trackingReview.phoneRegistrationsApproved}, alertsScanned=${alertDelivery.scanned}, alertsQueued=${alertDelivery.queued}, alertsSent=${alertDelivery.sent}, alertsFailed=${alertDelivery.failed}, alertsSkipped=${alertDelivery.skipped}`);
    return jsonResponse(200, {
      success: true,
      message: "Iris Agent run completed",
      scanned: requests.length,
      pending: pending.length,
      approved,
      held,
      trackingReview,
      alertDelivery,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown Iris Agent error";
    console.error("Iris Agent failed:", message);
    if (projectIdForFailureLog && tokenForFailureLog) {
      try {
        const now = new Date().toISOString();
        await writeDocument(
          projectIdForFailureLog,
          tokenForFailureLog,
          `irisAgentLogs/run_failed_${Date.now()}`,
          {
            action: "scheduled_agent_run", category: "scheduled_run", runId,
            reason: message.slice(0, 1000), outcome: "error",
            source: "iris-agent-auto", actor: "iris-agent",
            startedAt: runStartedAt, finishedAt: now,
            durationMs: Math.max(0, Date.parse(now) - Date.parse(runStartedAt)),
            createdAt: now, updatedAt: now,
          },
        );
      } catch (logError) {
        console.error("Iris Agent failure report could not be saved:", logError.message);
      }
    }
    return jsonResponse(500, { success: false, error: message });
  }
};


