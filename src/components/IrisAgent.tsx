import { useState } from "react";
import { auth } from "../firebase";

type AgentResult = { success?: boolean; message?: string; scanned?: number; pending?: number; approved?: number; held?: number; alertDelivery?: { scanned?: number; queued?: number; sent?: number; failed?: number; skipped?: number }; error?: string };

export default function IrisAgent() {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AgentResult | null>(null);
  const [error, setError] = useState("");

  const runAgent = async () => {
    const user = auth.currentUser;
    if (!user) { setError("Kikao kimeisha. Ingia tena."); return; }
    if (!window.confirm("Unathibitisha kuendesha Iris Agent sasa? Agent itachakata kazi za backend kwa kufuata masharti ya usalama.")) return;
    setRunning(true); setError(""); setResult(null);
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/iris-agent", { method: "POST", headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || `Iris Agent imeshindwa (HTTP ${response.status}).`);
      setResult(data);
    } catch (e) { setError(e instanceof Error ? e.message : "Iris Agent imeshindwa."); }
    finally { setRunning(false); }
  };

  return <section className="mt-4 max-w-3xl space-y-4 rounded-2xl border border-cyan-700 bg-zinc-950 p-4 text-white">
    <div><h2 className="text-xl font-bold">🤖 Iris Agent • Backend Automation</h2><p className="mt-1 text-sm text-zinc-400">Agent wa kazi za kiotomatiki za SimuSalama. Hufanya kazi tofauti na Iris Admin chatbot.</p></div>
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4"><p className="font-semibold">🔐 Gemini API • Shared server-side key</p><p className="mt-1 text-sm text-zinc-400">Iris Agent na Iris Admin hutumia GEMINI_API_KEY ileile iliyopo Vercel. Key haisomwi wala kuhifadhiwa kwenye browser.</p><p className="mt-2 text-xs text-emerald-300">Usanidi wa key: Vercel Environment Variables</p></div>
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4"><p className="font-semibold">Majukumu ya Agent</p><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-300"><li>Kuchakata maombi ya ulinzi yanayokidhi sera za uthibitishaji.</li><li>Kusimamia utoaji wa security alerts kupitia backend.</li><li>Kurekodi matokeo kwenye Iris Agent logs.</li><li>Kuzuia au kusimamisha maombi yasiyokidhi masharti na kuyaacha kwa Admin.</li></ul></div>
    <button type="button" disabled={running} onClick={() => void runAgent()} className="w-full rounded-xl bg-cyan-700 px-4 py-3 font-bold disabled:opacity-50">{running ? "Iris Agent inafanya kazi..." : "▶ Endesha Iris Agent sasa"}</button>
    {error && <p role="alert" className="rounded-lg border border-red-800 bg-red-950 p-3 text-sm text-red-200">{error}</p>}
    {result && <div className="rounded-xl border border-emerald-800 bg-emerald-950/40 p-3 text-sm"><p className="font-bold text-emerald-300">Iris Agent imemaliza kazi</p><p className="mt-2">Maombi yaliyochunguzwa: {result.scanned ?? 0} · Yaliyoidhinishwa: {result.approved ?? 0} · Yaliyosimamishwa kwa Admin: {result.held ?? 0}</p><p className="mt-1">Alerts zilizotumwa: {result.alertDelivery?.sent ?? 0} · Zilizoshindwa: {result.alertDelivery?.failed ?? 0}</p></div>}
    <p className="text-xs text-zinc-500">Ratiba ya Vercel cron inaendelea kufanya kazi kivyake. Kitufe hiki ni cha kuendesha Agent kwa mkono na kinahitaji akaunti ya Admin iliyoidhinishwa.</p>
  </section>;
}
