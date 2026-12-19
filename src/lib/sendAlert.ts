import emailjs from "@emailjs/browser";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";

// Hizi ndizo ulizoishaweka - tunazitumia hapa
const EMAILJS_SERVICE = "service_b9hqnt4";
const EMAILJS_TEMPLATE = "ejs-test-mail-service";
const EMAILJS_PUBLIC_KEY = "BaCQoze6b1hqXdAM1";

export async function sendRealAlert(opts: {
  userId: string;
  type: string;
  title: string;
  message: string;
  toEmail?: string;
  toPhone?: string;
}) {
  // 1. NDANI - Andika kwenye Firestore ili ionekane kwenye app
  const docRef = await addDoc(collection(db, "notifications"), {
    userId: opts.userId,
    type: opts.type,
    title: opts.title,
    message: opts.message,
    toEmail: opts.toEmail || "",
    toPhone: opts.toPhone || "",
    emailSent: false,
    smsSent: false,
    read: false,
    createdAt: serverTimestamp(),
  });

  // 2. NJE - Tuma Email halisi kupitia EmailJS (hizo credentials zako)
  let emailResult = "skipped";
  if (opts.toEmail) {
    try {
      await emailjs.send(
        EMAILJS_SERVICE,
        EMAILJS_TEMPLATE,
        {
          to_email: opts.toEmail,
          subject: opts.title,
          message: opts.message,
          from_name: "SimuSalama - Active Securing",
        },
        EMAILJS_PUBLIC_KEY
      );
      emailResult = "sent";
    } catch (e) {
      console.error("EmailJS failed", e);
      emailResult = "failed";
    }
  }

  // 3. NJE - SMS bado inahitaji Africa's Talking, lakini Email sasa itafanya kazi
  return { id: docRef.id, email: emailResult };
}
