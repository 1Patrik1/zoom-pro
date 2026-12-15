import { fireEvent, screen } from '@testing-library/dom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../api/client.js';
import { PoTab } from './PoTab.jsx';

vi.mock('../../api/client.js', () => ({ api: { request: vi.fn() } }));

const po = { id: 'order-1', status: 'PARTIALLY_RECEIVED' };
const detail = {
  po,
  lines: [
    { id: 'line-1', catalogItemId: 'item-1', sku: 'SKU', qty: 0.3, receivedQty: '0.1', remainingQty: '0.2' },
    { id: 'line-2', catalogItemId: 'item-1', sku: 'SKU', qty: 4, receivedQty: '0', remainingQty: '4' },
    { id: 'line-3', catalogItemId: 'item-2', sku: 'DONE', qty: 1, receivedQty: '1', remainingQty: '0' },
  ],
};

describe('purchase order receipt form', () => {
  let container, root;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.body.appendChild(document.createElement('div'));
    root = createRoot(container);
    api.request.mockReset().mockImplementation(async (url) => {
      if (url === '/api/distribution/po') return { rows: [po] };
      if (url === '/api/distribution/po/order-1') return detail;
      if (url === '/api/distribution/po/order-1/receive') return { status: 'PARTIALLY_RECEIVED', received: 1 };
      throw new Error(`Unexpected request: ${url}`);
    });
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  async function open() {
    await act(async () => root.render(<PoTab token="test-token" />));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Převzít' })));
    return {
      inputs: await screen.findAllByRole('spinbutton'),
      submit: screen.getByRole('button', { name: 'Převzít a naskladnit' }),
    };
  }

  it('shows progress, blocks blank and excessive amounts, and submits only the selected line ID', async () => {
    const { inputs: [first, second, completed], submit } = await open();
    expect(screen.getByText('Objednáno 0.3 · Přijato 0.1 · Zbývá 0.2')).toBeTruthy();
    expect(first.value).toBe('');
    expect(second.value).toBe('');
    expect(completed.disabled).toBe(true);
    expect(submit.disabled).toBe(true);
    act(() => fireEvent.change(first, { target: { value: '0.21' } }));
    expect(submit.disabled).toBe(true);
    act(() => fireEvent.change(first, { target: { value: '0.2' } }));
    expect(submit.disabled).toBe(false);
    await act(async () => fireEvent.click(submit));
    expect(screen.getByText('Objednávka přijata částečně — naskladněné řádky: 1.')).toBeTruthy();
    expect(api.request).toHaveBeenCalledWith('/api/distribution/po/order-1/receive', {
      method: 'POST', token: 'test-token', body: { lines: [{ lineId: 'line-1', qty: '0.2' }] },
    });
    expect(api.request.mock.calls.filter(([url]) => url === '/api/distribution/po')).toHaveLength(2);
  });

  it('fills only outstanding quantities when requested, without submitting automatically', async () => {
    const { inputs: [first, second, completed], submit } = await open();
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Vyplnit zbývající množství' })));
    expect([first.value, second.value, completed.value]).toEqual(['0.2', '4', '']);
    expect(submit.disabled).toBe(false);
    expect(api.request.mock.calls.some(([url]) => url.endsWith('/receive'))).toBe(false);
  });
});
