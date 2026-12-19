import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../firebase";
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  getDoc,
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

function normalizePhone(raw: string) {
  let v = raw.replace(/\D/g, "");
  if (v.startsWith("0")) v = "255" + v.slice(1);
  if (v.startsWith("255") && v.length === 12) return "+" + v;
  return raw.trim();
}

function normalizeEmail(raw: string) {
  return raw.trim().toLowerCase();
}

export default function ProtectedContacts() {
  const [user, setUser] = useState<any>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [type, setType] = useState<"email" | "phone">("email");
  const [value, setValue] = useState("");
  const [label, setLabel] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [isPaid, setIsPaid] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let offContacts: (() => void) | null = null;
    let offUser: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (u: any) => {
      // Safisha listeners za zamani kabla ya kuanzisha mpya
      if (offContacts) offContacts();
      if (offUser) offUser();

      if (!u) {
        window.location.href = "/login";
        return;
      }
      setUser(u);
      setLoading(true);

      try {
        // 1. Contacts - soma za user huyu tu. Hii inahitaji rule ya firestore.rules - File 2
        const q = query(
          collection(db, "protectedContacts"),
          where("userId", "==", u.uid)
        );
        offContacts = onSnapshot(
          q,
          (snap) => {
            setContacts(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
            );
            setLoading(false);
          },
          (err) => {
            // Kama rule haijawekwa bado, usi-crash App - onyesha ujumbe
            setMsg("Permission denied: weka firestore.rules ya protectedContacts kwanza. " + err.message);
            setLoading(false);
          }
        );
      } catch (e: any) {
        setMsg("Imeshindikana kusoma contacts: " + e.message);
        setLoading(false);
      }

      try {
        // 2. Paid check - soma users/{uid} mara moja, sio onSnapshot ya kudumu
        // Kama doc haipo, ni FREE - sio error
        const snap = await getDoc(doc(db, "users", u.uid));
        const d: any = snap.exists() ? snap.data() : {};
        // Inasoma fields zote zinazoweza kutumika kwenye payment system yako - bila kuivunja
        setIsPaid(
          d.plan === "paid" ||
            d.isPaid === true ||
            d.subscriptionStatus === "active" ||
            d.paymentStatus === "paid" ||
            d.isPremium === true
        );
      } catch {
        // Kama huna ruhusa ya kusoma users, tulia - ni FREE
        setIsPaid(false);
      }
    });

    return () => {
      unsubAuth();
      if (offContacts) offContacts();
      if (offUser) offUser();
    };
  }, []);

  const emailCount = contacts.filter((c) => c.type === "email").length;
  const phoneCount = contacts.filter((c) => c.type === "phone").length;
  const maxEmail = isPaid ? 5 : 1;
  const maxPhone = isPaid ? 5 : 1;
  const limitReached =
    type === "email" ? emailCount >= maxEmail : phoneCount >= maxPhone;
  // Sheria ya mwisho: Free = live check 3, Paid = live check 10 kila siku - Nje + Ndani kwa wote
  const maxLiveChecks = isPaid ? 10 : 3;

  async function saveContact() {
    setMsg("");
    if (!user) {
      setMsg("Tafadhali login kwanza");
      return;
    }
    const cleanValue =
      type === "email" ? normalizeEmail(value) : normalizePhone(value);
    const cleanLabel = label.trim();

    if (!cleanValue || !cleanLabel) {
      setMsg("Jaza label na value kwanza");
      return;
    }
    if (!editId && limitReached) {
      setMsg(
        `Limit imefika. ${isPaid ? "Futa moja ya zamani." : "Upgrade to Paid kupata 5 emails + 5 phones."}`
      );
      return;
    }
    if (type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanValue)) {
      setMsg("Email sio sahihi");
      return;
    }
    if (type === "phone" && cleanValue.replace(/\D/g, "").length < 12) {
      setMsg("Namba sio sahihi - mf: 0758123456");
      return;
    }

    try {
      if (editId) {
        await updateDoc(doc(db, "protectedContacts", editId), {
          type,
          value: cleanValue,
          label: cleanLabel,
          updatedAt: serverTimestamp(),
        } as any);
        setMsg("✅ Imebadilishwa");
      } else {
        const ref = await addDoc(collection(db, "protectedContacts"), {
          userId: user.uid,
          type,
          value: cleanValue,
          label: cleanLabel,
          isActive: true,
          // Toggle defaults - zinaheshimiwa na Cloud Function
          emailAlerts: true,
          smsAlerts: true,
          liveCheckCount: 0,
          lastLiveCheck: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        } as any);

        // Notification ya kweli - NDANI + NJE
        // Cloud Function itaisoma hii na kutuma Email halisi + SMS halisi automatic
        // kwa contacts zote active, kulingana na live check
        await addDoc(collection(db, "notifications"), {
          userId: user.uid,
          type: "protected_contact_added",
          title: "Protected Contact Mpya Imeongezwa",
          message: `Umeongeza ${cleanLabel} (${cleanValue}) kama Protected Contact. Mfumo uta-access email na namba yako live, ukipata hatari utapata notification NDANI ya App na NJE kwenye Email / Namba halisi. Free: live check 3, Paid: live check 10 kila siku.`,
          contactId: ref.id,
          contactType: type,
          contactValue: cleanValue,
          isRead: false,
          delivery: "inapp_and_external", // Nje + Ndani kwa wote
          externalStatus: "pending",
          createdAt: serverTimestamp(),
        } as any);

        setMsg("✅ Imeongezwa + Alert imetumwa NDANI na NJE");
      }
      setValue("");
      setLabel("");
      setEditId(null);
    } catch (e: any) {
      // Error ya kawaida ni permission-denied kama rules hazijawekwa
      if (e?.code === "permission-denied") {
        setMsg("Permission denied - weka firestore.rules ya protectedContacts kwanza, ndipo ujaribu tena.");
      } else {
        setMsg("Imeshindikana: " + e.message);
      }
    }
  }

  async function toggle(
    id: string,
    field: "isActive" | "emailAlerts" | "smsAlerts",
    val: boolean
  ) {
    try {
      await updateDoc(doc(db, "protectedContacts", id), {
        [field]: !val,
        updatedAt: serverTimestamp(),
      } as any);
    } catch (e: any) {
      setMsg("Imeshindikana kubadilisha: " + e.message);
    }
  }

  async function remove(id: string) {
    if (!confirm("Futa hii contact?")) return;
    try {
      await deleteDoc(doc(db, "protectedContacts", id));
    } catch (e: any) {
      setMsg("Imeshindikana kufuta: " + e.message);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white p-4 max-w-2xl mx-auto">
        <p className="text-zinc-400">Inapakia...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white p-4 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold">Protected Contacts</h1>
      <p className="text-zinc-400 text-sm mt-1">
        Mfumo una-access email na namba yako live, unahakikisha hakuna hatari.
        Ukipata hatari, unapata notification NDANI ya App na NJE kwenye Email /
        Namba halisi.
      </p>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3 mt-3 text-sm">
        <p>
          Plan yako: <b>{isPaid ? "PAID" : "FREE"}</b> — Live checks:{" "}
          <b>{maxLiveChecks} {isPaid ? "kila siku" : ""}</b>
        </p>
        <p className="text-zinc-400 mt-1">
          {isPaid
            ? "Paid: live check 10 kila siku - Nje + Ndani."
            : "Free: live check 3 - Nje + Ndani. Upgrade to Paid kupata 10 kila siku + 5 emails + 5 phones."}
        </p>
      </div>

      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 mt-4">
        <p className="text-sm text-zinc-300">
          Emails {emailCount}/{maxEmail} • Phones {phoneCount}/{maxPhone}
        </p>
        {limitReached && (
          <p className="text-red-400 text-sm mt-1">
            Limit imefika kwa {type}. Upgrade to Paid au futa moja ya zamani.
          </p>
        )}

        <div className="flex gap-2 mt-3">
          <button
            type="button"
            onClick={() => setType("email")}
            className={`px-3 py-2 rounded-xl ${
              type === "email" ? "bg-red-600" : "bg-zinc-800"
            }`}
          >
            Email
          </button>
          <button
            type="button"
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
          className="w-full bg-zinc-800 rounded-xl p-3 mt-3 text-white"
        />
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={type === "email" ? "mf: jina@gmail.com" : "mf: 0758..."}
          className="w-full bg-zinc-800 rounded-xl p-3 mt-3 text-white"
        />
        <button
          type="button"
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
            <p className="text-zinc-300 break-all">{c.value}</p>
            <div className="flex flex-wrap gap-2 mt-3 text-sm">
              <button
                type="button"
                onClick={() => toggle(c.id!, "isActive", c.isActive)}
                className="bg-zinc-800 px-3 py-1 rounded-lg"
              >
                {c.isActive ? "Active ✅" : "Off ❌"}
              </button>
              <button
                type="button"
                onClick={() => toggle(c.id!, "emailAlerts", c.emailAlerts)}
                className="bg-zinc-800 px-3 py-1 rounded-lg"
              >
                Email Alerts: {c.emailAlerts ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={() => toggle(c.id!, "smsAlerts", c.smsAlerts)}
                className="bg-zinc-800 px-3 py-1 rounded-lg"
              >
                SMS Alerts: {c.smsAlerts ? "ON" : "OFF"}
              </button>
              <button
                type="button"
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
                type="button"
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
