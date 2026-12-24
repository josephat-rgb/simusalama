// src/lib/notify.ts - MFUMO MMOJA: Ndani + Nje + Admin Copy
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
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
  // 1. Kama user amezima alerts - stop kabisa, hata ndani hatutumi
  if (profile.securityAlertsOn === false) return { sent: false, reason: "alerts_off" };

  // Payment imezimwa kwa sasa: arifa za usalama hazizuiwi kwa quota ya Free.
  // 3. NDANI - Andika notification ya User
  const event = {
    type: "security",
    title,
    message,
    read: false,
    userId,
    createdAt: serverTimestamp(),
  };
  await addDoc(collection(db, "notifications"), event);

  // 4. NDANI - Copy kwa Admin
  await addDoc(collection(db, "notifications"), {
    ...event,
    recipientRole: "admin",
    ownerId: userId,
    title: `Tahadhari ya usalama: ${profile.name || profile.email || "Mtumiaji"}`,
  });

  // 5. NDANI + NJE - Hifadhi alert kama pending; Iris Agent backend ndiyo itatuma email.
  const toEmail = String(profile.email || profile.emergencyEmail || "").trim();
  try {
    await addDoc(collection(db, "alerts"), {
      userId,
      ownerId: userId,
      type: "security",
      source: "system",
      signalOrigin: "browser_app",
      title,
      message,
      toEmail,
      toPhone: profile.phone || profile.emergencyPhone || "",
      userName: profile.name || "",
      dangerType: extra.dangerType || "",
      location: extra.location || "",
      device: extra.device || "",
      emailDeliveryStatus: toEmail ? "pending" : "skipped",
      emailDeliveryAttempts: 0,
      createdAt: serverTimestamp(),
      read: false,
    });
  } catch (e) {
    console.log("Alerts history imeshindikana", e);
    throw e;
  }

  return { sent: true, email: toEmail ? "queued" : "skipped" };
}
