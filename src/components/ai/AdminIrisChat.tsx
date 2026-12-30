import { useState } from "react";
import { apiUrl } from "../../api";
import { useLanguage } from "../../context/LanguageContext";
import { auth } from "../../firebase";

type ChatMessage = { role: "user" | "ai"; text: string };
const KEY_STORAGE = "SIMUSALAMA_GEMINI_API_KEY";

export default function AdminIrisChat() {
  const { t } = useLanguage();
  const [msg, setMsg] = useState("");
  const [apiKey, setApiKey] = useState(() => {
    try { return window.localStorage.getItem(KEY_STORAGE) || ""; } catch { return ""; }
  });
  const [keySaved, setKeySaved] = useState(() => {
    try { return Boolean(window.localStorage.getItem(KEY_STORAGE)); } catch { return false; }
  });
  const [chat, setChat] = useState<ChatMessage[]>([
    { role: "ai", text: "Iris Admin yuko tayari kukusaidia kwa maswali, uchambuzi na ushauri wa usimamizi wa SimuSalama. Mimi ni chatbot wa Admin; kazi za kiotomatiki zinaendeshwa na Iris Agent tofauti." },
  ]);
  const [loading, setLoading] = useState(false);
  const [unavailableCollections, setUnavailableCollections] = useState<string[]>([]);

  const saveKey = () => {
    const value = apiKey.trim();
    if (!value) {
      try { window.localStorage.removeItem(KEY_STORAGE); } catch { /* storage may be unavailable */ }
      setKeySaved(false);
      return;
    }
    try {
      window.localStorage.setItem(KEY_STORAGE, value);
      setKeySaved(true);
    } catch {
      setKeySaved(false);
      setChat((previous) => [...previous, { role: "ai", text: "Browser imeshindwa kuhifadhi API key. Ruhusu browser storage kisha ujaribu tena." }]);
    }
  };

  const clearKey = () => {
    try { window.localStorage.removeItem(KEY_STORAGE); } catch { /* storage may be unavailable */ }
    setApiKey("");
    setKeySaved(false);
  };

  const askIris = async (question: string) => {
    if (!question.trim() || loading) return;
    setChat((previous) => [...previous, { role: "user", text: question }]);
    setLoading(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Kikao cha msimamizi hakipo. Ingia tena kwenye akaunti ya Admin.");
      // Reuse Firebase's cached ID token first. Forcing a refresh on every
      // message makes Iris depend on an extra network round-trip and can fail
      // with auth/network-request-failed even when the current session is valid.
      const requestBody = JSON.stringify({
        question: question.trim(),
        recentConversation: chat.slice(-6),
        geminiApiKey: apiKey.trim() || undefined,
      });
      const sendRequest = (token: string) => fetch(apiUrl("/api/iris-chat"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        cache: "no-store",
        body: requestBody,
      });
      let idToken = await user.getIdToken();
      let response = await sendRequest(idToken);
      // Refresh only when the backend says the cached token is no longer valid.
      if (response.status === 401) {
        idToken = await user.getIdToken(true);
        response = await sendRequest(idToken);
      }
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success || typeof result.answer !== "string") {
        throw new Error([result.error || `Iris Admin backend imeshindwa (HTTP ${response.status}).`, ...(Array.isArray(result.details) ? result.details : [])].join("\\n"));
      }
      setUnavailableCollections((result.unavailableCollections || []).map((item: any) => `${item.name}: ${item.error || "read failed"}`));
      setChat((previous) => [...previous, { role: "ai", text: result.answer }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Hitilafu isiyojulikana imetokea.";
      setChat((previous) => [...previous, { role: "ai", text: `Iris Admin imeshindwa: ${message}` }]);
    } finally { setLoading(false); }
  };

  const send = () => {
    const question = msg.trim();
    if (!question || loading) return;
    setMsg("");
    void askIris(question);
  };

  return (
    <div className="mt-4 max-w-3xl overflow-hidden rounded-2xl border border-red-700 bg-zinc-900">
      <div className="bg-red-600 p-3 font-bold">{t("💬 Iris Admin • Chatbot wa Msimamizi")}</div>
      <div className="border-b border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-400">{t("Hutoa majibu, muhtasari na mapendekezo pekee. Haiendeshi automation wala commands za backend.")}</div>
      <div className="m-3 rounded-xl border border-zinc-700 bg-zinc-950 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="iris-admin-gemini-key" className="text-sm font-semibold text-white">{t("🔐 Gemini API Key ya Iris Admin")}</label>
          <span className={keySaved ? "text-xs text-emerald-400" : "text-xs text-amber-300"}>{keySaved ? "Key imehifadhiwa kwenye browser hii" : "Weka API key ili Iris Admin awe active"}</span>
        </div>
        <input
          id="iris-admin-gemini-key"
          type="password"
          autoComplete="off"
          value={apiKey}
          onChange={(event) => { setApiKey(event.target.value); setKeySaved(false); }}
          placeholder="Bandika Gemini API Key hapa"
          className="mt-3 w-full rounded-xl border border-zinc-700 bg-zinc-900 p-3 text-sm text-white placeholder:text-zinc-500"
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={saveKey} disabled={!apiKey.trim()} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold disabled:opacity-50">{t("Hifadhi / Activate Key")}</button>
          <button type="button" onClick={clearKey} disabled={!apiKey && !keySaved} className="rounded-lg bg-zinc-800 px-4 py-2 text-sm">{t("Ondoa Key")}</button>
        </div>
        <p className="mt-2 text-xs text-zinc-500">{t("Key huhifadhiwa kwenye browser ya Admin na hutumwa kwa backend kupitia HTTPS wakati wa kuuliza Iris. Haiwekwi kwenye source code wala kuonyeshwa kwa watumiaji wengine.")}</p>
      </div>
      {unavailableCollections.length > 0 && <div className="border-b border-amber-800 bg-amber-950 p-3 text-xs text-amber-200">Baadhi ya data haikupatikana: {unavailableCollections.join(", ")}</div>}
      <div className="flex flex-wrap gap-2 bg-zinc-950 p-3">
        <button disabled={loading} onClick={() => void askIris("Toa muhtasari wa kesi, watumiaji na matukio ya usalama kwa kutumia data iliyopo.")} className="flex-1 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-bold disabled:opacity-50">Summarize Cases</button>
        <button disabled={loading} onClick={() => void askIris("Onyesha kesi za hivi karibuni na zipi zinahitaji uangalizi wa Admin.")} className="flex-1 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-bold disabled:opacity-50">Show Cases</button>
        <button disabled={loading} onClick={() => void askIris("Chambua mwenendo wa usalama na pendekeza hatua za Admin; usifanye mabadiliko yoyote.")} className="flex-1 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-bold disabled:opacity-50">Security Advice</button>
      </div>
      <div className="min-h-48 max-h-96 space-y-2 overflow-y-auto p-3">
        {chat.map((item, index) => <div key={index} className={item.role === "ai" ? "whitespace-pre-wrap rounded-xl bg-zinc-950 p-3 text-sm" : "ml-12 whitespace-pre-wrap rounded-xl bg-zinc-800 p-3 text-sm"}>{item.text}</div>)}
        {loading && <p className="text-center text-xs text-gray-300">{t("Iris Admin anachambua...")}</p>}
      </div>
      <div className="flex gap-2 p-3">
        <input value={msg} onChange={(event) => setMsg(event.target.value)} onKeyDown={(event) => event.key === "Enter" && send()} placeholder="Uliza Iris Admin..." className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 p-3" />
        <button disabled={loading || !msg.trim()} onClick={send} className="rounded-xl bg-red-600 px-5 font-bold disabled:opacity-50">{t("Tuma")}</button>
      </div>
    </div>
  );
}
