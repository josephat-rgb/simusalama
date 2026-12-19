import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebase";

export type UserPlan = "free" | "paid" | "admin_granted";

export async function getVerifiedUserPlan(userId: string, profile?: Record<string, any>): Promise<UserPlan> {
  const userProfile = profile || {};
  if (userProfile.plan === "admin_granted") return "admin_granted";

  const payments = await getDocs(query(collection(db, "payments"), where("userId", "==", userId)));
  const paid = payments.docs.some((payment) =>
    ["paid", "approved"].includes(String(payment.data().status || "").toLowerCase()),
  );
  return paid ? "paid" : "free";
}

export const isPaidPlan = (plan: UserPlan) => plan === "paid" || plan === "admin_granted";
