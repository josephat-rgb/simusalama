import { useState, useEffect } from "react";
import { addDoc, collection, serverTimestamp, doc, getDoc, query, where, getDocs } from "firebase/firestore";
import { db, auth } from "../firebase";
import { sendRealAlert } from "../lib/sendAlert";

export default function WekaUlinzi() {
  const [emailKulindwa, setEmailKulindwa] = useState("");
  const [emailDharura, setEmailDharura] = useState("");
  const [nambaKulindwa, setNambaKulindwa] = useState("");
  const [nambaDharura, setNambaDharura] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [hasPermission, setHasPermission] = useState(false);
  const [checking, setChecking] = useState(true);
  const [alreadyRequested, setAlreadyRequested] = useState(false);

  // 1. Angalia kama Admin amemruhusu huyu user
  useEffect(() => {
    const checkPermission = async () => {
      if (!auth.currentUser) { setChecking(false); return; }
      try {
        // Angalia kwenye users/{uid} - Admin akimruhusu anaweka protectionApproved: true
        const userDoc = await getDoc(doc(db, "users", auth.currentUser.uid));
        if (userDoc.exists() && userDoc.data().protectionApproved === true) {
          setHasPermission(true);
        } else {
          // Angalia kama ameshaomba
          const q = query(collection(db, "protectionRequests"), where("userId", "==", auth.currentUser.uid), where("status", "==", "pending"));
          const snap = await getDocs(q);
          if (!snap.empty) setAlreadyRequested(true);
        }
      } catch (e) { console.log(e); }
      setChecking(false);
    };
    checkPermission();
  }, []);

  // 2. User anaomba ruhusa kwa Admin - sio kuwasha moja kwa moja
  const requestPermission = async () => {
    if (!emailKulindwa.trim() || !nambaKulindwa.trim()) {
      setMsg("Jaza Email ya kulindwa na Namba ya kulindwa kwanza");
      return;
    }
    if (!auth.currentUser) { setMsg("Tafadhali ingia kwanza"); return; }
    setLoading(true);
    try {
      await addDoc(collection(db, "protectionRequests"), {
        userId: auth.currentUser.uid,
        userEmail: auth.currentUser.email || "",
        userName: auth.currentUser.displayName || auth.currentUser.email?.split("@")[0] || "Mtumiaji",
        emailKulindwa: emailKulindwa.trim(),
        emailDharura: emailDharura.trim(),
        nambaKulindwa: nambaKulindwa.trim(),
        nambaDharura: nambaDharura.trim(),
        status: "pending", // pending, approved, rejected
        createdAt: serverTimestamp(),
      });
      setAlreadyRequested(true);
      setMsg("Ombi limetumwa kwa Admin. Subiri akuruhusu - utapata taarifa ukiruhusiwa.");
    } catch (e) { console.error(e); setMsg("Imeshindikana kutuma ombi. Jaribu tena."); }
    finally { setLoading(false); }
  };

  // 3. Hii inafanya kazi TU kama Admin amemruhusu
  const save = async () => {
    if (!hasPermission) { setMsg("Huna ruhusa bado. Omba kwa Admin kwanza."); return; }
    if (!emailKulindwa.trim() || !nambaKulindwa.trim()) {
      setMsg("Jaza Email ya kulindwa na Namba ya kulindwa");
      return;
    }
    if (!auth.currentUser) { setMsg("Tafadhali ingia kwanza"); return; }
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
        approvedByAdmin: true,
        createdAt: serverTimestamp(),
      });
      const result = await sendRealAlert({
        userId: auth.currentUser.uid,
        type: "protection_activated",
        title: "Ulinzi umewashwa - Active Securing",
        message: `Ulinzi umewashwa kwa Email ${emailKulindwa.trim()} na Namba ${nambaKulindwa.trim()}. Kama kuna jaribio la kuingiliwa, utapata alert mara moja.`,
        toEmail: emailDharura.trim() || emailKulindwa.trim(),
        toPhone: nambaDharura.trim() || nambaKulindwa.trim(),
        userName: auth.currentUser.displayName || auth.currentUser.email?.split("@")[0] || "Mtumiaji",
      });
      if (result.email === "sent") {
        setMsg("Ulinzi umewashwa! Alert imetumwa ndani ya App NA Email imetumwa kwenye " + (emailDharura.trim() || emailKulindwa.trim()));
        setEmailKulindwa(""); setEmailDharura(""); setNambaKulindwa(""); setNambaDharura("");
      } else {
        setMsg("Ulinzi umewashwa ndani ya App, lakini Email haikutumwa. Angalia Template kwenye EmailJS.");
      }
    } catch (e) { console.error(e); setMsg("Imeshindikana kuwasha ulinzi. Jaribu tena."); }
    finally { setLoading(false); }
  };

  if (checking) return <div style={{ padding: 16, textAlign: "center" }}>Inaangalia ruhusa kutoka kwa Admin...</div>;

  return (
    <div style={{ padding: 16, maxWidth: 500, margin: "0 auto", paddingBottom: 80 }}>
      <h2>Weka Ulinzi - Active Securing</h2>
      <p>Linda Email na Namba yako dhidi ya Hackers. Ukiona hatari, utapata Alert ndani ya App NA Email nje ya mfumo.</p>

      {!hasPermission && (
        <div style={{ background: "#fef3c7", padding: 12, borderRadius: 8, marginBottom: 12, border: "1px solid #f59e0b" }}>
          <b>🔒 Unahitaji Ruhusa ya Admin</b>
          <p style={{ fontSize: 13, margin: "6px 0" }}>
            {alreadyRequested
              ? "Ombi lako limeshatumwa. Subiri Admin akuruhusu, ukiruhusiwa ukurasa huu utabadilika automatic."
              : "Jaza fomu hapa chini kisha bonyeza Omba Ruhusa. Admin atakagua na kukuruhusu."}
          </p>
        </div>
      )}
      {hasPermission && (
        <div style={{ background: "#dcfce7", padding: 12, borderRadius: 8, marginBottom: 12, border: "1px solid #16a34a" }}>
          <b>✅ Admin amekuruhusu - Unaweza kuwasha Ulinzi sasa</b>
        </div>
      )}

      <label>Email ya kulindwa</label>
      <input placeholder="Email ya kulindwa" value={emailKulindwa} onChange={(e) => setEmailKulindwa(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>Email ya dharura (ya kupokea alert)</label>
      <input placeholder="Email ya dharura" value={emailDharura} onChange={(e) => setEmailDharura(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>Namba ya kulindwa</label>
      <input placeholder="Namba ya kulindwa (mf. 0758...)" value={nambaKulindwa} onChange={(e) => setNambaKulindwa(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>Namba ya dharura (ya kupokea SMS)</label>
      <input placeholder="Namba ya dharura" value={nambaDharura} onChange={(e) => setNambaDharura(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      {!hasPermission ? (
        <button onClick={requestPermission} disabled={loading || alreadyRequested} style={{ padding: 12, width: "100%", background: alreadyRequested ? "#888" : "#f59e0b", color: "#fff", border: 0, borderRadius: 8, fontWeight: "bold" }}>
          {loading ? "Inatuma..." : alreadyRequested ? "Ombi Limeshatumwa - Subiri Admin" : "Omba Ruhusa kwa Admin"}
        </button>
      ) : (
        <button onClick={save} disabled={loading} style={{ padding: 12, width: "100%", background: loading ? "#888" : "#16a34a", color: "#fff", border: 0, borderRadius: 8, fontWeight: "bold" }}>
          {loading ? "Inawasha..." : "Washa Ulinzi"}
        </button>
      )}

      <p>{msg}</p>
      <p style={{ fontSize: 12, opacity: 0.7 }}>Free: Email 1 + Namba 1, Alert za ndani + Email nje. Premium: Email 3 + Namba 3, Alert za SMS + Email nje ya mfumo.</p>
      <button onClick={() => (window.location.href = "/dashboard")} style={{ padding: 10, width: "100%", background: "#eee", border: 0, borderRadius: 8, marginTop: 10 }}>
        Rudi Dashboard
      </button>
    </div>
  );
}
