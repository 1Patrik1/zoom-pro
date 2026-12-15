import React, { useState, useEffect, useRef } from "react";
import { sendZoomAiMessage, checkZoomAiHealth, getAiApiBase, setAiApiBase, isNativeApk } from "../services/aiClient";

const HISTORY_KEY = "zoom_ai_chat_history_v1";

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function GeminiAssistant() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState(loadHistory);
  const [health, setHealth] = useState({ state: "idle", text: "" });
  const [showSettings, setShowSettings] = useState(false);
  const [apiUrl, setApiUrl] = useState(getAiApiBase);
  const listRef = useRef(null);

  useEffect(() => {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(messages.slice(-30))); } catch {}
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setHealth({ state: "checking", text: "Ověřuji Gemini..." });
    checkZoomAiHealth().then((h) => {
      if (!active) return;
      if (h.ok) setHealth({ state: "ok", text: "Online (" + (h.model || "Gemini") + ")" });
      else setHealth({ state: "err", text: h.message || ("Chyba: " + h.code) });
    });
    return () => { active = false; };
  }, [open, apiUrl]);

  async function onSend(customText) {
    const text = (typeof customText === "string" ? customText : input).trim();
    if (!text || loading) return;
    const nextHistory = [...messages, { role: "user", text }];
    setMessages(nextHistory);
    setInput("");
    setLoading(true);
    try {
      const reply = await sendZoomAiMessage(text, messages);
      setMessages([...nextHistory, { role: "model", text: reply }]);
      setHealth((h) => (h.state === "err" ? { state: "ok", text: "Online" } : h));
    } catch (err) {
      setMessages([...nextHistory, { role: "model", text: "Chyba: " + (err?.message || "Nepodařilo se spojit s AI.") }]);
    } finally {
      setLoading(false);
    }
  }

  function saveSettings() {
    setAiApiBase(apiUrl);
    setShowSettings(false);
  }

  const safeMessages = Array.isArray(messages) ? messages : [];

  if (!open) {
    return (
      <button
        type="button"
        aria-label="Otevřít Gemini asistenta"
        onClick={() => setOpen(true)}
        style={{
          position: "fixed",
          right: "16px",
          bottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
          zIndex: 99999,
          width: "56px",
          height: "56px",
          borderRadius: "9999px",
          border: "1px solid #38bdf8",
          background: "linear-gradient(135deg, #0f172a, #1d4ed8)",
          color: "#ffffff",
          fontWeight: 700,
          fontSize: "14px",
          boxShadow: "0 8px 24px rgba(0,0,0,0.45)",
          cursor: "pointer",
        }}
      >
        AI
      </button>
    );
  }

  return (
    <div
      style={{
        position: "fixed",
        right: "12px",
        bottom: "calc(12px + env(safe-area-inset-bottom, 0px))",
        zIndex: 99999,
        width: "min(390px, calc(100vw - 24px))",
        height: "min(560px, calc(100vh - 96px))",
        display: "flex",
        flexDirection: "column",
        background: "#0f172a",
        color: "#f8fafc",
        border: "1px solid #334155",
        borderRadius: "16px",
        boxShadow: "0 16px 40px rgba(0,0,0,0.6)",
        overflow: "hidden",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", background: "#1e293b", borderBottom: "1px solid #334155" }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: "14px" }}>Zoom-Pro Gemini AI</div>
          <div style={{ fontSize: "11px", color: health.state === "ok" ? "#4ade80" : health.state === "err" ? "#f87171" : "#94a3b8" }}>
            {health.text || (isNativeApk() ? "APK režim" : "PWA režim")}
          </div>
        </div>
        <div style={{ display: "flex", gap: "6px" }}>
          <button type="button" onClick={() => setShowSettings((v) => !v)} title="URL backendu" style={{ background: "#334155", color: "#fff", border: "none", borderRadius: "8px", padding: "5px 8px", cursor: "pointer", fontSize: "12px" }}>URL</button>
          <button type="button" onClick={() => setMessages([])} title="Vymazat chat" style={{ background: "#334155", color: "#fff", border: "none", borderRadius: "8px", padding: "5px 8px", cursor: "pointer", fontSize: "12px" }}>Smazat</button>
          <button type="button" onClick={() => setOpen(false)} title="Zavřít" style={{ background: "#475569", color: "#fff", border: "none", borderRadius: "8px", padding: "5px 9px", cursor: "pointer", fontWeight: 700 }}>X</button>
        </div>
      </div>

      {showSettings && (
        <div style={{ padding: "8px 12px", background: "#172554", borderBottom: "1px solid #334155", display: "flex", gap: "6px" }}>
          <input
            value={apiUrl}
            onChange={(e) => setApiUrl(e.target.value)}
            placeholder="https://tvuj-backend nebo http://192.168.x.x:3000"
            style={{ flex: 1, padding: "6px 8px", borderRadius: "8px", border: "1px solid #475569", background: "#0f172a", color: "#fff", fontSize: "12px" }}
          />
          <button type="button" onClick={saveSettings} style={{ background: "#2563eb", color: "#fff", border: "none", borderRadius: "8px", padding: "6px 10px", cursor: "pointer", fontSize: "12px" }}>Uložit</button>
        </div>
      )}

      <div style={{ display: "flex", gap: "6px", padding: "8px 10px", borderBottom: "1px solid #1e293b", flexWrap: "wrap" }}>
        <button type="button" onClick={() => setInput("Přepiš do stavebního deníku VZT: ")} style={{ fontSize: "11px", background: "#1e293b", color: "#93c5fd", border: "1px solid #334155", borderRadius: "999px", padding: "4px 8px", cursor: "pointer" }}>Zápis deníku</button>
        <button type="button" onClick={() => setInput("Spočítej průměr Spiro potrubí pro průtok m3/h: ")} style={{ fontSize: "11px", background: "#1e293b", color: "#93c5fd", border: "1px solid #334155", borderRadius: "999px", padding: "4px 8px", cursor: "pointer" }}>Spiro výpočet</button>
      </div>

      <div ref={listRef} style={{ flex: 1, overflowY: "auto", padding: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
        {safeMessages.length === 0 && (
          <div style={{ color: "#94a3b8", fontSize: "13px", padding: "8px" }}>Napiš dotaz (VZT, deník, materiál, výpočty)...</div>
        )}
        {safeMessages.map((m, idx) => (
          <div
            key={idx}
            style={{
              alignSelf: m.role === "user" ? "flex-end" : "flex-start",
              maxWidth: "86%",
              padding: "8px 10px",
              borderRadius: "12px",
              fontSize: "13px",
              lineHeight: 1.4,
              whiteSpace: "pre-wrap",
              background: m.role === "user" ? "#2563eb" : "#1e293b",
              color: "#f8fafc",
            }}
          >
            {m.text}
          </div>
        ))}
        {loading && <div style={{ color: "#93c5fd", fontSize: "12px" }}>Gemini přemýšlí...</div>}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); onSend(); }} style={{ display: "flex", gap: "6px", padding: "8px", borderTop: "1px solid #334155", background: "#1e293b" }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Zeptej se Gemini..."
          disabled={loading}
          style={{ flex: 1, padding: "9px 10px", borderRadius: "10px", border: "1px solid #475569", background: "#0f172a", color: "#fff", fontSize: "14px" }}
        />
        <button type="submit" disabled={loading || !input.trim()} style={{ background: "#2563eb", color: "#fff", border: "none", borderRadius: "10px", padding: "0 14px", fontWeight: 700, cursor: "pointer", opacity: loading || !input.trim() ? 0.5 : 1 }}>
          Odeslat
        </button>
      </form>
    </div>
  );
}
