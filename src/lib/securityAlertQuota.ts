import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../firebase";
import { getVerifiedUserPlan } from "./userPlan";

function tanzaniaDayKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export type SecurityAlertCreateResult =
  | { created: true; alertId: string }
  | { created: false; reason: "alerts_off" | "free_limit" | "duplicate" };

export async function createQuotaControlledSecurityAlert(
  alertId: string, data: Record<string, any>, profile: Record<string, any> = {},
): Promise<SecurityAlertCreateResult> {
  if (profile.securityAlertsOn === false) return { created: false, reason: "alerts_off" };
  const userId = String(data.userId || data.ownerId || "").trim();
  if (!userId) throw new Error("Security alert requires a valid userId.");
  const plan = await getVerifiedUserPlan(userId, profile);
  const day = tanzaniaDayKey();
  const alertRef = doc(db, "alerts", alertId);
  const quotaRef = doc(db, "securityAlertQuotas", `${userId}_${day}`);

  return runTransaction(db, async (transaction) => {
    const [existing, quota] = await Promise.all([transaction.get(alertRef), transaction.get(quotaRef)]);
    if (existing.exists()) return { created: false, reason: "duplicate" } as const;
    const count = Number(quota.data()?.count || 0);
    if (plan === "free" && count >= 3) return { created: false, reason: "free_limit" } as const;
    transaction.set(alertRef, {
      ...data, userId, ownerId: userId,
      emailDeliveryAttempts: Number(data.emailDeliveryAttempts || 0),
      createdAt: serverTimestamp(),
    });
    transaction.set(quotaRef, { userId, day, count: count + 1, updatedAt: serverTimestamp() });
    return { created: true, alertId } as const;
  });
}
