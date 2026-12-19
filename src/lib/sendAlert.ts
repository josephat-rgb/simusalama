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
}) {
  try {
    await addDoc(collection(db, "alerts"), {
      userId: data.userId || "unknown",
      type: data.type || "protection",
      title: data.title,
      message: data.message,
      toEmail: data.toEmail,
      toPhone: data.toPhone || "",
      createdAt: serverTimestamp(),
      read: false,
    });
  } catch (e) {
    console.log("Alert ndani imeshindikana", e);
  }

  try {
    await emailjs.send(
      "service_b9hqnt4",
      "template_e8j0c6g",
      {
        to_email: data.toEmail,
        title: data.title,
        message: data.message,
      },
      "BaCQoze6b1hqXdAM1"
    );
    return { email: "sent" };
  } catch (e) {
    console.log("EmailJS imeshindikana", e);
    return { email: "failed" };
  }
}
