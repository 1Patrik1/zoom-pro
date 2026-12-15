import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { fireEvent, screen } from '@testing-library/dom';
import { calculateIncomeTax, getInvoiceReference, parseCzk } from '../../../../../shared/cz-income-tax.js';
import { IncomeTaxPanel } from '../../../../../shared/IncomeTaxPanel.jsx';

const calc = inputs => calculateIncomeTax({ year: 2026, ...inputs });

it('parses decimal Czech amounts and rejects scientific notation and invalid signed income', () => {
  expect(parseCzk('12,03')).toBe(1203);
  expect(parseCzk('-12,03', { signed: true })).toBe(-1203);
  for (const input of ['12,031', '1e7', '-1', '12.34,90', '∞', '']) expect(parseCzk(input)).toBeNull();
  expect(() => calc({ year: 2027, entity: 'osvc', income: '1000' })).toThrow('2026');
});

it('rounds the OSVČ base first, taxes only the excess at 23 %, subtracts the annual credit and advances', () => {
  expect(calc({ entity: 'osvc', income: '1762899,99', personalCredit: false })).toMatchObject({ base: 1762800, highBase: 0, tax: 264420 });
  expect(calc({ entity: 'osvc', income: '1762999,99', advances: '1000,20' })).toMatchObject({ base: 1762900, lowBase: 1762812, highBase: 88, rawTax: 264443, tax: 233603, balance: 232602.8 });
});

it('applies each expense ceiling separately and never offsets employment with business loss', () => {
  expect(calc({ entity: 'osvc', expenseMode: 'flat', flatIncomes: { 80: '2200000', 60: '2500000', 40: '2300000', 30: '2500000' } })).toMatchObject({ expenses: 4200000, totalIncome: 9500000, base: 5300000 });
  expect(calc({ entity: 'osvc', income: '10000', actualExpenses: '15000', otherPositiveBase: '400000' })).toMatchObject({ businessResult: -5000, base: 400000, tax: 29160 });
});

it('uses adjusted corporate profit and never converts a credit or loss to negative tax', () => {
  expect(calc({ entity: 'sro', profit: '1255000,99', adjustment: '-22000', deductions: '1200', otherCredits: '500', advances: '100000' })).toMatchObject({ preDeduction: 1233000.99, base: 1231000, rawTax: 258510, tax: 258010, balance: 158010 });
  expect(calc({ entity: 'sro', profit: '-100', otherCredits: '1000', advances: '200' })).toMatchObject({ tax: 0, balance: -200 });
});

it('uses only distinct, in-period, issued CZK invoices and the amount before VAT', () => {
  const invoice = { currency: 'CZK', status: 'ISSUED', amount: '1000.45', amountTotal: '1210.54', issuedAt: '2026-11-22T17:00:00Z' };
  expect(getInvoiceReference([{ ...invoice, id: 'a' }, { ...invoice, id: 'a' }, { ...invoice, id: 'b', currency: 'EUR' }, { ...invoice, id: 'c', status: 'DRAFT' }, { ...invoice, id: 'd', issuedAt: '2025-01-01' }, { ...invoice, id: 'e', status: 'ZAPLACENO', amount: '-100.45' }, { ...invoice, id: 'f', amount: 'bad' }], 2026)).toEqual({ count: 2, total: 900, foreign: 1, skipped: 1 });
});

it('automatically recalculates after prefill and keeps corporate and personal data separate', () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  try {
    act(() => root.render(<IncomeTaxPanel useState={useState} showInvoiceReference invoices={[{ id: 'a', currency: 'CZK', status: 'ISSUED', amount: 300000, issuedAt: '2026-02-01' }]} />));
    host.querySelector('details').open = true;
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Použít součet jako návrh příjmů' })); });
    expect(screen.getByText(/Odhad daně po slevách:/).textContent.replace(/\s/g, '')).toContain('14160');
    act(() => { fireEvent.change(screen.getByLabelText('Typ poplatníka'), { target: { value: 'sro' } }); });
    expect(screen.queryByText(/Odhad daně po slevách:/)).toBeNull();
    act(() => { fireEvent.change(screen.getByLabelText(/Účetní výsledek/), { target: { value: '100000' } }); });
    expect(screen.getByText(/Odhad daně po slevách:/).textContent.replace(/\s/g, '')).toContain('21000');
  } finally { act(() => root.unmount()); host.remove(); delete globalThis.IS_REACT_ACT_ENVIRONMENT; }
});
