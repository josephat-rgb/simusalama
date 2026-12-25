import { useCallback, useEffect, useRef, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { auth } from "../firebase";
import SimuSalamaLoader from "./SimuSalamaLoader";

type Snapshot = { collections?: Record<string, any[]>; collectionErrors?: Array<{ name: string; error: string }>; updatedAt?: string };

export default function SimuSalamaCommandCenter() {
  const { t } = useLanguage();
  const [data, setData] = useState<Snapshot>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const refreshing = useRef(false);

  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    const user = auth.currentUser;
    if (!user) {
      setError("Kikao kimeisha. Ingia tena.");
      setLoading(false);
      refreshing.current = false;
      return;
    }
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/iris-mfumo-data", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || `HTTP ${response.status}`);
      setData(result);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Imeshindwa kupakia taarifa za mfumo.");
    } finally {
      setLoading(false);
      refreshing.current = false;
    }
  }, []);

  useEffect(() => {
    void refresh();
    if (!autoRefresh) return;
    const timer = window.setInterval(() => void refresh(), 300000);
    return () => window.clearInterval(timer);
  }, [refresh, autoRefresh]);

  const collections = data.collections || {};
  const collectionErrors = data.collectionErrors || [];
  const degraded = collectionErrors.length > 0;
  const logs = (collections.irisAgentLogs || []).slice().sort((a, b) => Date.parse(b.createdAt || b.updatedAt || "") - Date.parse(a.createdAt || a.updatedAt || "")).slice(0, 50);
  const totals = { users: (collections.users || []).length, cases: (collections.lostPhones || []).length, alerts: (collections.alerts || []).length };
  return (
    <section className="mt-4 space-y-4 rounded-2xl border border-cyan-800 bg-zinc-950 p-4 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold">🛡️ SimuSalama Command Center</h2><p className="text-xs text-zinc-400">{t("Muhtasari salama wa uendeshaji wa mfumo.")}</p></div>
        <span className={error ? "rounded-full bg-red-950 px-3 py-1 text-xs text-red-300" : degraded ? "rounded-full bg-amber-950 px-3 py-1 text-xs text-amber-200" : "rounded-full bg-emerald-950 px-3 py-1 text-xs text-emerald-300"}>{error ? "Hitilafu ya data" : loading ? <SimuSalamaLoader /> : degraded ? "Data hazijakamilika" : "Data zimesomwa"}</span>
      </div>
      {error && <p role="alert" className="rounded-lg border border-red-800 bg-red-950/50 p-3 text-sm text-red-200">{error}</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {[
          ["Watumiaji", totals.users ?? 0],
          ["Kesi za simu", totals.cases ?? 0],
          ["Tahadhari", totals.alerts ?? 0],
        ].map(([label, value]) => <div key={String(label)} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4"><p className="text-xs text-zinc-400">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></div>)}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void refresh()} disabled={loading} className="rounded-lg bg-cyan-700 px-4 py-2 text-sm font-bold disabled:opacity-50">Refresh data</button>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} /> {t("Refresh kila dakika 5")}</label>
        <span className="text-xs text-zinc-500">Mwisho: {data.updatedAt ? new Date(data.updatedAt).toLocaleString("sw-TZ") : "—"}</span>
      </div>
      <div><h3 className="mb-2 font-semibold">Iris Agent logs</h3>
        {logs.length ? <ul className="space-y-2">{logs.map((log, i) => <li key={i} className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs"><strong>{log.action || "action"}</strong> · {log.outcome || "unknown"}<p className="mt-1 text-zinc-400">{log.reason || "Hakuna maelezo"}</p><p className="mt-1 text-zinc-500">{log.createdAt || log.updatedAt || ""}</p></li>)}</ul> : <p className="text-sm text-zinc-500">{t("Hakuna log zilizorudishwa bado.")}</p>}
      </div>
      {degraded ? <div role="alert" className="rounded-lg border border-amber-800 bg-amber-950/50 p-3 text-xs text-amber-200"><strong>{t("Backend imerudisha data za sehemu tu.")}</strong><p className="mt-1">Makusanyo yaliyoshindwa: {collectionErrors.map((x) => x.name).join(", ")}</p><p className="mt-1">{collectionErrors[0]?.error || "Kagua ruhusa za Firebase Service Account."}</p></div> : null}
      <p className="text-xs text-zinc-500">{t("Toggle hii inadhibiti refresh ya ukurasa pekee; haiwashi wala kuzima huduma za usalama za backend.")}</p>
    </section>
  );
}
