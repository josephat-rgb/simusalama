import { useCallback, useEffect, useState } from "react";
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
};
type AgentReport = {
  success?: boolean;
  status?: string;
  automatic?: boolean;
  schedule?: string;
  latestRun?: AgentLog | null;
  totals?: { reports?: number; successful?: number; heldByPolicy?: number };
  logs?: AgentLog[];
  error?: string;
};

const formatDate = (value?: string) => {
  if (!value) return "Bado hakuna execution report.";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("sw-TZ");
};

export default function IrisAgent() {
  const [report, setReport] = useState<AgentReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  const latest = report?.latestRun;
  const logs = report?.logs || [];

  return (
    <section className="mt-4 max-w-3xl space-y-4 rounded-2xl border border-cyan-700 bg-zinc-950 p-4 text-white">
      <div>
        <h2 className="text-xl font-bold">🤖 Iris Agent • Automatic Backend Security</h2>
        <p className="mt-1 text-sm text-zinc-400">Iris Agent huendesha kazi zake automatically kupitia Vercel Cron. Admin haitoi ruhusa ya kuanza kazi; Admin anaweza kuomba na kusoma ripoti tu.</p>
      </div>
      <div className="rounded-xl border border-cyan-900 bg-zinc-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">Hali ya Agent</p>
          <span className={report?.status === "active" ? "rounded-full bg-emerald-950 px-3 py-1 text-xs text-emerald-300" : "rounded-full bg-amber-950 px-3 py-1 text-xs text-amber-300"}>
            {loading ? "Inakagua..." : report?.status === "active" ? "Active • execution ya karibuni" : report?.status === "stale" ? "Inahitaji ukaguzi • execution imechelewa" : "Inasubiri execution ya kwanza"}
          </span>
        </div>
        <p className="mt-2 text-sm text-zinc-300">Ratiba inayotarajiwa: kila dakika 15. Kazi za Agent hazianzishwi na Admin.</p>
        <p className="mt-1 text-xs text-zinc-500">Execution ya mwisho: {formatDate(latest?.createdAt)}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3"><p className="text-xs text-zinc-400">Ripoti zilizorekodiwa</p><p className="mt-1 text-2xl font-bold">{report?.totals?.reports ?? 0}</p></div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3"><p className="text-xs text-zinc-400">Kazi zilizofanikiwa</p><p className="mt-1 text-2xl font-bold text-emerald-300">{report?.totals?.successful ?? 0}</p></div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3"><p className="text-xs text-zinc-400">Zilizosimamishwa na sera</p><p className="mt-1 text-2xl font-bold text-amber-300">{report?.totals?.heldByPolicy ?? 0}</p></div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-3"><p className="text-xs text-zinc-400">Maombi yaliyochunguzwa mwisho</p><p className="mt-1 text-2xl font-bold">{latest?.scanned ?? 0}</p></div>
      </div>
      <button type="button" onClick={() => void loadReport()} disabled={loading} className="w-full rounded-xl bg-cyan-700 px-4 py-3 font-bold disabled:opacity-50">
        {loading ? "Inatafuta ripoti..." : "↻ Omba ripoti ya Iris Agent"}
      </button>
      {error && <p role="alert" className="rounded-lg border border-red-800 bg-red-950 p-3 text-sm text-red-200">{error}</p>}
      {logs.length > 0 && <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
        <h3 className="font-semibold">Ripoti za hivi karibuni</h3>
        <div className="mt-3 space-y-3">
          {logs.slice(0, 10).map((log, index) => <div key={`${log.createdAt || "log"}-${index}`} className="border-b border-zinc-800 pb-3 last:border-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">{log.action || "Agent activity"}</span>
              <span className={log.outcome === "success" ? "text-xs text-emerald-300" : "text-xs text-amber-300"}>{log.outcome || "unknown"}</span>
            </div>
            <p className="mt-1 text-xs text-zinc-400">{log.reason || "Hakuna maelezo ya ziada."}</p>
            <p className="mt-1 text-xs text-zinc-600">{formatDate(log.createdAt)}</p>
          </div>)}
        </div>
      </div>}
      {!loading && !error && logs.length === 0 && <p className="rounded-lg border border-amber-900 bg-amber-950/40 p-3 text-sm text-amber-200">Bado hakuna ripoti iliyorekodiwa. Thibitisha Vercel Cron na CRON_SECRET; Agent itajaza ripoti baada ya execution ya kwanza.</p>}
      <p className="text-xs text-zinc-500">Admin anaweza kuomba report pekee. Kazi za Agent zinaendeshwa na ratiba ya backend na matokeo yake yanaandikwa kwenye Iris Agent logs.</p>
    </section>
  );
}
