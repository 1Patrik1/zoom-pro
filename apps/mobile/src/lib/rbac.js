export const ALL_ROLES = ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'];

export const ROLE_LABELS = {
  SUPERADMIN: 'Superadmin',
  REDITEL: 'Ředitel',
  ADMINISTRACE: 'Administrace',
  VEDOUCI: 'Vedoucí stavby',
  MONTER: 'Montér VZT'
};

export const ASSIGNABLE_ROLES = ["REDITEL","ADMINISTRACE","VEDOUCI","MONTER"];

export const MOBILE_PERMISSIONS = {
  home: ALL_ROLES,
  reports: ALL_ROLES,
  attendance: ALL_ROLES,
  projects: ALL_ROLES,
  chat: ALL_ROLES,
  files: ALL_ROLES,
  log: ['SUPERADMIN', 'REDITEL', 'VEDOUCI', 'MONTER'],
  calculators: ALL_ROLES,
  vzt3d: ALL_ROLES,
  collisions: ALL_ROLES,
  invoices: ALL_ROLES,
  detect: ALL_ROLES,
  scanner: ALL_ROLES,
  inclinometer: ['SUPERADMIN', 'REDITEL', 'VEDOUCI', 'MONTER'],
  signature: ALL_ROLES,
  maps: ALL_ROLES,
  watch: ['SUPERADMIN', 'REDITEL', 'VEDOUCI', 'MONTER'],
  team: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI'],
  diag: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI'],
  sync: ALL_ROLES,
  settings: ALL_ROLES
};

export function normalizeRole(userOrRole) {
  const raw = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  const r = String(raw || 'MONTER').trim().toUpperCase();
  return ALL_ROLES.includes(r) ? r : 'MONTER';
}

export function roleLabel(userOrRole) {
  return ROLE_LABELS[normalizeRole(userOrRole)] || 'Uživatel';
}

export function canAccess(user, tabId) {
  if (typeof tabId !== 'string' || !Object.prototype.hasOwnProperty.call(MOBILE_PERMISSIONS, tabId)) return false;
  const allowed = MOBILE_PERMISSIONS[tabId];
  const role = normalizeRole(user);
  if (role === 'SUPERADMIN') return true;
  return allowed.includes(role);
}

export function canEditRoles(user) {
  return ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE'].includes(normalizeRole(user));
}
