import type { PageId, PublicPageId } from '../types';

export const CONSOLE_ROUTES: Record<PageId, string> = {
  landing: '/',
  dashboard: '/dashboard',
  approvals: '/approvals',
  inbox: '/inbox',
  catalog: '/catalog',
  orders: '/orders',
  templates: '/templates',
  channels: '/channels',
  workflow: '/workflow',
};

export const PUBLIC_ROUTES: Record<PublicPageId, string> = {
  home: '/',
  features: '/features',
  'how-it-works': '/how-it-works',
  channels: '/site/channels',
  workflow: '/site/workflow',
};

const CONSOLE_PAGE_BY_SEGMENT: Record<string, PageId> = {
  dashboard: 'dashboard',
  approvals: 'approvals',
  inbox: 'inbox',
  catalog: 'catalog',
  orders: 'orders',
  templates: 'templates',
  channels: 'channels',
  workflow: 'workflow',
};

export function pageIdFromPathname(pathname: string | null): PageId {
  const segment = (pathname ?? '').split('/').filter(Boolean)[0]?.toLowerCase() ?? '';
  return CONSOLE_PAGE_BY_SEGMENT[segment] ?? 'dashboard';
}

/** Old Vite prototype hash routes mapped to real Next.js routes. */
export const LEGACY_HASH_ROUTES: Record<string, string> = {
  landing: '/',
  features: '/features',
  'how-it-works': '/how-it-works',
  'site-channels': '/site/channels',
  'site-workflow': '/site/workflow',
  dashboard: '/dashboard',
  approvals: '/approvals',
  inbox: '/inbox',
  catalog: '/catalog',
  orders: '/orders',
  templates: '/templates',
  channels: '/channels',
  workflow: '/workflow',
};
