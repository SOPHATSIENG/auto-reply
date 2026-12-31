'use client';

import type { PublicPageId } from '../types';
import { useAppNavigation } from '../lib/navigation';
import { LandingView } from './LandingView';

export function SiteShell({ activeSitePage }: { activeSitePage: PublicPageId }) {
  const { navigate, selectSitePage } = useAppNavigation();
  return (
    <LandingView
      activeSitePage={activeSitePage}
      onSelectSitePage={selectSitePage}
      onNavigate={navigate}
    />
  );
}
