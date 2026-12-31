import { getAdminApp, getProjectId, readCollections, verifyAdminRequest } from "../server/iris-backend.mjs";

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.5-flash"];

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function time(value) {
  if (!value) return 0;
  const date = new Date(value?.toDate ? value.toDate() : value);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function iso(value) {
  const ms = time(value);
  return ms ? new Date(ms).toISOString() : null;
}

async function loadAdminContext(projectId) {
  const collectionLimits = {
    lostPhones: 100, users: 100, blockedShops: 40, live_locations: 100,
    foundPhones: 40, payments: 80, notifications: 80, settings: 30,
    irisAgentLogs: 80, alerts: 80, protectionRequests: 100,
  };
  const results = await readCollections(collectionLimits, { concurrency: 1, cacheMs: 120000 });
  results.filter(([, value]) => value.error).forEach(([name, value]) => {
    console.error(`Iris backend could not read ${name}:`, value.error);
  });
  const data = Object.fromEntries(results);
  const cases = data.lostPhones.documents;
  const users = data.users.documents;
  const shops = data.blockedShops.documents;
  const liveLocations = data.live_locations.documents;
  const foundPhones = data.foundPhones.documents;
  const payments = data.payments.documents;
  const notifications = data.notifications.documents;
  const settings = data.settings.documents;
  const alerts = data.alerts.documents;
  const protectionRequests = data.protectionRequests.documents;
  let authVerification = { available: true, verified: 0, unverified: 0, notFound: 0, checked: 0 };
  const authByUid = new Map();
  try {
    const auth = getAdminApp().auth();
    const uniqueIds = [...new Set(users.map((user) => user.id).filter(Boolean))];
    for (let i = 0; i < uniqueIds.length; i += 100) {
      const batch = uniqueIds.slice(i, i + 100);
      const result = await auth.getUsers(batch.map((uid) => ({ uid })));
      for (const authUser of result.users) {
        const verified = authUser.emailVerified === true;
        if (verified) authVerification.verified += 1;
        else authVerification.unverified += 1;
        authByUid.set(authUser.uid, { emailVerified: verified, email: authUser.email || "", displayName: authUser.displayName || "" });
      }
      authVerification.notFound += result.notFound.length;
      for (const missing of result.notFound || []) authByUid.set(missing.uid, { emailVerified: null, email: "", displayName: "" });
      authVerification.checked += batch.length;
    }
  } catch (error) {
    authVerification = { available: false, verified: 0, unverified: 0, notFound: 0, checked: 0 };
    console.error("Iris could not read Firebase Auth verification states:", error);
  }
  const requestSummary = {
    total: protectionRequests.length,
    pending: protectionRequests.filter((item) => item.status === "pending").length,
    approved: protectionRequests.filter((item) => item.status === "approved").length,
    rejected: protectionRequests.filter((item) => item.status === "rejected").length,
    blocked: protectionRequests.filter((item) => item.status === "blocked").length,
    recent: protectionRequests.slice(0, 100).map((item) => ({
      requestRef: `request-${String(item.id || "").slice(-6)}`,
      userRef: item.userId ? `user-${String(item.userId).slice(-6)}` : null,
      status: item.status || "unknown",
      submittedAt: iso(item.createdAt),
    })),
  };
  const logs = [...data.irisAgentLogs.documents]
    .sort((a, b) => time(b.createdAt || b.updatedAt) - time(a.createdAt || a.updatedAt))
    .slice(0, 50)
    .map((log) => ({
      action: log.action || "unknown",
      category: log.category || "activity",
      actor: log.actor || "iris-agent",
      runId: log.runId || null,
      requestId: log.requestId || null,
      subjectType: log.subjectType || null,
      subjectId: log.subjectType === "user" ? `user-${String(log.subjectId || "").slice(-6)}` : (log.subjectId || null),
      userRef: log.userId ? `user-${String(log.userId).slice(-6)}` : null,
      reason: String(log.reason || "").replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]").replace(/\b\d{15}\b/g, "[IMEI]").replace(/\+?\d[\d\s()-]{7,}/g, "[phone]").slice(0, 500),
      outcome: log.outcome || "unknown",
      details: log.details && typeof log.details === "object" ? log.details : {},
      scanned: log.scanned ?? null,
      approved: log.approved ?? null,
      held: log.held ?? null,
      alertsScanned: log.alertsScanned ?? null,
      alertsQueued: log.alertsQueued ?? null,
      alertsSent: log.alertsSent ?? null,
      alertsFailed: log.alertsFailed ?? null,
      alertsSkipped: log.alertsSkipped ?? null,
      durationMs: log.durationMs ?? null,
      startedAt: iso(log.startedAt),
      finishedAt: iso(log.finishedAt),
      createdAt: iso(log.createdAt || log.updatedAt),
    }));
  const unavailableCollections = results.filter(([, value]) => value.error).map(([name, value]) => ({ name, error: value.error }));
  const userIds = new Set(users.map((user) => user.id));
  const liveByOwner = new Map(liveLocations.map((location) => [location.id, location]));
  const latestCases = [...cases]
    .sort((a, b) => time(b.updatedAt || b.lastSeen || b.createdAt) - time(a.updatedAt || a.lastSeen || a.createdAt))
    .slice(0, 20)
    .map((phone) => {
      const live = (phone.userId && liveByOwner.get(phone.userId)) || (phone.ownerId && liveByOwner.get(phone.ownerId));
      const locationText = phone.location || phone.lastLocation || live?.locationName || live?.lastLocation || null;
      return {
        brand: phone.brand || "",
        model: phone.model || phone.phoneModel || "",
        locationAvailable: Boolean(locationText),
        ownerRecordFound: Boolean((phone.userId && userIds.has(phone.userId)) || (phone.ownerId && userIds.has(phone.ownerId))),
        status: phone.status || "lost",
        lastSeen: iso(phone.lastSeen || live?.updatedAt || phone.updatedAt || phone.createdAt),
      };
    });
  const safeUsers = users.slice(0, 100).map((user) => {
    const authState = authByUid.get(String(user.id || ""));
    const email = authState?.email || user.email || "";
    const maskedEmail = email.includes("@")
      ? email.replace(/^(.).+(@.*)$/, "$1***$2")
      : null;
    return {
      userRef: `user-${String(user.id || "").slice(-6)}`,
      displayName: user.name || user.displayName || authState?.displayName || null,
      maskedEmail,
      emailVerified: authState ? authState.emailVerified : null,
      authAccountFound: authByUid.has(String(user.id || "")) && authState?.emailVerified !== null,
      role: user.role || "user",
      blocked: Boolean(user.blocked),
      hasLocation: Boolean(user.lastLocation || user.location || user.latitude || user.longitude),
      language: user.lang || null,
      createdAt: iso(user.createdAt),
    };
  });
  const safeLiveLocations = latestCases.map((phone) => ({
    status: phone.status,
    hasLocation: phone.locationAvailable,
    ownerRecordFound: phone.ownerRecordFound,
    lastUpdated: phone.lastSeen,
  }));
  const safeShops = shops.slice(0, 100).map((shop) => ({
    blocked: shop.blocked !== false,
    hasName: Boolean(shop.name),
    hasLocation: Boolean(shop.location),
    hasReason: Boolean(shop.reason),
    createdAt: iso(shop.createdAt),
  }));
  const safePayments = payments.slice(0, 100).map((payment) => ({
    amount: typeof payment.amount === "number" ? payment.amount : null,
    status: payment.status || "unknown",
    createdAt: iso(payment.createdAt),
  }));
  const safeNotifications = notifications.slice(0, 100).map((notification) => ({
    type: notification.type || "general",
    read: Boolean(notification.read),
    createdAt: iso(notification.createdAt),
  }));
  const safeSettings = settings.map((setting) => ({
    category: setting.id,
    configured: Boolean(Object.keys(setting).some((key) => key !== "id")),
    adminOnline: setting.id === "admin_status" ? Boolean(setting.isOnline) : undefined,
    paymentConfigured: setting.id === "payment" ? Boolean(setting.payNumber && setting.payName) : undefined,
  }));
  return {
    privacyNote: "Data imesomwa na backend yenye uthibitishaji. Taarifa binafsi, namba za simu, barua pepe, IMEI, user IDs, coordinates na transaction IDs hazitumwi kwa Gemini.",
    unavailableCollections,
    totals: {
      cases: cases.length,
      users: users.length,
      verifiedUsers: authVerification.available ? authVerification.verified : null,
      unverifiedUsers: authVerification.available ? authVerification.unverified : null,
      authUsersNotFound: authVerification.available ? authVerification.notFound : null,
      authVerificationAvailable: authVerification.available,
      protectionRequests: requestSummary.total,
      protectionRequestsPending: requestSummary.pending,
      protectionRequestsApproved: requestSummary.approved,
      protectionRequestsRejected: requestSummary.rejected,
      protectionRequestsBlocked: requestSummary.blocked,
      recovered: cases.filter((phone) => phone.status === "found" || phone.status === "recovered").length,
      tracking: cases.filter((phone) => phone.status === "tracking").length,
      lost: cases.filter((phone) => ["lost", "pending", undefined].includes(phone.status)).length,
      foundPhoneReports: foundPhones.length,
      payments: payments.length,
      notifications: notifications.length,
      blockedShops: shops.filter((shop) => shop.blocked !== false).length,
      irisAgentActions: logs.length,
      irisAgentHeld: logs.filter((log) => log.outcome === "held_for_admin").length,
      irisAgentSuccessful: logs.filter((log) => log.outcome === "success").length,
      securityAlerts: alerts.length,
      securityAlertsEmailPending: alerts.filter((alert) => ["pending", "processing"].includes(alert.emailDeliveryStatus)).length,
      securityAlertsEmailFailed: alerts.filter((alert) => ["failed", "failed_final"].includes(alert.emailDeliveryStatus)).length,
      securityAlertsEmailSent: alerts.filter((alert) => alert.emailDeliveryStatus === "sent").length,
    },
    collections: {
      lostPhones: latestCases,
      foundPhones: foundPhones.slice(0, 50).map((phone) => ({
        brand: phone.brand || "",
        model: phone.model || phone.phoneModel || "",
        status: phone.status || "found",
        hasLocation: Boolean(phone.location || phone.foundLocation),
        createdAt: iso(phone.createdAt),
      })),
      users: safeUsers,
      blockedShops: safeShops,
      liveLocations: safeLiveLocations,
      payments: safePayments,
      notifications: safeNotifications,
      settings: safeSettings,
      irisAgentLogs: logs,
      protectionRequests: requestSummary,
      securityAlerts: alerts.slice(0, 100).map((alert) => ({
        type: alert.type || "security",
        eventType: alert.eventType || "unknown",
        detectionConfidence: alert.detectionConfidence || "unknown",
        emailDeliveryStatus: alert.emailDeliveryStatus || "not_queued",
        createdAt: iso(alert.createdAt),
      })),
    },
    latest20Cases: latestCases,
  };
}

export default async function irisChat(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { success: false, error: "Method not allowed." });
  }
  try {
    await verifyAdminRequest(req);
  } catch (error) {
    return send(res, error.statusCode || 401, { success: false, error: error.message || "Unauthorized." });
  }

  // Iris Admin may supply its Gemini key from the authenticated Admin browser.
  // The key is used only for this server-side provider request and is never logged or returned.
  const browserKey = typeof req.body?.geminiApiKey === "string"
    ? req.body.geminiApiKey.trim()
    : "";
  const apiKey = browserKey || process.env.GEMINI_API_KEY || "";
  const openAiKey = process.env.OPENAI_API_KEY || "";
  if (!apiKey && !openAiKey) {
    return send(res, 503, { success: false, error: "AI provider haijasanidiwa kwenye Vercel environment." });
  }
  if (!process.env.FIREBASE_SERVICE_ACCOUNT && !process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return send(res, 503, { success: false, error: "FIREBASE_SERVICE_ACCOUNT haijawekwa kwenye Vercel Environment Variables; Iris haiwezi kusoma Firestore bado." });
  }

  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  if (!question || question.length > 2000) {
    return send(res, 400, { success: false, error: "Swali linahitajika na lisizidi herufi 2,000." });
  }

  try {
    const projectId = getProjectId();
    const { unavailableCollections, ...context } = await loadAdminContext(projectId);
    const recentConversation = Array.isArray(req.body?.recentConversation)
      ? req.body.recentConversation.slice(-8).map((item) => {
          const role = item?.role === "user" ? "Admin" : "Iris";
          return `${role}: ${String(item?.text || "").slice(0, 1000)}`;
        }).join("\n")
      : "";
    const prompt = [
      "Wewe ni Iris, msaidizi wa usimamizi wa mfumo SimuSalama. Jibu kwa Kiswahili fasaha na kwa vitendo.",
      "Tumia data ya Firestore na Firebase Authentication iliyo hapa chini. Hesabu za verified/unverified zinatokana na Firebase Authentication Admin SDK kwa user IDs zilizosomeka. Ikiwa authVerificationAvailable ni false, sema hali ya uthibitishaji haikuweza kusomwa; usikisie. Eleza wazi ikiwa data haipatikani. Usibuni taarifa, matukio, au matokeo ya vitendo.",
      unavailableCollections.length
        ? `Makusanyo haya hayakusomeka: ${unavailableCollections.map((item) => item.name).join(", ")}. Usibuni data yake.`
        : "Makusanyo yote yaliyotajwa yamesomeka.",
      "Iris Agent ya kiotomatiki imepewa mamlaka ya kuidhinisha maombi ya Ulinzi na Tracking pale tu sera za usalama zinapotimia; maamuzi hayo hufanywa na policy runner ya backend na kuandikwa kwenye audit logs. Malipo ya fedha hayaruhusiwi kuidhinishwa na AI; yanahitaji Admin kuthibitisha muamala. Chat hii ya Iris ni read-only: inaweza kuchambua, kueleza sera na kuonyesha matokeo, lakini isidai kuwa imebadilisha Firestore au kutoa ruhusa moja kwa moja.",
      "Muktadha uliosafishwa wa mfumo. totals.verifiedUsers na totals.unverifiedUsers ni hesabu za Firebase Auth; collections.protectionRequests ni muhtasari wa maombi:",
      JSON.stringify(context),
      recentConversation ? `Mazungumzo ya hivi karibuni:\n${recentConversation}` : "",
      `Swali jipya la msimamizi: ${question}`,
    ].filter(Boolean).join("\n\n");

    const errors = [];
    if (apiKey) {
      for (const model of MODELS) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(12000),
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.25, maxOutputTokens: 700 },
            }),
          },
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.error) {
          const message = data.error?.message || `Gemini HTTP ${response.status}`;
          errors.push(`${model}: ${message}`);
          if ([401, 403].includes(response.status)) break;
          continue;
        }
        const answer = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
        if (answer) return send(res, 200, { success: true, answer, model, unavailableCollections });
        errors.push(`${model}: no text response`);
      } catch (error) {
        errors.push(`${model}: ${error instanceof Error ? error.message : "request failed"}`);
      }
      }
    }
    if (openAiKey) {
      try {
        const response = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify({
            model: process.env.OPENAI_IRIS_MODEL || "gpt-6-sol",
            input: prompt,
            max_output_tokens: 700,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (response.ok && !data.error) {
          const answer = typeof data.output_text === "string"
            ? data.output_text.trim()
            : (data.output || []).flatMap((item) => item.content || [])
              .map((item) => item.text || "").join("").trim();
          if (answer) {
            return send(res, 200, {
              success: true,
              answer,
              model: data.model || process.env.OPENAI_IRIS_MODEL || "gpt-6.2-sol",
              provider: "openai_fallback",
              unavailableCollections,
            });
          }
        }
        errors.push(`OpenAI backup: ${data.error?.message || `HTTP ${response.status}`}`);
      } catch (error) {
        errors.push(`OpenAI backup: ${error instanceof Error ? error.message : "request failed"}`);
      }
    }
    console.error("Iris AI providers failed:", errors);
    return send(res, 502, {
      success: false,
      error: "Gemini na OpenAI backup hazikupatikana kwa sasa.",
      details: errors.slice(0, 4),
    });
  } catch (error) {
    console.error("Iris backend context read failed:", error);
    return send(res, 503, { success: false, error: "Backend imeshindwa kusoma data ya SimuSalama. Kagua service account permissions na jaribu tena." });
  }
}
