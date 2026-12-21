import { handler as runIrisAgent } from "../server/iris-agent-core.mjs";
import { verifyAdminRequest } from "../server/iris-backend.mjs";

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

export default async function irisAgent(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return send(res, 405, { success: false, error: "Method not allowed." });
  }

  const secret = process.env.CRON_SECRET;
  const cronAuthorized = Boolean(secret) && req.headers.authorization === `Bearer ${secret}`;

  if (req.method === "GET") {
    try {
      await verifyAdminRequest(req);
      return send(res, 200, {
        success: true,
        service: "iris-agent",
        status: "ready",
        sharedGeminiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
        cronConfigured: Boolean(secret),
      });
    } catch {
      return send(res, 401, { success: false, error: "Unauthorized." });
    }
  }

  if (!cronAuthorized) {
    try { await verifyAdminRequest(req); }
    catch { return send(res, secret ? 401 : 503, { success: false, error: secret ? "Unauthorized." : "CRON_SECRET haijawekwa kwenye Vercel." }); }
  }

  try {
    const result = await runIrisAgent({}, {});
    res.statusCode = Number(result?.statusCode) || 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    return res.end(result?.body || JSON.stringify({ success: false, error: "Empty Iris Agent response." }));
  } catch (error) {
    console.error("Iris Agent failed:", error);
    return send(res, 500, { success: false, error: "Iris Agent execution failed." });
  }
}
