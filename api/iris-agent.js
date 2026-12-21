// FILE: api/iris-agent.js - VERCEL - IRIS MFUMO - INAFANYA KAZI
import admin from "firebase-admin";

function parseServiceAccount(raw) {
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT missing");
  let text = String(raw).trim();
  if (!text.startsWith("{")) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end !== -1) text = text.slice(start, end + 1);
  }
  if (text.startsWith('"') && text.endsWith('"')) text = text.slice(1, -1);
  return JSON.parse(text);
}

let db = null;
function getDb() {
  if (db) return db;
  if (admin.apps.length === 0) {
    const sa = parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
    if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, "\n");
    admin.initializeApp({ credential: admin.credential.cert(sa) });
  }
  db = admin.firestore();
  return db;
}

const MODELS = ["gemini-3.5-flash-lite", "gemini-2.0-flash", "gemini-1.5-flash"];

async function askGemini(prompt) {
  for (const model of MODELS) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
        method: "POST", signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      });
      clearTimeout(timeout);
      if (!res.ok) { await new Promise(r => setTimeout(r, 2000)); continue; }
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return text;
    } catch (e) { await new Promise(r => setTimeout(r, 2000)); continue; }
  }
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: prompt }] }),
    });
    const data = await res.json();
    if (data.choices?.[0]?.message?.content) return data.choices[0].message.content;
  } catch (e) {}
  return null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(200).json({ success: true, reply: "Iris Mfumo yuko hai" });
  try {
    const { prompt } = req.body || {};
    const finalPrompt = `Wewe ni Iris Mfumo, msaidizi wa SimuSalama. Jibu kwa Kiswahili fasaha, kwa heshima, usimtaje mtumiaji kama Admin, mwite Kaka. Swali: ${prompt || "Habari"}`;
    const reply = await askGemini(finalPrompt);
    if (reply) return res.status(200).json({ success: true, reply });
    return res.status(200).json({ success: false, reply: "Iris amezidiwa kidogo, jaribu tena dakika 1. Mfumo wa Ulinzi unaendelea kufanya kazi." });
  } catch (err) {
    return res.status(200).json({ success: false, reply: "Iris amezidiwa kidogo, jaribu tena dakika 1." });
  }
}
