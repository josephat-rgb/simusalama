// src/lib/notify.ts - MFUMO MMOJA: Ndani + Nje + Admin Copy
import { addDoc, collection, getDocs, query, serverTimestamp, where } from "firebase/firestore";
import { db } from "../firebase";
import { getVerifiedUserPlan } from "./userPlan";
import emailjs from "@emailjs/browser";

const EMAILJS_SERVICE = "service_b9hqnt4";
const EMAILJS_TEMPLATE = "template_jqn8uhe";
const EMAILJS_PUBLIC_KEY = "BaCQoze6b1hqXdAM1";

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

  // 2. Kama ni FREE na leo tayari ametumiwa 3 - stop
  const plan = await getVerifiedUserPlan(userId, profile);
  const notifications = await getDocs(query(collection(db, "notifications"), where("userId", "==", userId)));
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todaySecurityCount = notifications.docs.filter((n) => {
    const data = n.data();
    const createdAt = data.createdAt?.toDate ? data.createdAt.toDate() : new Date(data.createdAt || 0);
    return data.type === "security"
      && data.recipientRole !== "admin"
      && !Number.isNaN(createdAt.getTime())
      && createdAt >= todayStart;
  }).length;

  if (plan === "free" && todaySecurityCount >= 3) return { sent: false, reason: "free_limit" };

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

  // 5. NDANI - Andika pia kwenye alerts ili iwe na historia moja
  try {
    await addDoc(collection(db, "alerts"), {
      userId,
      type: "security",
      title,
      message,
      toEmail: profile.email || "",
      toPhone: profile.phone || profile.emergencyPhone || "",
      userName: profile.name || "",
      dangerType: extra.dangerType || "",
      location: extra.location || "",
      device: extra.device || "",
      createdAt: serverTimestamp(),
      read: false,
    });
  } catch (e) {
    console.log("Alerts history imeshindikana", e);
  }

  // 6. NJE - Tuma Email HALISI kupitia EmailJS - personalized kwa kila user
  let emailStatus = "skipped";
  const toEmail = profile.email || profile.emergencyEmail || "";
  if (toEmail) {
    const personalizedMessage = profile.name
      ? `Habari ${profile.name},\n\n${message}\n\nMahali: ${extra.location || "Haijulikani"}\nKifaa: ${extra.device || "Haijulikani"}\nMuda: ${new Date().toLocaleString("sw-TZ")}\n\nKama sio wewe, fungua App na zuia mara moja.`
      : message;
    try {
      await emailjs.send(
        EMAILJS_SERVICE,
        EMAILJS_TEMPLATE,
        {
          to_email: toEmail,
          title,
          message: personalizedMessage,
          name: profile.name || "Mtumiaji",
        },
        EMAILJS_PUBLIC_KEY
      );
      emailStatus = "sent";
    } catch (e) {
      console.log("EmailJS imeshindikana", e);
      emailStatus = "failed";
    }
  }

  // 7. NJE - Kama user kaunganisha Gmail (ConnectGmail), tuna token tayari - itatumika baadaye
  // Kwa sasa EmailJS ndiyo inayotuma, Gmail token inabaki kwenye localStorage kwa hatua inayofuata

  return { sent: true, email: emailStatus, plan };
}
