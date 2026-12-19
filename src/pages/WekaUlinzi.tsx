import { useState } from "react";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db, auth } from "../firebase";
import { sendRealAlert } from "../lib/sendAlert";

export default function WekaUlinzi() {
  const [emailKulindwa, setEmailKulindwa] = useState("");
  const [emailDharura, setEmailDharura] = useState("");
  const [nambaKulindwa, setNambaKulindwa] = useState("");
  const [nambaDharura, setNambaDharura] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const save = async () => {
    if (!emailKulindwa.trim() || !nambaKulindwa.trim()) {
      setMsg("Jaza Email ya kulindwa na Namba ya kulindwa");
      return;
    }
    if (!auth.currentUser) {
      setMsg("Tafadhali ingia kwanza");
      return;
    }

    setLoading(true);
    setMsg("Inawasha ulinzi...");

    try {
      await addDoc(collection(db, "protectedAccounts"), {
        userId: auth.currentUser.uid,
        emailKulindwa: emailKulindwa.trim(),
        emailDharura: emailDharura.trim(),
        nambaKulindwa: nambaKulindwa.trim(),
        nambaDharura: nambaDharura.trim(),
        status: "active",
        plan: "free",
        createdAt: serverTimestamp(),
      });

      const result = await sendRealAlert({
        userId: auth.currentUser.uid,
        type: "protection_activated",
        title: "Ulinzi umewashwa - Active Securing",
        message: `Ulinzi umewashwa kwa Email ${emailKulindwa.trim()} na Namba ${nambaKulindwa.trim()}. Kama kuna jaribio la kuingiliwa, utapata alert mara moja.`,
        toEmail: emailDharura.trim() || emailKulindwa.trim(),
        toPhone: nambaDharura.trim() || nambaKulindwa.trim(),
      });

      if (result.email === "sent") {
        setMsg("Ulinzi umewashwa! Alert imetumwa ndani ya App NA Email imetumwa kwenye " + (emailDharura.trim() || emailKulindwa.trim()));
        setEmailKulindwa("");
        setEmailDharura("");
        setNambaKulindwa("");
        setNambaDharura("");
      } else {
        setMsg("Ulinzi umewashwa ndani ya App, lakini Email haikutumwa. Angalia Template kwenye EmailJS.");
      }
    } catch (e) {
      console.error(e);
      setMsg("Imeshindikana kuwasha ulinzi. Jaribu tena.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ padding: 16, maxWidth: 500, margin: "0 auto", paddingBottom: 80 }}>
      <h2>Weka Ulinzi - Active Securing</h2>
      <p>Linda Email na Namba yako dhidi ya Hackers. Ukiona hatari, utapata Alert ndani ya App NA Email nje ya mfumo.</p>

      <label>Email ya kulindwa</label>
      <input placeholder="Email ya kulindwa" value={emailKulindwa} onChange={(e) => setEmailKulindwa(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>Email ya dharura (ya kupokea alert)</label>
      <input placeholder="Email ya dharura" value={emailDharura} onChange={(e) => setEmailDharura(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>Namba ya kulindwa</label>
      <input placeholder="Namba ya kulindwa (mf. 0758...)" value={nambaKulindwa} onChange={(e) => setNambaKulindwa(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>Namba ya dharura (ya kupokea SMS)</label>
      <input placeholder="Namba ya dharura" value={nambaDharura} onChange={(e) => setNambaDharura(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <button onClick={save} disabled={loading} style={{ padding: 12, width: "100%", background: loading ? "#888" : "#16a34a", color: "#fff", border: 0, borderRadius: 8, fontWeight: "bold" }}>
        {loading ? "Inawasha..." : "Washa Ulinzi"}
      </button>

      <p>{msg}</p>

      <p style={{ fontSize: 12, opacity: 0.7 }}>Free: Email 1 + Namba 1, Alert za ndani + Email nje. Premium: Email 3 + Namba 3, Alert za SMS + Email nje ya mfumo.</p>

      <button onClick={() => (window.location.href = "/dashboard")} style={{ padding: 10, width: "100%", background: "#eee", border: 0, borderRadius: 8, marginTop: 10 }}>
        Rudi Dashboard
      </button>
    </div>
  );
}
