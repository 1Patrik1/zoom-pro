// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../api/client.js';
import { ImportJobDetailPanel } from '../imports/ImportJobDetailPanel.jsx';
import { ImportsPage } from '../imports/ImportsPage.jsx';
import { ExportJobDetailPanel } from './ExportJobDetailPanel.jsx';

vi.mock('../../api/client.js', () => ({ api: { get: vi.fn(), post: vi.fn() } }));

describe('inventory CSV feature UI', () => {
  let root, container;
  const job = { id: 'preview', sourceFileName: 'stock.csv', auditReason: 'inventory_csv_validation_v1', status: 'FAILED',
    totalRows: 1, successRows: 0, errorRows: 1 };
  const rowResults = [{ rowNumber: 2, status: 'ERROR', messages: ['quantity: neplatná hodnota'] }];

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.resetAllMocks();
    container = document.body.appendChild(document.createElement('div'));
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('posts inline CSV as a dry run and displays the returned row errors', async () => {
    api.get.mockResolvedValue([]);
    api.post.mockResolvedValue({ ...job, rowResults });
    const csvText = 'name,quantity,unit\nPotrubí,-1,ks';
    await act(async () => root.render(<ImportsPage token="fixture-token" />));
    const input = screen.getByLabelText('Soubor CSV');
    const bytes = new TextEncoder().encode(csvText);
    fireEvent.change(input, { target: { files: [{ name: 'stock.csv', size: bytes.byteLength, arrayBuffer: async () => bytes.buffer }] } });
    await act(async () => fireEvent.submit(input.form));
    expect(api.post).toHaveBeenCalledWith('imports/jobs', 'fixture-token', {
      moduleKey: 'inventory', format: 'CSV', sourceFileName: 'stock.csv', isDryRun: true, csvText
    });
    expect(screen.getByText('quantity: neplatná hodnota')).toBeTruthy();
    expect(screen.getByText('Ověřeno 1 řádků, z toho 1 s chybou. Sklad se nezměnil.')).toBeTruthy();
  });

  it('loads saved validation rows and does not present legacy imports as executed', async () => {
    api.get.mockResolvedValue(rowResults);
    await act(async () => root.render(<ImportJobDetailPanel item={job} token="fixture-token" />));
    expect(api.get).toHaveBeenCalledWith('imports/jobs/preview/rows', 'fixture-token');
    expect(screen.getByText('quantity: neplatná hodnota')).toBeTruthy();
    await act(async () => root.render(<ImportJobDetailPanel item={{ ...job, auditReason: null }} token="fixture-token" />));
    expect(screen.getByText('Starší záznam · neověřeno')).toBeTruthy();
    expect(screen.queryByText('quantity: neplatná hodnota')).toBeNull();
  });

  it('offers download only for saved CSV and uses the authenticated endpoint', async () => {
    const item = { id: 'stored', status: 'COMPLETED', moduleKey: 'inventory', format: 'CSV',
      outputFileUrl: 'https://example.invalid/ignored', recordCount: 1, outputSizeBytes: 63 };
    await act(async () => root.render(<ExportJobDetailPanel item={item} token="fixture-token" />));
    expect(screen.queryByRole('button', { name: 'Stáhnout CSV' })).toBeNull();
    expect(screen.getByText('Bez dostupného souboru')).toBeTruthy();

    api.get.mockRejectedValue(new Error('Chybí oprávnění'));
    await act(async () => root.render(<ExportJobDetailPanel item={{ ...item, fileAvailable: true }} token="fixture-token" />));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Stáhnout CSV' })));
    expect(api.get).toHaveBeenCalledWith('exports/jobs/stored/download', 'fixture-token');
    expect(screen.getByRole('alert').textContent).toBe('Stažení selhalo: Chybí oprávnění');
  });
});
