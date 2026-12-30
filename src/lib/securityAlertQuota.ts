import { auth, getAppCheckToken } from "../firebase";
import { apiUrl } from "../api";

export type SecurityAlertCreateResult =
  | { created: true; alertId: string }
  | { created: false; reason: "alerts_off" | "free_limit" | "duplicate" | "unauthorized" | "service_unavailable" };

export async function createQuotaControlledSecurityAlert(
  alertId: string, data: Record<string, any>, profile: Record<string, any> = {},
): Promise<SecurityAlertCreateResult> {
  if (profile.securityAlertsOn === false) return { created: false, reason: "alerts_off" };
  const user = auth.currentUser;
  if (!user) return { created: false, reason: "unauthorized" };

  const [idToken, appCheckToken] = await Promise.all([
    user.getIdToken(),
    getAppCheckToken().catch(() => null),
  ]);
  const response = await fetch(apiUrl("/api/security-alert-create"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
      ...(appCheckToken ? { "X-Firebase-AppCheck": appCheckToken } : {}),
    },
    body: JSON.stringify({ alertId, data }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok && result.reason !== "free_limit" && result.reason !== "alerts_off") {
    return { created: false, reason: "service_unavailable" };
  }
  if (result.created === true) return { created: true, alertId: String(result.alertId || alertId) };
  const reason = ["alerts_off", "free_limit", "duplicate", "unauthorized"].includes(result.reason)
    ? result.reason
    : "service_unavailable";
  return { created: false, reason };
}
