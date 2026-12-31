'use client';

import { useRouter } from 'next/navigation';
import type { PageId, PublicPageId } from '../types';
import { CONSOLE_ROUTES, PUBLIC_ROUTES } from './routes';

export function useAppNavigation() {
  const router = useRouter();

  const navigate = (page: PageId) => {
    router.push(CONSOLE_ROUTES[page]);
  };

  const selectSitePage = (page: PublicPageId) => {
    router.push(PUBLIC_ROUTES[page]);
  };

  return { navigate, selectSitePage };
}
