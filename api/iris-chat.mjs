import { verifyAdminRequest } from "./_lib/iris-backend.mjs";

const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.5-flash"];

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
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

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return send(res, 503, { success: false, error: "GEMINI_API_KEY is not configured on the server." });

  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  if (!prompt || prompt.length > 24000) {
    return send(res, 400, { success: false, error: "Prompt is required and must be under 24,000 characters." });
  }

  const errors = [];
  for (const model of MODELS) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(25000),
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
        if ([400, 401, 403].includes(response.status) && !/model|not found|unsupported/i.test(message)) break;
        continue;
      }
      const answer = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
      if (answer) return send(res, 200, { success: true, answer, model });
      errors.push(`${model}: no text response`);
    } catch (error) {
      errors.push(`${model}: ${error instanceof Error ? error.message : "request failed"}`);
    }
  }

  console.error("Iris server-side Gemini request failed:", errors);
  return send(res, 502, {
    success: false,
    error: "Gemini haikupatikana kwa sasa. Jaribu tena baadaye.",
    details: errors.slice(0, 3),
  });
}
