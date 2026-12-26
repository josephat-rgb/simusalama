import { useState, type FormEvent } from "react";
import { auth, getAppCheckToken } from "../firebase";

export default function RequestDeviceAccess() {
  const [imei, setImei] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Ingia kwanza kwenye SimuSalama.");
      if (!/^\d{15}$/.test(imei.trim())) throw new Error("IMEI lazima iwe na tarakimu 15.");
      const idToken = await user.getIdToken();
      const appCheck = await getAppCheckToken();
      const response = await fetch("/api/device-push", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
          ...(appCheck ? { "X-Firebase-AppCheck": appCheck } : {})
        },
        body: JSON.stringify({ operation: "create-device-request-by-imei", imei: imei.trim(), requestType: "live-location" })
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        const errors: Record<string, string> = {
          phone_not_found: "Hakuna simu iliyosajiliwa yenye IMEI hiyo.",
          target_device_not_registered: "Simu lengwa haijasajiliwa kikamilifu kwa Live Location.",
          target_app_not_registered_for_push: "Simu lengwa bado haijaweka au kuruhusu notifications za SimuSalama.",
          cannot_request_own_device: "Huwezi kutuma ombi kwa simu yako mwenyewe."
        };
        throw new Error(errors[result.error] || "Imeshindikana kutuma ombi.");
      }
      setMessage(result.delivery?.sent
        ? "Ombi limetumwa moja kwa moja kwenye simu lengwa. Mmiliki atachagua kukubali au kukataa."
        : "Ombi limehifadhiwa lakini push haijafika. Mmiliki anahitaji kufungua app na kuunganisha notifications.");
      setImei("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Hitilafu imetokea.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white">
      <section className="mx-auto mt-10 max-w-xl rounded-3xl border border-cyan-500/30 bg-slate-900 p-6">
        <p className="text-sm font-bold tracking-widest text-cyan-300">SIMUSALAMA • LIVE LOCATION</p>
        <h1 className="mt-3 text-2xl font-extrabold">Omba ruhusa ya Live Location</h1>
        <p className="mt-2 text-slate-300">Weka IMEI ya simu iliyosajiliwa. Ombi litatumwa kwenye kifaa husika; mmiliki ndiye atakayeamua.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-sm font-semibold" htmlFor="target-imei">IMEI ya simu (tarakimu 15)</label>
          <input id="target-imei" inputMode="numeric" autoComplete="off" maxLength={15} value={imei} onChange={(event) => setImei(event.target.value.replace(/\D/g, "").slice(0, 15))} className="w-full rounded-xl border border-slate-600 bg-slate-800 p-4 text-white outline-none focus:border-cyan-400" placeholder="Weka IMEI hapa" />
          <button disabled={busy || imei.length !== 15} className="w-full rounded-xl bg-cyan-500 p-4 font-bold text-slate-950 disabled:opacity-50">{busy ? "Inatuma ombi..." : "Tuma ombi kwenye simu lengwa"}</button>
        </form>
        {message && <p role="status" className="mt-4 rounded-xl bg-slate-800 p-3 text-sm text-cyan-100">{message}</p>}
        <button onClick={() => { window.location.href = "/dashboard"; }} className="mt-5 w-full rounded-xl border border-slate-600 p-3 font-semibold">Rudi Dashboard</button>
      </section>
    </main>
  );
}
