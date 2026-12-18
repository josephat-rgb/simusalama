import { useEffect, useState } from "react";
import { collection, deleteDoc, doc, getDocs, updateDoc } from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { db, auth } from "../firebase";

const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";
const COLLECTION_NAMES = ["lostPhones", "foundPhones", "users", "blockedShops"] as const;
type CollectionName = typeof COLLECTION_NAMES[number];
type RecordMap = Record<CollectionName, any[]>;
type ChatMessage = { role: "user" | "ai"; text: string };
type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
  error?: { message?: string; status?: string };
};
type GeminiModelList = {
  models?: { name?: string; supportedGenerationMethods?: string[] }[];
  error?: { message?: string };
};
const FALLBACK_MODELS = ["gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-3.8-flash"];
let cachedModels: string[] | null = null;
let cachedModelsAt = 0;

const emptyRecords = (): RecordMap => ({
  lostPhones: [],
  foundPhones: [],
  users: [],
  blockedShops: [],
});

async function fetchAdminRecords() {
  const records = emptyRecords();
  const failures: { collection: CollectionName; message: string }[] = [];

  await Promise.all(COLLECTION_NAMES.map(async (name) => {
    try {
      const snapshot = await getDocs(collection(db, name));
      records[name] = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Admin Iris could not read "${name}"`, error);
      failures.push({ collection: name, message });
    }
  }));

  return { records, failures };
}

function toGeminiContext(records: RecordMap, failures: { collection: CollectionName; message: string }[]) {
  const locationFor = (phone: any) => phone.location || phone.lastLocation || phone.foundLocation || null;
  const caseList = [...records.lostPhones]
    .sort((a, b) => getTimestamp(b.updatedAt || b.lastSeen || b.createdAt) - getTimestamp(a.updatedAt || a.lastSeen || a.createdAt))
    .slice(0, 20)
    .map((phone) => ({
      ownerStatus: records.users.some((user) => user.id === phone.userId || user.id === phone.ownerId) ? "user record found" : "user record not found",
      brand: phone.brand || "",
      model: phone.model || phone.phoneModel || "",
      status: phone.status || "lost",
      location: locationFor(phone),
      hasGps: Number.isFinite(Number(phone.latitude ?? phone.lat))
        && Number.isFinite(Number(phone.longitude ?? phone.lng)),
      hasOwnerRecord: Boolean(phone.userId || phone.ownerId),
      lastSeen: dateValue(phone.lastSeen || phone.updatedAt || phone.createdAt),
    }));

  return {
    privacy: "Do not disclose personal data. User names, emails, phone numbers, IMEIs, user IDs, owner IDs, transaction IDs, and exact GPS coordinates are excluded.",
    totals: {
      lostPhoneRecords: records.lostPhones.length,
      foundPhoneRecords: records.foundPhones.length,
      users: records.users.length,
      blockedShops: records.blockedShops.filter((shop) => shop.blocked !== false).length,
      tracking: records.lostPhones.filter((phone) => phone.status === "tracking").length,
      recovered: records.lostPhones.filter((phone) => ["found", "recovered"].includes(phone.status)).length,
    },
    latest20LostPhoneCases: caseList,
    foundPhoneCases: records.foundPhones.map((phone) => ({
      brand: phone.brand || "",
      model: phone.model || phone.phoneModel || "",
      status: phone.status || "found",
      location: locationFor(phone),
    })),
    users: records.users.map((user) => ({
      role: user.role || "user",
      blocked: Boolean(user.blocked),
      hasLocation: Boolean(user.lastLocation || user.location || user.latitude || user.longitude),
    })),
    shops: records.blockedShops.map((shop) => ({
      blocked: shop.blocked !== false,
      hasName: Boolean(shop.name),
      hasLocation: Boolean(shop.location),
      hasReason: Boolean(shop.reason),
    })),
    dataUnavailable: failures.map(({ collection: name, message }) => ({ collection: name, message })),
  };
}

function getTimestamp(value: any): number {
  if (!value) return 0;
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function dateValue(value: any): string | null {
  const time = getTimestamp(value);
  return time ? new Date(time).toISOString() : null;
}

async function getAvailableFlashModels(apiKey: string): Promise<string[]> {
  if (cachedModels && Date.now() - cachedModelsAt < 5 * 60 * 1000) return cachedModels;
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(8000) },
    );
    const data = await response.json() as GeminiModelList;
    if (!response.ok || data.error) throw new Error(data.error?.message || `ListModels HTTP ${response.status}`);
    const available = (data.models || [])
      .filter((model) => model.name && model.supportedGenerationMethods?.includes("generateContent"))
      .map((model) => model.name!.replace(/^models\//, ""))
      .filter((name) => /flash/i.test(name) && !/image|tts|embedding/i.test(name));
    const preferred = available.sort((a, b) => {
      const priority = (name: string) => /flash-lite/i.test(name) ? 0
        : /gemini-3\.8-flash/i.test(name) ? 1 : 2;
      return priority(a) - priority(b);
    }).slice(0, 5);
    if (!preferred.length) throw new Error("No Flash models supporting generateContent were listed.");
    cachedModels = preferred;
    cachedModelsAt = Date.now();
    return preferred;
  } catch (error) {
    console.warn("Could not discover Gemini models; using current Flash fallbacks.", error);
    cachedModels = FALLBACK_MODELS;
    cachedModelsAt = Date.now();
    return FALLBACK_MODELS;
  }
}

async function callGemini(apiKey: string, prompt: string, availableModels?: Promise<string[]>): Promise<string> {
  const models = await (availableModels || getAvailableFlashModels(apiKey));
  const errors: string[] = [];

  for (const model of models) {
    let response: Response;
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.3, maxOutputTokens: 512 },
          }),
          signal: AbortSignal.timeout(8000),
        },
      );
    } catch (error) {
      console.error(`Gemini request failed for ${model}`, error);
      errors.push(`${model}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }

    let data: GeminiResponse;
    try {
      data = await response.json() as GeminiResponse;
    } catch (error) {
      console.error(`Gemini returned invalid JSON for ${model}`, error);
      errors.push(`${model}: response was not valid JSON (HTTP ${response.status})`);
      continue;
    }

    if (!response.ok || data.error) {
      console.error(`Gemini API error for ${model}`, data);
      errors.push(`${model}: ${data.error?.message || `HTTP ${response.status}`}`);
      continue;
    }

    const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
    if (text) return text;
    errors.push(`${model}: Google returned no text.`);
  }

  throw new Error(errors.join(" | ") || "No Gemini model returned a response.");
}

export default function AdminDashboard() {
  const [users, setUsers] = useState<any[]>([]);
  const [phones, setPhones] = useState<any[]>([]);
  const [tab, setTab] = useState<"users" | "phones" | "iris">("users");
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [apiKey, setApiKey] = useState(() => localStorage.getItem("IRIS_ADMIN_KEY") || "");
  const [question, setQuestion] = useState("");
  const [chat, setChat] = useState<ChatMessage[]>([
    { role: "ai", text: "Habari, mimi ni Iris Admin. Uliza kuhusu takwimu, kesi, watumiaji au maduka." },
  ]);
  const [irisLoading, setIrisLoading] = useState(false);
  const [collectionErrors, setCollectionErrors] = useState<{ collection: CollectionName; message: string }[]>([]);

  const loadData = async () => {
    const { records } = await fetchAdminRecords();
    setUsers(records.users);
    setPhones(records.lostPhones);
    setLoading(false);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (!user || user.email !== ADMIN_EMAIL) {
        window.location.href = "/login";
        return;
      }
      setIsAdmin(true);
      void loadData();
    });
    return () => unsub();
  }, []);

  const deletePhone = async (id: string) => {
    if (!confirm("Uhakika unataka kufuta hii simu?")) return;
    await deleteDoc(doc(db, "lostPhones", id));
    await loadData();
  };

  const toggleBlock = async (user: any) => {
    await updateDoc(doc(db, "users", user.id), { blocked: !user.blocked });
    await loadData();
  };

  const saveApiKey = () => {
    const key = apiKeyInput.trim();
    if (!key) return alert("Weka Gemini API Key kwanza");
    localStorage.setItem("IRIS_ADMIN_KEY", key);
    cachedModels = null;
    cachedModelsAt = 0;
    setApiKey(key);
    setApiKeyInput("");
  };

  const askIris = async (text: string) => {
    const request = text.trim();
    if (!request || !apiKey || irisLoading) return;
    setQuestion("");
    setChat((previous) => [...previous, { role: "user", text: request }]);
    setIrisLoading(true);
    try {
      const availableModels = getAvailableFlashModels(apiKey);
      const { records, failures } = await fetchAdminRecords();
      setCollectionErrors(failures);
      const context = toGeminiContext(records, failures);
      const prompt = [
        "You are Iris, an administrator's practical assistant for the SIMU YANGU phone-safety system.",
        "Answer naturally in Swahili. Use the current Firestore context to answer any question about system data. Be clear about missing or unreadable data and never invent facts.",
        "You can analyze and recommend actions, but do not claim to have changed Firestore data.",
        "For greetings, respond naturally without requiring system data.",
        `Current system data (JSON): ${JSON.stringify(context)}`,
        `Admin question: ${request}`,
      ].join("\n\n");
      const answer = await callGemini(apiKey, prompt, availableModels);
      setChat((previous) => [...previous, { role: "ai", text: answer }]);
    } catch (error) {
      console.error("Admin Iris failed", error);
      const message = error instanceof Error ? error.message : String(error);
      setChat((previous) => [...previous, { role: "ai", text: `Iris imeshindwa: ${message}` }]);
    } finally {
      setIrisLoading(false);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    window.location.href = "/login";
  };

  if (loading) return <div className="p-6 text-center">Inapakia Admin...</div>;
  if (!isAdmin) return <div className="p-6 text-center text-red-600 font-bold">Huna ruhusa. Hii ni kwa Admin tu.</div>;

  return (
    <div className="min-h-screen bg-white p-4">
      <div className="max-w-3xl mx-auto">
        <div className="flex justify-between items-center mt-4">
          <h1 className="text-2xl font-bold text-blue-900">Admin - Simu Yangu</h1>
          <button onClick={handleLogout} className="bg-red-600 text-white px-4 py-2 rounded-xl font-bold text-sm">Toka</button>
        </div>

        <div className="grid grid-cols-2 gap-3 mt-5">
          <div className="bg-blue-50 rounded-2xl p-4 text-center shadow">
            <p className="text-3xl font-bold text-blue-900">{users.length}</p>
            <p className="text-sm text-gray-500">Watumiaji</p>
          </div>
          <div className="bg-blue-50 rounded-2xl p-4 text-center shadow">
            <p className="text-3xl font-bold text-blue-900">{phones.length}</p>
            <p className="text-sm text-gray-500">Simu Zilizoripotiwa</p>
          </div>
        </div>

        <div className="flex gap-2 mt-5">
          <button onClick={() => setTab("users")} className={`flex-1 py-3 rounded-xl font-bold ${tab === "users" ? "bg-blue-700 text-white" : "bg-gray-100"}`}>Watumiaji</button>
          <button onClick={() => setTab("phones")} className={`flex-1 py-3 rounded-xl font-bold ${tab === "phones" ? "bg-blue-700 text-white" : "bg-gray-100"}`}>Simu</button>
          <button onClick={() => setTab("iris")} className={`flex-1 py-3 rounded-xl font-bold ${tab === "iris" ? "bg-red-600 text-white" : "bg-gray-100"}`}>Iris Admin</button>
        </div>

        {tab !== "iris" && <div className="mt-4 space-y-3">
          {tab === "users" && users.map((u) => (
            <div key={u.id} className="bg-blue-50 rounded-2xl p-4 shadow flex justify-between items-center">
              <div>
                <p className="font-bold">{u.name || "Hana jina"}</p>
                <p className="text-sm text-gray-500">{u.email}</p>
                <p className="text-sm text-gray-500">{u.phone}</p>
                {u.blocked && <p className="text-red-600 text-xs font-bold">AMEFUNGWA</p>}
              </div>
              <button onClick={() => toggleBlock(u)} className={`px-3 py-2 rounded-xl text-white text-sm font-bold ${u.blocked ? "bg-green-600" : "bg-red-600"}`}>
                {u.blocked ? "Fungua" : "Fungia"}
              </button>
            </div>
          ))}

          {tab === "phones" && phones.map((p) => (
            <div key={p.id} className="bg-blue-50 rounded-2xl p-4 shadow flex justify-between items-center">
              <div>
                <p className="font-bold">{p.brand || ""} {p.model || "Simu"}</p>
                <p className="text-sm text-gray-500">IMEI: {p.imei || ""}</p>
                <p className="text-sm text-gray-500">Mahali: {p.location || ""}</p>
                <p className="text-sm text-gray-500">Mmiliki: {p.userEmail || p.userId || p.ownerId || ""}</p>
                <p className="text-sm text-gray-500">Status: {p.status || "lost"}</p>
              </div>
              <button onClick={() => deletePhone(p.id)} className="bg-red-600 text-white px-3 py-2 rounded-xl text-sm font-bold">Futa</button>
            </div>
          ))}

          {tab === "users" && users.length === 0 && <p className="text-center text-gray-500">Hakuna watumiaji bado</p>}
          {tab === "phones" && phones.length === 0 && <p className="text-center text-gray-500">Hakuna simu zilizoripotiwa bado</p>}
        </div>}

        {tab === "iris" && (
          <section className="mt-5 bg-zinc-900 text-white border border-red-700 rounded-2xl overflow-hidden">
            <h2 className="bg-red-600 p-4 text-lg font-bold">Iris Admin</h2>
            {!apiKey ? (
              <div className="p-4">
                <p className="text-sm text-gray-300">Weka Gemini API Key. Itahifadhiwa kwenye localStorage ya kifaa hiki pekee.</p>
                <input type="password" value={apiKeyInput} onChange={(event) => setApiKeyInput(event.target.value)} onKeyDown={(event) => event.key === "Enter" && saveApiKey()} placeholder="Gemini API Key" className="w-full p-3 mt-3 rounded-xl bg-zinc-950 border border-zinc-700" />
                <button onClick={saveApiKey} className="w-full mt-3 py-3 rounded-xl bg-red-600 font-bold">Fungua Iris</button>
              </div>
            ) : (
              <>
                {collectionErrors.length > 0 && (
                  <p className="p-3 text-xs bg-amber-950 text-amber-200">
                    Baadhi ya data haikusomeka: {collectionErrors.map((failure) => `${failure.collection} (${failure.message})`).join("; ")}
                  </p>
                )}
                <div className="p-4 h-96 overflow-y-auto space-y-3">
                  {chat.map((item, index) => (
                    <p key={index} className={`p-3 rounded-xl whitespace-pre-wrap ${item.role === "ai" ? "bg-zinc-950" : "bg-zinc-800 ml-8"}`}>{item.text}</p>
                  ))}
                  {irisLoading && <p className="text-center text-sm text-gray-300">Iris anafikiria...</p>}
                </div>
                <form onSubmit={(event) => { event.preventDefault(); void askIris(question); }} className="flex gap-2 p-3 border-t border-zinc-700">
                  <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Uliza kuhusu mfumo mzima..." className="min-w-0 flex-1 p-3 rounded-xl bg-zinc-950 border border-zinc-700" />
                  <button disabled={irisLoading || !question.trim()} className="px-5 rounded-xl bg-red-600 font-bold disabled:opacity-50">Tuma</button>
                </form>
                <button onClick={() => { localStorage.removeItem("IRIS_ADMIN_KEY"); setApiKey(""); }} className="m-3 text-xs text-red-300 underline">Ondoa API Key</button>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
