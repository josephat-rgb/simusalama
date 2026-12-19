// src/lib/email.ts
// SimuSalama - Kutuma Email Automatically kupitia EmailJS
// HAKUNA password hapa - ni Public Key tu, ni salama

import emailjs from '@emailjs/browser';

const SERVICE_ID = "service_b9hqnt4";
const TEMPLATE_ID = "ejs-test-mail-service";
const PUBLIC_KEY = "BaCQoze6b1hqXdAM1";

// Anzisha EmailJS mara moja
emailjs.init(PUBLIC_KEY);

export type FoundEmailData = {
  to_name: string;
  to_email: string;
  phone_model: string;
  imei: string;
  finder_name: string;
  finder_contact: string;
  location?: string;
};

/**
 * Tuma email automatically mtu anaporipoti simu imepatikana
 * Itumie kwenye ReportFound.tsx baada ya ku-save Firestore
 */
export async function sendFoundEmail(data: FoundEmailData) {
  try {
    const result = await emailjs.send(SERVICE_ID, TEMPLATE_ID, {
      to_name: data.to_name,
      to_email: data.to_email,
      phone_model: data.phone_model,
      imei: data.imei,
      finder_name: data.finder_name,
      finder_contact: data.finder_contact,
      location: data.location || "Haijulikani",
      message: `Habari ${data.to_name}, Simu yako ${data.phone_model} yenye IMEI ${data.imei} imepatikana na ${data.finder_name}. Mawasiliano: ${data.finder_contact}. Location: ${data.location || "Haijulikani"}. - SimuSalama`,
      reply_to: data.to_email,
    });
    console.log("Email imetumwa:", result.text);
    return { success: true };
  } catch (error: any) {
    console.error("Email imeshindwa:", error?.text || error);
    return { success: false, error };
  }
}

/**
 * Tuma email mtu anaporipoti simu imepotea - kwa Protected Contacts
 * Itumie kwenye ReportLostPhone.tsx
 */
export async function sendLostAlertEmail(data: FoundEmailData) {
  try {
    const result = await emailjs.send(SERVICE_ID, TEMPLATE_ID, {
      to_name: data.to_name,
      to_email: data.to_email,
      phone_model: data.phone_model,
      imei: data.imei,
      finder_name: data.finder_name,
      finder_contact: data.finder_contact,
      location: data.location || "Haijulikani",
      message: `TAARIFA: Simu ya ${data.to_name} - ${data.phone_model} IMEI ${data.imei} imeripotiwa kupotea. Kama umeiona wasiliana na: ${data.finder_contact}. - SimuSalama`,
      reply_to: data.to_email,
    });
    return { success: true, result };
  } catch (error: any) {
    console.error("Lost alert imeshindwa:", error?.text || error);
    return { success: false, error };
  }
}
