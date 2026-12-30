import { useCallback, useEffect, useState } from "react";
import { apiUrl } from "../api";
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
  instruction?: string;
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

const actionLabels: Record<string, string> = {
  send_announcement: "Kutuma ujumbe kwa watumiaji waliochaguliwa",
  send_announcement_all: "Kutuma tangazo kwa watumiaji wote",
  lookup_user: "Kutafuta akaunti ya mtumiaji",
  lookup_locations: "Kukagua maeneo ya kifaa",
  lookup_phone: "Kutafuta simu iliyosajiliwa",
  system_overview: "Muhtasari wa mfumo",
  search_records: "Kutafuta taarifa kwenye mfumo",
  deep_scan: "Ukaguzi wa kina wa usalama",
  run_approval_review: "Ukaguzi wa maombi ya Ulinzi na Tracking",
  delete_registered_phone: "Kufuta simu iliyosajiliwa",
  delete_user_account: "Kufuta akaunti ya mtumiaji",
};
const fieldLabels: Record<string, string> = {
  message: "Ujumbe uliotumwa", recipient: "Mpokeaji", recipients: "Wapokeaji",
  sent: "Zilizotumwa", failed: "Zilizoshindwa", skipped: "Zilizorukwa",
  matched: "Rekodi zilizopatikana", email: "Barua pepe", userName: "Jina la mtumiaji",
  status: "Hali", title: "Kichwa", error: "Sababu ya kushindwa",
};
function readableResults(results: any[], summary: string) {
  const lines = [summary, ""];
  (results || []).forEach((item, index) => {
    lines.push((index + 1) + ". " + (actionLabels[item.action] || String(item.action || "Hatua").replace(/_/g, " ")));
    if (!item.success) { lines.push("Hali: Imeshindwa — " + (item.error || "Sababu haijaripotiwa")); return; }
    lines.push("Hali: Imefanikiwa");
    const data = item.data || {};
    Object.entries(data).forEach(([key, value]: [string, any]) => {
      if (key === "action" || value === undefined || value === null || value === "") return;
      if (key === "records" && Array.isArray(value)) { lines.push("Rekodi zilizopatikana: " + value.length); return; }
      const label = fieldLabels[key] || key.replace(/_/g, " ");
      if (key === "recipients" && Array.isArray(value)) {
        value.forEach((recipient: any, recipientIndex: number) => lines.push("Mpokeaji " + (recipientIndex + 1) + ": " + [recipient.name, recipient.email].filter(Boolean).join(" — ")));
        return;
      }
      const display = typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);
      lines.push(label + ": " + display);
    });
  });
  return lines.join("\n");
}

export default function IrisAgent() {
  const { t } = useLanguage();
  const [report, setReport] = useState<AgentReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [commandInstruction, setCommandInstruction] = useState("");
  const [commandBusy, setCommandBusy] = useState(false);
  const [commandResult, setCommandResult] = useState("");
  const [commandError, setCommandError] = useState("");
  const [pendingCommand, setPendingCommand] = useState<{ token: string; summary: string; actions: Array<{ action: string; args: Record<string, unknown> }> } | null>(null);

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
      const response = await fetch(apiUrl("/api/iris-agent"), {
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
    if (!commandInstruction.trim()) { setCommandError("Andika maelekezo ya kazi unayotaka Iris ifanye."); return; }
    setCommandBusy(true); setCommandError(""); setCommandResult(""); setPendingCommand(null);
    try {
      const token = await user.getIdToken(true);
      const response = await fetch(apiUrl("/api/iris-assistant"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        cache: "no-store",
        body: JSON.stringify({ instruction: commandInstruction.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || `Iris imeshindwa (HTTP ${response.status}).`);
      if (data.needsClarification) {
        setCommandResult(data.question || "Iris inahitaji ufafanuzi zaidi.");
      } else if (data.confirmationRequired) {
        setPendingCommand({ token: data.confirmToken, summary: data.summary, actions: data.actions || [] });
      } else {
        setCommandResult(`${readableResults(data.results || [], (data.summary || "Kazi imekamilika.") + " — hatua " + (data.completed ?? 0) + "/" + (data.total ?? 0) + " zimefanikiwa.")}`);
        setCommandInstruction("");
        await loadReport();
      }
    } catch (e) {
      setCommandError(e instanceof Error ? e.message : "Iris haikuweza kutekeleza maelekezo.");
    } finally { setCommandBusy(false); }
  };

  const confirmAdminCommand = async () => {
    if (!pendingCommand || commandBusy) return;
    const user = auth.currentUser;
    if (!user) { setCommandError("Kikao cha Admin hakipo. Ingia tena."); return; }
    setCommandBusy(true); setCommandError(""); setCommandResult("");
    try {
      const token = await user.getIdToken(true);
      const response = await fetch(apiUrl("/api/iris-assistant"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        cache: "no-store",
        body: JSON.stringify({ confirmToken: pendingCommand.token, confirmed: true }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || `Utekelezaji umeshindwa (HTTP ${response.status}).`);
      setCommandResult(`${readableResults(data.results || [], (data.summary || "Kazi imekamilika.") + " — hatua " + (data.completed ?? 0) + "/" + (data.total ?? 0) + " zimefanikiwa.")}`);
      setPendingCommand(null); setCommandInstruction("");
      await loadReport();
    } catch (e) {
      setCommandError(e instanceof Error ? e.message : "Iris haikuweza kutekeleza maelekezo.");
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
          <h3 className="font-bold text-violet-200">🎛️ Iris Agent • Msaidizi wa Admin</h3>
          <p className="mt-1 text-xs text-zinc-400">Andika unachotaka Iris ifanye kwa lugha ya kawaida. Iris itatafsiri maelekezo, itatekeleza kazi zinazopatikana ndani ya SimuSalama, kisha itaweka ripoti kwenye sehemu ya ripoti za Admin. Hakuna orodha ya ruhusa za kuchagua.</p>
        </div>
        <label className="block text-xs font-semibold text-zinc-300" htmlFor="iris-admin-instruction">Maelekezo ya Admin</label>
        <textarea id="iris-admin-instruction" value={commandInstruction} onChange={(event) => setCommandInstruction(event.target.value)} rows={4} maxLength={2000} placeholder="Mfano: Iris, tafuta simu yenye IMEI 123456789012345, angalia taarifa zake na location yake ya mwisho, kisha niletee ripoti." className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm" />
        <button type="button" onClick={() => void runAdminCommand()} disabled={commandBusy || !commandInstruction.trim()} className="w-full rounded-xl bg-violet-700 px-4 py-3 font-bold disabled:opacity-50">
          {commandBusy ? "Iris inachambua na kutekeleza..." : "Tuma maelekezo kwa Iris"}
        </button>
        {pendingCommand && <div className="space-y-2 rounded-xl border border-amber-700 bg-amber-950/40 p-3">
          <p className="font-semibold text-amber-200">Iris inahitaji uthibitisho kabla ya hatua isiyoweza kutenduliwa au tangazo la jumla.</p>
          <p className="text-sm text-zinc-100">{pendingCommand.summary}</p>
          <div className="space-y-1 text-xs text-zinc-300">
            {pendingCommand.actions.map((item, index) => <div key={index} className="space-y-1 rounded-lg bg-zinc-950/70 p-2 text-sm">
              <p className="font-semibold">{actionLabels[item.action] || item.action.replace(/_/g, " ")}</p>
              {typeof item.args.message === "string" && <p className="whitespace-pre-wrap leading-6 text-zinc-200">{item.args.message}</p>}
              {Array.isArray(item.args.emails) && <p className="text-xs text-zinc-300">Email: {item.args.emails.join(", ")}</p>}
              {Array.isArray(item.args.userNames) && <p className="text-xs text-zinc-300">Jina la profile: {item.args.userNames.join(", ")}</p>}
              {!item.args.message && <p className="text-xs text-zinc-300">{JSON.stringify(item.args)}</p>}
            </div>)}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void confirmAdminCommand()} disabled={commandBusy} className="flex-1 rounded-xl bg-amber-700 px-3 py-2 text-sm font-bold disabled:opacity-50">{commandBusy ? "Inatekeleza..." : "Thibitisha na tekeleza"}</button>
            <button type="button" onClick={() => setPendingCommand(null)} disabled={commandBusy} className="rounded-xl border border-zinc-600 px-3 py-2 text-sm">Ghairi</button>
          </div>
        </div>}
        {commandError && <p role="alert" className="rounded-lg border border-red-800 bg-red-950 p-3 text-sm text-red-200">{commandError}</p>}
        {commandResult && <div role="status" className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-emerald-800 bg-emerald-950 p-3 text-sm leading-6 text-emerald-100"><strong className="mb-2 block text-emerald-300">Ripoti ya Iris kwa lugha ya kawaida</strong>{commandResult}</div>}
        <p className="text-[11px] text-amber-300">Amri za kufuta akaunti/simu au kutuma kwa watumiaji wote huonyesha mpango kwanza na zinahitaji uthibitisho wa Admin. Iris haiwezi kukwepa ridhaa ya mtumiaji, uthibitisho wa malipo au sera za usalama.</p>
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
              admin_command_execution: "Kazi ya Admin iliyotekelezwa na Iris",
              admin_command_awaiting_confirmation: "Amri inasubiri uthibitisho wa Admin",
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
            {log.instruction && <p className="mt-2 rounded-lg border border-violet-900 bg-violet-950/30 p-2 text-xs text-violet-100">Maelekezo ya Admin: {log.instruction}</p>}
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
