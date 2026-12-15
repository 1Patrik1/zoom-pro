export const TAX_YEAR = 2026;
export const HIGHER_RATE_FROM = 1762812;
export const PERSONAL_CREDIT = 30840;
export const EXPENSE_RATES = Object.freeze({ 80: 1600000, 60: 1200000, 40: 800000, 30: 600000 });

// Use integer haléře for inputs and supported monetary operations.
export function parseCzk(value, { signed = false } = {}) {
  const normalized = String(value ?? '').trim().replace(',', '.');
  if (!/^-?\d{1,12}(?:\.\d{1,2})?$/.test(normalized) || (!signed && normalized.startsWith('-'))) return null;
  const [whole, decimal = ''] = normalized.replace(/^-/, '').split('.');
  return (Number(whole) * 100 + Number(decimal.padEnd(2, '0'))) * (normalized.startsWith('-') ? -1 : 1);
}

function money(input, { required = false, signed = false } = {}) {
  if (!required && String(input ?? '').trim() === '') return 0;
  const cents = parseCzk(input, { signed });
  if (cents === null) throw new RangeError('Zkontroluj částky: zadej čísla v Kč nejvýše se dvěma desetinnými místy.');
  return cents;
}

function floorBase(cents, step) {
  return Math.floor(Math.max(cents, 0) / (step * 100)) * step;
}

export function calculateIncomeTax({ year, entity, income, expenseMode = 'actual', actualExpenses, flatIncomes = {}, otherPositiveBase, profit, adjustment, deductions, personalCredit = true, otherCredits, advances } = {}) {
  if (year !== TAX_YEAR) throw new RangeError('Výpočet je ověřen pouze pro zdaňovací období 2026.');
  if (entity !== 'osvc' && entity !== 'sro') throw new RangeError('Vyber OSVČ nebo s.r.o.');
  const deductionsCents = money(deductions);
  const advancesCents = money(advances);
  let expenses = 0, totalIncome = 0, preDeduction, base, lowBase, highBase, rawTax;
  if (entity === 'osvc') {
    const other = money(otherPositiveBase);
    if (expenseMode === 'actual') {
      totalIncome = money(income, { required: true });
      expenses = money(actualExpenses);
    } else if (expenseMode === 'flat') {
      if (!Object.keys(EXPENSE_RATES).some(rate => String(flatIncomes[rate] ?? '').trim() !== '')) throw new RangeError('Zadej příjem alespoň do jedné kategorie paušálních výdajů.');
      for (const [rate, cap] of Object.entries(EXPENSE_RATES)) {
        const amount = money(flatIncomes[rate]);
        totalIncome += amount;
        expenses += Math.min(Math.round(Math.min(amount, 200000000) * Number(rate) / 100), cap * 100);
      }
    } else throw new RangeError('Vyber způsob uplatnění výdajů.');
    const businessResult = totalIncome - expenses;
    // A §7 loss cannot be used automatically against the §6 employment base.
    // The other field explicitly requests a user-adjusted positive base.
    preDeduction = Math.max(0, businessResult) + other;
    base = floorBase(preDeduction - deductionsCents, 100);
    lowBase = Math.min(base, HIGHER_RATE_FROM);
    highBase = Math.max(0, base - HIGHER_RATE_FROM);
    rawTax = Math.ceil((15 * lowBase + 23 * highBase) / 100);
  } else {
    preDeduction = money(profit, { required: true, signed: true }) + money(adjustment, { signed: true });
    base = floorBase(preDeduction - deductionsCents, 1000);
    rawTax = base * 21 / 100;
  }
  const requestedCreditsCents = money(otherCredits) + (entity === 'osvc' && personalCredit ? PERSONAL_CREDIT * 100 : 0);
  const creditsCents = Math.min(rawTax * 100, requestedCreditsCents);
  const tax = Math.ceil((rawTax * 100 - creditsCents) / 100);
  return { totalIncome: totalIncome / 100, expenses: expenses / 100, businessResult: (totalIncome - expenses) / 100,
    preDeduction: preDeduction / 100, base, lowBase, highBase, rawTax, credits: creditsCents / 100, tax, advances: advancesCents / 100,
    balance: (tax * 100 - advancesCents) / 100 };
}

export function getInvoiceReference(invoices, year) {
  const seen = new Set();
  let count = 0, total = 0, foreign = 0, skipped = 0;
  for (const invoice of invoices) {
    if (!invoice?.id || seen.has(invoice.id)) continue;
    seen.add(invoice.id);
    if (!['ISSUED', 'ZAPLACENO', 'PAID'].includes(invoice.status) || typeof invoice.issuedAt !== 'string' || !invoice.issuedAt.startsWith(`${year}-`)) continue;
    if (invoice.currency !== 'CZK') { foreign++; continue; }
    const amount = parseCzk(invoice.amount, { signed: true });
    if (amount === null) { skipped++; continue; }
    count++;
    total += amount;
  }
  return { count, total: total / 100, foreign, skipped };
}
