import { useEffect, useRef, useState } from 'react';

export function SignaturePadBox({ onChange, label = 'Vlastnoruční podpis (myší nebo prstem)' }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const [hasContent, setHasContent] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 340;
    const height = 150;
    canvas.width = Math.min(Math.round(width * ratio), 1600);
    canvas.height = Math.min(Math.round(height * ratio), 600);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#0f172a';
    ctx.fillStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    return undefined;
  }, []);

  const pos = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const start = (event) => {
    event.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawing.current = true;
    canvas.setPointerCapture?.(event.pointerId);
    const ctx = canvas.getContext('2d');
    const { x, y } = pos(event);
    ctx.beginPath();
    ctx.arc(x, y, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y);
    setHasContent(true);
  };

  const move = (event) => {
    if (!drawing.current || !canvasRef.current) return;
    event.preventDefault();
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = pos(event);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const end = (event) => {
    if (!drawing.current) return;
    drawing.current = false;
    if (event?.pointerId !== undefined && canvasRef.current?.hasPointerCapture?.(event.pointerId)) {
      canvasRef.current.releasePointerCapture(event.pointerId);
    }
    if (onChange && canvasRef.current) onChange(canvasRef.current.toDataURL('image/png'));
  };

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, rect.width, rect.height);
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
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        style={{ touchAction: 'none' }}
        className="h-[150px] w-full cursor-crosshair rounded-xl border border-slate-700 bg-white"
      />
      <p className="text-[11px] text-slate-500">
        {hasContent ? '✓ Podpis je připraven k uložení.' : 'Podepište se tažením v bílém poli výše prstem nebo myší.'}
      </p>
    </div>
  );
}
