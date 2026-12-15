import { useEffect, useRef, useState } from 'react';

export function SignaturePadBox({ onChange, label = 'Vlastnoruční podpis (myší nebo prstem)' }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const [hasContent, setHasContent] = useState(false);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth || 340;
    const h = 150;
    c.width = w * dpr;
    c.height = h * dpr;
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  const pos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const p = e.touches ? e.touches[0] : e;
    return { x: p.clientX - rect.left, y: p.clientY - rect.top };
  };

  const start = (e) => {
    e.preventDefault();
    drawing.current = true;
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = pos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const move = (e) => {
    if (!drawing.current) return;
    e.preventDefault();
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = pos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasContent(true);
  };

  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (onChange && canvasRef.current) {
      onChange(canvasRef.current.toDataURL('image/png'));
    }
  };

  const clear = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    setHasContent(false);
    if (onChange) onChange('');
  };

  return (
    <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-950 p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-slate-300">{label}</span>
        <button type="button" onClick={clear} className="text-slate-400 hover:text-rose-400">Vymazat plochu</button>
      </div>
      <canvas
        ref={canvasRef}
        onMouseDown={start}
        onMouseMove={move}
        onMouseUp={end}
        onMouseLeave={end}
        onTouchStart={start}
        onTouchMove={move}
        onTouchEnd={end}
        style={{ touchAction: 'none' }}
        className="h-[150px] w-full cursor-crosshair rounded-xl border border-slate-700 bg-white"
      />
      <p className="text-[11px] text-slate-500">
        {hasContent ? '✓ Podpis je připraven k uložení s časovým razítkem a SHA-256 otiskem.' : 'Podepište se tažením v bílém poli výše.'}
      </p>
    </div>
  );
}
