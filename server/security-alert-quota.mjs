export function tanzaniaDayKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

export async function countExistingSecurityAlertsForDay(db, userId, day) {
  const snapshot = await db.collection("alerts").where("userId", "==", userId).limit(500).get();
  return snapshot.docs.filter((document) => {
    const alert = document.data();
    if (alert.source !== "system" || alert.signalOrigin !== "browser_app") return false;
    const value = alert.createdAt;
    const date = value && typeof value.toDate === "function" ? value.toDate() : new Date(value || 0);
    return Number.isFinite(date.getTime()) && tanzaniaDayKey(date) === day;
  }).length;
}
