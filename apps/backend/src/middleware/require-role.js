export function requireRole(...allowedRoles) {
  const allowed = new Set(allowedRoles.flat().map((r) => String(r).trim().toUpperCase()));
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ ok: false, error: 'Vyžadováno přihlášení.' });
    }
    const role = String(req.user.role || '').trim().toUpperCase();
    if (!allowed.has(role)) {
      return res.status(403).json({ ok: false, error: 'Nedostatečná oprávnění pro tuto akci.' });
    }
    return next();
  };
}
