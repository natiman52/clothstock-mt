export const ADMIN_BASE = '/backend';

export function adminPath(path = '') {
  if (!path || path === '/') return ADMIN_BASE;
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${ADMIN_BASE}${suffix}`;
}
