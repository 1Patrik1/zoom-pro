import { HttpError } from '../utils/http-error.js';
import { v1Service } from '../services/v1.service.js';

/**
 * P1 — MCP server: registry nástrojů (pure funkce, testovatelné).
 * Zadání §8: MCP musí používat stejné aplikační služby a oprávnění jako veřejné
 * API — NIKDY neobchází autorizaci přístupem do DB. Zápisy: validace + audit
 * (ApiAuditLog) + idempotencia + schválení podle rizikovosti (create_calculation_draft
 * vrací DRAFT; nic závazného nevytváří).
 *
 * Transport: Streamable HTTP (JSON-RPC 2.0) v routes/mcp.routes.js — implementována
 * minimální spec-kompatibilní podmnožina (initialize/tools/list/tools/call) bez
 * nových závislostí; migrace na oficiální MCP SDK je čistě transportní záležitost
 * (nástroje zde zůstávají beze změny).
 */

export const MCP_PROTOCOL_VERSION = '2025-06-18';

export const MCP_TOOL_SPECS = [
  {
    name: 'list_projects', scope: 'projects:read',
    description: 'Vypíše projekty firmy (stránkované).',
    inputSchema: { type: 'object', properties: { limit: { type: 'number', maximum: 200 }, offset: { type: 'number', minimum: 0 } } },
    handler: (ctx, args) => v1Service.listProjects(ctx.companyId, args || {}),
  },
  {
    name: 'get_project_details', scope: 'projects:read',
    description: 'Detail projektu včetně posledních běhů výkazu.',
    inputSchema: { type: 'object', properties: { projectId: { type: 'string' } }, required: ['projectId'] },
    handler: async (ctx, args) => { const r = await v1Service.getProjectDetails(ctx.companyId, requireArg(args, 'projectId')); return r.project; },
  },
  {
    name: 'get_project_documents', scope: 'documents:read',
    description: 'Dokumenty projektu.',
    inputSchema: { type: 'object', properties: { projectId: { type: 'string' }, limit: { type: 'number' }, offset: { type: 'number' } }, required: ['projectId'] },
    handler: (ctx, args) => v1Service.getProjectDocuments(ctx.companyId, requireArg(args, 'projectId'), args || {}),
  },
  {
    name: 'get_takeoff', scope: 'takeoff:read',
    description: 'Výkaz výměr (běh + položky dohledatelné na IFC GUID).',
    inputSchema: { type: 'object', properties: { runId: { type: 'string' } }, required: ['runId'] },
    handler: (ctx, args) => v1Service.getTakeoff(ctx.companyId, requireArg(args, 'runId')),
  },
  {
    name: 'analyze_calculation', scope: 'calculations:read',
    description: 'Serverová analýza rozměrů/proudu přes engineering-core (bez zápisu).',
    inputSchema: { type: 'object', properties: { shape: { type: 'string', enum: ['round', 'rect'] }, width: { type: 'number' }, height: { type: 'number' }, diameter: { type: 'number' }, flowM3h: { type: 'number' }, lengthM: { type: 'number' }, elbows90: { type: 'number' } } },
    handler: (ctx, args) => v1Service.analyzeCalculation(ctx.companyId, args || {}),
  },
  {
    name: 'create_calculation_draft', scope: 'calculations:write',
    description: 'Vytvoří DRAFT VZT kalkulace (server přepočítává hodnoty; nic závazného — nezávazný návrh dle §6.2).',
    inputSchema: { type: 'object', properties: { type: { type: 'string' }, width: { type: 'number' }, height: { type: 'number' }, diameter: { type: 'number' }, length: { type: 'number' }, note: { type: 'string' } } },
    handler: (ctx, args) => v1Service.createCalculationDraft({ id: null, companyId: ctx.companyId }, args || {}),
  },
  {
    name: 'get_inventory', scope: 'inventory:read',
    description: 'Skladové položky firmy.',
    inputSchema: { type: 'object', properties: { limit: { type: 'number' }, offset: { type: 'number' } } },
    handler: (ctx, args) => v1Service.getInventory(ctx.companyId, args || {}),
  },
  {
    name: 'create_task', scope: 'projects:read',
    description: 'Vytvoření úkolu — workflow engine je etapa P2, nástroj vrací strukturovanou upřímnou odpověď.',
    inputSchema: { type: 'object', properties: { projectId: { type: 'string' }, title: { type: 'string' } } },
    handler: () => ({ ok: false, reason: 'NOT_IMPLEMENTED', stage: 'P2', detail: 'Workflow engine (etapa P2) ještě není součástí systému. Nástroj bude aktivován po jeho nasazení.' }),
  },
  {
    name: 'get_workflow_status', scope: 'projects:read',
    description: 'Stav workflow automatizací (P2 proxy: statusy výkazů).',
    inputSchema: { type: 'object', properties: {} },
    handler: (ctx) => v1Service.getWorkflowStatus(ctx.companyId),
  },
];

function requireArg(args, key) {
  const value = args?.[key];
  if (!value || typeof value !== 'string') {
    throw new HttpError(400, `Nástroj vyžaduje parametr '${key}'.`);
  }
  return value;
}

/** Dispatch nástroje: kontrola scope + volání služby. Pure, snadno testovatelné. */
export async function dispatchTool(ctx, toolName, args = {}) {
  const spec = MCP_TOOL_SPECS.find((t) => t.name === toolName);
  if (!spec) throw new HttpError(404, `Neznámý MCP nástroj: ${toolName}`);
  if (!ctx.scopes || !ctx.scopes.has(spec.scope)) {
    throw new HttpError(403, `API klíč nemá scope: ${spec.scope}`);
  }
  return spec.handler(ctx, args);
}
