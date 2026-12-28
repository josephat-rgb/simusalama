import { createPublicKey, verify as verifySignature } from "node:crypto";
import { handler as runIrisAgent } from "../server/iris-agent-core.mjs";
import { getProjectId, listDocuments, verifyAdminRequest } from "../server/iris-backend.mjs";

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function verifyGitHubActionsSchedulerToken(token) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) return false;
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    // GitHub Actions OIDC currently signs its JWTs with RS256 (RSA).
    // Reject every other algorithm rather than accepting an algorithm downgrade.
    if (header.alg !== "RS256" || typeof header.kid !== "string") return false;

    const now = Math.floor(Date.now() / 1000);
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (
      claims.iss !== "https://token.actions.githubusercontent.com" ||
      !audiences.includes("simusalama-iris-agent") ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      (Number.isFinite(claims.nbf) && claims.nbf > now) ||
      claims.repository !== "josephat-rgb/simusalama" ||
      claims.ref !== "refs/heads/main" ||
      claims.workflow_ref !== "josephat-rgb/simusalama/.github/workflows/iris-agent.yml@refs/heads/main" ||
      !["schedule", "workflow_dispatch"].includes(claims.event_name)
    ) return false;

    const response = await fetch("https://token.actions.githubusercontent.com/.well-known/jwks", {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const jwks = await response.json();
    const jwk = Array.isArray(jwks.keys)
      ? jwks.keys.find((key) => key.kid === header.kid && key.kty === "RSA" && (!key.alg || key.alg === "RS256") && (!key.use || key.use === "sig"))
      : null;
    if (!jwk) return false;

    const publicKey = createPublicKey({ key: jwk, format: "jwk" });
    const signature = Buffer.from(parts[2], "base64url");
    return verifySignature(
      "RSA-SHA256",
      Buffer.from(parts[0] + "." + parts[1]),
      publicKey,
      signature,
    );
  } catch (error) {
    console.error("Iris Agent GitHub scheduler token verification failed:", error instanceof Error ? error.message : "Unknown verification error");
    return false;
  }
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
      .filter((item) => item.source === "iris-agent" || item.source === "iris-agent-auto" || item.source === "iris-agent-admin-command")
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

  const authorization = req.headers.authorization || req.headers.Authorization || "";
  const secret = process.env.CRON_SECRET;
  if (secret && authorization === `Bearer ${secret}`) {
    return executeScheduledAgent(res);
  }

  // GitHub Actions uses short-lived OIDC tokens bound to this repository,
  // main branch, and this exact workflow. No long-lived GitHub secret is needed.
  const bearerToken = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (await verifyGitHubActionsSchedulerToken(bearerToken)) {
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
