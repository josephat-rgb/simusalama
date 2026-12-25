// src/lib/notify.ts - MFUMO MMOJA: Ndani + Nje + Admin Copy
import { addDoc, collection, doc, getDocs, query, serverTimestamp, where } from "firebase/firestore";
import { createQuotaControlledSecurityAlert } from "./securityAlertQuota";
import { db } from "../firebase";

export async function notifyAdmin(title: string, message: string, data: Record<string, unknown> = {}) {
  return addDoc(collection(db, "notifications"), {
    recipientRole: "admin",
    type: "admin",
    title,
    message,
    read: false,
    ...data,
    createdAt: serverTimestamp(),
  });
}

export async function notifySecurityEvent(
  userId: string,
  profile: Record<string, any>,
  title: string,
  message: string,
  extra: { location?: string; device?: string; dangerType?: string } = {}
) {
  if (profile.securityAlertsOn === false) return { sent: false, reason: "alerts_off" };
  const protectionSnapshot = await getDocs(query(
    collection(db, "protectedAccounts"),
    where("userId", "==", userId),
    where("status", "==", "active"),
  ));
  const emergencyDestinations = protectionSnapshot.docs
    .map((item): any => ({ id: item.id, ...item.data() }))
    .map((item) => ({ id: item.id, email: String(item.emailDharura || item.emergencyEmail || "").trim().toLowerCase() }))
    .filter((item) => /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(item.email));
  const toEmail = emergencyDestinations[0]?.email || "";
  const protectionId = emergencyDestinations[0]?.id || "";
  if (!toEmail) return { sent: false, reason: "no_emergency_email" };
  const alertRef = doc(collection(db, "alerts"));
  const created = await createQuotaControlledSecurityAlert(alertRef.id, {
    userId, ownerId: userId, protectionId, type: "security", source: "system",
    signalOrigin: "browser_app", title, message, toEmail,
    toPhone: profile.phone || profile.emergencyPhone || "",
    userName: profile.name || "", dangerType: extra.dangerType || "",
    location: extra.location || "", device: extra.device || "",
    emailDeliveryStatus: toEmail ? "pending" : "skipped",
    emailDeliveryAttempts: 0, read: false,
  }, profile);
  if (created.created === false) return { sent: false, reason: created.reason };
  const event = { type: "security", title, message, read: false, userId,
    relatedAlertId: alertRef.id, createdAt: serverTimestamp() };
  await addDoc(collection(db, "notifications"), event);
  await addDoc(collection(db, "notifications"), {
    ...event, recipientRole: "admin", ownerId: userId,
    title: `Tahadhari ya usalama: ${profile.name || profile.email || "Mtumiaji"}`,
  });

  return { sent: true, email: toEmail ? "queued" : "skipped" };
}
