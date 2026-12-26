// src/lib/autoProtection.ts
// AUTO PROTECTION ENGINE - YA UKWELI, sio mapambo
// Kazi: Admin akikubali ombi la Ulinzi, mfumo huu unaanza kufanya kazi AUTO.
// Kila login kutoka kifaa kipya / eneo jipya / majaribio mengi yasiyofanikiwa
// -> Mfumo wenyewe unatengeneza Alert + Notification + unatuma Email kwa Email ya Dharura
// Admin hagusi, haandiki, hatumi - anaangalia tu kwenye CommandCenter.
// Sender ni "SimuSalama System" - kama WhatsApp, sio mtu.

import { collection, doc, getDocs, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { createQuotaControlledSecurityAlert } from "./securityAlertQuota";
import { db } from "../firebase";

export type AutoEventType = "new_device" | "new_location" | "failed_attempts";

export type AutoProtectionResult =
  | { protected: false; reason: "no_active_protection" | "no_emergency_email" | "alerts_off" | "free_limit" | "alert_creation_failed" }
  | { protected: true; email: "queued" | "duplicate_suppressed"; alertId: string };

export async function runAutoProtectionCheck(
  userId: string,
  profile: any,
  eventType: AutoEventType,
  detail: string
): Promise<AutoProtectionResult> {
  if (profile?.securityAlertsOn === false) return { protected: false, reason: "alerts_off" };

  // 1. UKWELI: Angalia Firestore kweli - huyu user ana Ulinzi ACTIVE?
  // Hii inaandikwa na Admin akikubali ombi kwenye protectionRequests.
  // Kama hana ACTIVE, rudi kimya - usimtumie Alert ya uongo.
  const q = query(
    collection(db, "protectedAccounts"),
    where("userId", "==", userId),
    where("status", "==", "active")
  );
  const snap = await getDocs(q);
  if (snap.empty) {
    return { protected: false, reason: "no_active_protection" };
  }

  const timestampMillis = (value: any): number => {
    if (value?.toMillis) return value.toMillis();
    if (value?.toDate) return value.toDate().getTime();
    const parsed = Date.parse(String(value || ""));
    return Number.isFinite(parsed) ? parsed : 0;
  };
  // Older approvals may have created duplicate records. Prefer the newest active
  // record that has an explicitly configured emergency destination.
  const protections = snap.docs
    .map((item): any => ({ id: item.id, ...item.data() }))
    .sort((a, b) => timestampMillis(b.updatedAt || b.createdAt) - timestampMillis(a.updatedAt || a.createdAt));
  const protection = protections.find((item) =>
    typeof (item.emailDharura || item.emergencyEmail) === "string"
    && String(item.emailDharura || item.emergencyEmail).trim()
  ) || protections[0];

  // Emergency contact must be explicitly registered in the protected account.
  // Never silently send security alerts to the ordinary account email.
  const emergencyEmail = String(protection.emailDharura || protection.emergencyEmail || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emergencyEmail)) {
    return { protected: false, reason: "no_emergency_email" };
  }

  const protectedEmails: string[] = [
    ...(Array.isArray(protection.emailsToProtect) ? protection.emailsToProtect : []),
    protection.emailKulindwa, protection.protectedEmail, protection.email,
    protection.emailAddress, protection.emailToProtect,
  ].map((value: unknown) => String(value || "").trim().toLowerCase())
    .filter((value: string, index: number, all: string[]) =>
      /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value) && all.indexOf(value) === index
    );

  // Each account receives security alerts in its own saved language preference.
  // The preference is stored on users/{uid}.lang by LanguageContext.
  const isEnglish = profile?.lang === "English";
  const accountName = String(profile?.name || profile?.displayName || profile?.email?.split("@")[0] || "Mteja");
  const accountEmail = String(profile?.email || "");
  const eventTitle = isEnglish
    ? eventType === "new_device"
      ? "A new browser or app signed in to your account"
      : eventType === "new_location"
        ? "Sign-in from a new location"
        : "A security event was detected"
    : eventType === "new_device"
      ? "Browser au app mpya imeingia kwenye akaunti yako"
      : eventType === "new_location"
        ? "Kuingia kutoka eneo jipya"
        : "Tukio la usalama limegunduliwa";

  // Avoid embedding the login page's hard-coded Swahili detail in English alerts.
  const eventDetail = isEnglish
    ? eventType === "new_device"
      ? "A browser or app fingerprint was detected that has not been seen on this account before. This indicates a new device or browser, but does not prove the physical device identity."
      : eventType === "new_location"
        ? "A sign-in was detected from a location different from the previous sign-in. Exact location details are not included in this alert."
        : "The system detected unusual security activity on your account."
    : detail;

  const dateLocale = isEnglish ? "en-GB" : "sw-TZ";
  const formattedTime = new Date().toLocaleString(dateLocale, { timeZone: "Africa/Dar_es_Salaam" });
  const title = eventTitle;
  const message = isEnglish
    ? `Hello ${accountName},

SimuSalama detected: ${eventDetail}.

Protected emails: ${protectedEmails.join(", ") || "-"}
Time: ${formattedTime}

If this wasn't you, change your password immediately.

- SimuSalama System (Automated message, not a person)`
    : `Habari ${accountName},

Mfumo wa SimuSalama umegundua: ${eventDetail}.

Emails zilizolindwa: ${protectedEmails.join(", ") || "-"}
Muda: ${formattedTime}

Kama sio wewe, badilisha Password yako haraka.

- SimuSalama System (Mfumo Otomatiki, sio mtu)`;

  // 2. Persist a deterministic alert key in a 10-minute bucket.
  // This prevents duplicate browser events/tabs from spamming the same user.
  const bucket = Math.floor(Date.now() / (10 * 60 * 1000));
  const alertId = `auto_${userId}_${eventType}_${bucket}`;
  const createdResult = await createQuotaControlledSecurityAlert(alertId, {
    userId, ownerId: userId, protectionId: protection.id,
    userName: accountName,
    userEmail: accountEmail,
    type: "auto_protection", eventType, eventKey: alertId,
    source: "system", detectionConfidence: "heuristic",
    signalOrigin: "browser_app", sender: "SimuSalama System",
    title, message, toEmail: emergencyEmail,
    emailDeliveryStatus: "pending", emailDeliveryAttempts: 0,
    location: detail, device: protectedEmails.join(", "), read: false,
  }, profile);
  if (createdResult.created === false) {
    if (createdResult.reason === "free_limit" || createdResult.reason === "alerts_off") {
      return { protected: false, reason: createdResult.reason };
    }
    if (createdResult.reason === "duplicate") {
      return { protected: true, email: "duplicate_suppressed", alertId };
    }
    return { protected: false, reason: "alert_creation_failed" };
  }

  // 3. Create the in-app notification only after the alert was persisted.
  await setDoc(doc(db, "notifications", alertId), {
    userId,
    ownerId: userId,
    type: "security",
    source: "system",
    eventType,
    eventKey: alertId,
    detectionConfidence: "heuristic",
    signalOrigin: "browser_app",
    sender: "SimuSalama System",
    title,
    message,
    relatedAlertId: alertId,
    createdAt: serverTimestamp(),
    read: false,
  });

  // Email delivery is queued for the authenticated Vercel background worker.
  // The browser never sends the emergency email; the backend records each attempt.
  return { protected: true, email: "queued", alertId };
}
