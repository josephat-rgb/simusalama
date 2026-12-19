import emailjs from "@emailjs/browser";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";

export async function sendRealAlert(data: {
  userId?: string;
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
  // 1. Alert ndani ya App - inahifadhiwa kwa user husika
  try {
    await addDoc(collection(db, "alerts"), {
      userId: data.userId || "unknown",
      type: data.type || "protection",
      title: data.title,
      message: data.message,
      toEmail: data.toEmail,
      toPhone: data.toPhone || "",
      userName: data.userName || "",
      dangerType: data.dangerType || "",
      location: data.location || "",
      device: data.device || "",
      createdAt: serverTimestamp(),
      read: false,
    });
  } catch (e) {
    console.log("Alert ndani imeshindikana", e);
  }

  // 2. Email nje - ujumbe unabadilika kwa kila user / kila hatari
  // Template ni ganda tu, {{message}} ndiyo inabadilika
  const personalizedMessage = data.userName
    ? `Habari ${data.userName},\n\n${data.message}\n\nMahali: ${data.location || "Haijulikani"}\nKifaa: ${data.device || "Haijulikani"}\nMuda: ${new Date().toLocaleString("sw-TZ")}\n\nKama sio wewe, fungua App na zuia mara moja.`
    : data.message;

  try {
    await emailjs.send(
      "service_b9hqnt4",
      "template_jqn8uhe",
      {
        to_email: data.toEmail,
        title: data.title,
        message: personalizedMessage,
        name: data.userName || "Mtumiaji",
      },
      "BaCQoze6b1hqXdAM1"
    );
    return { email: "sent" };
  } catch (e) {
    console.log("EmailJS imeshindikana", e);
    return { email: "failed" };
  }
}

// Hii ndiyo ya Detector - mfumo ukishadetect hatari, inamtumia user husika automatic
export async function sendDangerAlert(data: {
  userId: string;
  toEmail: string;
  userName: string;
  dangerType: string;
  location?: string;
  device?: string;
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
    type: "danger",
    title,
    message,
    toEmail: data.toEmail,
    userName: data.userName,
    dangerType: data.dangerType,
    location: data.location,
    device: data.device,
  });
}
