import { calculateIncomeTax, EXPENSE_RATES, getInvoiceReference, HIGHER_RATE_FROM, TAX_YEAR } from './cz-income-tax.js';

const inputStyle = 'mt-1 block w-full rounded-xl border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-white';
const czk = new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: 'CZK', maximumFractionDigits: 2 });
const captions = { 80: 'Řemeslná živnost, zemědělství, lesní a vodní hospodářství', 60: 'Ostatní živnosti', 40: 'Jiná samostatná činnost', 30: 'Nájem obchodního majetku' };

// Each application supplies its own React hook (the mobile and web use different React versions).
export function IncomeTaxPanel({ useState, invoices = [], showInvoiceReference = false, initialEntity = 'osvc' }) {
  const [entity, setEntity] = useState(initialEntity);
  const [values, setValues] = useState({ osvc: { expenseMode: 'actual', flatIncomes: {}, personalCredit: true }, sro: {} });
  const active = values[entity];
  const update = (key, value) => setValues(current => ({ ...current, [entity]: { ...current[entity], [key]: value } }));
  const flat = active.expenseMode === 'flat';
  let result, error;
  const hasInput = entity === 'sro' ? active.profit?.trim() : flat ? Object.values(active.flatIncomes).some(value => value.trim()) : active.income?.trim();
  if (hasInput) {
    try { result = calculateIncomeTax({ year: TAX_YEAR, entity, ...active }); }
    catch (issue) { error = issue.message; }
  }
  const invoiceRef = showInvoiceReference ? getInvoiceReference(invoices, TAX_YEAR) : null;
  function field(label, key, { signed = false, optional = true } = {}) {
    return <Amount key={key} label={label} value={active[key] || ''} onChange={value => update(key, value)} signed={signed} optional={optional} />;
  }
  return <details className="rounded-2xl border border-slate-700 bg-slate-900 p-4 text-slate-100">
    <summary className="cursor-pointer font-bold text-sky-300">Daň z příjmů ČR · roční odhad {TAX_YEAR}</summary>
    <p className="my-3 text-sm text-slate-300">Výsledek se přepočítává při změně údajů. Částky jsou v Kč a zůstávají v této otevřené stránce; výpočet nemění faktury ani nevytváří přiznání.</p>
    <label className="block text-xs font-bold">Typ poplatníka
      <select className={inputStyle} value={entity} onChange={event => setEntity(event.target.value)}><option value="osvc">OSVČ</option><option value="sro">s.r.o.</option></select>
    </label>
    {invoiceRef && <aside className="my-3 rounded-xl border border-slate-700 p-3 text-xs text-slate-300">
      <p>Podklad z viditelných vystavených dokladů v CZK za {TAX_YEAR}: <strong>{czk.format(invoiceRef.total)} bez DPH</strong> (počet dokladů: {invoiceRef.count}). Nezahrnuto: {invoiceRef.foreign} v jiné měně, {invoiceRef.skipped} bez platné částky.</p>
      <p className="mt-1">Jde o součet podle data vystavení, ne účetní výsledek ani spolehlivý přehled přijatých plateb. Výkazy montérů se nezapočítávají.</p>
      {entity === 'osvc' && !flat && invoiceRef.count > 0 && invoiceRef.total >= 0 && <button type="button" className="mt-2 rounded-lg border border-sky-500 px-3 py-2" onClick={() => update('income', String(invoiceRef.total))}>Použít součet jako návrh příjmů</button>}
    </aside>}
    <div className="my-3 grid gap-3 sm:grid-cols-2">
      {entity === 'osvc' ? <>
        <label className="block text-xs font-bold sm:col-span-2">Způsob uplatnění výdajů
          <select className={inputStyle} value={active.expenseMode} onChange={event => update('expenseMode', event.target.value)}><option value="actual">Skutečné výdaje</option><option value="flat">Výdaje procentem z příjmů (ne paušální daň)</option></select>
        </label>
        {flat ? [80, 60, 40, 30].map(rate => <Amount key={rate} label={`Příjem ${rate} % · ${captions[rate]}`} value={active.flatIncomes[rate] || ''} onChange={value => update('flatIncomes', { ...active.flatIncomes, [rate]: value })} />)
          : <>{field('Roční zdanitelné příjmy z podnikání', 'income', { optional: false })}{field('Daňově uznatelné výdaje', 'actualExpenses')}</>}
        {field('Ostatní kladný dílčí základ po korekcích (např. zaměstnání)', 'otherPositiveBase')}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active.personalCredit} onChange={event => update('personalCredit', event.target.checked)} /> Uplatnit základní roční slevu na poplatníka</label>
      </> : <>{field('Účetní výsledek hospodaření před zdaněním', 'profit', { signed: true, optional: false })}{field('Čistá daňová úprava účetního výsledku (+/−)', 'adjustment', { signed: true })}</>}
      {field('Ověřené odpočty od základu daně', 'deductions')}
      {field('Další ověřené slevy (bez daňového bonusu)', 'otherCredits')}
      {field('Zaplacené zálohy / sražené zálohy', 'advances')}
    </div>
    {error && <p role="alert" className="text-amber-300">{error}</p>}
    {result && <div aria-live="polite" className="rounded-xl border border-sky-800 bg-slate-950 p-3 text-sm">
      <p className="mb-2 font-bold text-sky-300">Odhad daně po slevách: {czk.format(result.tax)}</p>
      {entity === 'osvc' && <p>Výdaje: {czk.format(result.expenses)} · Výsledek podnikání: {czk.format(result.businessResult)}</p>}
      <p>Zaokrouhlený základ: {czk.format(result.base)} · Daň před slevami: {czk.format(result.rawTax)} · Uplatněné slevy: {czk.format(result.credits)}</p>
      <p>{entity === 'osvc' ? `15 % do ${czk.format(HIGHER_RATE_FROM)}, 23 % nad hranicí` : 'Standardní sazba 21 %'}</p>
      <p className="mt-2 font-bold">{result.balance < 0 ? 'Odhad přeplatku' : 'Odhad doplatku'} po zálohách: {czk.format(Math.abs(result.balance))}</p>
      {entity === 'osvc' && result.businessResult < 0 && <p className="mt-2 text-amber-300">Ztráta z podnikání se proti ostatním příjmům automaticky neuplatní; případný zápočet ověř a zohledni v ostatním základu.</p>}
    </div>}
    <p className="mt-3 text-xs text-slate-300">Bez DPH, sociálního a zdravotního pojištění, paušální daně, dividend a daňového bonusu. Způsobilost odpočtů a slev ani daňové úpravy kalkulačka neposuzuje. <a className="underline" href="https://e-sbirka.gov.cz/sb/1992/586" target="_blank" rel="noreferrer">Zákon o daních z příjmů</a>.</p>
  </details>;
}

function Amount({ label, value, onChange, optional = true, signed = false }) {
  return <label className="block text-xs font-bold">{label}
    <input className={inputStyle} inputMode={signed ? 'text' : 'decimal'} value={value} onChange={event => onChange(event.target.value)} placeholder={optional ? '0' : 'Zadej částku'} />
  </label>;
}
