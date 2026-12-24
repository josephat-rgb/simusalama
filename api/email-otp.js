import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { getAdminApp } from "../server/iris-backend.mjs";

const SERVICE_ID = process.env.EMAILJS_SERVICE_ID || "service_b9hqnt4";
const TEMPLATE_ID = process.env.EMAILJS_VERIFICATION_TEMPLATE_ID || "template_jqn8uhe";
const PUBLIC_KEY = process.env.EMAILJS_PUBLIC_KEY || "BaCQoze6b1hqXdAM1";
const PRIVATE_KEY = process.env.EMAILJS_PRIVATE_KEY;
const CODE_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_SENDS_PER_DAY = 8;
const MAX_ATTEMPTS = 5;

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function codeDigest(uid, code) {
  const secret = process.env.EMAIL_OTP_SECRET || process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!secret) throw new Error("OTP signing secret is not configured.");
  return createHmac("sha256", secret).update(uid + ":" + code).digest("hex");
}

async function authenticate(req, adminApp) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) {
    const error = new Error("Tafadhali ingia tena."); error.statusCode = 401; throw error;
  }
  let decoded;
  try {
    decoded = await adminApp.auth().verifyIdToken(token);
  } catch (error) {
    // Log only safe diagnostic metadata; never log the bearer token.
    console.error("Email OTP ID token verification failed:", {
      code: error?.code || "unknown",
      adminProjectId: adminApp.options?.projectId || "unknown",
    });
    if (error?.code === "auth/id-token-expired") {
      error.statusCode = 401;
      error.publicMessage = "Kikao kimeisha. Ingia tena kisha ujaribu kuthibitisha email.";
    } else {
      error.statusCode = 401;
      error.publicMessage = "Token ya kuingia haijakubalika. Toka kwenye akaunti kisha ingia tena.";
    }
    throw error;
  }
  const user = await adminApp.auth().getUser(decoded.uid);
  if (!user.email) {
    const error = new Error("Akaunti hii haina email."); error.statusCode = 400; throw error;
  }
  return user;
}

async function sendCode(req, res, adminApp, user) {
  if (user.emailVerified) return send(res, 200, { success: true, alreadyVerified: true });
  if (!PRIVATE_KEY) {
    console.error("EMAILJS_PRIVATE_KEY is not configured for the Preview environment.");
    return send(res, 503, { success: false, error: "Huduma ya kutuma code haijakamilisha mipangilio. Tafadhali jaribu tena baadaye." });
  }
  const db = adminApp.firestore();
  const ref = db.collection("emailVerificationCodes").doc(user.uid);
  const now = Date.now();
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const digest = codeDigest(user.uid, code);

  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists ? snap.data() : {};
      const windowStart = Number(data?.windowStart || now);
      const sends = now - windowStart >= 24 * 60 * 60 * 1000 ? 0 : Number(data?.sends || 0);
      if (Number(data?.lastSentAt || 0) + RESEND_COOLDOWN_MS > now) {
        const error = new Error("Subiri dakika moja kabla ya kuomba code nyingine."); error.statusCode = 429; throw error;
      }
      if (sends >= MAX_SENDS_PER_DAY) {
        const error = new Error("Umefikia kikomo cha kutuma code kwa sasa. Jaribu tena baada ya saa 24."); error.statusCode = 429; throw error;
      }
      tx.set(ref, {
        codeHash: digest,
        expiresAt: now + CODE_TTL_MS,
        attempts: 0,
        lastSentAt: now,
        sends: sends + 1,
        windowStart: sends === 0 ? now : windowStart,
        email: user.email.toLowerCase(),
      });
    });

    const message = "Code yako ya uthibitisho wa SimuSalama ni: " + code +
      "\n\nCode hii inaisha baada ya dakika 10 na inaweza kutumika mara moja tu. Usimpe mtu mwingine.\n\n- SimuSalama";
    const response = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service_id: SERVICE_ID,
        template_id: TEMPLATE_ID,
        user_id: PUBLIC_KEY,
        accessToken: PRIVATE_KEY,
        template_params: {
          to_email: user.email,
          title: "Code ya uthibitisho wa SimuSalama",
          message,
          name: user.displayName || "Mtumiaji wa SimuSalama",
        },
      }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      await ref.set({ codeHash: null, expiresAt: 0 }, { merge: true }).catch(() => {});
      console.error("EmailJS verification send failed:", response.status, detail.slice(0, 300));
      return send(res, 502, { success: false, error: "Tumeshindwa kutuma code kwenye email. Jaribu tena baada ya muda." });
    }
    return send(res, 200, { success: true, message: "Ombi la kutuma code limekubaliwa. Angalia Inbox na Spam/Junk." });
  } catch (error) {
    if (error.statusCode) return send(res, error.statusCode, { success: false, error: error.message });
    console.error("OTP send failed:", error);
    return send(res, 503, { success: false, error: "Huduma ya kutuma code haipatikani kwa sasa." });
  }
}

async function verifyCode(res, adminApp, user, inputCode) {
  if (user.emailVerified) return send(res, 200, { success: true, verified: true });
  if (typeof inputCode !== "string" || !/^\d{6}$/.test(inputCode)) {
    return send(res, 400, { success: false, error: "Weka code ya tarakimu 6." });
  }

  const db = adminApp.firestore();
  const ref = db.collection("emailVerificationCodes").doc(user.uid);
  const snap = await ref.get();
  if (!snap.exists) return send(res, 400, { success: false, error: "Code haipo au tayari imetumika. Omba code mpya." });
  const data = snap.data();
  if (Number(data.expiresAt) < Date.now()) {
    await ref.set({ codeHash: null, expiresAt: 0 }, { merge: true });
    return send(res, 400, { success: false, error: "Code imeisha muda. Omba code mpya." });
  }
  if (Number(data.attempts || 0) >= MAX_ATTEMPTS) {
    await ref.set({ codeHash: null, expiresAt: 0 }, { merge: true });
    return send(res, 429, { success: false, error: "Majaribio yamezidi. Omba code mpya." });
  }

  const expected = Buffer.from(String(data.codeHash || ""), "hex");
  const actual = Buffer.from(codeDigest(user.uid, inputCode), "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    await ref.update({ attempts: Number(data.attempts || 0) + 1 });
    return send(res, 400, { success: false, error: "Code si sahihi. Hakikisha umeandika tarakimu zote." });
  }

  // Firebase Authentication is the source of truth for email verification.
  // Do not turn a successful Auth update into a failed verification merely because
  // the optional Firestore mirror or OTP cleanup encounters a transient error.
  try {
    await adminApp.auth().updateUser(user.uid, { emailVerified: true });
  } catch (error) {
    console.error("Email OTP Auth update failed:", {
      code: error?.code || "unknown",
      message: String(error?.message || "").slice(0, 240),
      projectId: adminApp.options?.projectId || "unknown",
    });
    error.statusCode = 503;
    error.publicMessage = error?.code === "auth/user-not-found"
      ? "Akaunti haikupatikana kwenye Firebase Authentication. Wasiliana na msaada."
      : "Firebase imeshindwa kuthibitisha akaunti kwa sasa. Jaribu tena.";
    throw error;
  }

  try {
    await db.collection("users").doc(user.uid).set({
      emailVerified: true,
      emailVerifiedAt: new Date().toISOString()
    }, { merge: true });
  } catch (error) {
    console.error("Email OTP Firestore profile sync failed:", {
      code: error?.code || "unknown",
      message: String(error?.message || "").slice(0, 240),
      projectId: adminApp.options?.projectId || "unknown",
    });
    // Auth is already verified; keep the user from being incorrectly told it failed.
  }

  await ref.delete().catch((error) => {
    console.error("Email OTP cleanup failed:", {
      code: error?.code || "unknown",
      message: String(error?.message || "").slice(0, 200),
    });
  });
  return send(res, 200, {
    success: true,
    verified: true,
    profileSyncPending: false,
    message: "Email imethibitishwa kikamilifu."
  });
}

export default async function emailOtp(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { success: false, error: "Method not allowed." });
  }
  try {
    const adminApp = getAdminApp();
    const user = await authenticate(req, adminApp);
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    if (body.action === "send") return await sendCode(req, res, adminApp, user);
    if (body.action === "verify") return await verifyCode(res, adminApp, user, body.code);
    return send(res, 400, { success: false, error: "Action haijatambulika." });
  } catch (error) {
    const status = Number(error.statusCode) || 500;
    console.error("Email OTP request failed:", {
      code: error?.code || "unknown",
      status,
      message: String(error?.message || "Unknown error").slice(0, 240),
      adminProjectId: (() => { try { return getAdminApp().options?.projectId || "unknown"; } catch { return "unavailable"; } })(),
    });
    const publicMessage = error.publicMessage ||
      (status === 401 ? "Kikao hakijathibitishwa. Toka kisha ingia tena." :
      status === 500 ? "Hitilafu ya seva wakati wa kuthibitisha email. Jaribu tena." :
      (error.message || "Verification failed."));
    return send(res, status, { success: false, error: publicMessage });
  }
}
