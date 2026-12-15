import { describe, expect, it } from 'vitest';
import { dispatchTool, MCP_TOOL_SPECS, MCP_PROTOCOL_VERSION } from './tools.js';
import { handleJsonRpc } from './mcp.routes.js';

// stub kontext — scopes jako Set (stejně jako api-auth middleware)
function ctx(scopes = ['projects:read', 'takeoff:read', 'calculations:read', 'calculations:write', 'documents:read', 'inventory:read', 'mcp:use']) {
  return { companyId: 'test-company', scopes: new Set(scopes), apiKeyId: 'k1' };
}

describe('MCP nástroje — registry a oprávnění (zadání §8)', () => {
  it('všech 9 požadovaných nástrojů je registrováno', () => {
    const names = MCP_TOOL_SPECS.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining([
      'list_projects', 'get_project_details', 'get_project_documents', 'get_takeoff',
      'analyze_calculation', 'create_calculation_draft', 'get_inventory',
      'create_task', 'get_workflow_status'
    ]));
    expect(MCP_TOOL_SPECS).toHaveLength(9);
  });

  it('bez scope odmítne nástroj (403, stejná oprávnění jako API)', async () => {
    await expect(dispatchTool(ctx(['projects:read']), 'get_inventory', {}))
      .rejects.toThrow('API klíč nemá scope: inventory:read');
    await expect(dispatchTool(ctx([]), 'list_projects', {})).rejects.toThrow();
  });

  it('neznámý nástroj → 404', async () => {
    await expect(dispatchTool(ctx(), 'hack_db', {})).rejects.toThrow('Neznámý MCP nástroj');
  });

  it('analyze_calculation počítá přes engineering-core (deterministicky)', async () => {
    const r = await dispatchTool(ctx(), 'analyze_calculation', { shape: 'round', diameter: 200, flowM3h: 500, lengthM: 10, elbows90: 2 });
    expect(r.metrics.surfaceAreaM2).toBeGreaterThan(0);
    expect(r.pressure.totalLossPa).toBeGreaterThan(0);
  });

  it('create_task upřímně hlásí NOT_IMPLEMENTED (P2) — nic falešného', async () => {
    const r = await dispatchTool(ctx(), 'create_task', { projectId: 'x', title: 'y' });
    expect(r.reason).toBe('NOT_IMPLEMENTED');
  });
});

describe('MCP JSON-RPC transport (Streamable HTTP)', () => {
  it('initialize vrátí protocolVersion a serverInfo', async () => {
    const r = await handleJsonRpc(ctx(), { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    expect(r.result.protocolVersion).toBe(MCP_PROTOCOL_VERSION);
    expect(r.result.serverInfo.name).toBe('zoom-pro-mcp');
  });

  it('tools/list vrací 9 nástrojů se schématy', async () => {
    const r = await handleJsonRpc(ctx(), { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect(r.result.tools).toHaveLength(9);
    expect(r.result.tools[0]).toHaveProperty('inputSchema');
  });

  it('tools/call provede nástroj a zabalí výsledek do content', async () => {
    const r = await handleJsonRpc(ctx(), { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'analyze_calculation', arguments: { shape: 'rect', width: 500, height: 300, length: 1200 } } });
    expect(r.result.isError).toBe(false);
    const parsed = JSON.parse(r.result.content[0].text);
    expect(parsed.metrics.surfaceAreaM2).toBeGreaterThan(0);
  });

  it('tools/call bez scope → JSON-RPC error (ne výjimka)', async () => {
    const r = await handleJsonRpc(ctx(['projects:read']), { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_inventory', arguments: {} } });
    expect(r.error).toBeDefined();
    expect(r.error.code).toBe(-32001); // 403 mapping
  });

  it('nevalidní JSON-RPC → -32600, neznámá metoda → -32601, notifikace → 202 (null)', async () => {
    const bad = await handleJsonRpc(ctx(), { id: 5 });
    expect(bad.error.code).toBe(-32600);
    const unknown = await handleJsonRpc(ctx(), { jsonrpc: '2.0', id: 6, method: 'resources/list' });
    expect(unknown.error.code).toBe(-32601);
    expect(await handleJsonRpc(ctx(), { jsonrpc: '2.0', method: 'notifications/initialized' })).toBe(null);
  });
});
