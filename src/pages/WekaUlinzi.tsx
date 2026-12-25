import { useState, useEffect } from "react";
import { useLanguage } from "../context/LanguageContext";
import { addDoc, collection, serverTimestamp, query, where, onSnapshot } from "firebase/firestore";
import { db, auth } from "../firebase";

export default function WekaUlinzi() {
  const { t } = useLanguage();
  const [emailKulindwa, setEmailKulindwa] = useState("");
  const [emailDharura, setEmailDharura] = useState("");
  const [nambaKulindwa, setNambaKulindwa] = useState("");
  const [nambaDharura, setNambaDharura] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [alreadyRequested, setAlreadyRequested] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [activeInfo, setActiveInfo] = useState<any>(null);

  // Mfumo unasikiliza LIVE - ombi likikubaliwa na Mfumo, ukurasa unabadilika wenyewe
  useEffect(() => {
    if (!auth.currentUser) { setChecking(false); return; }
    const uid = auth.currentUser.uid;

    const qReq = query(collection(db, "protectionRequests"), where("userId", "==", uid));
    const unsubReq = onSnapshot(qReq, (snap) => {
      const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() as any }));
      if (docs.some((d) => d.status === "pending")) setAlreadyRequested(true);
    });

    const qActive = query(collection(db, "protectedAccounts"), where("userId", "==", uid), where("status", "==", "active"));
    const unsubActive = onSnapshot(qActive, (snap) => {
      if (!snap.empty) {
        setIsActive(true);
        setActiveInfo(snap.docs[0].data());
      }
      setChecking(false);
    });

    return () => { unsubReq(); unsubActive(); };
  }, []);

  // User anajaza fomu mara 1 tu - baada ya hapo Mfumo unafanya mengine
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
        emailKulindwa: emailKulindwa.trim().toLowerCase(),
        emailsToProtect: [emailKulindwa.trim().toLowerCase()],
        emailDharura: emailDharura.trim().toLowerCase(),
        emergencyEmail: emailDharura.trim().toLowerCase(),
        nambaKulindwa: nambaKulindwa.trim(),
        nambaDharura: nambaDharura.trim(),
        status: "pending",
        createdAt: serverTimestamp(),
      });
      setAlreadyRequested(true);
      setMsg("Ombi limetumwa. Mfumo unahakiki - ukurasa huu utabadilika wenyewe ukiruhusiwa, huna haja ya kubonyeza tena.");
    } catch (e) { console.error(e); setMsg("Imeshindikana kutuma ombi. Jaribu tena."); }
    finally { setLoading(false); }
  };

  if (checking) return <div style={{ padding: 16, textAlign: "center" }}>{t("Mfumo unahakiki ulinzi wako...")}</div>;

  if (isActive) {
    return (
      <div style={{ padding: 16, maxWidth: 500, margin: "0 auto", paddingBottom: 80 }}>
        <h2>{t("Weka Ulinzi - Active Securing")}</h2>
        <div style={{ background: "#dcfce7", padding: 12, borderRadius: 8, marginBottom: 12, border: "1px solid #16a34a" }}>
          <b>✅ Ulinzi ACTIVE - Mfumo unafanya kazi AUTO</b>
          <p style={{ fontSize: 13, margin: "6px 0" }}>Mfumo umekubali ombi lako. Kuanzia sasa, Mfumo utarekodi tahadhari ndani ya App na kujaribu kutuma Email kwa {activeInfo?.emailDharura || activeInfo?.emergencyEmail || emailDharura || "Email ya Dharura"} tukio la usalama likitokea (kifaa kipya / eneo jipya / majaribio mengi). Huna haja ya kubonyeza chochote tena.</p>
        </div>
        <p><b>{t("Email inayolindwa:")}</b> {activeInfo?.emailKulindwa || activeInfo?.emailsToProtect?.join(", ") || "-"}</p>
        <p><b>{t("Namba inayolindwa:")}</b> {activeInfo?.nambaKulindwa || "-"}</p>
        <p><b>{t("Email ya Dharura:")}</b> {activeInfo?.emailDharura || activeInfo?.emergencyEmail || "-"}</p>
        <p style={{ fontSize: 12, opacity: 0.7 }}>Sender wa Alerts: SimuSalama System (Mfumo Otomatiki, sio mtu).</p>
        <button onClick={() => (window.location.href = "/dashboard")} style={{ padding: 10, width: "100%", background: "#eee", border: 0, borderRadius: 8, marginTop: 10 }}>
          Rudi Dashboard
        </button>
      </div>
    );
  }

  return (
    <div style={{ padding: 16, maxWidth: 500, margin: "0 auto", paddingBottom: 80 }}>
      <h2>{t("Weka Ulinzi - Active Securing")}</h2>
      <p>{t("Linda Email na Namba yako dhidi ya vitisho. Mfumo unaweza kurekodi tahadhari ndani ya App na kujaribu kutuma Email kulingana na usanidi uliopo. SMS bado haijawashwa; itaunganishwa baada ya kuweka API key salama ya mtoa huduma.")}</p>

      <div style={{ background: "#fef3c7", padding: 12, borderRadius: 8, marginBottom: 12, border: "1px solid #f59e0b" }}>
        <b>🔒 Mfumo Unahakiki Ulinzi Wako</b>
        <p style={{ fontSize: 13, margin: "6px 0" }}>
          {alreadyRequested
            ? "Ombi lako limeshatumwa. Mfumo unahakiki - ukiruhusiwa ukurasa huu utabadilika wenyewe kuwa ACTIVE - huna haja ya kubonyeza tena."
            : "Jaza fomu hapa chini kisha bonyeza Washa Ulinzi. Mfumo utahakiki na kukuruhusu."}
        </p>
      </div>

      <label>{t("Email ya kulindwa")}</label>
      <input placeholder="Email ya kulindwa" value={emailKulindwa} onChange={(e) => setEmailKulindwa(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>{t("Email ya dharura (ya kupokea alert)")}</label>
      <input placeholder="Email ya dharura" value={emailDharura} onChange={(e) => setEmailDharura(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>{t("Namba ya kulindwa")}</label>
      <input placeholder="Namba ya kulindwa (mf. 0758...)" value={nambaKulindwa} onChange={(e) => setNambaKulindwa(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <label>{t("Namba ya dharura (ya kupokea SMS)")}</label>
      <input placeholder="Namba ya dharura" value={nambaDharura} onChange={(e) => setNambaDharura(e.target.value)} style={{ display: "block", width: "100%", marginBottom: 8, padding: 10, border: "1px solid #ccc", borderRadius: 8 }} />

      <button onClick={requestPermission} disabled={loading || alreadyRequested} style={{ padding: 12, width: "100%", background: alreadyRequested ? "#888" : "#f59e0b", color: "#fff", border: 0, borderRadius: 8, fontWeight: "bold" }}>
        {loading ? "Inatuma..." : alreadyRequested ? "Ombi Limeshatumwa - Mfumo Unahakiki" : "Washa Ulinzi - Mfumo Utahakiki"}
      </button>

      <p>{msg}</p>
      <p style={{ fontSize: 12, opacity: 0.7 }}>Free: Email 1 + Namba 1. Premium: Email 3 + Namba 3. Uwasilishaji wa SMS haujawezeshwa bado; hautatumwa hadi huduma ya SMS iunganishwe na kuthibitishwa.</p>
      <button onClick={() => (window.location.href = "/dashboard")} style={{ padding: 10, width: "100%", background: "#eee", border: 0, borderRadius: 8, marginTop: 10 }}>
        Rudi Dashboard
      </button>
    </div>
  );
}
