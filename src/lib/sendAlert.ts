// src/lib/sendAlert.ts - MFUMO MMOJA KAMILI: Ndani + Nje + Admin + Kikomo
import { addDoc, collection, doc, serverTimestamp } from "firebase/firestore";
import { createQuotaControlledSecurityAlert } from "./securityAlertQuota";
import { db } from "../firebase";

// Hii ndiyo kuu - itumie kila mahali badala ya notifySecurityEvent ya zamani
export async function sendRealAlert(data: {
  userId?: string;
  profile?: Record<string, any>;
  type?: string;
  title: string;
  message: string;
  toEmail: string;
  toPhone?: string;
  userName?: string;
  dangerType?: string;
  location?: string;
  device?: string;
}) {
  const userId = data.userId || "unknown";
  const profile = data.profile || {};
  const userName = data.userName || profile.name || "";
  const toEmail = data.toEmail || profile.emailDharura || profile.emergencyEmail || "";
  const toPhone = data.toPhone || profile.phone || profile.emergencyPhone || "";
  if (!userId || userId === "unknown") return { sent: false, reason: "missing_user_id", email: "skipped" };

  // 1. KAMA USER AMEZIMA ALERTS - STOP KABISA
  if (profile.securityAlertsOn === false) {
    return { sent: false, reason: "alerts_off", email: "skipped" };
  }

  // 2. MESSAGE YA KILA USER - PERSONALIZED, SIO ULE ULE
  const personalizedMessage = userName
    ? `Habari ${userName},\n\n${data.message}\n\nMahali: ${data.location || "Haijulikani"}\nKifaa: ${data.device || "Haijulikani"}\nMuda: ${new Date().toLocaleString("sw-TZ")}\n\nKama sio wewe, fungua App na zuia mara moja.`
    : data.message;

  const base = {
    userId,
    type: data.type || "danger",
    title: data.title,
    message: personalizedMessage,
    toEmail,
    toPhone,
    userName,
    dangerType: data.dangerType || "",
    location: data.location || "",
    device: data.device || "",
    createdAt: serverTimestamp(),
    read: false,
  };

  // Alert and daily quota are committed atomically.
  const alertRef = doc(collection(db, "alerts"));
  const alertResult = await createQuotaControlledSecurityAlert(alertRef.id, {
    ...base, type: data.type || "protection", source: "system",
    signalOrigin: "browser_app",
    emailDeliveryStatus: toEmail ? "pending" : "skipped",
    emailDeliveryAttempts: 0,
  }, profile);
  if (!alertResult.created) return { sent: false, reason: alertResult.reason, email: "skipped" };

  // 5. NDANI - Andika kwenye notifications ya user
  try {
    await addDoc(collection(db, "notifications"), { ...base, type: "security" });
  } catch (e) { console.log("Notifications ndani imeshindikana", e); }

  // 6. NDANI - Copy kwa Admin ili ajue
  try {
    await addDoc(collection(db, "notifications"), {
      ...base,
      type: "security",
      recipientRole: "admin",
      ownerId: userId,
      title: `Tahadhari ya usalama: ${userName || toEmail || "Mtumiaji"}`,
    });
  } catch (e) { console.log("Admin copy imeshindikana", e); }

  // 7. NJE - Email hupelekwa na Iris Agent backend queue ili kuwe na retry na audit trail.
  const emailStatus = toEmail ? "queued" : "skipped";

  // 8. NJE - Gmail Token (ConnectGmail) - iko tayari kwa hatua inayofuata
  // Kama user kaunganisha Gmail, token iko kwenye localStorage: gmail_token
  // Kwa sasa EmailJS ndiyo inayotuma, Gmail itatumika kutuma kutoka Gmail ya user mwenyewe baadaye
  const gmailConnected = typeof localStorage !== "undefined" && !!localStorage.getItem("gmail_token");

  // 9. NJE - SMS - bado haijaunganishwa, inarudi skipped ili ujue
  // Ili SMS ifanye kazi, tunahitaji Africa's Talking API Key kwenye Vercel Env

  return { sent: true, email: emailStatus, gmailConnected, sms: "skipped - bado haijaunganishwa" };
}

// Hii ndiyo ya Detector - detector ikishadetect hatari, inaita hii automatic
export async function sendDangerAlert(data: {
  userId: string;
  profile?: Record<string, any>;
  toEmail: string;
  userName: string;
  dangerType: string;
  location?: string;
  device?: string;
  toPhone?: string;
}) {
  let title = "";
  let message = "";

  if (data.dangerType === "new_login") {
    title = "Jaribio la kuingia kutoka kifaa kipya";
    message = `Tumegundua jaribio la kuingia kwenye akaunti yako kutoka kifaa kipya.`;
  } else if (data.dangerType === "password_change") {
    title = "Jaribio la kubadilisha password";
    message = `Kuna jaribio la kubadilisha password ya akaunti yako.`;
  } else if (data.dangerType === "phone_lost") {
    title = "Simu yako imeonekana mahali pengine";
    message = `Simu yako imeonekana kwenye eneo jipya.`;
  } else {
    title = "Tahadhari ya usalama";
    message = `Tumegundua shughuli isiyo ya kawaida kwenye akaunti yako.`;
  }

  return sendRealAlert({
    userId: data.userId,
    profile: data.profile,
    type: "danger",
    title,
    message,
    toEmail: data.toEmail,
    toPhone: data.toPhone,
    userName: data.userName,
    dangerType: data.dangerType,
    location: data.location,
    device: data.device,
  });
}
