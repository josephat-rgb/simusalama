import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";

type Contact = {
  id?: string;
  userId: string;
  type: "email" | "phone";
  value: string;
  label: string;
  isActive: boolean;
  emailAlerts: boolean;
  smsAlerts: boolean;
  createdAt: any;
};

export default function ProtectedContacts() {
  const [user, setUser] = useState<any>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [type, setType] = useState<"email" | "phone">("email");
  const [value, setValue] = useState("");
  const [label, setLabel] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [isPaid, setIsPaid] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u: any) => {
      if (!u) {
        window.location.href = "/login";
        return;
      }
      setUser(u);
      const q = query(
        collection(db, "protectedContacts"),
        where("userId", "==", u.uid)
      );
      const off1 = onSnapshot(q, (snap) => {
        setContacts(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
        );
      });
      const off2 = onSnapshot(doc(db, "users", u.uid), (snap) => {
        const d: any = snap.data() || {};
        setIsPaid(
          d.plan === "paid" || d.isPaid === true || d.subscriptionStatus === "active"
        );
      });
      return () => {
        off1();
        off2();
      };
    });
    return () => unsub();
  }, []);

  const emailCount = contacts.filter((c) => c.type === "email").length;
  const phoneCount = contacts.filter((c) => c.type === "phone").length;
  const maxEmail = isPaid ? 5 : 1;
  const maxPhone = isPaid ? 5 : 1;
  const limitReached =
    type === "email" ? emailCount >= maxEmail : phoneCount >= maxPhone;

  async function saveContact() {
    setMsg("");
    if (!value.trim() || !label.trim()) {
      setMsg("Jaza label na value kwanza");
      return;
    }
    if (!editId && limitReached) {
      setMsg(
        "Limit imefika. Upgrade to Paid kupata 5 emails + 5 phones."
      );
      return;
    }
    if (type === "email" && !value.includes("@")) {
      setMsg("Email sio sahihi");
      return;
    }
    try {
      if (editId) {
        await updateDoc(doc(db, "protectedContacts", editId), {
          type,
          value: value.trim(),
          label: label.trim(),
        } as any);
        setMsg("✅ Imebadilishwa");
      } else {
        const ref = await addDoc(collection(db, "protectedContacts"), {
          userId: user.uid,
          type,
          value: value.trim(),
          label: label.trim(),
          isActive: true,
          emailAlerts: type === "email",
          smsAlerts: type === "phone",
          createdAt: serverTimestamp(),
        } as any);

        // Alert ya kweli - inatengeneza notification kwenye notifications
        // Cloud Function itaisoma na kutuma Email/SMS halisi automatic
        await addDoc(collection(db, "notifications"), {
          userId: user.uid,
          type: "protected_contact_added",
          title: "Protected Contact Mpya Imeongezwa",
          message: `Umeongeza ${label} (${value}) kama Protected Contact. Alerts zitatumwa hapa automatic.`,
          contactId: ref.id,
          contactType: type,
          contactValue: value.trim(),
          isRead: false,
          externalStatus: "pending",
          createdAt: serverTimestamp(),
        } as any);

        setMsg("✅ Imeongezwa + Alert ya kweli imetumwa kwenye notifications");
      }
      setValue("");
      setLabel("");
      setEditId(null);
    } catch (e: any) {
      setMsg("Imeshindikana: " + e.message);
    }
  }

  async function toggle(
    id: string,
    field: "isActive" | "emailAlerts" | "smsAlerts",
    val: boolean
  ) {
    await updateDoc(doc(db, "protectedContacts", id), {
      [field]: !val,
    } as any);
  }

  async function remove(id: string) {
    if (!confirm("Futa hii contact?")) return;
    await deleteDoc(doc(db, "protectedContacts", id));
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white p-4 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold">Protected Contacts</h1>
      <p className="text-zinc-400 text-sm mt-1">
        Alerts zitatumwa automatic kwenye hizi email / namba halisi.
      </p>

      {!isPaid && (
        <p className="bg-yellow-900/30 border border-yellow-700 rounded-xl p-3 mt-3 text-sm">
          FREE PLAN: In-app notification tu. Upgrade to Paid kupata Email
          &amp; SMS alerts halisi.
        </p>
      )}
      {isPaid && (
        <p className="bg-green-900/30 border border-green-700 rounded-xl p-3 mt-3 text-sm">
          PAID PLAN: In-app + Email + SMS halisi kwa contacts zote active.
        </p>
      )}

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mt-4">
        <p className="text-sm text-zinc-300">
          Plan yako: <b>{isPaid ? "PAID" : "FREE"}</b> — Emails {emailCount}/
          {maxEmail} • Phones {phoneCount}/{maxPhone}
        </p>
        {limitReached && (
          <p className="text-red-400 text-sm mt-1">
            Limit imefika kwa {type}. Upgrade to Paid au futa moja ya zamani.
          </p>
        )}

        <div className="flex gap-2 mt-3">
          <button
            onClick={() => setType("email")}
            className={`px-3 py-2 rounded-xl ${
              type === "email" ? "bg-red-600" : "bg-zinc-800"
            }`}
          >
            Email
          </button>
          <button
            onClick={() => setType("phone")}
            className={`px-3 py-2 rounded-xl ${
              type === "phone" ? "bg-red-600" : "bg-zinc-800"
            }`}
          >
            Phone
          </button>
        </div>

        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Label mf: My Gmail / M-Pesa Number"
          className="w-full bg-zinc-800 rounded-xl p-3 mt-3"
        />
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={type === "email" ? "mf: jina@gmail.com" : "mf: 0758..."}
          className="w-full bg-zinc-800 rounded-xl p-3 mt-3"
        />
        <button
          onClick={saveContact}
          disabled={!editId && limitReached}
          className="w-full bg-red-600 py-3 rounded-xl mt-3 font-bold disabled:bg-zinc-700"
        >
          {editId ? "Save Edit" : "Ongeza Contact"}
        </button>
        {msg && <p className="text-sm mt-2">{msg}</p>}
      </div>

      <div className="mt-4 space-y-3">
        {contacts.map((c) => (
          <div
            key={c.id}
            className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4"
          >
            <p className="font-bold">
              {c.label} <span className="text-zinc-400 text-sm">({c.type})</span>
            </p>
            <p className="text-zinc-300">{c.value}</p>
            <div className="flex flex-wrap gap-2 mt-3 text-sm">
              <button
                onClick={() => toggle(c.id!, "isActive", c.isActive)}
                className="bg-zinc-800 px-3 py-1 rounded-lg"
              >
                {c.isActive ? "Active ✅" : "Off ❌"}
              </button>
              {c.type === "email" && (
                <button
                  onClick={() => toggle(c.id!, "emailAlerts", c.emailAlerts)}
                  className="bg-zinc-800 px-3 py-1 rounded-lg"
                >
                  Email Alerts: {c.emailAlerts ? "ON" : "OFF"}
                </button>
              )}
              {c.type === "phone" && (
                <button
                  onClick={() => toggle(c.id!, "smsAlerts", c.smsAlerts)}
                  className="bg-zinc-800 px-3 py-1 rounded-lg"
                >
                  SMS Alerts: {c.smsAlerts ? "ON" : "OFF"}
                </button>
              )}
              <button
                onClick={() => {
                  setEditId(c.id!);
                  setType(c.type);
                  setValue(c.value);
                  setLabel(c.label);
                }}
                className="bg-zinc-800 px-3 py-1 rounded-lg"
              >
                Edit
              </button>
              <button
                onClick={() => remove(c.id!)}
                className="bg-red-900 px-3 py-1 rounded-lg"
              >
                Futa
              </button>
            </div>
          </div>
        ))}
        {contacts.length === 0 && (
          <p className="text-zinc-500 text-center mt-6">
            Huna contact bado. Ongeza moja hapo juu.
          </p>
        )}
      </div>
    </div>
  );
}
