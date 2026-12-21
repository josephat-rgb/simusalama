import { useState } from "react";
import { auth } from "../../firebase";

type ChatMessage = { role: "user" | "ai"; text: string };
type AdminIrisChatProps = {
  onApproveTracking?: (imei: string) => Promise<void>;
  onSendAnnouncement?: (userIds: string[], message: string) => Promise<number>;
};

async function callIrisCommand(payload: Record<string, unknown>) {
  const user = auth.currentUser;
  if (!user) throw new Error("Session ya Admin imeisha. Ingia tena.");
  const idToken = await user.getIdToken();
  const response = await fetch("/api/iris-command", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) {
    throw new Error(result.error || `Iris backend imeshindwa (HTTP ${response.status}).`);
  }
  return result;
}

export default function AdminIrisChat({ onApproveTracking, onSendAnnouncement }: AdminIrisChatProps) {
  const [msg, setMsg] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [chat, setChat] = useState<ChatMessage[]>([
    { role: "ai", text: "Iris Admin yuko tayari. Weka Gemini API Key hapa ili kutumia mazungumzo ya AI. Key itabaki kwenye session ya ukurasa huu na haitahifadhiwa kwenye Firestore au localStorage." },
  ]);
  const [loading, setLoading] = useState(false);
  const [unavailableCollections, setUnavailableCollections] = useState<string[]>([]);

  const askIris = async (question: string) => {
    if (!question.trim() || loading) return;
    setChat((previous) => [...previous, { role: "user", text: question }]);
    setLoading(true);
    try {
      const announcementCommand = question.trim().match(
        /^(?:iris[\s,]+)?tuma\s+tangazo\s+kwa\s+([^:]+):\s*(.{5,1500})$/i,
      );
      if (announcementCommand) {
        const userIds = [...new Set(announcementCommand[1].split(",").map((id) => id.trim()).filter(Boolean))];
        const announcement = announcementCommand[2].trim();
        if (!onSendAnnouncement) throw new Error("Kutuma tangazo kupitia backend hakupatikani.");
        if (!userIds.length || userIds.length > 100 || userIds.some((id) => !/^[A-Za-z0-9_-]{1,128}$/.test(id))) {
          throw new Error("Tumia user ID halali zilizotenganishwa kwa koma (idadi 1 hadi 100).");
        }
        if (!window.confirm(`Iris Admin: Tuma tangazo hili kwa watumiaji ${userIds.join(", ")}?\n\n${announcement}`)) {
          setChat((previous) => [...previous, { role: "ai", text: "Tangazo limeghairiwa; hakuna ujumbe uliotumwa." }]);
          return;
        }
        const sent = await onSendAnnouncement(userIds, announcement);
        setChat((previous) => [...previous, { role: "ai", text: `Backend imetuma tangazo kwa watumiaji ${sent}.` }]);
        return;
      }

      const approvalCommand = question.trim().match(
        /^(?:iris[\s,]+)?(?:approve|idhinisha|anza)\s+tracking(?:\s+(?:for|kwa))?\s+(?:imei[\s:#-]*)?(\d{15})[.!?]*$/i,
      );
      if (approvalCommand) {
        const imei = approvalCommand[1];
        if (!onApproveTracking) throw new Error("Kitendo cha kuidhinisha tracking hakipatikani.");
        if (!window.confirm(`Iris Admin: Unathibitisha kuanza tracking kwa IMEI ${imei}?`)) {
          setChat((previous) => [...previous, { role: "ai", text: "Ombi limeghairiwa; tracking haikubadilishwa." }]);
          return;
        }
        await onApproveTracking(imei);
        setChat((previous) => [...previous, { role: "ai", text: `Backend imethibitisha na kutekeleza idhini ya tracking kwa IMEI ${imei}. GPS itatumwa tu kutoka kwenye app ya simu husika ikiwa online na location imewashwa.` }]);
        return;
      }

      if (!apiKey) throw new Error("Weka Gemini API Key kwenye sehemu ya mipangilio ya Iris Admin kwanza.");
      const user = auth.currentUser;
      if (!user) throw new Error("Session ya Admin imeisha. Ingia tena.");
      const idToken = await user.getIdToken();
      const response = await fetch("/api/iris-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          question: question.trim(),
          apiKey,
          recentConversation: chat.slice(-8),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success || typeof result.answer !== "string") {
        throw new Error(result.error || `Iris backend imeshindwa (HTTP ${response.status}).`);
      }
      setUnavailableCollections((result.unavailableCollections || []).map((item: any) => item.name));
      setChat((previous) => [...previous, { role: "ai", text: result.answer }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Hitilafu isiyojulikana imetokea.";
      console.error("Iris Admin request failed", error);
      setChat((previous) => [...previous, { role: "ai", text: `Iris imeshindwa: ${message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const send = () => {
    const question = msg.trim();
    if (!question || loading) return;
    setMsg("");
    void askIris(question);
  };

  const runAction = (action: string) => void askIris(action);

  const runDeepScan = async () => {
    if (loading) return;
    setChat((previous) => [...previous, { role: "user", text: "Run Deep Scan: linganisha IMEI za lostPhones na foundPhones." }]);
    setLoading(true);
    try {
      const result = await callIrisCommand({ action: "deep_scan" });
      const matches = Array.isArray(result.matches) ? result.matches : [];
      const summary = matches.length
        ? `Deep Scan imepata IMEI ${matches.length} zinazofanana:\n${matches.map((phone: any) => `${phone.imei} — ${phone.brand || ""} ${phone.model || ""} — ${phone.location || "Mahali hapajulikani"} — hali: ${phone.status || "lost"}`).join("\n")}`
        : `Deep Scan imekamilika: hakuna IMEI zinazofanana. Rekodi zilizokaguliwa: lostPhones ${result.scannedLost || 0}, foundPhones ${result.scannedFound || 0}.`;
      setChat((previous) => [...previous, { role: "ai", text: summary }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Imeshindwa kufanya Deep Scan.";
      setChat((previous) => [...previous, { role: "ai", text: `Deep Scan imeshindwa: ${message}` }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-4 max-w-3xl bg-zinc-900 border border-red-700 rounded-2xl overflow-hidden">
      <div className="bg-red-600 p-3 font-bold">🔴 Iris Admin • Secure Backend</div>
      <div className="p-3 border-b border-zinc-700 bg-zinc-950 space-y-2">
        <label className="block text-sm font-semibold" htmlFor="iris-gemini-api-key">Gemini API Key</label>
        <div className="flex gap-2">
          <input
            id="iris-gemini-api-key"
            type="password"
            autoComplete="off"
            value={keyInput}
            onChange={(event) => setKeyInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && keyInput.trim()) {
                setApiKey(keyInput.trim());
                setKeyInput("");
              }
            }}
            placeholder={apiKey ? "API Key imewekwa kwenye session hii" : "Bandika Gemini API Key hapa"}
            className="min-w-0 flex-1 p-3 rounded-xl bg-zinc-900 border border-zinc-700 text-sm"
          />
          <button
            type="button"
            disabled={!keyInput.trim()}
            onClick={() => {
              setApiKey(keyInput.trim());
              setKeyInput("");
            }}
            className="px-4 rounded-xl bg-red-600 text-sm font-bold disabled:opacity-50"
          >Hifadhi</button>
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-zinc-400">
            {apiKey ? "API Key imewekwa kwa session hii pekee." : "Weka key ili kutumia Gemini. Haitahifadhiwa kwenye localStorage au Firestore."}
          </p>
          {apiKey && <button type="button" onClick={() => setApiKey("")} className="text-xs text-red-300 underline">Ondoa Key</button>}
        </div>
      </div>
      {unavailableCollections.length > 0 && (
        <div className="bg-amber-950 border-b border-amber-800 p-3 text-xs text-amber-200">
          Baadhi ya makusanyo hayakusomeka: {unavailableCollections.join(", ")}. Iris itaonyesha wazi pale data inapokosekana.
        </div>
      )}
      <div className="flex flex-wrap gap-2 p-3 bg-zinc-950">
        <button disabled={loading} onClick={() => runAction("Toa muhtasari wa jumla wa kesi, watumiaji, zilizopatikana na zinazofuatiliwa. Taja idadi halisi na mambo yanayohitaji hatua.")} className="flex-1 bg-zinc-800 px-3 py-2 rounded-xl text-xs font-bold disabled:opacity-50">Summarize Cases</button>
        <button disabled={loading} onClick={() => runAction("Changanua kesi 20 za hivi karibuni. Onyesha hali, upatikanaji wa eneo na zinazohitaji ufuatiliaji.")} className="flex-1 bg-zinc-800 px-3 py-2 rounded-xl text-xs font-bold disabled:opacity-50">Show Cases</button>
        <button disabled={loading} onClick={() => void runDeepScan()} className="flex-1 bg-zinc-800 px-3 py-2 rounded-xl text-xs font-bold disabled:opacity-50">Run Deep Scan</button>
        <button disabled={loading} onClick={() => runAction("Pendekeza maduka yanayohitaji ukaguzi au kuzuiwa. Tumia tu ushahidi uliopo kwenye data na eleza sababu; usidai kuwa umeyazuia.")} className="flex-1 bg-zinc-800 px-3 py-2 rounded-xl text-xs font-bold disabled:opacity-50">Suggest Block Shops</button>
      </div>
      <div className="p-3 min-h-48 max-h-96 overflow-y-auto space-y-2">
        {chat.map((item, index) => (
          <div key={index} className={item.role === "ai" ? "bg-zinc-950 p-3 rounded-xl text-sm whitespace-pre-wrap" : "bg-zinc-800 p-3 rounded-xl ml-12 text-sm whitespace-pre-wrap"}>
            {item.text}
          </div>
        ))}
        {loading && <p className="text-xs text-gray-300 text-center">Iris anachambua data kupitia backend salama...</p>}
      </div>
      <div className="flex gap-2 p-3">
        <input value={msg} onChange={(event) => setMsg(event.target.value)} onKeyDown={(event) => event.key === "Enter" && send()} placeholder="Uliza Iris Admin..." className="flex-1 p-3 rounded-xl bg-zinc-950 border border-zinc-700" />
        <button disabled={loading || !msg.trim()} onClick={send} className="bg-red-600 px-5 rounded-xl font-bold disabled:opacity-50">Tuma</button>
      </div>
      <p className="px-3 pb-3 text-xs text-gray-500">Amri zinazobadilisha mfumo lazima ziwe kwenye allowlist na zithibitishwe na Admin kabla ya kutekelezwa.</p>
    </div>
  );
}
