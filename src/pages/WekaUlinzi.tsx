import { useState, useEffect } from "react";
import { addDoc, collection, serverTimestamp, doc, getDoc, query, where, getDocs, onSnapshot } from "firebase/firestore";
import { db, auth } from "../firebase";

export default function WekaUlinzi() {
  const [emailKulindwa, setEmailKulindwa] = useState("");
  const [emailDharura, setEmailDharura] = useState("");
  const [nambaKulindwa, setNambaKulindwa] = useState("");
  const [nambaDharura, setNambaDharura] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [alreadyRequested, setAlreadyRequested] = useState(false);
  // UKWELI: Ulinzi ACTIVE unatoka kwa Mfumo (protectedAccounts), sio kwa kubonyeza mara ya pili
  const [isActive, setIsActive] = useState(false);
  const [activeInfo, setActiveInfo] = useState<any>(null);

  // UKWELI: Sikiliza LIVE - Admin akikubali, ukurasa unabadilika wenyewe, bila refresh, bila kubonyeza tena
  useEffect(() => {
    if (!auth.currentUser) { setChecking(false); return; }
    const uid = auth.currentUser.uid;

    // 1. Angalia kama tayari ana ombi la pending
    const qReq = query(collection(db, "protectionRequests"), where("userId", "==", uid));
    const unsubReq = onSnapshot(qReq, (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() as any }));
      if (docs.some((d) => d.status === "pending")) setAlreadyRequested(true);
    });

    // 2. Angalia kama ana Ulinzi ACTIVE - hii inaandikwa na Admin akikubali (CommandCenter)
    const qActive = query(collection(db, "protectedAccounts"), where("userId", "==", uid), where("status", "==", "active"));
    const unsubActive = onSnapshot(qActive, (snap) => {
      if (!snap.empty) {
        const data = snap.docs[0].data();
        setIsActive(true);
        setActiveInfo(data);
        setChecking(false);
      } else {
        setChecking(false);
      }
    });

    // 3. Fallback: Angalia users.protectionApproved pia (kwa waliokubaliwa zamani)
    getDoc(doc(db, "users", uid)).then((userDoc) => {
      if (userDoc.exists() && userDoc.data().protectionApproved === true && !isActive) {
        // Kama Admin alikubali zamani lakini hakuna protectedAccounts, bado ona kama ana ruhusa
      }
    }).catch(() => {});

    return () => { unsubReq(); unsubActive(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // User anajituma ombi MARA 1 tu - baada ya hapo anasubiri, Mfumo unafanya mengine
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
        emailsToProtect: [emailKulindwa.trim()],
        emailDharura: emailDharura.trim(),
        emergencyEmail: emailDharura.trim(),
        nambaKulindwa: nambaKulindwa.trim(),
        nambaDharura: nambaDharura.trim(),
        status: "pending",
        createdAt: serverTimestamp(),
      });
      setAlreadyRequested(true);
      setMsg("Ombi limetumwa kwa Admin. Subiri akuruhusu - ukurasa huu utabadilika wenyewe ukiruhusiwa, huna haja ya kubonyeza tena.");
    } catch (e) { console.error(e); setMsg("Imeshindikana kutuma ombi. Jaribu tena."); }
    finally { setLoading(false); }
  };

  if (checking) return <div style={{ padding: 16, textAlign: "center" }}>Inaangalia ruhusa kutoka kwa Admin...</div>;

  // UKWELI: Kama Ulinzi ni ACTIVE, onyesha tu - hakuna button ya kuwasha tena
  if (isActive) {
    return (
      <div style={{ padding: 16, maxWidth: 500, margin: "0 auto", paddingBottom: 80 }}>
        <h2>Weka Ulinzi - Active Securing</h2>
        <div style={{ background: "#dcfce7", padding: 12, borderRadius: 8, marginBottom: 12, border: "1px solid #16a34a" }}>
          <b>✅ Ulinzi ACTIVE - Mfumo unafanya kazi AUTO</b>
          <p style={{ fontSize: 13, margin: "6px 0" }}>Admin alishakubali ombi lako. Kuanzia sasa, Mfumo wenyewe utakutumia Alert ndani ya App + Email kwa {activeInfo?.emailDharura || activeInfo?.emergencyEmail || emailDharura || "Email ya Dharura"} tukio la usalama likitokea (kifaa kipya / eneo jipya / majaribio mengi). Huna haja ya kubonyeza chochote tena.</p>
        </div>
        <p><b>Email inayolindwa:</b> {activeInfo?.emailKulindwa || activeInfo?.emailsToProtect?.join(", ") || "-"}</p>
        <p><b>Namba inayolindwa:</b> {activeInfo?.nambaKulindwa || "-"}</p>
        <p><b>Email ya Dharura:</b> {activeInfo?.emailDharura || activeInfo?.emergencyEmail || "-"}</p>
        <p style={{ fontSize: 12, opacity: 0.7 }}>Sender wa Alerts: SimuSalama System (Mfumo Otomatiki, sio Admin).</p>
        <button onClick={() => (window.location.href = "/dashboard")} style={{ padding: 10, width: "100%", background: "#eee", border: 0, borderRadius: 8, marginTop: 10 }}>
          Rudi Dashboard
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: 16, maxWidth: 500, margin: "0 auto", paddingBottom: 80 }}>
      <h2>Weka Ulinzi - Active Securing</h2>
      <p>Linda Email na Namba yako dhidi ya Hackers. Ukiona hatari, utapata Alert ndani ya App NA Email nje ya mfumo - kutoka kwa Mfumo wenyewe.</p>

      <div style={{ background: "#fef3c7", padding: 12, borderRadius: 8, marginBottom: 12, border: "1px solid #f59e0b" }}>
        <b>🔒 Unahitaji Ruhusa ya Admin</b>
        <p style={{ fontSize: 13, margin: "6px 0" }}>
          {alreadyRequested
            ? "Ombi lako limeshatumwa. Subiri Admin akuruhusu, ukiruhusiwa ukurasa huu utabadilika wenyewe kuwa ACTIVE - huna haja ya kubonyeza tena."
            : "Jaza fomu hapa chini kisha bonyeza Omba Ruhusa. Admin atakagua na kukuruhusu."}
        </p>
      </div>

      <label>Email ya kulindwa</label>
      <input placeholder="Email ya kulindwa" value={emailKulindwa} onChange={(e) => setEmailKulindwa(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>Email ya dharura (ya kupokea alert)</label>
      <input placeholder="Email ya dharura" value={emailDharura} onChange={(e) => setEmailDharura(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>Namba ya kulindwa</label>
      <input placeholder="Namba ya kulindwa (mf. 0758...)" value={nambaKulindwa} onChange={(e) => setNambaKulindwa(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>Namba ya dharura (ya kupokea SMS)</label>
      <input placeholder="Namba ya dharura" value={nambaDharura} onChange={(e) => setNambaDharura(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <button onClick={requestPermission} disabled={loading || alreadyRequested} style={{ padding: 12, width: "100%", background: alreadyRequested ? "#888" : "#f59e0b", color: "#fff", border: 0, borderRadius: 8, fontWeight: "bold" }}>
        {loading ? "Inatuma..." : alreadyRequested ? "Ombi Limeshatumwa - Subiri Admin" : "Omba Ruhusa kwa Admin"}
      </button>

      <p>{msg}</p>
      <p style={{ fontSize: 12, opacity: 0.7 }}>Free: Email 1 + Namba 1, Alert za ndani + Email nje. Premium: Email 3 + Namba 3, Alert za SMS + Email nje ya mfumo.</p>
      <button onClick={() => (window.location.href = "/dashboard")} style={{ padding: 10, width: "100%", background: "#eee", border: 0, borderRadius: 8, marginTop: 10 }}>
        Rudi Dashboard
      </button>
    </div>
  );
}
