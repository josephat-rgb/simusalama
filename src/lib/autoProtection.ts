// src/lib/autoProtection.ts
// AUTO PROTECTION ENGINE - YA UKWELI, sio mapambo
// Kazi: Admin akikubali ombi la Ulinzi, mfumo huu unaanza kufanya kazi AUTO.
// Kila login kutoka kifaa kipya / eneo jipya / majaribio mengi yasiyofanikiwa
// -> Mfumo wenyewe unatengeneza Alert + Notification + unatuma Email kwa Email ya Dharura
// Admin hagusi, haandiki, hatumi - anaangalia tu kwenye CommandCenter.
// Sender ni "SimuSalama System" - kama WhatsApp, sio mtu.

import { collection, doc, getDocs, query, runTransaction, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../firebase";
import emailjs from "@emailjs/browser";

const SERVICE_ID = "service_b9hqnt4";
const TEMPLATE_ID = "template_jqn8uhe";
const PUBLIC_KEY = "BaCQoze6b1hqXdAM1";

emailjs.init(PUBLIC_KEY);

export type AutoEventType = "new_device" | "new_location" | "failed_attempts";

export type AutoProtectionResult =
  | { protected: false; reason: "no_active_protection" | "no_emergency_email" }
  | { protected: true; email: "sent" | "failed_but_saved_inside" | "duplicate_suppressed"; alertId: string };

export async function runAutoProtectionCheck(
  userId: string,
  profile: any,
  eventType: AutoEventType,
  detail: string
): Promise<AutoProtectionResult> {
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

  const protection = snap.docs[0].data();
  // Emergency contact must be explicitly registered in the protected account.
  // Never silently send security alerts to the ordinary account email.
  const emergencyEmail: string | undefined =
    protection.emailDharura || protection.emergencyEmail;

  if (!emergencyEmail) {
    return { protected: false, reason: "no_emergency_email" };
  }

  const protectedEmails: string[] = Array.isArray(protection.emailsToProtect) && protection.emailsToProtect.length > 0
    ? protection.emailsToProtect
    : [protection.emailKulindwa].filter(Boolean);

  const title =
    eventType === "new_device"
      ? "Browser au app mpya imeingia kwenye akaunti yako"
      : eventType === "new_location"
        ? "Kuingia kutoka eneo jipya"
        : "Tukio la usalama limegunduliwa";

  const message =
    `Habari ${profile?.name || "Mteja"},\n\n` +
    `Mfumo wa SimuSalama umegundua: ${detail}.\n\n` +
    `Emails zilizolindwa: ${protectedEmails.join(", ") || "-"}\n` +
    `Muda: ${new Date().toLocaleString("sw-TZ")}\n\n` +
    `Kama sio wewe, badilisha Password yako haraka.\n\n` +
    `- SimuSalama System (Mfumo Otomatiki, sio mtu)`;

  // 2. Persist a deterministic alert key in a 10-minute bucket.
  // This prevents duplicate browser events/tabs from spamming the same user.
  const bucket = Math.floor(Date.now() / (10 * 60 * 1000));
  const alertId = `auto_${userId}_${eventType}_${bucket}`;
  const alertRef = doc(db, "alerts", alertId);
  const created = await runTransaction(db, async (transaction) => {
    const existing = await transaction.get(alertRef);
    if (existing.exists()) return false;
    transaction.set(alertRef, {
      userId,
      ownerId: userId,
      userName: profile?.name || profile?.displayName || "",
      userEmail: profile?.email || "",
      type: "auto_protection",
      eventType,
      eventKey: alertId,
      source: "client_signal",
      detectionConfidence: "heuristic",
      signalOrigin: "browser_app",
      sender: "SimuSalama System",
      title,
      message,
      toEmail: emergencyEmail,
      location: detail,
      device: protectedEmails.join(", "),
      createdAt: serverTimestamp(),
      read: false,
    });
    return true;
  });

  if (!created) {
    return { protected: true, email: "duplicate_suppressed", alertId };
  }

  // 3. Create the in-app notification only after the alert was persisted.
  await setDoc(doc(db, "notifications", alertId), {
    userId,
    ownerId: userId,
    type: "security",
    source: "client_signal",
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

  // 4. UKWELI: Tuma Email kweli kwa Email ya Dharura aliyoiweka user - nje ya App.
  try {
    await emailjs.send(SERVICE_ID, TEMPLATE_ID, {
      to_email: emergencyEmail,
      title,
      message,
      name: profile?.name || "Mteja",
    });
    return { protected: true, email: "sent", alertId: alertDoc.id };
  } catch (e) {
    // Hata Email ikifeli, Alert iko ndani tayari - si uongo.
    console.error("AutoProtection: Email imeshindwa, Alert iko ndani tayari", e);
    return { protected: true, email: "failed_but_saved_inside", alertId: alertDoc.id };
  }
}
