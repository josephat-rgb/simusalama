import { handler as runIrisAgent } from "../server/iris-agent-core.mjs";
import { getProjectId, listDocuments, verifyAdminRequest } from "../server/iris-backend.mjs";

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function executeScheduledAgent(res) {
  try {
    const result = await runIrisAgent({}, {});
    res.statusCode = Number(result?.statusCode) || 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.end(result?.body || JSON.stringify({ success: false, error: "Empty Iris Agent response." }));
  } catch (error) {
    console.error("Iris Agent scheduled execution failed:", error);
    return send(res, 500, { success: false, error: "Iris Agent execution failed." });
  }
}

async function getAgentReport(res) {
  try {
    const projectId = getProjectId();
    const logs = await listDocuments(projectId, "irisAgentLogs", 100);
    const recent = logs
      .filter((item) => item.source === "iris-agent" || item.source === "iris-agent-auto")
      .sort((a, b) => new Date(b.createdAt || b.updatedAt || 0).getTime() - new Date(a.createdAt || a.updatedAt || 0).getTime())
      .slice(0, 50);
    const latestRun = recent.find((item) => item.action === "scheduled_agent_run");
    const latestRunTime = latestRun ? new Date(latestRun.createdAt || latestRun.updatedAt || 0).getTime() : 0;
    const runIsFresh = latestRunTime > 0 && Date.now() - latestRunTime <= 45 * 60 * 1000;
    return send(res, 200, {
      success: true,
      service: "iris-agent",
      status: runIsFresh && latestRun?.outcome === "success" ? "active" : runIsFresh ? "error" : latestRun ? "stale" : "waiting_for_first_run",
      automatic: true,
      schedule: "every_15_minutes",
      latestRun: latestRun || null,
      totals: {
        reports: recent.length,
        successful: recent.filter((item) => item.outcome === "success").length,
        heldByPolicy: recent.filter((item) => item.outcome === "held_for_admin").length,
        failedActions: recent.filter((item) => item.outcome === "error").length,
        permissionDecisions: recent.filter((item) => item.category === "permission").length,
        trackingApprovals: recent.filter((item) => item.action === "tracking_request_approved").length,
        phoneRegistrationsApproved: recent.filter((item) => item.action === "phone_registration_approved").length,
        trackingHeld: recent.filter((item) => item.action === "tracking_review_required").length,
        paymentReviews: recent.filter((item) => item.action === "payment_verification_required").length,
        alertFailures: recent.filter((item) => item.action === "security_alert_email_failed").length,
      },
      logs: recent.map((item) => ({ ...item, reportData: item.reportData && typeof item.reportData === "object" ? item.reportData : {} })),
    });
  } catch (error) {
    console.error("Iris Agent report failed:", error);
    return send(res, 503, { success: false, error: "Ripoti ya Iris Agent haikuweza kusomwa kutoka Firestore." });
  }
}

export default async function irisAgent(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(res, 405, { success: false, error: "Iris Agent huendeshwa automatically. Admin anaweza kuomba report tu." });
  }

  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization === `Bearer ${secret}`) {
    return executeScheduledAgent(res);
  }

  // Normal Admin GET is read-only: it returns a report and never starts an Agent run.
  try {
    await verifyAdminRequest(req);
  } catch (error) {
    return send(res, error.statusCode || 401, { success: false, error: error.message || "Unauthorized." });
  }
  return getAgentReport(res);
}
