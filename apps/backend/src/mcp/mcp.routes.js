import { Router } from 'express';
import { apiAuth, auditApiAccess } from '../middleware/api-auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireCapability } from '../middleware/require-capability.js';
import { HttpError } from '../utils/http-error.js';
import { MCP_TOOL_SPECS, MCP_PROTOCOL_VERSION, dispatchTool } from './tools.js';

/**
 * P1 — MCP server transport: Streamable HTTP (JSON-RPC 2.0), bez nových závislostí.
 * Podporuje: initialize, tools/list, tools/call (+ ping). GET → 405 (server nenabízí
 * SSE stream; spec toto připouští). Autentizace: Bearer API klíč se scopen 'mcp:use'.
 * MCP NIKDY neobchází autorizaci — používá výhradně v1Service / engineering-core
 * se scopeem firmy z API klíče (zadání §8).
 */

function jsonRpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function jsonRpcError(id, code, message, data = undefined) {
  return { jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } };
}

/** Vyčistí MCP JSON-RPC požadavek (pure, testovatelné). */
export async function handleJsonRpc(ctx, body) {
  if (!body || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
    return jsonRpcError(body?.id ?? null, -32600, 'Neplatný JSON-RPC požadavek.');
  }
  const { id, method, params = {} } = body;

  switch (method) {
    case 'initialize':
      return jsonRpcResult(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'zoom-pro-mcp', version: '1.0.0' },
      });
    case 'notifications/initialized':
      return null; // notifikace → žádná odpověď (HTTP 202)
    case 'ping':
      return jsonRpcResult(id, {});
    case 'tools/list':
      return jsonRpcResult(id, {
        tools: MCP_TOOL_SPECS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
      });
    case 'tools/call': {
      try {
        const result = await dispatchTool(ctx, String(params.name || ''), params.arguments || {});
        return jsonRpcResult(id, {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          isError: false,
        });
      } catch (error) {
        const status = error instanceof HttpError ? error.status || 400 : 500;
        return jsonRpcError(id, status === 404 ? -32002 : status === 403 ? -32001 : -32000,
          error.message || 'Volání nástroje selhalo.');
      }
    }
    default:
      return jsonRpcError(id, -32601, `Neznámá metoda: ${method}`);
  }
}

const router = Router();
router.use(auditApiAccess);
router.use(apiAuth, requireCapability('mcp.use'));
router.get('/', (_req, res) => res.status(405).json({ ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'MCP Streamable HTTP: použijte POST s JSON-RPC 2.0.' } }));
router.post('/', asyncHandler(async (req, res) => {
  const response = await handleJsonRpc(req.api, req.body);
  if (response === null) return res.status(202).json({}); // JSON-RPC notifikace
  res.json(response);
}));
export default router;
