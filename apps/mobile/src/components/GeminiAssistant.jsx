import React, { useState, useEffect, useRef } from 'react';
import { sendZoomAiMessage, checkZoomAiHealth } from '../services/aiClient';

const HISTORY_KEY = 'zoom_ai_chat_history_v1';

const QUICK_PROMPTS = [
  { label: 'Spiro výpočet', text: 'Spočítej doporučený průměr Spiro potrubí pro průtok 800 m3/h na odbočce.' },
  { label: 'Tlaková ztráta', text: 'Jak orientačně spočítat tlakovou ztrátu čtyřhranného potrubí 500x300 mm délky 12 m?' },
  { label: 'Prostup SDK', text: 'Jak správně dotěsnit prostup potrubím Ø 250 skrz sádrokartonovou příčku?' },
  { label: 'Kolize na stavbě', text: 'Potrubí VZT 630x400 kříží kabelový žlab pod stropem. Jaké jsou praktické varianty řešení?' }
];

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
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState(loadHistory);
  const [health, setHealth] = useState({ state: 'idle', text: '' });
  const listRef = useRef(null);

  useEffect(() => {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(messages.slice(-30))); } catch {}
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open]);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setHealth({ state: 'checking', text: 'Ověřuji Gemini…' });
    checkZoomAiHealth().then((h) => {
      if (!active) return;
      if (h.ok) setHealth({ state: 'ok', text: `Online (${h.model || 'Gemini'})` });
      else setHealth({ state: 'err', text: h.message || `Chyba: ${h.code}` });
    });
    return () => { active = false; };
  }, [open]);

  async function onSend(customText) {
    const text = (typeof customText === 'string' ? customText : input).trim();
    if (!text || loading) return;
    const history = messages.slice(-12);
    setMessages((prev) => [...prev, { role: 'user', text }]);
    if (typeof customText !== 'string') setInput('');
    setLoading(true);
    try {
      const reply = await sendZoomAiMessage(text, history);
      setMessages((prev) => [...prev, { role: 'model', text: reply || 'Bez odpovědi.' }]);
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'model', text: `⚠️ ${err?.message || 'Chyba komunikace s AI.'}` }]);
    } finally {
      setLoading(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Otevřít Gemini AI asistenta"
        className="fixed bottom-20 right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-sm font-black text-white shadow-xl border border-white/20 active:scale-95"
      >
        AI
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 backdrop-blur p-3 max-w-md mx-auto">
      <header className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="min-w-0">
          <p className="text-sm font-black text-white">Gemini VZT Asistent</p>
          <p className={`text-[11px] truncate ${health.state === 'ok' ? 'text-emerald-400' : health.state === 'err' ? 'text-rose-400' : 'text-slate-400'}`}>
            {health.text || 'Připraven'}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMessages([])}
            className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-300"
          >
            Smazat
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-black text-white"
          >
            ✕
          </button>
        </div>
      </header>

      <div className="flex gap-1.5 overflow-x-auto py-2 shrink-0">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q.label}
            type="button"
            disabled={loading}
            onClick={() => onSend(q.text)}
            className="shrink-0 rounded-full border border-sky-500/30 bg-slate-900 px-3 py-1 text-[11px] font-bold text-sky-300"
          >
            {q.label}
          </button>
        ))}
      </div>

      <div ref={listRef} className="flex-1 overflow-y-auto space-y-2 py-2 pr-1">
        {messages.length === 0 && (
          <div className="rounded-2xl border border-white/10 bg-slate-900 p-3 text-xs text-slate-400">
            Zeptej se na výpočty VZT, normy, kolize nebo postup montáže.
          </div>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={`rounded-2xl px-3 py-2 text-xs whitespace-pre-wrap break-words ${
              m.role === 'user'
                ? 'ml-8 bg-sky-600 text-white'
                : 'mr-6 border border-white/10 bg-slate-900 text-slate-100'
            }`}
          >
            {m.text}
          </div>
        ))}
        {loading && (
          <div className="mr-6 rounded-2xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-slate-400">
            Přemýšlím…
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); onSend(); }}
        className="flex gap-2 border-t border-white/10 pt-2.5"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Napiš dotaz pro Gemini…"
          className="flex-1 rounded-xl border border-white/10 bg-slate-900 px-3 py-2.5 text-sm text-white outline-none focus:ring-2 focus:ring-sky-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50"
        >
          Poslat
        </button>
      </form>
    </div>
  );
}
