import { handler as runIrisAgent } from "../netlify/functions/iris-agent.mjs";

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

export default async function irisAgentVercel(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return sendJson(res, 405, { success: false, error: "Method not allowed." });
  }

  // Vercel Cron sends Authorization: Bearer <CRON_SECRET>.
  // Fail closed so a public request cannot trigger automatic approvals.
  const cronSecret = process.env.CRON_SECRET;
  const authorization = req.headers.authorization || "";

  // A plain browser GET is a harmless health check; only the signed Cron request executes work.
  if (req.method === "GET" && (!cronSecret || authorization !== `Bearer ${cronSecret}`)) {
    return sendJson(res, cronSecret ? 200 : 503, {
      success: Boolean(cronSecret),
      service: "iris-agent",
      status: cronSecret ? "available; execution requires Vercel Cron authorization" : "disabled; CRON_SECRET is not configured",
    });
  }

  if (!cronSecret) {
    return sendJson(res, 503, {
      success: false,
      error: "Iris Agent is not enabled: CRON_SECRET is not configured in Vercel.",
    });
  }
  if (authorization !== `Bearer ${cronSecret}`) {
    return sendJson(res, 401, { success: false, error: "Unauthorized." });
  }

  try {
    const result = await runIrisAgent({}, {});
    const statusCode = Number(result?.statusCode) || 500;
    const headers = result?.headers || {};
    for (const [name, value] of Object.entries(headers)) {
      res.setHeader(name, value);
    }
    res.statusCode = statusCode;
    return res.end(result?.body ?? JSON.stringify({ success: false, error: "Empty Iris Agent response." }));
  } catch (error) {
    console.error("Vercel Iris Agent wrapper failed:", error);
    return sendJson(res, 500, { success: false, error: "Iris Agent execution failed." });
  }
}
