import { useState, useEffect } from "react";
import { collection, query, orderBy, onSnapshot, doc, updateDoc } from "firebase/firestore";
import { db } from "../firebase";
import SimuSalamaLoader from "./SimuSalamaLoader";

type ProtectionRequest = {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  emailKulindwa: string;
  emailDharura?: string;
  nambaKulindwa: string;
  nambaDharura?: string;
  status: "pending" | "approved" | "rejected" | "blocked";
  createdAt?: any;
};

export default function AdminProtectionRequests() {
  const [requests, setRequests] = useState<ProtectionRequest[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(collection(db, "protectionRequests"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setRequests(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
        setLoading(false);
      },
      (err) => {
        console.error("Kusoma maombi imeshindikana", err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const ruhusu = async (r: ProtectionRequest) => {
    try {
      await updateDoc(doc(db, "users", r.userId), {
        protectionApproved: true,
        blockedFromProtection: false,
      });
      await updateDoc(doc(db, "protectionRequests", r.id), {
        status: "approved",
      });
    } catch (e) {
      console.error(e);
      alert("Imeshindikana kumruhusu. Angalia Firestore Rules.");
    }
  };

  const zuia = async (r: ProtectionRequest) => {
    try {
      await updateDoc(doc(db, "users", r.userId), {
        protectionApproved: false,
        blockedFromProtection: true,
      });
      await updateDoc(doc(db, "protectionRequests", r.id), {
        status: "blocked",
      });
    } catch (e) {
      console.error(e);
      alert("Imeshindikana kumzuia. Angalia Firestore Rules.");
    }
  };

  const pending = requests.filter((r) => r.status === "pending");

  if (loading) {
    return (
      <div style={{ background: "#fff", padding: 16, borderRadius: 12, marginTop: 16 }}>
        <SimuSalamaLoader />
      </div>
    );
  }

  return (
    <div style={{ background: "#fff", padding: 16, borderRadius: 12, marginTop: 16, border: "1px solid #eee" }}>
      <h3>🛡️ Maombi ya Ulinzi</h3>
      <p>
        Yanayosubiri: <b>{pending.length}</b> | Jumla: {requests.length}
      </p>

      {requests.length === 0 && (
        <p>Hakuna ombi bado. User akituma ombi la kupewa ruhusa, litaonekana hapa mara moja.</p>
      )}

      {requests.map((r) => (
        <div
          key={r.id}
          style={{ border: "1px solid #ddd", padding: 12, borderRadius: 8, marginBottom: 10 }}
        >
          <b>{r.userName || "Mtumiaji"}</b> - {r.userEmail || "-"}
          <div style={{ fontSize: 13, margin: "6px 0", lineHeight: 1.6 }}>
            Email ya kulindwa: {r.emailKulindwa}
            <br />
            Namba ya kulindwa: {r.nambaKulindwa}
            <br />
            Email dharura: {r.emailDharura || "-"}
            <br />
            Namba dharura: {r.nambaDharura || "-"}
          </div>
          <div>
            Status:{" "}
            <b
              style={{
                color:
                  r.status === "pending"
                    ? "#f59e0b"
                    : r.status === "approved"
                    ? "#16a34a"
                    : "#dc2626",
              }}
            >
              {r.status}
            </b>
          </div>

          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button
              onClick={() => ruhusu(r)}
              style={{
                background: "#16a34a",
                color: "#fff",
                border: 0,
                padding: "10px 16px",
                borderRadius: 8,
                fontWeight: "bold",
                flex: 1,
                cursor: "pointer",
              }}
            >
              ✅ Ruhusu
            </button>
            <button
              onClick={() => zuia(r)}
              style={{
                background: "#dc2626",
                color: "#fff",
                border: 0,
                padding: "10px 16px",
                borderRadius: 8,
                fontWeight: "bold",
                flex: 1,
                cursor: "pointer",
              }}
            >
              🚫 Zuia
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
