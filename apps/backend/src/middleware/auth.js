import { verifyAccessToken } from '../utils/jwt.js';
import { query } from '../config/db.js';
import { HttpError } from '../utils/http-error.js';

export async function auth(req, _res, next) {
  try {
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1].trim() : null;
    if (!token) throw new HttpError(401, 'Přístup odepřen');

    const decoded = verifyAccessToken(token);
    const result = await query(
      `SELECT u.*, c."isActive" as "compActive"
       FROM "User" u
       JOIN "Company" c ON u."companyId" = c.id
       WHERE u.id = $1`,
      [decoded.id]
    );

    if (!result.rows.length) throw new HttpError(403, 'Uživatel nenalezen');
    req.user = result.rows[0];
    // Re-check approval and company status on every authenticated request so existing JWTs
    // cannot keep accessing tenant data after account revocation or company deactivation.
    if (req.user.role !== 'SUPERADMIN' && req.user.isApproved === false) {
      throw new HttpError(403, 'Účet čeká na schválení ředitelem firmy.');
    }
    if (req.user.role !== 'SUPERADMIN' && !req.user.compActive) {
      throw new HttpError(403, 'Firma nemá licenci!');
    }
    next();
  } catch (error) {
    next(error.status ? error : new HttpError(403, 'Neplatný token'));
  }
}
