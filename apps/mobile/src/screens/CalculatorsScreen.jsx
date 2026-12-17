import { useMemo, useState } from 'react';
import { Calculator, AlertTriangle } from 'lucide-react';
import {
  STANDARD_ROUND_DIAMETERS_MM,
  MEDIUM_PRESETS,
  DUCT_MATERIALS,
  VELOCITY_CATEGORIES,
  recommendedSpiroMm,
  calculatePressureDropMobile,
  calculateOffsetPieceMobile
} from '../lib/vzt-calc.js';

export function CalculatorsScreen() {
  const [mode, setMode] = useState('flow');
  const [medium, setMedium] = useState('vzt');
  const [shape, setShape] = useState('round');
  const [flow, setFlow] = useState('800');
  const [cat, setCat] = useState('branch_duct');
  const [diam, setDiam] = useState('250');
  const [width, setWidth] = useState('400');
  const [height, setHeight] = useState('200');

  const [lenM, setLenM] = useState('10');
  const [material, setMaterial] = useState('galvanized_steel');
  const [zetaSum, setZetaSum] = useState('1.5');
  const [sheetThick, setSheetThick] = useState('0.8');

  const [offsetH, setOffsetH] = useState('350');
  const [angleDeg, setAngleDeg] = useState('45');
  const [radiusRatio, setRadiusRatio] = useState('1.0');
  const [flangeMm, setFlangeMm] = useState('30');

  const maxV = medium === 'vzt' ? VELOCITY_CATEGORIES[cat].max : MEDIUM_PRESETS[medium].maxVel;
  const recSpiro = useMemo(() => recommendedSpiroMm(flow, maxV), [flow, maxV]);

  const roundRes = useMemo(() => calculatePressureDropMobile({
    medium, shape: 'round', diameter: diam, flowM3h: flow, lengthM: lenM,
    material, zetaSum, sheetThicknessMm: sheetThick
  }), [medium, diam, flow, lenM, material, zetaSum, sheetThick]);

  const rectRes = useMemo(() => calculatePressureDropMobile({
    medium, shape: 'rect', width, height, flowM3h: flow, lengthM: lenM,
    material, zetaSum, sheetThicknessMm: sheetThick
  }), [medium, width, height, flow, lenM, material, zetaSum, sheetThick]);

  const activeLoss = shape === 'round' ? roundRes : rectRes;

  const offsetRes = useMemo(() => calculateOffsetPieceMobile({
    shape, diameter: diam, width, height,
    offset: offsetH, angleDeg, radiusRatio, flangeAllowance: flangeMm
  }), [shape, diam, width, height, offsetH, angleDeg, radiusRatio, flangeMm]);

  return (
    <div className="space-y-3 pb-24">
      <header>
        <h2 className="text-xl font-black flex items-center gap-2">
          <Calculator size={20} className="text-cyan-400" /> VZT & TZB Kalkulačky
        </h2>
        <p className="text-xs text-slate-400">100% offline · přesný Colebrook–White & EN 12237 / EN 1505.</p>
      </header>

      <div className="grid grid-cols-3 gap-1.5">
        {[
          { id: 'flow', label: 'Průtok' },
          { id: 'loss', label: 'Ztráta / Plech' },
          { id: 'offset', label: 'Etážka' }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMode(t.id)}
            className={`rounded-xl py-2 text-xs font-black ${mode === t.id ? 'bg-cyan-600 text-white' : 'bg-slate-900 text-slate-400 border border-white/10'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {mode === 'flow' && (
        <>
          <div className="card space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-bold text-slate-300">Médium</label>
                <select value={medium} onChange={(e) => setMedium(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-xs">
                  {Object.entries(MEDIUM_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-300">Průtok Q (m³/h)</label>
                <input type="number" value={flow} onChange={(e) => setFlow(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" />
              </div>
            </div>
            {medium === 'vzt' && (
              <div>
                <label className="text-[11px] font-bold text-slate-300">Typ úseku</label>
                <select value={cat} onChange={(e) => setCat(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-xs">
                  {Object.entries(VELOCITY_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
            )}
          </div>

          <div className="card space-y-2">
            <p className="text-sm font-black">Kruhové potrubí (Spiro)</p>
            <select value={diam} onChange={(e) => setDiam(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2.5 text-sm">
              {STANDARD_ROUND_DIAMETERS_MM.map((s) => <option key={s} value={s}>Ø {s} mm</option>)}
            </select>
            <div className="flex items-center justify-between pt-1 text-sm">
              <span>Rychlost proudění:</span>
              <strong className={roundRes.velocityMs > maxV ? 'text-rose-400' : 'text-emerald-400'}>{roundRes.velocityMs.toFixed(2)} m/s</strong>
            </div>
            <p className="text-xs text-slate-400">Doporučené Spiro (≤ {maxV} m/s): <b className="text-cyan-300">Ø {recSpiro} mm</b></p>
            <p className="text-xs text-slate-400">Průřez: {(roundRes.areaM2 * 10000).toFixed(1)} cm² ({roundRes.areaM2} m²)</p>
          </div>

          <div className="card space-y-2">
            <p className="text-sm font-black">Čtyřhranné potrubí</p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-slate-400">Šířka A (mm)</label>
                <input type="number" value={width} onChange={(e) => setWidth(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" />
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Výška B (mm)</label>
                <input type="number" value={height} onChange={(e) => setHeight(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" />
              </div>
            </div>
            <div className="flex items-center justify-between pt-1 text-sm">
              <span>Rychlost proudění:</span>
              <strong className={rectRes.velocityMs > maxV ? 'text-rose-400' : 'text-emerald-400'}>{rectRes.velocityMs.toFixed(2)} m/s</strong>
            </div>
            <p className="text-xs text-slate-400">Hydraulický průměr dₕ: <b className="text-white">{rectRes.hydraulicDiameterMm} mm</b> · Ekviv. dₑ: <b className="text-white">{rectRes.equivalentDiameterMm} mm</b></p>
          </div>
        </>
      )}

      {mode === 'loss' && (
        <div className="card space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setShape('round')} className={`rounded-xl py-1.5 text-xs font-black ${shape === 'round' ? 'bg-sky-600 text-white' : 'bg-slate-950 text-slate-400 border border-white/10'}`}>Kruhové Ø {diam}</button>
            <button type="button" onClick={() => setShape('rect')} className={`rounded-xl py-1.5 text-xs font-black ${shape === 'rect' ? 'bg-sky-600 text-white' : 'bg-slate-950 text-slate-400 border border-white/10'}`}>Čtyřhran {width}×{height}</button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div><label className="text-[11px] text-slate-400">Délka L (m)</label><input type="number" step="0.5" value={lenM} onChange={(e) => setLenM(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
            <div><label className="text-[11px] text-slate-400">Σ ζ tvarovek</label><input type="number" step="0.1" value={zetaSum} onChange={(e) => setZetaSum(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
            <div><label className="text-[11px] text-slate-400">Plech (mm)</label><input type="number" step="0.1" value={sheetThick} onChange={(e) => setSheetThick(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
          </div>
          {medium === 'vzt' && (
            <select value={material} onChange={(e) => setMaterial(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-xs">
              {Object.entries(DUCT_MATERIALS).map(([k, v]) => <option key={k} value={k}>Materiál: {v.label}</option>)}
            </select>
          )}
          <div className="rounded-xl bg-slate-950 p-3 space-y-1 text-xs">
            <p>Rychlost v: <b className="text-white">{activeLoss.velocityMs.toFixed(2)} m/s</b> · dₕ: <b className="text-white">{activeLoss.hydraulicDiameterMm} mm</b></p>
            <p>Reynolds Re: <b className="text-slate-200">{activeLoss.reynolds.toLocaleString('cs-CZ')}</b> · λ (Colebrook): <b className="text-slate-200">{activeLoss.frictionFactor}</b></p>
            <p>Měrná ztráta třením: <b className="text-cyan-300">{activeLoss.frictionPerMeterPa.toFixed(2)} Pa/m</b></p>
            <p>Třecí ztráta ({lenM} m): <b className="text-white">{activeLoss.straightLossPa.toFixed(1)} Pa</b> · Místní: <b className="text-white">{activeLoss.fittingLossPa.toFixed(1)} Pa</b></p>
            <p>Celková tlaková ztráta Δp: <b className="text-amber-300 text-sm">{activeLoss.totalLossPa.toFixed(1)} Pa</b></p>
            <p className="border-t border-white/10 pt-1.5">Plocha pláště: <b className="text-emerald-300">{activeLoss.surfaceAreaM2.toFixed(2)} m²</b> · Hmotnost: <b className="text-white">{activeLoss.weightPureKg.toFixed(1)} kg</b></p>
          </div>
        </div>
      )}

      {mode === 'offset' && (
        <div className="card space-y-2.5">
          <p className="text-sm font-black">Etážka (2 kolena + rovný mezikus)</p>
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setShape('round')} className={`rounded-xl py-1.5 text-xs font-black ${shape === 'round' ? 'bg-sky-600 text-white' : 'bg-slate-950 text-slate-400 border border-white/10'}`}>Kruhové Ø {diam}</button>
            <button type="button" onClick={() => setShape('rect')} className={`rounded-xl py-1.5 text-xs font-black ${shape === 'rect' ? 'bg-sky-600 text-white' : 'bg-slate-950 text-slate-400 border border-white/10'}`}>Čtyřhran {width}×{height}</button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="text-[11px] text-slate-400">Vyosení H (mm)</label><input type="number" value={offsetH} onChange={(e) => setOffsetH(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
            <div>
              <label className="text-[11px] text-slate-400">Úhel kolen (°)</label>
              <select value={angleDeg} onChange={(e) => setAngleDeg(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm">
                {['15', '30', '45', '60'].map((a) => <option key={a} value={a}>{a}°</option>)}
              </select>
            </div>
            <div><label className="text-[11px] text-slate-400">Poloměr R/D</label><input type="number" step="0.1" value={radiusRatio} onChange={(e) => setRadiusRatio(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
            <div><label className="text-[11px] text-slate-400">Příruba/hrdlo (mm)</label><input type="number" value={flangeMm} onChange={(e) => setFlangeMm(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/10 p-2 text-sm" /></div>
          </div>

          {offsetRes.warning && (
            <div className="rounded-xl bg-amber-500/20 border border-amber-500/40 p-2.5 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {offsetRes.warning}
            </div>
          )}

          <div className="rounded-xl bg-slate-950 p-3 space-y-1 text-xs">
            <p>Poloměr kolen R: <b className="text-white">{offsetRes.elbowCenterRadiusMm} mm</b> (min. vyosení {offsetRes.minimumOffsetPossibleMm} mm)</p>
            <p>Osová délka mezikusu L: <b className="text-cyan-300 text-sm">{offsetRes.pieceLengthMm} mm</b></p>
            <p>Čistý střih (po odečtu 2× příruby): <b className="text-emerald-400 text-sm">{offsetRes.pieceLengthNetMm} mm</b></p>
            <p>Celková stavební délka (projekce): <b className="text-white">{offsetRes.projectedRunMm} mm</b></p>
          </div>
        </div>
      )}
    </div>
  );
}
