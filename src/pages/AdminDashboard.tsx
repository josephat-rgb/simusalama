// src/pages/AdminDashboard.tsx - REKEBISHO KAMILI - Admin sahihi
import { useEffect, useState } from "react";
import { collection, deleteDoc, doc, getDocs, limit, query, updateDoc } from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { db, auth } from "../firebase";

// ADMIN SAHIHI - USIBADILISHE
const ADMIN_EMAIL = "jacobsilondwa10@gmail.com";

const COLLECTION_NAMES = ["lostPhones", "foundPhones", "users", "blockedShops", "protectedAccounts", "notifications", "alerts"] as const;
type CollectionName = typeof COLLECTION_NAMES[number];
type RecordMap = Record<CollectionName, any[]>;
type ChatMessage = { role: "user" | "ai"; text: string };
type GeminiResponse = { candidates?: { content?: { parts?: { text?: string }[] } }[]; error?: { message?: string } };
type GeminiModelList = { models?: { name?: string; supportedGenerationMethods?: string[] }[]; error?: { message?: string } };
const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.5-flash", "gemini-3.1-flash-lite"];
let cachedModels: string[] | null = null; let cachedModelsAt = 0;
let cachedAdmin: { records: RecordMap; at: number } | null = null;
const emptyRecords = (): RecordMap => ({ lostPhones: [], foundPhones: [], users: [], blockedShops: [], protectedAccounts: [], notifications: [], alerts: [] });

async function fetchAdminRecords(force = false) {
  if (!force && cachedAdmin && Date.now() - cachedAdmin.at < 30_000) return { records: cachedAdmin.records, failures: [] as any[] };
  const records = emptyRecords(); const failures: { collection: CollectionName; message: string }[] = [];
  await Promise.all(COLLECTION_NAMES.map(async (name) => {
    try {
      const snap = await getDocs(query(collection(db, name), limit(50)));
      records[name] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (e) { failures.push({ collection: name, message: e instanceof Error ? e.message : String(e) }); }
  }));
  cachedAdmin = { records, at: Date.now() };
  return { records, failures };
}
function getTimestamp(v: any): number { if (!v) return 0; const d = v.toDate ? v.toDate() : new Date(v); return Number.isNaN(d.getTime()) ? 0 : d.getTime(); }
function dateValue(v: any): string | null { const t = getTimestamp(v); return t ? new Date(t).toISOString() : null; }

function toGeminiContext(records: RecordMap, failures: any[]) {
  const locationFor = (p: any) => p.location || p.lastLocation || p.foundLocation || null;
  const caseList = [...records.lostPhones].sort((a, b) => getTimestamp(b.updatedAt || b.lastSeen || b.createdAt) - getTimestamp(a.updatedAt || a.lastSeen || a.createdAt)).slice(0, 20).map((p) => ({ brand: p.brand || "", model: p.model || p.phoneModel || "", status: p.status || "lost", location: locationFor(p), hasGps: Number.isFinite(Number(p.latitude ?? p.lat)) && Number.isFinite(Number(p.longitude ?? p.lng)), lastSeen: dateValue(p.lastSeen || p.updatedAt || p.createdAt) }));
  return { privacy: "Do not disclose personal data. Names, emails, phones, IMEIs, IDs, GPS excluded.", totals: { lost: records.lostPhones.length, found: records.foundPhones.length, users: records.users.length, blockedShops: records.blockedShops.filter((s) => s.blocked !== false).length, protectedAccounts: records.protectedAccounts.length, tracking: records.lostPhones.filter((p) => p.status === "tracking").length, recovered: records.lostPhones.filter((p) => ["found", "recovered"].includes(p.status)).length, alerts: records.alerts.length, notifications: records.notifications.length }, latest20LostPhoneCases: caseList, users: records.users.map((u) => ({ role: u.role || "user", blocked: Boolean(u.blocked) })), protectedAccounts: records.protectedAccounts.map((a) => ({ status: a.status || "active", plan: a.plan || "free" })), recentAlerts: records.alerts.slice(0, 10).map((a) => ({ title: a.title, type: a.type, dangerType: a.dangerType })), dataUnavailable: failures.map((f: any) => ({ collection: f.collection, message: f.message })) };
}
async function getAvailableFlashModels(apiKey: string): Promise<string[]> {
  if (cachedModels && Date.now() - cachedModelsAt < 5 * 60 * 1000) return cachedModels;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, { signal: AbortSignal.timeout(8000) });
    const data = await res.json() as GeminiModelList;
    if (!res.ok || data.error) throw new Error(data.error?.message || `HTTP ${res.status}`);
    const avail = (data.models || []).filter((m) => m.name && m.supportedGenerationMethods?.includes("generateContent")).map((m) => m.name!.replace(/^models\//, "")).filter((n) => /flash/i.test(n) && !/image|tts|embedding/i.test(n));
    const priority = (name: string) => {
      const id = name.toLowerCase();
      if (id === "gemini-3.5-flash-lite") return 0;
      if (id === "gemini-3.8-flash") return 1;
      if (id === "gemini-3.5-flash") return 2;
      if (id === "gemini-3.1-flash-lite") return 3;
      return 99;
    };
    const pref = avail
      .filter((name) => priority(name) < 99)
      .sort((a, b) => priority(a) - priority(b))
      .slice(0, 4);
    if (!pref.length) throw new Error("No Flash models");
    cachedModels = pref; cachedModelsAt = Date.now(); return pref;
  } catch { cachedModels = FALLBACK_MODELS; cachedModelsAt = Date.now(); return FALLBACK_MODELS; }
}
async function fetchGeminiWithRetry(url: string, init: RequestInit): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(30_000),
      });
      if ((response.status === 429 || response.status === 503) && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Gemini request timed out or failed.");
}

async function callGemini(apiKey: string, prompt: string, modelsPromise?: Promise<string[]>): Promise<string> {
  const models = await (modelsPromise || getAvailableFlashModels(apiKey)); const errors: string[] = [];
  for (const model of models) {
    try {
      const res = await fetchGeminiWithRetry(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 512 } }), signal: AbortSignal.timeout(8000) });
      const data = await res.json() as GeminiResponse;
      if (!res.ok || data.error) { errors.push(`${model}: ${data.error?.message || res.status}`); continue; }
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();
      if (text) return text;
    } catch (e) { errors.push(`${model}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  throw new Error(errors.join(" | "));
}

export default function AdminDashboard() {
  const [users, setUsers] = useState<any[]>([]); const [phones, setPhones] = useState<any[]>([]); const [protectedCount, setProtectedCount] = useState(0);
  const [alerts, setAlerts] = useState<any[]>([]); const [notifications, setNotifications] = useState<any[]>([]);
  const [tab, setTab] = useState<"users" | "phones" | "alerts" | "live" | "iris">("users");
  const [liveFilter, setLiveFilter] = useState<"all" | "lost" | "tracking" | "found">("all");
  const [liveSearch, setLiveSearch] = useState("");
  const [loading, setLoading] = useState(true); const [isAdmin, setIsAdmin] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState(""); const [apiKey, setApiKey] = useState(() => localStorage.getItem("IRIS_ADMIN_KEY") || "");
  const [question, setQuestion] = useState(""); const [chat, setChat] = useState<ChatMessage[]>([{ role: "ai", text: "Habari, mimi ni Iris Admin. Uliza kuhusu takwimu, kesi, watumiaji, alerts au maduka." }]);
  const [irisLoading, setIrisLoading] = useState(false); const [collectionErrors, setCollectionErrors] = useState<any[]>([]);
  const loadData = async (force = false) => { const { records } = await fetchAdminRecords(force); setUsers(records.users); setPhones(records.lostPhones); setProtectedCount(records.protectedAccounts.length); setAlerts([...records.alerts].sort((a,b)=>getTimestamp(b.createdAt)-getTimestamp(a.createdAt))); setNotifications([...records.notifications].sort((a,b)=>getTimestamp(b.createdAt)-getTimestamp(a.createdAt))); setLoading(false); };
  useEffect(() => { const unsub = onAuthStateChanged(auth, (u) => { if (!u || u.email !== ADMIN_EMAIL) { window.location.href = "/login"; return; } setIsAdmin(true); void loadData(); }); return () => unsub(); }, []);
  const deletePhone = async (id: string) => { if (!confirm("Uhakika?")) return; await deleteDoc(doc(db, "lostPhones", id)); setPhones((prev) => prev.filter((p) => p.id !== id)); cachedAdmin = null; };
  const toggleBlock = async (u: any) => { await updateDoc(doc(db, "users", u.id), { blocked: !u.blocked }); setUsers((prev) => prev.map((x) => x.id === u.id ? { ...x, blocked: !x.blocked } : x)); cachedAdmin = null; };
  const saveApiKey = () => { const k = apiKeyInput.trim(); if (!k) return alert("Weka Gemini API Key"); localStorage.setItem("IRIS_ADMIN_KEY", k); cachedModels = null; cachedModelsAt = 0; setApiKey(k); setApiKeyInput(""); };
  const askIris = async (text: string) => {
    const req = text.trim(); if (!req || !apiKey || irisLoading) return; setQuestion(""); setChat((p) => [...p, { role: "user", text: req }]); setIrisLoading(true);
    try {
      const modelsP = getAvailableFlashModels(apiKey);
      const { records, failures } = await fetchAdminRecords(false);
      setCollectionErrors(failures);
      const ctx = toGeminiContext(records, failures);
      const prompt = ["You are Iris, admin assistant for SIMU YANGU.", "Answer in Swahili. Use Firestore context. Never invent facts.", `Current data: ${JSON.stringify(ctx)}`, `Admin question: ${req}`].join("\n\n");
      const ans = await callGemini(apiKey, prompt, modelsP);
      setChat((p) => [...p, { role: "ai", text: ans }]);
    } catch (e) { setChat((p) => [...p, { role: "ai", text: `Iris imeshindwa: ${e instanceof Error ? e.message : String(e)}` }]); } finally { setIrisLoading(false); }
  };
  const handleLogout = async () => { await signOut(auth); window.location.href = "/login"; };

  const livePhones = phones.filter((p) => {
    if (liveFilter !== "all" && (p.status || "lost") !== liveFilter) return false;
    if (liveSearch) {
      const s = liveSearch.toLowerCase();
      const hay = `${p.brand || ""} ${p.model || ""} ${p.imei || ""} ${p.userEmail || ""} ${p.location || ""}`.toLowerCase();
      if (!hay.includes(s)) return false;
    }
    return true;
  });

  if (loading) return <div className="p-6 text-center">Inapakia Admin...</div>;
  if (!isAdmin) return <div className="p-6 text-center text-red-600 font-bold">Huna ruhusa.</div>;
  return (<div className="min-h-screen bg-white p-4"><div className="max-w-3xl mx-auto">
    <div className="flex justify-between items-center mt-4"><h1 className="text-2xl font-bold text-blue-900">Admin - Simu Yangu</h1><div className="flex gap-2"><button onClick={() => loadData(true)} className="bg-gray-100 px-3 py-2 rounded-xl font-bold text-sm">Refresh</button><button onClick={handleLogout} className="bg-red-600 text-white px-4 py-2 rounded-xl font-bold text-sm">Toka</button></div></div>
    <div className="grid grid-cols-4 gap-3 mt-5"><div className="bg-blue-50 rounded-2xl p-4 text-center shadow"><p className="text-3xl font-bold text-blue-900">{users.length}</p><p className="text-sm text-gray-500">Watumiaji</p></div><div className="bg-blue-50 rounded-2xl p-4 text-center shadow"><p className="text-3xl font-bold text-blue-900">{phones.length}</p><p className="text-sm text-gray-500">Simu</p></div><div className="bg-red-50 rounded-2xl p-4 text-center shadow"><p className="text-3xl font-bold text-red-700">{alerts.length}</p><p className="text-sm text-gray-500">Alerts</p></div><div className="bg-green-50 rounded-2xl p-4 text-center shadow"><p className="text-3xl font-bold text-green-900">{protectedCount}</p><p className="text-sm text-gray-500">Active Securing</p></div></div>
    <div className="flex gap-2 mt-5 flex-wrap"><button onClick={() => setTab("users")} className={`flex-1 py-3 px-2 rounded-xl font-bold ${tab === "users" ? "bg-blue-700 text-white" : "bg-gray-100"}`}>Watumiaji</button><button onClick={() => setTab("phones")} className={`flex-1 py-3 px-2 rounded-xl font-bold ${tab === "phones" ? "bg-blue-700 text-white" : "bg-gray-100"}`}>Simu</button><button onClick={() => setTab("alerts")} className={`flex-1 py-3 px-2 rounded-xl font-bold ${tab === "alerts" ? "bg-red-600 text-white" : "bg-gray-100"}`}>Alerts ({alerts.length})</button><button onClick={() => setTab("live")} className={`flex-1 py-3 px-2 rounded-xl font-bold ${tab === "live" ? "bg-green-600 text-white" : "bg-gray-100"}`}>Live</button><button onClick={() => setTab("iris")} className={`flex-1 py-3 px-2 rounded-xl font-bold ${tab === "iris" ? "bg-red-600 text-white" : "bg-gray-100"}`}>Iris</button></div>

    {tab === "alerts" && <div className="mt-4 space-y-3">{alerts.length === 0 && <p className="text-center text-gray-500">Hakuna alerts bado</p>}{alerts.map((a) => (<div key={a.id} className="bg-red-50 border border-red-200 rounded-2xl p-4 shadow"><p className="font-bold text-red-800">{a.title || "Alert"}</p><p className="text-sm text-gray-700 whitespace-pre-wrap">{a.message || ""}</p><p className="text-xs text-gray-500 mt-1">User: {a.userName || a.userId || ""} | Email: {a.toEmail || ""} | Aina: {a.dangerType || a.type || ""} | Mahali: {a.location || "-"} | Kifaa: {a.device || "-"}</p><p className="text-xs text-gray-400">{a.createdAt?.toDate ? a.createdAt.toDate().toLocaleString("sw-TZ") : ""}</p></div>))}</div>}

    {tab === "live" && <div className="mt-4"><div className="flex gap-2 mb-3 flex-wrap"><input value={liveSearch} onChange={(e)=>setLiveSearch(e.target.value)} placeholder="Tafuta kwa IMEI / Jina / Model..." className="flex-1 min-w-[200px] p-3 border rounded-xl" /><select value={liveFilter} onChange={(e)=>setLiveFilter(e.target.value as any)} className="p-3 border rounded-xl font-bold"><option value="all">Zote</option><option value="lost">Lost tu</option><option value="tracking">Tracking tu</option><option value="found">Found</option></select></div>{livePhones.length === 0 && <p className="text-center text-gray-500">Hakuna simu kwenye Live</p>}{livePhones.map((p) => { const lat = Number(p.latitude ?? p.lat); const lng = Number(p.longitude ?? p.lng); const hasGps = Number.isFinite(lat) && Number.isFinite(lng); return (<div key={p.id} className="bg-green-50 rounded-2xl p-4 shadow mb-3"><p className="font-bold">{p.brand || ""} {p.model || "Simu"} - {p.status || "lost"}</p><p className="text-sm text-gray-600">IMEI: {p.imei || ""}</p><p className="text-sm text-gray-600">Mahali: {p.location || p.lastLocation || "-"}</p><p className="text-sm text-gray-600">Mmiliki: {p.userEmail || p.userId || p.ownerId || ""}</p><p className="text-sm text-gray-600">Mwisho kuonekana: {p.lastSeen?.toDate ? p.lastSeen.toDate().toLocaleString("sw-TZ") : p.updatedAt?.toDate ? p.updatedAt.toDate().toLocaleString("sw-TZ") : "-"}</p>{hasGps ? (<a href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`} target="_blank" rel="noreferrer" className="inline-block mt-2 bg-green-600 text-white px-3 py-2 rounded-xl text-sm font-bold">Fungua kwenye Google Maps ({lat}, {lng})</a>) : (<p className="text-xs text-orange-600 font-bold mt-2">Location text only - no GPS yet</p>)}</div>); })}</div>}

    {tab !== "iris" && tab !== "alerts" && tab !== "live" && <div className="mt-4 space-y-3">{tab === "users" && users.map((u) => (<div key={u.id} className="bg-blue-50 rounded-2xl p-4 shadow flex justify-between items-center"><div><p className="font-bold">{u.name || "Hana jina"}</p><p className="text-sm text-gray-500">{u.email}</p><p className="text-sm text-gray-500">{u.phone || "-"}</p>{u.blocked && <p className="text-red-600 text-xs font-bold">AMEFUNGWA</p>}</div><button onClick={() => toggleBlock(u)} className={`px-3 py-2 rounded-xl text-white text-sm font-bold ${u.blocked ? "bg-green-600" : "bg-red-600"}`}>{u.blocked ? "Fungua" : "Fungia"}</button></div>))}
    {tab === "phones" && phones.map((p) => (<div key={p.id} className="bg-blue-50 rounded-2xl p-4 shadow flex justify-between items-center"><div><p className="font-bold">{p.brand || ""} {p.model || "Simu"}</p><p className="text-sm text-gray-500">IMEI: {p.imei || ""}</p><p className="text-sm text-gray-500">Mahali: {p.location || ""}</p><p className="text-sm text-gray-500">Mmiliki: {p.userEmail || p.userId || p.ownerId || ""}</p><p className="text-sm text-gray-500">Status: {p.status || "lost"}</p></div><button onClick={() => deletePhone(p.id)} className="bg-red-600 text-white px-3 py-2 rounded-xl text-sm font-bold">Futa</button></div>))}
    {tab === "users" && users.length === 0 && <p className="text-center text-gray-500">Hakuna watumiaji</p>}{tab === "phones" && phones.length === 0 && <p className="text-center text-gray-500">Hakuna simu</p>}</div>}
    {tab === "iris" && (<section className="mt-5 bg-zinc-900 text-white border border-red-700 rounded-2xl overflow-hidden"><h2 className="bg-red-600 p-4 text-lg font-bold">Iris Admin</h2>{!apiKey ? (<div className="p-4"><p className="text-sm text-gray-300">Weka Gemini API Key. Itahifadhiwa kwenye localStorage ya kifaa hiki pekee.</p><input type="password" value={apiKeyInput} onChange={(e) => setApiKeyInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && saveApiKey()} placeholder="Gemini API Key" className="w-full p-3 mt-3 rounded-xl bg-zinc-950 border border-zinc-700" /><button onClick={saveApiKey} className="w-full mt-3 py-3 rounded-xl bg-red-600 font-bold">Fungua Iris</button></div>) : (<><div className="p-4 h-96 overflow-y-auto space-y-3">{chat.map((item, i) => (<p key={i} className={`p-3 rounded-xl whitespace-pre-wrap ${item.role === "ai" ? "bg-zinc-950" : "bg-zinc-800 ml-8"}`}>{item.text}</p>))}{irisLoading && <p className="text-center text-sm text-gray-300">Iris anafikiria...</p>}</div><form onSubmit={(e) => { e.preventDefault(); void askIris(question); }} className="flex gap-2 p-3 border-t border-zinc-700"><input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Uliza kuhusu mfumo..." className="min-w-0 flex-1 p-3 rounded-xl bg-zinc-950 border border-zinc-700" /><button disabled={irisLoading || !question.trim()} className="px-5 rounded-xl bg-red-600 font-bold disabled:opacity-50">Tuma</button></form><button onClick={() => { localStorage.removeItem("IRIS_ADMIN_KEY"); setApiKey(""); }} className="m-3 text-xs text-red-300 underline">Ondoa API Key</button></>)} </section>)}
  </div></div>);
}
