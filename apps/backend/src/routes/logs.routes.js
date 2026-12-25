import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { query } from '../config/db.js';
import { parseVoiceDailyLog, renderBautagebuchHtml } from '../utils/bilingual-log-parser.js';
import { requireCapability } from '../middleware/require-capability.js';
import { validateRequest } from '../middleware/validate-request.js';
import { validators } from '../validators/request-validators.js';
import { logsService } from '../services/logs.service.js';

const router = Router();
router.post('/', auth, requireCapability('daily_log.create'), validateRequest({ body: validators.logCreate }), asyncHandler(async (req, res) => res.json({ ok: true, log: await logsService.create(req.user, req.body) })));

router.post('/parse-voice', auth, validateRequest({ body: validators.logParseVoice }), asyncHandler(async (req, res) => {
  const parsed = parseVoiceDailyLog(req.body?.text || '');
  if (!parsed.ok) {
    return res.status(400).json(parsed);
  }
  return res.json(parsed);
}));

router.get('/bautagebuch', auth, asyncHandler(async (req, res) => {
  const companyId = req.user?.companyId;
  if (!companyId) {
    return res.status(400).json({ ok: false, error: 'Chybí companyId.' });
  }
  const rawProjectId = req.query?.projectId;
  const projectId = rawProjectId !== undefined && rawProjectId !== '' ? String(rawProjectId).trim() : null;
  if (projectId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId)) {
    return res.status(400).json({ ok: false, error: 'Neplatné projectId.' });
  }
  const params = [companyId];
  let where = 'WHERE d."companyId" = $1::uuid';
  if (projectId) {
    params.push(projectId);
    where += ' AND d."projectId" = $2::uuid';
  }
  const rowsRes = await query(
    `SELECT d.id, d."logDate", d.weather, d.content, d."projectId", p.name AS "projectName", c.name AS "companyName"
     FROM "DailyLog" d
     LEFT JOIN "Project" p ON p.id = d."projectId" AND p."companyId" = d."companyId"
     LEFT JOIN "Company" c ON c.id = d."companyId"
     ${where}
     ORDER BY d."logDate" DESC
     LIMIT 100`,
    params
  );
  const logs = rowsRes.rows || rowsRes || [];
  const companyName = logs[0]?.companyName || 'Zoom Pro';
  const projectName = projectId ? (logs[0]?.projectName || 'Projekt') : 'Všechny projekty';
  const html = renderBautagebuchHtml({ companyName, projectName, logs });
  if (String(req.query?.format || '').toLowerCase() === 'json') {
    return res.json({ ok: true, count: logs.length, html });
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(html);
}));

export default router;
