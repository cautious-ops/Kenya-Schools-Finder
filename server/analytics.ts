import fs from 'node:fs';
import path from 'node:path';

export interface SearchEventRecord {
  query: string;
  county: string;
  resultsCount: number;
  source: 'directory' | 'home' | 'api' | 'embed';
  timestamp: string;
}

export interface VisitorEventRecord {
  visitorId: string;
  path: string;
  device: 'mobile' | 'desktop';
  timestamp: string;
}

export interface ApiEventRecord {
  endpoint: string;
  status: number;
  tier: string;
  timestamp: string;
}

export interface EmbedEventRecord {
  eventType: 'load' | 'search' | 'click' | 'snippet_copied';
  host: string;
  pageUrl: string;
  platform: 'wordpress' | 'html' | 'other' | 'embed';
  county: string;
  query: string;
  knecCode: string;
  theme: string;
  siteTag: string;
  device: 'mobile' | 'desktop';
  timestamp: string;
}

export interface EmbedSiteStat {
  host: string;
  loads: number;
  searches: number;
  clicks: number;
  snippetCopies: number;
  lastCounty: string;
  lastTheme: string;
  samplePageUrl: string;
  lastSeenAt: string;
}

export interface AnalyticsSummary {
  startedAt: string;
  totalPageViews: number;
  uniqueVisitors: number;
  visitorsLast24h: number;
  pageViewsLast24h: number;
  deviceBreakdown: {
    mobile: number;
    desktop: number;
  };
  totalSearches: number;
  totalApiRequests: number;
  totalRateLimitBlocks: number;
  totalAuthFailures: number;
  totalEmbedLoads: number;
  totalEmbedSearches: number;
  totalEmbedClicks: number;
  totalEmbedSites: number;
  topQueries: Array<{ query: string; count: number; lastResults: number }>;
  zeroResultQueries: Array<{ query: string; count: number; lastSeenAt: string }>;
  topCountiesSearched: Array<{ county: string; count: number }>;
  topSchoolsViewed: Array<{ knecCode: string; schoolName: string; county: string; views: number }>;
  topPages: Array<{ path: string; views: number }>;
  embedSites: EmbedSiteStat[];
  recentSearches: SearchEventRecord[];
  recentVisitors: VisitorEventRecord[];
  recentApiEvents: ApiEventRecord[];
  recentEmbedEvents: EmbedEventRecord[];
}

interface PersistedAnalyticsState {
  startedAt: string;
  totalPageViews: number;
  totalSearches: number;
  totalApiRequests: number;
  totalRateLimitBlocks: number;
  totalAuthFailures: number;
  totalEmbedLoads: number;
  totalEmbedSearches: number;
  totalEmbedClicks: number;
  deviceBreakdown: { mobile: number; desktop: number };
  visitorsFirstSeen: Record<string, string>;
  visitorsLastSeen: Record<string, string>;
  queryCounts: Record<string, { count: number; lastResults: number }>;
  zeroResultCounts: Record<string, { count: number; lastSeenAt: string }>;
  countySearchCounts: Record<string, number>;
  schoolViews: Record<string, { knecCode: string; schoolName: string; county: string; views: number }>;
  pageCounts: Record<string, number>;
  embedSites: Record<string, EmbedSiteStat>;
  recentSearches: SearchEventRecord[];
  recentVisitors: VisitorEventRecord[];
  recentApiEvents: ApiEventRecord[];
  recentEmbedEvents: EmbedEventRecord[];
}

const MAX_RECENT = 60;
const MAX_VISITOR_KEYS = 5000;
const MAX_EMBED_SITES = 500;
const ANALYTICS_FILE = path.resolve(process.cwd(), 'data', 'analytics.json');

let state: PersistedAnalyticsState | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function createEmptyState(): PersistedAnalyticsState {
  return {
    startedAt: new Date().toISOString(),
    totalPageViews: 0,
    totalSearches: 0,
    totalApiRequests: 0,
    totalRateLimitBlocks: 0,
    totalAuthFailures: 0,
    totalEmbedLoads: 0,
    totalEmbedSearches: 0,
    totalEmbedClicks: 0,
    deviceBreakdown: { mobile: 0, desktop: 0 },
    visitorsFirstSeen: {},
    visitorsLastSeen: {},
    queryCounts: {},
    zeroResultCounts: {},
    countySearchCounts: {},
    schoolViews: {},
    pageCounts: {},
    embedSites: {},
    recentSearches: [],
    recentVisitors: [],
    recentApiEvents: [],
    recentEmbedEvents: [],
  };
}

function getState(): PersistedAnalyticsState {
  if (state) return state;
  try {
    if (fs.existsSync(ANALYTICS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ANALYTICS_FILE, 'utf8')) as Partial<PersistedAnalyticsState>;
      state = {
        ...createEmptyState(),
        ...parsed,
        deviceBreakdown: {
          mobile: parsed.deviceBreakdown?.mobile ?? 0,
          desktop: parsed.deviceBreakdown?.desktop ?? 0,
        },
        embedSites: parsed.embedSites ?? {},
        recentEmbedEvents: parsed.recentEmbedEvents ?? [],
      };
      return state;
    }
  } catch {
    // ignore read error and start fresh
  }
  state = createEmptyState();
  return state;
}

export function flushAnalyticsNow() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!state) return;
  try {
    const dir = path.dirname(ANALYTICS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(ANALYTICS_FILE, JSON.stringify(state));
  } catch {
    // read-only serverless environments (e.g. Vercel) skip disk write cleanly
  }
}

let shutdownHooksAttached = false;
function ensureShutdownHooks() {
  if (shutdownHooksAttached) return;
  shutdownHooksAttached = true;
  const onExit = () => flushAnalyticsNow();
  process.once('beforeExit', onExit);
  process.once('SIGINT', onExit);
  process.once('SIGTERM', onExit);
}

function scheduleFlush() {
  ensureShutdownHooks();
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushAnalyticsNow();
  }, 250);
}

function trimVisitorMap(map: Record<string, string>) {
  const keys = Object.keys(map);
  if (keys.length <= MAX_VISITOR_KEYS) return;
  const sorted = keys.sort((a, b) => map[a].localeCompare(map[b]));
  for (let i = 0; i < keys.length - MAX_VISITOR_KEYS; i++) {
    delete map[sorted[i]];
  }
}

export function detectDeviceFromUa(userAgent: string | undefined): 'mobile' | 'desktop' {
  if (!userAgent) return 'desktop';
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(userAgent)
    ? 'mobile'
    : 'desktop';
}

export function recordPageView(input: {
  visitorId: string;
  pagePath: string;
  device: 'mobile' | 'desktop';
}) {
  const s = getState();
  const cleanPath = (input.pagePath || '/').split('?')[0].slice(0, 200) || '/';
  if (cleanPath.startsWith('/admin') || cleanPath.startsWith('/api/')) return;

  const vid = (input.visitorId || 'anon').slice(0, 80);
  const now = new Date().toISOString();

  s.totalPageViews += 1;
  s.deviceBreakdown[input.device] += 1;
  if (!s.visitorsFirstSeen[vid]) s.visitorsFirstSeen[vid] = now;
  s.visitorsLastSeen[vid] = now;
  trimVisitorMap(s.visitorsFirstSeen);
  trimVisitorMap(s.visitorsLastSeen);

  s.pageCounts[cleanPath] = (s.pageCounts[cleanPath] || 0) + 1;
  s.recentVisitors.unshift({
    visitorId: vid.slice(0, 14),
    path: cleanPath,
    device: input.device,
    timestamp: now,
  });
  if (s.recentVisitors.length > MAX_RECENT) s.recentVisitors.length = MAX_RECENT;
  scheduleFlush();
}

export function recordSchoolView(input: {
  knecCode: string;
  schoolName: string;
  county: string;
}) {
  const s = getState();
  const key = input.knecCode;
  if (!key) return;
  const existing = s.schoolViews[key];
  s.schoolViews[key] = {
    knecCode: key,
    schoolName: input.schoolName,
    county: input.county,
    views: (existing?.views || 0) + 1,
  };
  scheduleFlush();
}

export function recordSearchEvent(input: {
  query: string;
  county: string;
  resultsCount: number;
  source: 'directory' | 'home' | 'api' | 'embed';
}) {
  const cleanQuery = (input.query || '').trim().slice(0, 120);
  const cleanCounty = (input.county || '').trim().toUpperCase().slice(0, 64);
  if (!cleanQuery && !cleanCounty) return;

  const s = getState();
  const now = new Date().toISOString();
  s.totalSearches += 1;

  if (cleanQuery) {
    const qKey = cleanQuery.toUpperCase();
    const prev = s.queryCounts[qKey];
    s.queryCounts[qKey] = {
      count: (prev?.count || 0) + 1,
      lastResults: input.resultsCount,
    };

    if (input.resultsCount === 0) {
      const zPrev = s.zeroResultCounts[qKey];
      s.zeroResultCounts[qKey] = {
        count: (zPrev?.count || 0) + 1,
        lastSeenAt: now,
      };
    }
  }

  if (cleanCounty) {
    s.countySearchCounts[cleanCounty] = (s.countySearchCounts[cleanCounty] || 0) + 1;
  }

  s.recentSearches.unshift({
    query: cleanQuery,
    county: cleanCounty,
    resultsCount: input.resultsCount,
    source: input.source,
    timestamp: now,
  });
  if (s.recentSearches.length > MAX_RECENT) s.recentSearches.length = MAX_RECENT;
  scheduleFlush();
}

export function recordApiEvent(input: {
  endpoint: string;
  status: number;
  tier?: string;
}) {
  const s = getState();
  const now = new Date().toISOString();
  s.totalApiRequests += 1;
  if (input.status === 429) s.totalRateLimitBlocks += 1;
  if (input.status === 401) s.totalAuthFailures += 1;

  s.recentApiEvents.unshift({
    endpoint: input.endpoint.slice(0, 140),
    status: input.status,
    tier: input.tier || 'anonymous',
    timestamp: now,
  });
  if (s.recentApiEvents.length > MAX_RECENT) s.recentApiEvents.length = MAX_RECENT;
  scheduleFlush();
}

function sanitizeHttpUrl(raw: string): string {
  const trimmed = raw.trim().slice(0, 300);
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString().slice(0, 300);
    }
  } catch {
    // ignore invalid URLs
  }
  return '';
}

function sanitizeHost(rawHost: string, fallbackUrl: string): string {
  const cleaned = rawHost
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split('?')[0]
    .replace(/[^a-z0-9.:_-]/g, '')
    .slice(0, 120);
  if (cleaned) return cleaned;
  const safeUrl = sanitizeHttpUrl(fallbackUrl);
  if (safeUrl) {
    try {
      return new URL(safeUrl).host.toLowerCase().slice(0, 120);
    } catch {
      // ignore
    }
  }
  return 'external-site';
}

export function recordEmbedEvent(input: {
  eventType: 'load' | 'search' | 'click' | 'snippet_copied';
  host: string;
  pageUrl?: string;
  platform?: 'wordpress' | 'html' | 'other' | 'embed';
  county?: string;
  query?: string;
  knecCode?: string;
  theme?: string;
  siteTag?: string;
  device: 'mobile' | 'desktop';
}) {
  const s = getState();
  const now = new Date().toISOString();
  const safePageUrl = sanitizeHttpUrl(input.pageUrl || '');
  const cleanHost = sanitizeHost(input.host || input.siteTag || '', safePageUrl);
  const cleanCounty = (input.county || '').trim().toUpperCase().slice(0, 64);
  const cleanQuery = (input.query || '').trim().slice(0, 120);
  const cleanKnec = (input.knecCode || '').trim().toUpperCase().slice(0, 24);
  const cleanTheme = (input.theme || 'light').trim().toLowerCase().slice(0, 20);
  const cleanSiteTag = (input.siteTag || '').trim().slice(0, 100);
  const platform = input.platform || 'embed';

  if (input.eventType === 'load') s.totalEmbedLoads += 1;
  else if (input.eventType === 'search') s.totalEmbedSearches += 1;
  else if (input.eventType === 'click') s.totalEmbedClicks += 1;

  const existing = s.embedSites[cleanHost] || {
    host: cleanHost,
    loads: 0,
    searches: 0,
    clicks: 0,
    snippetCopies: 0,
    lastCounty: cleanCounty,
    lastTheme: cleanTheme,
    samplePageUrl: safePageUrl,
    lastSeenAt: now,
  };

  if (input.eventType === 'load') existing.loads += 1;
  else if (input.eventType === 'search') existing.searches += 1;
  else if (input.eventType === 'click') existing.clicks += 1;
  else if (input.eventType === 'snippet_copied') existing.snippetCopies += 1;

  if (cleanCounty) existing.lastCounty = cleanCounty;
  if (cleanTheme) existing.lastTheme = cleanTheme;
  if (safePageUrl) existing.samplePageUrl = safePageUrl;
  existing.lastSeenAt = now;

  s.embedSites[cleanHost] = existing;

  const siteKeys = Object.keys(s.embedSites);
  if (siteKeys.length > MAX_EMBED_SITES) {
    const oldest = siteKeys.sort((a, b) =>
      s.embedSites[a].lastSeenAt.localeCompare(s.embedSites[b].lastSeenAt),
    );
    for (let i = 0; i < siteKeys.length - MAX_EMBED_SITES; i++) {
      delete s.embedSites[oldest[i]];
    }
  }

  s.recentEmbedEvents.unshift({
    eventType: input.eventType,
    host: cleanHost,
    pageUrl: safePageUrl,
    platform,
    county: cleanCounty,
    query: cleanQuery,
    knecCode: cleanKnec,
    theme: cleanTheme,
    siteTag: cleanSiteTag,
    device: input.device,
    timestamp: now,
  });
  if (s.recentEmbedEvents.length > MAX_RECENT) s.recentEmbedEvents.length = MAX_RECENT;
  scheduleFlush();
}

export function getAnalyticsSummary(): AnalyticsSummary {
  const s = getState();
  const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;

  let visitorsLast24h = 0;
  for (const ts of Object.values(s.visitorsLastSeen)) {
    if (Date.parse(ts) >= cutoffMs) visitorsLast24h += 1;
  }

  let pageViewsLast24h = 0;
  for (const v of s.recentVisitors) {
    if (Date.parse(v.timestamp) >= cutoffMs) pageViewsLast24h += 1;
  }

  const topQueries = Object.entries(s.queryCounts)
    .map(([query, info]) => ({ query, count: info.count, lastResults: info.lastResults }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  const zeroResultQueries = Object.entries(s.zeroResultCounts)
    .map(([query, info]) => ({ query, count: info.count, lastSeenAt: info.lastSeenAt }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  const topCountiesSearched = Object.entries(s.countySearchCounts)
    .map(([county, count]) => ({ county, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  const topSchoolsViewed = Object.values(s.schoolViews)
    .sort((a, b) => b.views - a.views)
    .slice(0, 15);

  const topPages = Object.entries(s.pageCounts)
    .map(([pagePath, views]) => ({ path: pagePath, views }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 12);

  const embedSites = Object.values(s.embedSites)
    .sort((a, b) => b.loads + b.searches + b.clicks - (a.loads + a.searches + a.clicks))
    .slice(0, 30);

  return {
    startedAt: s.startedAt,
    totalPageViews: s.totalPageViews,
    uniqueVisitors: Object.keys(s.visitorsFirstSeen).length,
    visitorsLast24h,
    pageViewsLast24h,
    deviceBreakdown: { ...s.deviceBreakdown },
    totalSearches: s.totalSearches,
    totalApiRequests: s.totalApiRequests,
    totalRateLimitBlocks: s.totalRateLimitBlocks,
    totalAuthFailures: s.totalAuthFailures,
    totalEmbedLoads: s.totalEmbedLoads,
    totalEmbedSearches: s.totalEmbedSearches,
    totalEmbedClicks: s.totalEmbedClicks,
    totalEmbedSites: Object.keys(s.embedSites).length,
    topQueries,
    zeroResultQueries,
    topCountiesSearched,
    topSchoolsViewed,
    topPages,
    embedSites,
    recentSearches: s.recentSearches.slice(0, 30),
    recentVisitors: s.recentVisitors.slice(0, 30),
    recentApiEvents: s.recentApiEvents.slice(0, 25),
    recentEmbedEvents: s.recentEmbedEvents.slice(0, 30),
  };
}
