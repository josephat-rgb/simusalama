import { addDoc, collection, getDocs, query, serverTimestamp, where } from "firebase/firestore";
import { db } from "../firebase";
import { getVerifiedUserPlan } from "./userPlan";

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
) {
  if (profile.securityAlertsOn === false) return;

  const plan = await getVerifiedUserPlan(userId, profile);
  const notifications = await getDocs(query(collection(db, "notifications"), where("userId", "==", userId)));
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todaySecurityCount = notifications.docs.filter((notification) => {
    const data = notification.data();
    const createdAt = data.createdAt?.toDate ? data.createdAt.toDate() : new Date(data.createdAt || 0);
    return data.type === "security"
      && data.recipientRole !== "admin"
      && !Number.isNaN(createdAt.getTime())
      && createdAt >= todayStart;
  }).length;

  if (plan === "free" && todaySecurityCount >= 3) return;

  const event = {
    type: "security",
    title,
    message,
    read: false,
    userId,
    createdAt: serverTimestamp(),
  };
  await addDoc(collection(db, "notifications"), event);
  await addDoc(collection(db, "notifications"), {
    ...event,
    recipientRole: "admin",
    ownerId: userId,
    title: `Tahadhari ya usalama: ${profile.name || profile.email || "Mtumiaji"}`,
  });
}
