const VALID_ROLES = new Set(['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER']);

export function canAccess(user, roles = []) {
  if (!Array.isArray(roles) || roles.length === 0) return true;
  const role = typeof user?.role === 'string' ? user.role : '';
  if (!VALID_ROLES.has(role)) return false;
  return roles.includes(role);
}

export function getVisibleNav(user, navItems) {
  if (!Array.isArray(navItems)) return [];
  return navItems.filter((item) => canAccess(user, item?.roles));
}
