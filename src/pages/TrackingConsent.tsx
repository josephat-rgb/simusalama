import { useEffect, useState } from "react";
import { auth } from "../firebase";
import { getTrackingDeviceId } from "../lib/trackingDevice";
import { ensureLocationPermission } from "../lib/ensureLocationPermission";

type ConsentRequest = { id: string; phoneLabel: string; createdAt: string | null };
export default function TrackingConsent() {
  const requestId = new URLSearchParams(window.location.search).get("requestId") || "";
  const [request, setRequest] = useState<ConsentRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const callApi = async (payload: Record<string, unknown>) => {
    const user = auth.currentUser;
    if (!user) throw new Error("Ingia kwenye akaunti ya mmiliki wa simu kwanza.");
    const response = await fetch("/api/tracking-request", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ ...payload, deviceId: getTrackingDeviceId() }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.error || "Ombi halikukamilika.");
    return result;
  };
  useEffect(() => {
    let active = true;
    if (!requestId) {
      setMessage("Kiungo cha ombi hakipo.");
      setLoading(false);
      return;
    }
    void callApi({ action: "inspect", requestId })
      .then((result) => { if (active) setRequest(result.request); })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "Ombi halipatikani."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [requestId]);
  const respond = async (decision: "accept" | "decline") => {
    setBusy(true);
    setMessage("");
    try {
      if (decision === "accept" && !(await ensureLocationPermission())) throw new Error("Ruhusa ya GPS haijatolewa. Bila ruhusa ya Location hatuwezi kuwasha Live Location.");
      const result = await callApi({ action: "respond", requestId, decision });
      setRequest(null);
      setMessage(result.trackingEnabled
        ? "Umekubali ombi. Live Location imewashwa kwenye kifaa hiki. Unaweza kuzima ruhusa kupitia Simu Zangu."
        : "Umekataa ombi. Live Location haijawashwa.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Imeshindikana kujibu ombi.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white">
      <section className="mx-auto mt-12 max-w-lg rounded-2xl border border-cyan-800 bg-slate-900 p-6 shadow-2xl">
        <p className="text-xs font-bold uppercase tracking-widest text-cyan-300">SimuSalama • Ruhusa ya mmiliki</p>
        <h1 className="mt-2 text-2xl font-bold">Ombi la Live Location</h1>
        {loading && <p className="mt-4 text-slate-300">Inakagua ombi...</p>}
        {request && <>
          <p className="mt-4 text-slate-200">Kifaa: <strong>{request.phoneLabel}</strong></p>
          <p className="mt-2 text-sm text-slate-300">Ombi limetumwa kwa simu hii iliyosajiliwa.</p>
          <p className="mt-3 rounded-xl border border-amber-700 bg-amber-950/40 p-3 text-sm text-amber-100">GPS haitaanza kabla hujachagua Kubali. Ukikataa, hakuna location itakayotumwa. Unaweza kuzima ridhaa baadaye.</p>
          <div className="mt-5 flex gap-3">
            <button disabled={busy} onClick={() => void respond("accept")} className="flex-1 rounded-xl bg-emerald-700 px-4 py-3 font-bold disabled:opacity-50">{busy ? "Inahifadhi..." : "Kubali"}</button>
            <button disabled={busy} onClick={() => void respond("decline")} className="flex-1 rounded-xl bg-red-700 px-4 py-3 font-bold disabled:opacity-50">Kataa</button>
          </div>
        </>}
        {message && <p role="status" className="mt-4 rounded-xl bg-slate-800 p-3 text-sm">{message}</p>}
        <button onClick={() => window.location.assign("/my-phones")} className="mt-5 w-full rounded-xl bg-slate-700 px-4 py-3 font-bold">Rudi Simu Zangu</button>
      </section>
    </main>
  );
}
