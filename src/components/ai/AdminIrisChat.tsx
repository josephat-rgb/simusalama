import { useState } from "react";
import { auth } from "../../firebase";

type ChatMessage = { role: "user" | "ai"; text: string };

export default function AdminIrisChat() {
  const [msg, setMsg] = useState("");
  const [chat, setChat] = useState<ChatMessage[]>([
    { role: "ai", text: "Iris Admin yuko tayari kukusaidia kwa maswali, uchambuzi na ushauri wa usimamizi wa SimuSalama. Mimi ni chatbot wa Admin; kazi za kiotomatiki zinaendeshwa na Iris Agent tofauti." },
  ]);
  const [loading, setLoading] = useState(false);
  const [unavailableCollections, setUnavailableCollections] = useState<string[]>([]);

  const askIris = async (question: string) => {
    if (!question.trim() || loading) return;
    setChat((previous) => [...previous, { role: "user", text: question }]);
    setLoading(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Kikao cha msimamizi kimeisha. Ingia tena.");
      const idToken = await user.getIdToken();
      const response = await fetch("/api/iris-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ question: question.trim(), recentConversation: chat.slice(-6) }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success || typeof result.answer !== "string") {
        throw new Error(result.error || `Iris Admin backend imeshindwa (HTTP ${response.status}).`);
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
      <div className="bg-red-600 p-3 font-bold">💬 Iris Admin • Chatbot wa Msimamizi</div>
      <div className="border-b border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-400">Hutoa majibu, muhtasari na mapendekezo pekee. Haiendeshi automation wala commands za backend.</div>
      {unavailableCollections.length > 0 && <div className="border-b border-amber-800 bg-amber-950 p-3 text-xs text-amber-200">Baadhi ya data haikupatikana: {unavailableCollections.join(", ")}</div>}
      <div className="flex flex-wrap gap-2 bg-zinc-950 p-3">
        <button disabled={loading} onClick={() => void askIris("Toa muhtasari wa kesi, watumiaji na matukio ya usalama kwa kutumia data iliyopo.")} className="flex-1 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-bold disabled:opacity-50">Summarize Cases</button>
        <button disabled={loading} onClick={() => void askIris("Onyesha kesi za hivi karibuni na zipi zinahitaji uangalizi wa Admin.")} className="flex-1 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-bold disabled:opacity-50">Show Cases</button>
        <button disabled={loading} onClick={() => void askIris("Chambua mwenendo wa usalama na pendekeza hatua za Admin; usifanye mabadiliko yoyote.")} className="flex-1 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-bold disabled:opacity-50">Security Advice</button>
      </div>
      <div className="min-h-48 max-h-96 space-y-2 overflow-y-auto p-3">
        {chat.map((item, index) => <div key={index} className={item.role === "ai" ? "whitespace-pre-wrap rounded-xl bg-zinc-950 p-3 text-sm" : "ml-12 whitespace-pre-wrap rounded-xl bg-zinc-800 p-3 text-sm"}>{item.text}</div>)}
        {loading && <p className="text-center text-xs text-gray-300">Iris Admin anachambua...</p>}
      </div>
      <div className="flex gap-2 p-3">
        <input value={msg} onChange={(event) => setMsg(event.target.value)} onKeyDown={(event) => event.key === "Enter" && send()} placeholder="Uliza Iris Admin..." className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 p-3" />
        <button disabled={loading || !msg.trim()} onClick={send} className="rounded-xl bg-red-600 px-5 font-bold disabled:opacity-50">Tuma</button>
      </div>
    </div>
  );
}
