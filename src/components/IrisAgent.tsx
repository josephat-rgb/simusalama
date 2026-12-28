import { useCallback, useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { auth } from "../firebase";

type AgentLog = {
  action?: string;
  reason?: string;
  outcome?: string;
  createdAt?: string;
  scanned?: number;
  approved?: number;
  held?: number;
  alertsSent?: number;
  alertsFailed?: number;
  alertsScanned?: number;
  alertsQueued?: number;
  alertsSkipped?: number;
  trackingScanned?: number;
  trackingApproved?: number;
  trackingHeld?: number;
  paymentReviews?: number;
  runId?: string;
  requestId?: string;
  category?: string;
  actor?: string;
  subjectType?: string;
  subjectId?: string;
  userId?: string;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  details?: Record<string, unknown>;
  reportData?: Record<string, any>;
};
type AgentReport = {
  success?: boolean;
  status?: string;
  automatic?: boolean;
  schedule?: string;
  latestRun?: AgentLog | null;
  totals?: { reports?: number; successful?: number; heldByPolicy?: number; trackingApprovals?: number; trackingHeld?: number; paymentReviews?: number; alertFailures?: number };
  logs?: AgentLog[];
  error?: string;
};

const formatDate = (value?: string) => {
  if (!value) return "Bado hakuna execution report.";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("sw-TZ");
};

export default function IrisAgent() {
  const { t } = useLanguage();
  const [report, setReport] = useState<AgentReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [commandAction, setCommandAction] = useState<"deep_scan" | "send_announcement" | "send_announcement_all" | "delete_registered_phone" | "lookup_phone" | "lookup_locations" | "delete_user_account">("deep_scan");
  const [commandMessage, setCommandMessage] = useState("");
  const [commandUserIds, setCommandUserIds] = useState("");
  const [commandPhoneDocId, setCommandPhoneDocId] = useState("");
  const [commandUserId, setCommandUserId] = useState("");
  const [commandConfirmEmail, setCommandConfirmEmail] = useState("");
  const [commandTarget, setCommandTarget] = useState("");
  const [commandBusy, setCommandBusy] = useState(false);
  const [commandResult, setCommandResult] = useState("");
  const [commandError, setCommandError] = useState("");

  const loadReport = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) {
      setError("Kikao cha Admin hakipo. Ingia tena.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const token = await user.getIdToken(true);
      const response = await fetch("/api/iris-agent", {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || `Ripoti imeshindwa (HTTP ${response.status}).`);
      setReport(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ripoti haikuweza kupatikana.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadReport(); }, [loadReport]);

  const runAdminCommand = async () => {
    if (commandBusy) return;
    const user = auth.currentUser;
    if (!user) { setCommandError("Kikao cha Admin hakipo. Ingia tena."); return; }
    if ((commandAction === "send_announcement" || commandAction === "send_announcement_all") && !commandMessage.trim()) {
      setCommandError("Andika ujumbe wa tangazo."); return;
    }
    if ((commandAction === "lookup_phone" || commandAction === "lookup_locations") && !commandTarget.trim()) { setCommandError("Weka IMEI au User/Phone ID inayotafutwa."); return; }
    if (commandAction === "send_announcement_all" && !window.confirm("Unakaribia kutuma notification kwa USERS WOTE. Hakikisha ujumbe uko sahihi. Endelea?")) return;
    if (commandAction === "delete_user_account") {
      if (!commandUserId.trim() || !commandConfirmEmail.trim()) { setCommandError("Weka User ID na email halisi ya akaunti kuthibitisha kufutwa."); return; }
      if (!window.confirm(`Una uhakika unataka kufuta akaunti ya ${commandConfirmEmail.trim()} pamoja na data zake zinazohusiana? Hatua hii haiwezi kutenduliwa.`)) return;
    }
    if (commandAction === "delete_registered_phone") {
      if (!commandPhoneDocId.trim()) { setCommandError("Weka document ID ya simu iliyosajiliwa."); return; }
      if (!window.confirm("Tahadhari: hatua hii itafuta rekodi ya simu iliyochaguliwa na historia yake inayohusiana. Endelea?")) return;
    }
    setCommandBusy(true); setCommandError(""); setCommandResult("");
    try {
      const token = await user.getIdToken(true);
      const body: Record<string, unknown> = { action: commandAction };
      if (commandAction === "send_announcement") { body.userIds = commandUserIds.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean); body.message = commandMessage.trim(); }
      if (commandAction === "send_announcement_all") body.message = commandMessage.trim();
      if (commandAction === "lookup_phone") body.imei = commandTarget.trim();
      if (commandAction === "lookup_locations") body.targetId = commandTarget.trim();
      if (commandAction === "delete_registered_phone") body.phoneDocId = commandPhoneDocId.trim();
      if (commandAction === "delete_user_account") { body.userId = commandUserId.trim(); body.confirmEmail = commandConfirmEmail.trim(); }
      const response = await fetch(commandAction === "delete_user_account" ? "/api/admin-delete-user" : "/api/iris-command", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        cache: "no-store",
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || `Amri imeshindwa (HTTP ${response.status}).`);
      setCommandResult(commandAction === "delete_user_account" ? `Akaunti imefutwa; rekodi ${data.deletedDocuments ?? 0} zimeondolewa.` : commandAction === "deep_scan" ? `Deep Scan: ${data.scannedLost ?? 0} lost, ${data.scannedFound ?? 0} found; matches ${data.matches?.length ?? 0}.` : commandAction.startsWith("send_announcement") ? `Notifications zimewekwa kwa watumiaji ${data.sent ?? 0}.` : commandAction === "delete_registered_phone" ? `Rekodi zilizoondolewa: ${data.deletedRecords ?? 0}.` : commandAction === "lookup_phone" ? `Rekodi za simu: ${JSON.stringify(data.records ?? [])}` : `Live location: ${JSON.stringify(data.liveLocation ?? null)}; historia: ${data.history?.length ?? 0} point(s).`);
      setCommandMessage(""); setCommandUserIds(""); setCommandPhoneDocId(""); setCommandTarget(""); setCommandUserId(""); setCommandConfirmEmail("");
      await loadReport();
    } catch (e) {
      setCommandError(e instanceof Error ? e.message : "Amri haikuweza kutekelezwa.");
    } finally { setCommandBusy(false); }
  };

  const latest = report?.latestRun;
  const logs = report?.logs || [];

  return (
    <section className="mt-4 max-w-3xl space-y-4 rounded-2xl border border-cyan-700 bg-zinc-950 p-4 text-white">
      <div>
        <h2 className="text-xl font-bold">🤖 Iris Agent • Automatic Backend Security</h2>
        <p className="mt-1 text-sm text-zinc-400">{t("Iris Agent huendesha kazi zake automatically: inaweza kuidhinisha Ulinzi na Tracking kwa kufuata sera, huku malipo yakibaki kwa uthibitisho wa Admin. Admin anaweza kusoma maamuzi na sababu zote.")}</p>
      </div>
      <div className="rounded-xl border border-violet-800 bg-zinc-900 p-4 space-y-3">
        <div>
          <h3 className="font-bold text-violet-200">🎛️ Iris Agent • Admin Command Mode</h3>
          <p className="mt-1 text-xs text-zinc-400">Admin anaweza kuanzisha kazi maalum hapa. Kila amri inathibitishwa na backend kwa akaunti ya Admin na kurekodiwa kwenye audit log. Hii haibadilishi ratiba ya automatic.</p>
        </div>
        <label className="block text-xs font-semibold text-zinc-300" htmlFor="iris-command-action">Aina ya kazi</label>
        <select id="iris-command-action" value={commandAction} onChange={(event) => setCommandAction(event.target.value as typeof commandAction)} className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm">
          <option value="deep_scan">Deep Scan • linganisha lost na found phones</option>
          <option value="send_announcement">Tuma tangazo kwa watumiaji waliochaguliwa</option>
          <option value="send_announcement_all">Tuma notification kwa USERS WOTE</option>
          <option value="lookup_phone">Tafuta details za simu kwa IMEI</option>
          <option value="lookup_locations">Tafuta live location na historia</option>
          <option value="delete_registered_phone">Futa rekodi ya simu iliyosajiliwa</option>
          <option value="delete_user_account">Futa akaunti ya mtumiaji</option>
        </select>
        {(commandAction === "lookup_phone" || commandAction === "lookup_locations") && <>
          <label className="block text-xs font-semibold text-zinc-300" htmlFor="iris-command-target">{commandAction === "lookup_phone" ? "IMEI ya tarakimu 15" : "User ID au Phone document ID"}</label>
          <input id="iris-command-target" value={commandTarget} onChange={(event) => setCommandTarget(event.target.value)} placeholder={commandAction === "lookup_phone" ? "Weka IMEI" : "Weka User ID / Phone ID"} className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm" />
        </>}
        {(commandAction === "send_announcement" || commandAction === "send_announcement_all") && <>
          {commandAction === "send_announcement" && <><label className="block text-xs font-semibold text-zinc-300" htmlFor="iris-command-users">User IDs (tenganisha kwa nafasi au koma)</label>
          <textarea id="iris-command-users" value={commandUserIds} onChange={(event) => setCommandUserIds(event.target.value)} rows={2} placeholder="Weka User ID..." className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm" /></>}
          <label className="block text-xs font-semibold text-zinc-300" htmlFor="iris-command-message">Ujumbe</label>
          <textarea id="iris-command-message" value={commandMessage} onChange={(event) => setCommandMessage(event.target.value)} rows={3} maxLength={1500} placeholder="Andika tangazo..." className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm" />
        </>}
        {commandAction === "delete_user_account" && <>
          <label className="block text-xs font-semibold text-zinc-300" htmlFor="iris-command-user-id">User ID ya akaunti</label>
          <input id="iris-command-user-id" value={commandUserId} onChange={(event) => setCommandUserId(event.target.value)} placeholder="Weka User ID" className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm" />
          <label className="block text-xs font-semibold text-zinc-300" htmlFor="iris-command-confirm-email">Email halisi ya akaunti (uthibitisho)</label>
          <input id="iris-command-confirm-email" type="email" value={commandConfirmEmail} onChange={(event) => setCommandConfirmEmail(event.target.value)} placeholder="user@example.com" className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm" />
        </>}
        {commandAction === "delete_registered_phone" && <>
          <label className="block text-xs font-semibold text-zinc-300" htmlFor="iris-command-phone">Phone document ID</label>
          <input id="iris-command-phone" value={commandPhoneDocId} onChange={(event) => setCommandPhoneDocId(event.target.value)} placeholder="Weka document ID ya simu" className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm" />
        </>}
        <button type="button" onClick={() => void runAdminCommand()} disabled={commandBusy} className="w-full rounded-xl bg-violet-700 px-4 py-3 font-bold disabled:opacity-50">
          {commandBusy ? "Iris Agent inatekeleza..." : "Tekeleza amri ya Admin"}
        </button>
        {commandError && <p role="alert" className="rounded-lg border border-red-800 bg-red-950 p-3 text-sm text-red-200">{commandError}</p>}
        {commandResult && <p role="status" className="rounded-lg border border-emerald-800 bg-emerald-950 p-3 text-sm text-emerald-200">{commandResult}</p>}
        <p className="text-[11px] text-amber-300">Kazi zinazoharibu data zinahitaji uthibitisho. Uidhinishaji wa tracking, malipo na mabadiliko ya ruhusa hubaki kwenye taratibu zake maalum. Kufuta akaunti kunahitaji User ID, email halisi na uthibitisho wa Admin.</p>
      </div>
      <div className="rounded-xl border border-cyan-900 bg-zinc-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">{t("Hali ya Agent")}</p>
          <span className={report?.status === "active" ? "rounded-full bg-emerald-950 px-3 py-1 text-xs text-emerald-300" : "rounded-full bg-amber-950 px-3 py-1 text-xs text-amber-300"}>
            {loading ? "Inakagua..." : report?.status === "active" ? "Active • execution ya karibuni" : report?.status === "error" ? "Hitilafu kwenye execution ya mwisho" : report?.status === "stale" ? "Inahitaji ukaguzi • execution imechelewa" : "Inasubiri execution ya kwanza"}
          </span>
        </div>
        <p className="mt-2 text-sm text-zinc-300">{t("Ratiba inayotarajiwa: kila dakika 15. Kazi za Agent hazianzishwi na Admin.")}</p>
        <p className="mt-1 text-xs text-zinc-500">Execution ya mwisho: {formatDate(latest?.finishedAt || latest?.createdAt)}</p>
        {latest && <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-zinc-300">
          <p>{t("Yaliyochunguzwa:")} <strong>{latest.scanned ?? 0}</strong></p>
          <p>{t("Yaliyoidhinishwa:")} <strong>{latest.approved ?? 0}</strong></p>
          <p>{t("Yaliyosimamishwa:")} <strong>{latest.held ?? 0}</strong></p>
          <p>{t("Tracking imeidhinishwa:")} <strong className="text-emerald-300">{latest.trackingApproved ?? 0}</strong></p>
          <p>{t("Tracking imesimamishwa:")} <strong>{latest.trackingHeld ?? 0}</strong></p>
          <p>{t("Malipo yanahitaji Admin:")} <strong>{latest.paymentReviews ?? 0}</strong></p>
          <p>{t("Muda:")} <strong>{typeof latest.durationMs === "number" ? Math.round(latest.durationMs / 1000) + " sek." : "—"}</strong></p>
          <p>{t("Alerts zilizotumwa:")} <strong className="text-emerald-300">{latest.alertsSent ?? 0}</strong></p>
          <p>{t("Alerts zilizoshindwa:")} <strong className="text-red-300">{latest.alertsFailed ?? 0}</strong></p>
          <p>{t("Alerts zilizorukwa:")} <strong>{latest.alertsSkipped ?? 0}</strong></p>
          <p>{t("Alerts zilizokaguliwa:")} <strong>{latest.alertsScanned ?? 0}</strong></p>
        </div>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3"><p className="text-xs text-zinc-400">{t("Ripoti zilizorekodiwa")}</p><p className="mt-1 text-2xl font-bold">{report?.totals?.reports ?? 0}</p></div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3"><p className="text-xs text-zinc-400">{t("Kazi zilizofanikiwa")}</p><p className="mt-1 text-2xl font-bold text-emerald-300">{report?.totals?.successful ?? 0}</p></div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3"><p className="text-xs text-zinc-400">{t("Zilizosimamishwa na sera")}</p><p className="mt-1 text-2xl font-bold text-amber-300">{report?.totals?.heldByPolicy ?? 0}</p></div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3"><p className="text-xs text-zinc-400">{t("Maombi yaliyochunguzwa mwisho")}</p><p className="mt-1 text-2xl font-bold">{latest?.scanned ?? 0}</p></div>
      </div>
      <button type="button" onClick={() => void loadReport()} disabled={loading} className="w-full rounded-xl bg-cyan-700 px-4 py-3 font-bold disabled:opacity-50">
        {loading ? "Inatafuta ripoti..." : "↻ Omba ripoti ya Iris Agent"}
      </button>
      {error && <p role="alert" className="rounded-lg border border-red-800 bg-red-950 p-3 text-sm text-red-200">{error}</p>}
      {logs.length > 0 && <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
        <h3 className="font-semibold">{t("Ripoti za hivi karibuni")}</h3>
        <div className="mt-3 space-y-3">
          {logs.slice(0, 10).map((log, index) => <div key={`${log.createdAt || "log"}-${index}`} className="border-b border-zinc-800 pb-3 last:border-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">{({
              scheduled_agent_run: "Muhtasari wa execution",
              protection_request_approved: "Ruhusa ya ulinzi imeidhinishwa",
              review_required: "Ombi limesimamishwa kwa Admin",
              security_alert_email_sent: "EmailJS imekubali kutuma tahadhari",
              security_alert_email_failed: "Utumaji wa tahadhari umeshindwa",
              security_alert_skipped: "Tahadhari imerukwa",
              tracking_request_approved: "Ruhusa ya tracking imeidhinishwa",
              tracking_review_required: "Ombi la tracking limesimamishwa",
              payment_verification_required: "Malipo yanasubiri uthibitisho wa Admin",
            } as Record<string, string>)[log.action || ""] || log.action || "Agent activity"}</span>
              <span className={log.outcome === "success" ? "text-xs text-emerald-300" : "text-xs text-amber-300"}>{log.outcome || "unknown"}</span>
            </div>
            <p className="mt-1 text-xs text-zinc-300">{log.reason || "Hakuna maelezo ya ziada."}</p>
            {(log.userId || log.subjectId || log.requestId) && <div className="mt-2 space-y-1 text-xs text-cyan-200">
              {log.userId && <p>User ID: <strong>{log.userId}</strong></p>}
              {log.subjectType && log.subjectId && <p>{t("Mhusika/rekodi:")} <strong>{log.subjectType} · {log.subjectId}</strong></p>}
              {log.requestId && <p>Request ID: <strong>{log.requestId}</strong></p>}
            </div>}
            {log.reportData && Object.keys(log.reportData).length > 0 && <div className="mt-2 rounded-lg border border-cyan-900/60 bg-cyan-950/20 p-3 text-xs text-zinc-200">
              <p className="mb-2 font-semibold text-cyan-200">{t("Taarifa za ombi na hatua za Admin")}</p>
              {log.reportData.userName && <p>{t("Mtumiaji:")} <strong>{log.reportData.userName}</strong></p>}
              {log.reportData.accountEmail && <p>{t("Email ya akaunti:")} <strong>{log.reportData.accountEmail}</strong></p>}
              {log.reportData.protectedEmail && <p>{t("Email inayolindwa:")} <strong>{log.reportData.protectedEmail}</strong></p>}
              {log.reportData.emergencyEmail && <p>{t("Email ya dharura:")} <strong>{log.reportData.emergencyEmail}</strong></p>}
              {log.reportData.protectedPhoneLast4 && <p>{t("Namba ya simu (tarakimu 4 za mwisho):")} <strong>{log.reportData.protectedPhoneLast4}</strong></p>}
              {typeof log.reportData.emailVerified === "boolean" && <p>Firebase email verified: <strong>{log.reportData.emailVerified ? "NDIYO" : "HAPANA"}</strong></p>}
              {typeof log.reportData.accountBlocked === "boolean" && <p>{t("Akaunti imezuiwa:")} <strong>{log.reportData.accountBlocked ? "NDIYO" : "HAPANA"}</strong></p>}
              {log.reportData.requestStatus && <p>{t("Hali ya ombi:")} <strong>{log.reportData.requestStatus}</strong></p>}
              {log.reportData.submittedAt && <p>{t("Muda wa kutuma ombi:")} <strong>{formatDate(log.reportData.submittedAt)}</strong></p>}
              {log.reportData.agentProcessedAt && <p>{t("Muda wa Agent kuchakata:")} <strong>{formatDate(log.reportData.agentProcessedAt)}</strong></p>}
              {log.reportData.requiredAdminAction && <p className="mt-2 border-t border-cyan-900 pt-2">{t("Hatua inayohitajika:")} <strong>{log.reportData.requiredAdminAction}</strong></p>}
            </div>}
            {log.details && Object.keys(log.details).length > 0 && <div className="mt-2 rounded-lg bg-black/30 p-2 text-xs text-zinc-300">
              <p className="mb-1 font-semibold text-zinc-200">{t("Maelezo ya kitendo")}</p>
              {Object.entries(log.details).map(([key, value]) => <p key={key} className="break-words"><span className="text-zinc-500">{key}:</span> {typeof value === "object" ? JSON.stringify(value) : String(value ?? "—")}</p>)}
            </div>}
            {log.runId && <p className="mt-1 break-all text-[10px] text-zinc-600">Run ID: {log.runId}</p>}
            <p className="mt-1 text-xs text-zinc-600">{formatDate(log.finishedAt || log.createdAt)}</p>
          </div>)}
        </div>
      </div>}
      {!loading && !error && logs.length === 0 && <p className="rounded-lg border border-amber-900 bg-amber-950/40 p-3 text-sm text-amber-200">{t("Bado hakuna ripoti iliyorekodiwa. Thibitisha Vercel Cron na CRON_SECRET; Agent itajaza ripoti baada ya execution ya kwanza.")}</p>}
      <p className="text-xs text-zinc-500">{t("Iris inaweza kuidhinisha maombi ya Ulinzi na Tracking tu yakitimiza masharti ya usalama. Haithibitishi wala kuidhinisha miamala ya fedha; malipo yanabaki kwa Admin.")}</p>
    </section>
  );
}
