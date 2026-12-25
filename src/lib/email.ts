// src/lib/email.ts - REKEBISHO: Sasa ni sehemu ya mfumo MMOJA, sio tofauti
// HAKUNA password hapa - ni Public Key tu, ni salama
import emailjs from '@emailjs/browser';
import { addDoc, collection, doc, getDoc, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";

const SERVICE_ID = "service_b9hqnt4";
// REKEBISHO: Tumia Template moja tu - ile ile ya sendRealAlert
const TEMPLATE_ID = "template_jqn8uhe";
const PUBLIC_KEY = "BaCQoze6b1hqXdAM1";

emailjs.init(PUBLIC_KEY);

export type FoundEmailData = {
  to_name: string;
  to_email: string;
  phone_model: string;
  imei: string;
  finder_name: string;
  finder_contact: string;
  location?: string;
  userId?: string;
};

// Kazi ya ndani: Andika kwenye Firestore ili Admin aone
async function writeFoundAlert(data: FoundEmailData, title: string, message: string) {
  try {
    const base = {
      userId: data.userId || "unknown",
      type: "found_lost",
      title,
      message,
      toEmail: data.to_email,
      userName: data.to_name,
      location: data.location || "Haijulikani",
      device: `${data.phone_model} - IMEI ${data.imei}`,
      createdAt: serverTimestamp(),
      read: false,
    };
    await addDoc(collection(db, "alerts"), base);
    await addDoc(collection(db, "notifications"), { ...base, type: "security" });
    // Copy kwa Admin
    await addDoc(collection(db, "notifications"), {
      ...base,
      type: "security",
      recipientRole: "admin",
      ownerId: data.userId || "unknown",
      title: `Simu imepatikana / imepotea: ${data.to_name}`,
    });
  } catch (e) {
    console.log("Firestore alert imeshindikana", e);
  }
}

/**
 * Tuma email mtu anaporipoti simu imepatikana
 * Itumie kwenye ReportFound.tsx baada ya ku-save Firestore
 */
export async function sendFoundEmail(data: FoundEmailData) {
  const ownerSnapshot = data.userId ? await getDoc(doc(db, "users", data.userId)).catch(() => null) : null;
  const english = ownerSnapshot?.data()?.lang === "English";
  const locale = english ? "en-GB" : "sw-TZ";
  const title = english ? "Your phone has been found!" : "Simu yako imepatikana!";
  const message = english
    ? `Hello ${data.to_name},\n\nYour ${data.phone_model} phone with IMEI ${data.imei} has been found by ${data.finder_name}. Contact: ${data.finder_contact}. Location: ${data.location || "Unknown"}.\nTime: ${new Date().toLocaleString(locale, { timeZone: "Africa/Dar_es_Salaam" })}\n\n- SimuSalama`
    : `Habari ${data.to_name},\n\nSimu yako ${data.phone_model} yenye IMEI ${data.imei} imepatikana na ${data.finder_name}. Mawasiliano: ${data.finder_contact}. Location: ${data.location || "Haijulikani"}.\nMuda: ${new Date().toLocaleString(locale, { timeZone: "Africa/Dar_es_Salaam" })}\n\n- SimuSalama`;
  await writeFoundAlert(data, title, message);
  try {
    const result = await emailjs.send(SERVICE_ID, TEMPLATE_ID, { to_email: data.to_email, title, message, name: data.to_name });
    console.log("Email imetumwa:", result.text);
    return { success: true, email: "sent" };
  } catch (error: any) {
    console.error("Email imeshindwa:", error?.text || error);
    return { success: false, email: "failed", error };
  }
}

/**
 * Tuma email mtu anaporipoti simu imepotea - kwa Protected Contacts
 * Itumie kwenye ReportLostPhone.tsx
 */
export async function sendLostAlertEmail(data: FoundEmailData) {
  const ownerSnapshot = data.userId ? await getDoc(doc(db, "users", data.userId)).catch(() => null) : null;
  const english = ownerSnapshot?.data()?.lang === "English";
  const locale = english ? "en-GB" : "sw-TZ";
  const title = english ? "NOTICE: Phone reported lost" : "TAARIFA: Simu imepotea";
  const message = english
    ? `NOTICE: ${data.to_name} phone ${data.phone_model}, IMEI ${data.imei}, has been reported lost. If you have seen it, contact: ${data.finder_contact}. Location: ${data.location || "Unknown"}.\nTime: ${new Date().toLocaleString(locale, { timeZone: "Africa/Dar_es_Salaam" })}\n\n- SimuSalama`
    : `TAARIFA: Simu ya ${data.to_name} - ${data.phone_model} IMEI ${data.imei} imeripotiwa kupotea. Kama umeiona wasiliana na: ${data.finder_contact}. Location: ${data.location || "Haijulikani"}.\nMuda: ${new Date().toLocaleString(locale, { timeZone: "Africa/Dar_es_Salaam" })}\n\n- SimuSalama`;
  await writeFoundAlert(data, title, message);
  try {
    const result = await emailjs.send(SERVICE_ID, TEMPLATE_ID, { to_email: data.to_email, title, message, name: data.to_name });
    return { success: true, email: "sent", result };
  } catch (error: any) {
    console.error("Lost alert imeshindwa:", error?.text || error);
    return { success: false, email: "failed", error };
  }
}
