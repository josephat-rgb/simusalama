import { createHmac, timingSafeEqual } from "node:crypto";
import { getAdminApp, verifyAdminRequest } from "../server/iris-backend.mjs";
import irisCommand from "./iris-command.mjs";
import adminDeleteUser from "./admin-delete-user.mjs";
import { handler as runIrisAgent } from "../server/iris-agent-core.mjs";

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.5-flash"];
const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";
const ALLOWED_ACTIONS = new Set(["deep_scan", "send_announcement", "send_announcement_all", "delete_registered_phone", "lookup_phone", "lookup_locations", "delete_user_account", "lookup_user", "system_overview", "search_records", "run_approval_review"]);

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}
function signingSecret() {
  return process.env.IRIS_COMMAND_SIGNING_SECRET || process.env.CRON_SECRET || process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "";
}
function signPlan(payload) {
  const secret = signingSecret();
  if (!secret) throw new Error("Iris command signing secret haipo.");
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(encoded).digest("base64url");
  return encoded + "." + signature;
}
function verifyPlan(token, adminUid) {
  const [encoded, signature] = String(token || "").split(".");
  if (!encoded || !signature) throw Object.assign(new Error("Uthibitisho wa amri si sahihi."), { statusCode: 400 });
  const secret = signingSecret();
  if (!secret) throw Object.assign(new Error("Iris command signing secret haipo."), { statusCode: 503 });
  const expected = createHmac("sha256", secret).update(encoded).digest();
  const supplied = Buffer.from(signature, "base64url");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw Object.assign(new Error("Uthibitisho wa amri umebadilishwa au si sahihi."), { statusCode: 403 });
  const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  if (payload.adminUid !== adminUid || payload.expiresAt < Date.now() || !Array.isArray(payload.actions)) throw Object.assign(new Error("Uthibitisho umeisha muda au si wa kikao hiki cha Admin."), { statusCode: 403 });
  return payload;
}

async function planWithGemini(instruction) {
  const apiKey = process.env.GEMINI_API_KEY || "";
  const openAiKey = process.env.OPENAI_API_KEY || "";
  if (!apiKey && !openAiKey) throw Object.assign(new Error("Hakuna AI provider iliyosanidiwa kwenye Vercel."), { statusCode: 503 });
  const prompt = `Wewe ni mpangaji wa kazi wa Iris Agent ya SimuSalama. Tafsiri maelekezo ya Admin kwa Kiswahili au Kiingereza kuwa JSON pekee.
Schema: {"summary":"maelezo mafupi","clarificationQuestion":null,"actions":[{"action":"deep_scan|send_announcement|send_announcement_all|delete_registered_phone|lookup_phone|lookup_locations|delete_user_account|lookup_user|system_overview|search_records|run_approval_review","args":{}}]}
Kanuni:
- Usibuni IDs, IMEI, email, walengwa au ujumbe. Ikiwa taarifa muhimu haipo, weka actions=[] na clarificationQuestion yenye swali moja.
- deep_scan: args {}.
- send_announcement_all: args {"message":"ujumbe"}; tumia tu Admin akisema wote/all users.
- send_announcement: args {"emails":["email halisi"],"userNames":["jina kamili au username ya profile"],"message":"ujumbe kamili"}. Tambua mpokeaji kwa email na/au jina lililo kwenye profile; usibuni taarifa.
- Ikiwa Admin anaomba kumfundisha mtumiaji kutumia SimuSalama kufuatilia simu, andaa ujumbe kamili wa hatua kwa hatua: ingia kwenye akaunti, sajili simu/IMEI, fungua ombi la ulinzi au ripoti ya simu iliyopotea kulingana na hali, subiri idhini inayohitajika, hakikisha location permission na GPS vimewashwa na internet ipo, kisha fungua sehemu ya simu/ramani kuona location halisi. Eleza kuwa location huonekana tu ikitumwa na kifaa na usiahidi tracking simu ikiwa offline/GPS imezimwa. Tumia lugha ya mtumiaji na ujumbe unaoeleweka, si JSON, code au maandishi ya jumla.
- Ujumbe kwa mtumiaji mmoja lazima utumie send_announcement na uthibitishwe na Admin kabla ya kutumwa.
- lookup_phone: args {"imei":"IMEI ya tarakimu 15"}.
- lookup_locations: args {"targetId":"User ID, Phone document ID au IMEI iliyoandikwa"}.
- delete_registered_phone: args {"imei":"..."} au {"phoneDocId":"..."}.
- delete_user_account: args {"email":"..."} au {"userId":"...","email":"..."}.
- lookup_user: args {"email":"..."} au {"userId":"..."}.
- system_overview: args {} kwa takwimu za makusanyo makuu ya mfumo.
- search_records: args {"collection":"users|phones|lostPhones|foundPhones|live_locations|locationHistory|alerts|payments|notifications|protectionRequests|blockedShops","field":"field inayoruhusiwa","value":"thamani","limit":50}; tumia kutafuta rekodi za mfumo.
- run_approval_review: args {}; tumia tu Admin akiagiza Iris ikague/idhinishe maombi ya Ulinzi na Tracking yaliyosubiri. Itaita sera zilezile za usalama zinazotumika kwenye ukaguzi wa automatic wa kila dakika 15; haitazunguka wala kupitisha masharti.
- Usidhinishe malipo, usibadilishe sera za usalama, wala kutoa ruhusa kwa akaunti zisizokidhi masharti. Maombi ya Ulinzi/Tracking yapitie run_approval_review na sera za backend pekee. Uliza swali la ufafanuzi badala ya kubuni.
- Kila hatua lazima itokane moja kwa moja na ombi la Admin. Usiongeze kazi nyingine. Hadi hatua 5.
Maelekezo ya Admin:
${instruction}`;
  const errors = [];
  for (const model of (apiKey ? MODELS : [])) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0, maxOutputTokens: 700, responseMimeType: "application/json" } }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.error) {
        errors.push(data.error?.message || `Gemini HTTP ${response.status}`);
        // A daily quota/rate-limit response will not recover by trying more
        // Gemini models on the same exhausted project. Fall through to OpenAI.
        if ([401, 403, 429].includes(response.status) || /quota exceeded|free_tier_requests|rate limit/i.test(String(data.error?.message || ""))) break;
        continue;
      }
      const raw = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
      if (!raw) continue;
      const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      const plan = JSON.parse(clean);
      if (!Array.isArray(plan.actions) || plan.actions.length > 5) throw new Error("Iris imerudisha mpango usio sahihi.");
      for (const item of plan.actions) {
        if (!ALLOWED_ACTIONS.has(item?.action) || !item.args || typeof item.args !== "object" || Array.isArray(item.args)) throw new Error("Mpango una hatua isiyoruhusiwa.");
      }
      return { summary: String(plan.summary || "Iris imeandaa mpango wa kazi.").slice(0, 500), clarificationQuestion: typeof plan.clarificationQuestion === "string" ? plan.clarificationQuestion.slice(0, 500) : null, actions: plan.actions };
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "AI planning failed");
    }
  }

  // Use the configured OpenAI backup when Gemini is quota-limited or unavailable.
  if (openAiKey) {
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${openAiKey}` },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          model: "gpt-4o-mini",
          temperature: 0,
          max_tokens: 700,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: "Tafsiri ombi la Admin wa SimuSalama kuwa mpango wa JSON pekee. Fuata schema na masharti yote yaliyomo kwenye ujumbe wa user. Usibuni data, usiongeze hatua, na tumia actions zilizo kwenye ALLOWED_ACTIONS pekee." },
            { role: "user", content: prompt },
          ],
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.error) throw new Error(data.error?.message || `OpenAI HTTP ${response.status}`);
      const raw = String(data.choices?.[0]?.message?.content || "").trim();
      if (!raw) throw new Error("OpenAI haikurudisha mpango.");
      const plan = JSON.parse(raw.replace(/^```(?:json)?\\s*/i, "").replace(/\\s*```$/, ""));
      if (!Array.isArray(plan.actions) || plan.actions.length > 5) throw new Error("Iris imerudisha mpango usio sahihi.");
      for (const item of plan.actions) {
        if (!ALLOWED_ACTIONS.has(item?.action) || !item.args || typeof item.args !== "object" || Array.isArray(item.args)) throw new Error("Mpango una hatua isiyoruhusiwa.");
      }
      return { summary: String(plan.summary || "Iris imeandaa mpango wa kazi.").slice(0, 500), clarificationQuestion: typeof plan.clarificationQuestion === "string" ? plan.clarificationQuestion.slice(0, 500) : null, actions: plan.actions };
    } catch (error) {
      errors.push(error instanceof Error ? `OpenAI backup: ${error.message}` : "OpenAI backup failed");
    }
  }
  console.error("Iris command planning failed:", errors);
  throw Object.assign(new Error("Iris haikuweza kutafsiri maelekezo haya kwa sasa. Jaribu tena baada ya muda mfupi."), { statusCode: 502 });
}

function invoke(handler, req, body) {
  return new Promise((resolve, reject) => {
    const proxy = {
      statusCode: 200,
      setHeader() {},
      end(raw) {
        let payload = {};
        try { payload = JSON.parse(String(raw || "{}")); } catch {}
        if (this.statusCode >= 400 || payload.success === false) {
          const error = new Error(payload.error || "Hatua haikukamilika.");
          error.statusCode = this.statusCode || 500;
          reject(error);
        } else resolve(payload);
      },
    };
    // Explicitly preserve headers: spreading some Vercel request objects can
    // omit non-enumerable headers, causing nested handlers to crash while
    // reading req.headers.authorization.
    const forwardedReq = {
      headers: req?.headers || {},
      method: "POST",
      body,
    };
    Promise.resolve(handler(forwardedReq, proxy)).catch(reject);
  });
}

async function resolvePhoneId(args) {
  const db = getAdminApp().firestore();
  if (args.phoneDocId) return String(args.phoneDocId);
  const imei = String(args.imei || "").trim();
  if (!/^\d{15}$/.test(imei)) throw Object.assign(new Error("Taja IMEI ya tarakimu 15 au Phone document ID."), { statusCode: 400 });
  const snapshot = await db.collection("phones").where("imei", "==", imei).limit(2).get();
  if (snapshot.empty) throw Object.assign(new Error("Hakuna simu iliyosajiliwa yenye IMEI hiyo."), { statusCode: 404 });
  if (snapshot.size > 1) throw Object.assign(new Error("IMEI hii ina rekodi zaidi ya moja. Tumia Phone document ID ili kuepusha kufuta rekodi isiyo sahihi."), { statusCode: 409 });
  return snapshot.docs[0].id;
}
async function resolveRecipients(args) {
  const ids = Array.isArray(args.userIds) ? args.userIds.map(String) : [];
  const emails = Array.isArray(args.emails) ? args.emails.map((value) => String(value).trim().toLowerCase()).filter(Boolean) : [];
  const names = Array.isArray(args.userNames) ? args.userNames.map((value) => String(value).trim()).filter(Boolean) : [];
  const auth = getAdminApp().auth();
  const db = getAdminApp().firestore();
  const resolved = [];
  for (const email of emails) {
    try { resolved.push((await auth.getUserByEmail(email)).uid); }
    catch { throw Object.assign(new Error(`Hakuna akaunti iliyosajiliwa kwa email ${email}.`), { statusCode: 404 }); }
  }
  for (const name of names) {
    const snapshot = await db.collection("users").limit(5000).get();
    const needle = name.toLocaleLowerCase();
    const matches = snapshot.docs.filter((doc) => {
      const profile = doc.data();
      return [profile.name, profile.displayName, profile.userName, profile.username]
        .some((value) => typeof value === "string" && value.trim().toLocaleLowerCase() === needle);
    });
    if (!matches.length) throw Object.assign(new Error(`Hakuna profile yenye jina/username "${name}".`), { statusCode: 404 });
    if (matches.length > 1) throw Object.assign(new Error(`Jina "${name}" linafanana na akaunti zaidi ya moja. Tumia email ya mtumiaji ili kumtambua kwa uhakika.`), { statusCode: 409 });
    resolved.push(matches[0].id);
  }
  const unique = [...new Set([...ids, ...resolved])];
  if (emails.length && names.length && unique.length > 1) {
    throw Object.assign(new Error("Email na jina la profile vinaelekeza akaunti tofauti. Hakikisha taarifa zote ni za mtumiaji mmoja."), { statusCode: 409 });
  }
  if (!unique.length) throw Object.assign(new Error("Taja email au jina la profile la mpokeaji."), { statusCode: 400 });
  return unique;
}

const SEARCH_FIELDS = {
  users: ["email", "name", "displayName", "role", "status"],
  phones: ["imei", "userId", "ownerId", "brand", "model", "status"],
  lostPhones: ["imei", "userId", "ownerId", "status", "brand", "model"],
  foundPhones: ["imei", "userId", "ownerId", "status", "brand", "model"],
  live_locations: ["userId", "phoneId"],
  locationHistory: ["userId", "phoneId"],
  alerts: ["userId", "type", "eventType", "status"],
  payments: ["userId", "status", "transactionId"],
  notifications: ["userId", "type", "read"],
  protectionRequests: ["userId", "status", "requestId"],
  blockedShops: ["userId", "status", "name"],
};
const SAFE_RECORD_FIELDS = ["email", "name", "displayName", "role", "status", "brand", "model", "phoneModel", "imei", "userId", "ownerId", "phoneId", "type", "eventType", "read", "amount", "transactionId", "latitude", "longitude", "lat", "lng", "accuracy", "location", "lastLocation", "createdAt", "updatedAt", "lastSeen", "requestId", "title", "message"];
async function executeSystemOverview() {
  const db = getAdminApp().firestore();
  const collections = Object.keys(SEARCH_FIELDS);
  const entries = await Promise.all(collections.map(async (name) => {
    try {
      const snapshot = await db.collection(name).count().get();
      return [name, snapshot.data().count];
    } catch (error) {
      return [name, null];
    }
  }));
  return { action: "system_overview", counts: Object.fromEntries(entries), generatedAt: new Date().toISOString() };
}
async function executeSearchRecords(args) {
  const collection = String(args.collection || "");
  const allowed = SEARCH_FIELDS[collection];
  if (!allowed) throw Object.assign(new Error("Collection hiyo haipo kwenye makusanyo yanayoruhusiwa kutafutwa."), { statusCode: 400 });
  const field = args.field ? String(args.field) : "";
  const value = args.value === undefined || args.value === null ? "" : args.value;
  const limit = Math.max(1, Math.min(100, Number(args.limit) || 50));
  if (field && (!allowed.includes(field) || value === "")) throw Object.assign(new Error("Field au thamani ya utafutaji si sahihi kwa collection hiyo."), { statusCode: 400 });
  let query = getAdminApp().firestore().collection(collection);
  if (field) query = query.where(field, "==", value);
  const snapshot = await query.limit(limit).get();
  const records = snapshot.docs.map((doc) => {
    const data = doc.data();
    const safe = Object.fromEntries(SAFE_RECORD_FIELDS.filter((key) => data[key] !== undefined).map((key) => [key, data[key]?.toDate ? data[key].toDate().toISOString() : data[key]]));
    if (safe.imei) safe.imei = String(safe.imei).slice(-4).padStart(String(safe.imei).length, "•");
    return { id: doc.id, ...safe };
  });
  return { action: "search_records", collection, field: field || null, matched: records.length, limit, records };
}

async function executeAction(action, args, req) {
  if (action === "run_approval_review") {
    const result = await runIrisAgent({}, {});
    const payload = typeof result?.body === "string" ? JSON.parse(result.body) : (result?.body || {});
    if ((Number(result?.statusCode) || 500) >= 400 || payload.success === false) {
      throw Object.assign(new Error(payload.error || "Iris imeshindwa kukamilisha ukaguzi wa maombi."), { statusCode: Number(result?.statusCode) || 500 });
    }
    return { action, ...payload, note: "Ukaguzi umetumia sera za usalama za Iris Agent; maombi yasiyokidhi masharti yameachwa kwa Admin." };
  }
  if (action === "system_overview") return executeSystemOverview();
  if (action === "search_records") return executeSearchRecords(args);
  if (action === "lookup_user") {
    const auth = getAdminApp().auth();
    const db = getAdminApp().firestore();
    let account;
    if (args.userId) account = await auth.getUser(String(args.userId));
    else if (args.email) account = await auth.getUserByEmail(String(args.email).trim().toLowerCase());
    else throw Object.assign(new Error("Taja email au User ID ya mtumiaji."), { statusCode: 400 });
    if (account.email?.toLowerCase() === ADMIN_EMAIL) throw Object.assign(new Error("Taarifa za akaunti ya Admin zimezuiwa kwenye amri hii."), { statusCode: 403 });
    const userDoc = await db.collection("users").doc(account.uid).get();
    const data = userDoc.exists ? userDoc.data() : {};
    return { action, user: { userId: account.uid, email: account.email || null, displayName: account.displayName || data.name || data.displayName || null, emailVerified: account.emailVerified, disabled: account.disabled, createdAt: account.metadata?.creationTime || null, lastSignInAt: account.metadata?.lastSignInTime || null, role: data.role || "user", accountRecordExists: userDoc.exists } };
  }
  if (action === "delete_user_account") {
    const auth = getAdminApp().auth();
    let account;
    if (args.userId) account = await auth.getUser(String(args.userId));
    else if (args.email) account = await auth.getUserByEmail(String(args.email).trim().toLowerCase());
    else throw Object.assign(new Error("Taja email au User ID ya akaunti ya kufuta."), { statusCode: 400 });
    const email = String(account.email || args.email || "").trim().toLowerCase();
    if (!email || email === ADMIN_EMAIL) throw Object.assign(new Error("Akaunti ya Admin au akaunti isiyo na email haiwezi kufutwa kwa amri hii."), { statusCode: 403 });
    return invoke(adminDeleteUser, req, { userId: account.uid, confirmEmail: email });
  }
  if (action === "delete_registered_phone") {
    const phoneDocId = await resolvePhoneId(args);
    return invoke(irisCommand, req, { action, phoneDocId });
  }
  if (action === "send_announcement") {
    const userIds = await resolveRecipients(args);
    return invoke(irisCommand, req, { action, userIds, message: args.message });
  }
  if (action === "send_announcement_all") return invoke(irisCommand, req, { action, message: args.message });
  if (action === "lookup_locations") {
    const targetId = String(args.targetId || "").trim();
    if (/^\d{15}$/.test(targetId)) {
      const db = getAdminApp().firestore();
      const found = await db.collection("phones").where("imei", "==", targetId).limit(2).get();
      if (found.size !== 1) throw Object.assign(new Error(found.empty ? "Hakuna simu iliyosajiliwa yenye IMEI hiyo." : "IMEI ina rekodi zaidi ya moja; taja Phone ID."), { statusCode: 404 });
      const phone = found.docs[0];
      const ownerId = phone.get("userId") || phone.get("ownerId");
      if (!ownerId) throw Object.assign(new Error("Simu hii haina mmiliki aliyeunganishwa."), { statusCode: 404 });
      const byOwner = await invoke(irisCommand, req, { action, targetId: String(ownerId) });
      const byPhone = await invoke(irisCommand, req, { action, targetId: phone.id });
      return { action, liveLocation: byOwner.liveLocation || byPhone.liveLocation || null, history: [...(byOwner.history || []), ...(byPhone.history || [])] };
    }
    return invoke(irisCommand, req, { action, targetId });
  }
  return invoke(irisCommand, req, { action, ...args });
}

async function writeReport(admin, instruction, plan, results, outcome) {
  const db = getAdminApp().firestore();
  const createdAt = new Date().toISOString();
  await db.collection("irisAgentLogs").add({
    source: "iris-agent-admin-command", action: "admin_command_execution",
    category: "admin_command", actor: "admin", adminUid: admin.uid,
    instruction: String(instruction || "").slice(0, 2000), reason: plan.summary,
    outcome, details: { actions: plan.actions.map((item) => item.action), results },
    createdAt, finishedAt: createdAt,
  });
}

export default async function irisAssistant(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { success: false, error: "Tumia POST kwa maelekezo ya Admin." });
  }
  let admin;
  try { admin = await verifyAdminRequest(req); }
  catch (error) { return send(res, error.statusCode || 401, { success: false, error: error.message || "Unauthorized." }); }
  if (admin.email !== ADMIN_EMAIL || admin.email_verified !== true) return send(res, 403, { success: false, error: "Admin aliyethibitishwa pekee ndiye anayeruhusiwa." });

  const instruction = typeof req.body?.instruction === "string" ? req.body.instruction.trim() : "";
  if (instruction.length > 2000) return send(res, 400, { success: false, error: "Maelekezo yasizidi herufi 2,000." });
  try {
    if (req.body?.confirmToken) {
      const signed = verifyPlan(req.body.confirmToken, admin.uid);
      const risky = signed.actions.some((item) => ["delete_user_account", "delete_registered_phone", "send_announcement", "send_announcement_all"].includes(item.action));
      if (risky && req.body?.confirmed !== true) return send(res, 409, { success: false, error: "Hatua hii inahitaji uthibitisho wa Admin." });
      const plan = { summary: signed.summary, actions: signed.actions };
      const results = [];
      for (const item of plan.actions) {
        try { results.push({ action: item.action, success: true, data: await executeAction(item.action, item.args || {}, req) }); }
        catch (error) { results.push({ action: item.action, success: false, error: error instanceof Error ? error.message : "Hatua imeshindwa." }); }
      }
      const succeeded = results.filter((item) => item.success).length;
      const outcome = succeeded === results.length ? "success" : succeeded ? "partial" : "error";
      await writeReport(admin, signed.instruction, plan, results, outcome);
      return send(res, 200, { success: true, completed: succeeded, total: results.length, outcome, summary: plan.summary, results });
    }
    if (!instruction) return send(res, 400, { success: false, error: "Andika maelekezo ya kazi unayotaka Iris ifanye." });
    const plan = await planWithGemini(instruction);
    if (!plan.actions.length) return send(res, 200, { success: true, needsClarification: true, question: plan.clarificationQuestion || "Tafadhali fafanua unachotaka nifanye.", summary: plan.summary });

    const risky = plan.actions.some((item) => ["delete_user_account", "delete_registered_phone", "send_announcement", "send_announcement_all"].includes(item.action));
    const token = signPlan({ adminUid: admin.uid, instruction, summary: plan.summary, actions: plan.actions, expiresAt: Date.now() + 5 * 60 * 1000 });
    if (risky) {
      await getAdminApp().firestore().collection("irisAgentLogs").add({
        source: "iris-agent-admin-command", action: "admin_command_awaiting_confirmation",
        category: "admin_command", actor: "admin", adminUid: admin.uid,
        instruction, reason: plan.summary, outcome: "pending_confirmation",
        details: { actions: plan.actions.map((item) => item.action) }, createdAt: new Date().toISOString(),
      });
      return send(res, 200, { success: true, confirmationRequired: true, summary: plan.summary, actions: plan.actions.map((item) => ({ action: item.action, args: item.args })), confirmToken: token });
    }
    const results = [];
    for (const item of plan.actions) {
      try { results.push({ action: item.action, success: true, data: await executeAction(item.action, item.args || {}, req) }); }
      catch (error) { results.push({ action: item.action, success: false, error: error instanceof Error ? error.message : "Hatua imeshindwa." }); }
    }
    const succeeded = results.filter((item) => item.success).length;
    const outcome = succeeded === results.length ? "success" : succeeded ? "partial" : "error";
    await writeReport(admin, instruction, plan, results, outcome);
    return send(res, 200, { success: true, completed: succeeded, total: results.length, outcome, summary: plan.summary, results });
  } catch (error) {
    console.error("Iris natural-language Admin command failed:", error);
    return send(res, error.statusCode || 500, { success: false, error: error.message || "Iris haikuweza kutekeleza maelekezo." });
  }
}
