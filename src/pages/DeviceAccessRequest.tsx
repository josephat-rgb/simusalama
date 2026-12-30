import { useEffect, useState } from "react";
import { apiUrl } from "../api";
import { auth, getAppCheckToken } from "../firebase";
import { getTrackingDeviceId } from "../lib/trackingDevice";

type AccessRequest = {
  id: string;
  phoneId: string;
  requesterEmail: string;
  requestType: string;
  status: string;
  createdAt: string | null;
};

async function callPushApi(body: Record<string, string>) {
  const user = auth.currentUser;
  if (!user) throw new Error("Ingia kwenye SimuSalama kwanza.");
  const idToken = await user.getIdToken();
  const appCheck = await getAppCheckToken();
  const response = await fetch(apiUrl("/api/device-push"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
      ...(appCheck ? { "X-Firebase-AppCheck": appCheck } : {})
    },
    body: JSON.stringify(body)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.error || "Ombi halijakamilika.");
  return result;
}

export default function DeviceAccessRequestPage() {
  const requestId = new URLSearchParams(window.location.search).get("requestId") || "";
  const [request, setRequest] = useState<AccessRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    if (!requestId) {
      setMessage("Hakuna kitambulisho cha ombi kwenye notification hii.");
      setLoading(false);
      return;
    }
    void callPushApi({ operation: "get-device-request", requestId })
      .then((result) => { if (active) setRequest(result.request as AccessRequest); })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : "Imeshindikana kusoma ombi."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [requestId]);

  const respond = async (decision: "accept" | "reject") => {
    setBusy(true);
    setMessage("");
    try {
      const result = await callPushApi({
        operation: "respond-device-request",
        requestId,
        decision,
        deviceId: getTrackingDeviceId()
      });
      setRequest((current) => current ? { ...current, status: result.status } : current);
      setMessage(decision === "accept"
        ? "Umekubali ombi. Live Location inaweza kuanza kwenye kifaa hiki kwa ruhusa yako."
        : "Umekataa ombi. Live Location haitawashwa.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Imeshindikana kuhifadhi uamuzi wako.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 text-white p-4">
      <section className="max-w-xl mx-auto mt-10 rounded-3xl border border-cyan-500/30 bg-slate-900 p-6 shadow-2xl">
        <p className="text-cyan-300 text-sm font-bold tracking-widest">SIMUSALAMA • DEVICE SECURITY</p>
        <h1 className="text-2xl font-extrabold mt-3">Ombi la ruhusa ya simu</h1>
        <p className="text-slate-300 mt-2">Ni mmiliki wa simu pekee anayeweza kukubali au kukataa. Kupokea notification hakuwashi GPS.</p>
        {loading && <p className="mt-6 text-cyan-200">Inapakia ombi...</p>}
        {request && (
          <div className="mt-6 rounded-2xl bg-slate-800 p-4 space-y-2">
            <p><b>Ombi kutoka:</b> {request.requesterEmail || "Akaunti ya SimuSalama"}</p>
            <p><b>Aina:</b> {request.requestType}</p>
            <p><b>Namba ya ombi:</b> <span className="break-all">{request.id}</span></p>
            <p><b>Hali:</b> {request.status}</p>
            {request.status === "pending" ? (
              <div className="grid grid-cols-2 gap-3 pt-3">
                <button disabled={busy} onClick={() => void respond("reject")} className="rounded-xl bg-red-700 px-4 py-3 font-bold disabled:opacity-50">Kataa ombi</button>
                <button disabled={busy} onClick={() => void respond("accept")} className="rounded-xl bg-cyan-600 px-4 py-3 font-bold text-slate-950 disabled:opacity-50">Kubali ombi</button>
              </div>
            ) : <p className="pt-2 text-cyan-200">Ombi hili tayari limejibiwa.</p>}
          </div>
        )}
        {message && <p role="status" className="mt-4 rounded-xl bg-slate-800 p-3 text-sm text-cyan-100">{message}</p>}
        <button onClick={() => { window.location.href = "/dashboard"; }} className="mt-6 w-full rounded-xl border border-slate-600 px-4 py-3 font-semibold">Rudi Dashboard</button>
      </section>
    </main>
  );
}
