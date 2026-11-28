function getOrCreateVisitorId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    const existing = localStorage.getItem('kss_vid');
    if (existing && existing.length >= 6) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `v_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
    localStorage.setItem('kss_vid', generated);
    return generated;
  } catch {
    return `v_${Date.now().toString(36)}`;
  }
}

export function trackPageView(pagePath: string): void {
  if (typeof window === 'undefined') return;
  if (pagePath.startsWith('/admin')) return;
  const payload = JSON.stringify({
    type: 'page_view',
    path: pagePath,
    visitorId: getOrCreateVisitorId(),
  });
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/analytics/event', blob);
      return;
    }
  } catch {
    // fallback to fetch below
  }
  fetch('/api/analytics/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true,
  }).catch(() => {});
}

export function trackSearchEvent(input: {
  query: string;
  county: string;
  resultsCount: number;
  source: 'directory' | 'home';
}): void {
  if (typeof window === 'undefined') return;
  if (!input.query.trim() && !input.county.trim()) return;
  fetch('/api/analytics/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'search',
      query: input.query.trim(),
      county: input.county.trim(),
      resultsCount: input.resultsCount,
      source: input.source,
    }),
    keepalive: true,
  }).catch(() => {});
}

export function trackEmbedEvent(input: {
  eventType: 'embed_load' | 'embed_search' | 'embed_click' | 'embed_snippet_copied';
  host?: string;
  pageUrl?: string;
  platform?: 'wordpress' | 'html' | 'other' | 'embed';
  county?: string;
  query?: string;
  knecCode?: string;
  resultsCount?: number;
  theme?: string;
  siteTag?: string;
}): void {
  if (typeof window === 'undefined') return;
  const payload = JSON.stringify({
    type: input.eventType,
    host: input.host?.trim() || '',
    pageUrl: input.pageUrl?.trim() || '',
    platform: input.platform || 'embed',
    county: input.county?.trim() || '',
    query: input.query?.trim() || '',
    knecCode: input.knecCode?.trim() || '',
    resultsCount: input.resultsCount ?? 0,
    theme: input.theme || 'light',
    siteTag: input.siteTag?.trim() || '',
  });
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/analytics/event', blob);
      return;
    }
  } catch {
    // fallback to fetch below
  }
  fetch('/api/analytics/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true,
  }).catch(() => {});
}

