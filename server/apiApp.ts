import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { CountyStat, DirectoryMeta, SchoolRecord } from '../src/types.ts';
import { slugify } from '../src/utils/slugs.ts';
import {
  buildAllSchoolsSitemapXml,
  buildCompleteSitemapXml,
  buildCoreSitemapXml,
  buildCountiesSitemapXml,
  buildRobotsTxt,
  buildSchoolsSitemapShardXml,
  buildSitemapIndexXml,
  getOrigin,
} from './seo.ts';
import {
  detectDeviceFromUa,
  getAnalyticsSummary,
  recordApiEvent,
  recordEmbedEvent,
  recordPageView,
  recordSchoolView,
  recordSearchEvent,
} from './analytics.ts';

interface FirebaseConfigFile {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

interface FirestoreStringValue {
  stringValue?: string;
  integerValue?: string;
  timestampValue?: string;
}

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreStringValue>;
  updateTime?: string;
}

interface CachedKeyRecord {
  status: 'active' | 'revoked';
  ownerUid: string;
  tier: string;
  rateLimitPerMinute: number;
  fetchedAt: number;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

interface GuestUpdateSubmission {
  ticketId: string;
  knecCode: string;
  schoolName: string;
  county: string;
  fieldToUpdate: string;
  proposedValue: string;
  reason: string;
  contactName: string;
  contactEmail: string;
  submittedAt: string;
  status: 'queued' | 'approved' | 'rejected';
  reviewerNote?: string;
  resolvedAt?: string;
}

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SCHOOLS_FILE = path.join(DATA_DIR, 'schools.json');
const GUEST_UPDATES_FILE = path.join(DATA_DIR, 'guestUpdates.json');
const OVERRIDES_CACHE_FILE = path.join(DATA_DIR, 'overrides-cache.json');

let cachedBaseSchools: SchoolRecord[] | null = null;
let cachedFirebaseConfig: FirebaseConfigFile | null = null;
let cachedOverrides: Map<string, SchoolRecord> = new Map();
let overridesCacheHydrated = false;
let overridesLastFetchedAt = 0;
const OVERRIDES_TTL_MS = 10_000;

const keyLookupCache = new Map<string, CachedKeyRecord>();
const KEY_CACHE_TTL_MS = 5_000;

const apiRateLimits = new Map<string, RateBucket>();
const ipRateLimits = new Map<string, RateBucket>();
let guestUpdateQueue: GuestUpdateSubmission[] = [];
let guestUpdatesLoaded = false;

function ensureGuestUpdatesLoaded(): GuestUpdateSubmission[] {
  if (guestUpdatesLoaded) return guestUpdateQueue;
  guestUpdatesLoaded = true;
  try {
    if (fs.existsSync(GUEST_UPDATES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(GUEST_UPDATES_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        guestUpdateQueue = parsed as GuestUpdateSubmission[];
      }
    }
  } catch {
    // ignore read failure
  }
  return guestUpdateQueue;
}

function saveGuestUpdatesToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(GUEST_UPDATES_FILE, JSON.stringify(guestUpdateQueue, null, 2));
  } catch {
    // read-only serverless environment skips disk write cleanly
  }
}

function hydrateOverridesCacheFromDisk() {
  if (overridesCacheHydrated) return;
  overridesCacheHydrated = true;
  try {
    if (fs.existsSync(OVERRIDES_CACHE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(OVERRIDES_CACHE_FILE, 'utf8')) as SchoolRecord[];
      if (Array.isArray(parsed)) {
        for (const rec of parsed) {
          if (rec.knecCode) {
            cachedOverrides.set(normalizeKnecCode(rec.knecCode), rec);
          }
        }
      }
    }
  } catch {
    // ignore read failure
  }
}

function saveOverridesCacheToDisk(map: Map<string, SchoolRecord>) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(OVERRIDES_CACHE_FILE, JSON.stringify(Array.from(map.values()), null, 2));
  } catch {
    // read-only serverless environment skips disk write cleanly
  }
}

function loadFirebaseConfig(): FirebaseConfigFile | null {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) return null;
  try {
    cachedFirebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseConfigFile;
    return cachedFirebaseConfig;
  } catch {
    return null;
  }
}

function loadBaseSchools(): SchoolRecord[] {
  if (cachedBaseSchools) return cachedBaseSchools;
  const dataPath = path.resolve(process.cwd(), 'data', 'schools.json');
  const raw = fs.readFileSync(dataPath, 'utf8');
  cachedBaseSchools = JSON.parse(raw) as SchoolRecord[];
  return cachedBaseSchools;
}

function readFirestoreField(fields: Record<string, FirestoreStringValue> | undefined, key: string): string {
  const f = fields?.[key];
  if (!f) return '';
  if (typeof f.stringValue === 'string') return f.stringValue;
  if (typeof f.integerValue === 'string') return f.integerValue;
  if (typeof f.timestampValue === 'string') return f.timestampValue;
  return '';
}

function normalizeKnecCode(code: string): string {
  const clean = code.trim().toUpperCase();
  return /^\d{4,7}$/.test(clean) ? clean.padStart(8, '0') : clean;
}

function findSchoolByKnec(schools: SchoolRecord[], rawCode: string): SchoolRecord | undefined {
  const exact = rawCode.trim().toUpperCase();
  const padded = normalizeKnecCode(exact);
  return schools.find(
    (s) => s.knecCode.toUpperCase() === exact || s.knecCode.toUpperCase() === padded,
  );
}

async function getLiveOverrides(forceRefresh = false): Promise<Map<string, SchoolRecord>> {
  hydrateOverridesCacheFromDisk();
  const now = Date.now();
  if (!forceRefresh && now - overridesLastFetchedAt < OVERRIDES_TTL_MS) {
    return cachedOverrides;
  }

  const fb = loadFirebaseConfig();
  if (!fb || !fb.projectId || fb.projectId === 'remixed-project-id') {
    overridesLastFetchedAt = now;
    return cachedOverrides;
  }

  const dbId = fb.firestoreDatabaseId || '(default)';
  const baseEndpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    fb.projectId,
  )}/databases/${encodeURIComponent(dbId)}/documents/schoolOverrides`;

  try {
    const nextMap = new Map<string, SchoolRecord>();
    let pageToken = '';
    let pageCount = 0;

    do {
      const url = `${baseEndpoint}?pageSize=300${
        pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
      }&key=${encodeURIComponent(fb.apiKey)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) {
        overridesLastFetchedAt = now;
        return cachedOverrides;
      }
      const json = (await res.json()) as {
        documents?: FirestoreDocument[];
        nextPageToken?: string;
      };
      for (const doc of json.documents ?? []) {
        const f = doc.fields;
        const rawKnec = readFirestoreField(f, 'knecCode');
        if (!rawKnec) continue;
        const knecCode = normalizeKnecCode(rawKnec);
        const revNum = Number.parseInt(readFirestoreField(f, 'revision'), 10);
        nextMap.set(knecCode, {
          serialNo: 0,
          knecCode,
          uic: readFirestoreField(f, 'uic'),
          schoolName: readFirestoreField(f, 'schoolName'),
          region: readFirestoreField(f, 'region'),
          county: readFirestoreField(f, 'county'),
          subCounty: readFirestoreField(f, 'subCounty'),
          cluster: readFirestoreField(f, 'cluster'),
          schoolCategory: readFirestoreField(f, 'schoolCategory'),
          schoolType: readFirestoreField(f, 'schoolType'),
          disabilityType: readFirestoreField(f, 'disabilityType'),
          accommodationType: readFirestoreField(f, 'accommodationType'),
          gender: readFirestoreField(f, 'gender'),
          revision: Number.isFinite(revNum) && revNum >= 1 ? revNum : 1,
          updatedAt: readFirestoreField(f, 'updatedAt') || doc.updateTime || new Date().toISOString(),
          isOverride: true,
        });
      }
      pageToken = json.nextPageToken || '';
      pageCount += 1;
    } while (pageToken && pageCount < 50);

    cachedOverrides = nextMap;
    overridesLastFetchedAt = now;
    saveOverridesCacheToDisk(nextMap);
  } catch {
    overridesLastFetchedAt = now;
  }

  return cachedOverrides;
}

export async function getMergedSchools(forceRefresh = false): Promise<{
  schools: SchoolRecord[];
  overrideCount: number;
  lastSyncedAt: string;
}> {
  const base = loadBaseSchools();
  const overrides = await getLiveOverrides(forceRefresh);

  if (overrides.size === 0) {
    return {
      schools: base,
      overrideCount: 0,
      lastSyncedAt: new Date(overridesLastFetchedAt || Date.now()).toISOString(),
    };
  }

  const merged = base.map((school) => {
    const ov = overrides.get(school.knecCode);
    if (!ov) return school;
    return {
      ...school,
      ...ov,
      serialNo: school.serialNo,
      isOverride: true,
    };
  });

  return {
    schools: merged,
    overrideCount: overrides.size,
    lastSyncedAt: new Date(overridesLastFetchedAt || Date.now()).toISOString(),
  };
}

function buildMeta(schools: SchoolRecord[], overrideCount: number, lastSyncedAt: string): DirectoryMeta {
  const countyMap = new Map<string, { region: string; count: number; subs: Set<string> }>();
  const regions = new Set<string>();
  const clusters = new Set<string>();
  const accommodations = new Set<string>();
  const genders = new Set<string>();
  const schoolTypes = new Set<string>();

  for (const s of schools) {
    regions.add(s.region);
    clusters.add(s.cluster);
    accommodations.add(s.accommodationType);
    genders.add(s.gender);
    schoolTypes.add(s.schoolType);

    let entry = countyMap.get(s.county);
    if (!entry) {
      entry = { region: s.region, count: 0, subs: new Set<string>() };
      countyMap.set(s.county, entry);
    }
    entry.count += 1;
    if (s.subCounty) entry.subs.add(s.subCounty);
  }

  const counties: CountyStat[] = Array.from(countyMap.entries())
    .map(([county, info]) => ({
      county,
      region: info.region,
      count: info.count,
      subCounties: Array.from(info.subs).sort(),
    }))
    .sort((a, b) => a.county.localeCompare(b.county));

  return {
    totalSchools: schools.length,
    totalCounties: counties.length,
    counties,
    regions: Array.from(regions).sort(),
    clusters: Array.from(clusters).sort(),
    accommodations: Array.from(accommodations).sort(),
    genders: Array.from(genders).sort(),
    schoolTypes: Array.from(schoolTypes).sort(),
    overrideCount,
    lastSyncedAt,
  };
}

function filterSchools(schools: SchoolRecord[], query: Request['query']): SchoolRecord[] {
  const q = typeof query.q === 'string' ? query.q.trim().toUpperCase().replace(/[’‘]/g, "'") : '';
  const county = typeof query.county === 'string' ? query.county.trim().toUpperCase() : '';
  const subCounty = typeof query.subCounty === 'string' ? query.subCounty.trim().toUpperCase() : '';
  const region = typeof query.region === 'string' ? query.region.trim().toUpperCase() : '';
  const cluster = typeof query.cluster === 'string' ? query.cluster.trim().toUpperCase() : '';
  const accommodation =
    typeof query.accommodation === 'string' ? query.accommodation.trim().toUpperCase() : '';
  const gender = typeof query.gender === 'string' ? query.gender.trim().toUpperCase() : '';
  const schoolType = typeof query.type === 'string' ? query.type.trim().toUpperCase() : '';

  if (!q && !county && !subCounty && !region && !cluster && !accommodation && !gender && !schoolType) {
    return schools;
  }

  return schools.filter((s) => {
    if (county && s.county !== county) return false;
    if (subCounty && s.subCounty !== subCounty) return false;
    if (region && s.region !== region) return false;
    if (cluster && s.cluster !== cluster) return false;
    if (accommodation && s.accommodationType !== accommodation) return false;
    if (gender && s.gender !== gender) return false;
    if (schoolType && s.schoolType !== schoolType) return false;

    if (q) {
      const normalizedQ = normalizeKnecCode(q);
      const unpaddedQ = q.replace(/^0+/, '');
      const knecUpper = s.knecCode.toUpperCase();
      const matchesKnec =
        knecUpper.includes(q) ||
        knecUpper === normalizedQ ||
        (unpaddedQ.length >= 4 && knecUpper.replace(/^0+/, '').includes(unpaddedQ));
      const matchesUic = s.uic.toUpperCase().includes(q);
      const matchesName = s.schoolName.toUpperCase().includes(q);
      const matchesCounty = s.county.includes(q);
      const matchesSub = s.subCounty.includes(q);
      if (!matchesKnec && !matchesUic && !matchesName && !matchesCounty && !matchesSub) {
        return false;
      }
    }

    return true;
  });
}

function checkRateLimit(
  store: Map<string, RateBucket>,
  bucketKey: string,
  limit: number,
  windowMs = 60_000,
): { allowed: boolean; limit: number; remaining: number; resetEpochSec: number; retryAfterSec: number } {
  const now = Date.now();
  let bucket = store.get(bucketKey);

  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + windowMs };
    store.set(bucketKey, bucket);
  }

  bucket.count += 1;
  const remaining = Math.max(0, limit - bucket.count);
  const resetEpochSec = Math.ceil(bucket.resetAt / 1000);
  const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

  return {
    allowed: bucket.count <= limit,
    limit,
    remaining,
    resetEpochSec,
    retryAfterSec,
  };
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

async function verifyDeveloperApiKey(rawKey: string): Promise<CachedKeyRecord | null> {
  if (!rawKey.startsWith('kns_live_') || rawKey.length < 24 || rawKey.length > 128) {
    return null;
  }

  const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
  const now = Date.now();
  const cached = keyLookupCache.get(keyHash);
  if (cached && now - cached.fetchedAt < KEY_CACHE_TTL_MS) {
    return cached.status === 'active' ? cached : null;
  }

  const fb = loadFirebaseConfig();
  if (!fb || !fb.projectId || fb.projectId === 'remixed-project-id') {
    return null;
  }

  const dbId = fb.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    fb.projectId,
  )}/databases/${encodeURIComponent(dbId)}/documents/keyHashes/${keyHash}?key=${encodeURIComponent(
    fb.apiKey,
  )}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) {
      return null;
    }
    const doc = (await res.json()) as FirestoreDocument;
    const status = readFirestoreField(doc.fields, 'status') === 'active' ? 'active' : 'revoked';
    const ownerUid = readFirestoreField(doc.fields, 'ownerUid');
    const tier = readFirestoreField(doc.fields, 'tier') || 'standard';
    const rateLimitRaw = Number.parseInt(readFirestoreField(doc.fields, 'rateLimitPerMinute'), 10);
    const rateLimitPerMinute = Number.isFinite(rateLimitRaw) && rateLimitRaw >= 10 ? rateLimitRaw : 60;

    const record: CachedKeyRecord = {
      status,
      ownerUid,
      tier,
      rateLimitPerMinute,
      fetchedAt: now,
    };
    keyLookupCache.set(keyHash, record);
    return status === 'active' ? record : null;
  } catch {
    return null;
  }
}

async function requireApiKeyMiddleware(req: Request, res: Response, next: NextFunction) {
  const headerKey =
    (typeof req.headers['x-api-key'] === 'string' && req.headers['x-api-key'].trim()) ||
    (typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : '');

  const clientIp = getClientIp(req);

  if (!headerKey) {
    recordApiEvent({ endpoint: req.originalUrl, status: 401, tier: 'missing' });
    res.status(401).json({
      error: 'missing_api_key',
      message: 'Provide a valid API key via the X-API-Key header or Authorization: Bearer <key>.',
    });
    return;
  }

  const keyInfo = await verifyDeveloperApiKey(headerKey);
  if (!keyInfo) {
    const failLimit = checkRateLimit(ipRateLimits, `auth_fail:${clientIp}`, 20);
    res.setHeader('X-RateLimit-Limit', String(failLimit.limit));
    res.setHeader('X-RateLimit-Remaining', String(failLimit.remaining));
    res.setHeader('X-RateLimit-Reset', String(failLimit.resetEpochSec));
    if (!failLimit.allowed) {
      recordApiEvent({ endpoint: req.originalUrl, status: 429, tier: 'invalid' });
      res.setHeader('Retry-After', String(failLimit.retryAfterSec));
      res.status(429).json({
        error: 'rate_limit_exceeded',
        message: 'Too many invalid API key attempts. Retry later.',
      });
      return;
    }
    recordApiEvent({ endpoint: req.originalUrl, status: 401, tier: 'invalid' });
    res.status(401).json({
      error: 'invalid_or_revoked_api_key',
      message: 'API key is invalid or has been revoked.',
    });
    return;
  }

  const keyHash = crypto.createHash('sha256').update(headerKey).digest('hex');
  const rl = checkRateLimit(apiRateLimits, keyHash, keyInfo.rateLimitPerMinute);
  res.setHeader('X-RateLimit-Limit', String(rl.limit));
  res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
  res.setHeader('X-RateLimit-Reset', String(rl.resetEpochSec));
  res.setHeader('X-API-Version', '1.0');

  if (!rl.allowed) {
    recordApiEvent({ endpoint: req.originalUrl, status: 429, tier: keyInfo.tier });
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    res.status(429).json({
      error: 'rate_limit_exceeded',
      message: `Rate limit of ${rl.limit} requests per minute exceeded.`,
      retryAfterSeconds: rl.retryAfterSec,
    });
    return;
  }

  recordApiEvent({ endpoint: req.originalUrl, status: 200, tier: keyInfo.tier });
  (req as Request & { apiKeyMeta?: CachedKeyRecord }).apiKeyMeta = keyInfo;
  next();
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-API-Key');
    res.setHeader(
      'Access-Control-Expose-Headers',
      'X-RateLimit-Limit,X-RateLimit-Remaining,X-RateLimit-Reset,X-API-Version,Retry-After',
    );
    next();
  });

  app.options('/api/*', (_req, res) => {
    res.status(204).end();
  });

  app.get('/api/health', (_req, res) => {
    const schools = loadBaseSchools();
    res.json({
      status: 'ok',
      service: 'kenya-senior-schools-directory',
      totalBaseRecords: schools.length,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/meta', async (_req, res) => {
    const { schools, overrideCount, lastSyncedAt } = await getMergedSchools();
    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    res.json(buildMeta(schools, overrideCount, lastSyncedAt));
  });

  app.post('/api/sync/refresh', async (_req, res) => {
    const { overrideCount, lastSyncedAt } = await getMergedSchools(true);
    res.json({ refreshed: true, overrideCount, lastSyncedAt });
  });

  app.get('/api/schools', async (req, res) => {
    const { schools, overrideCount, lastSyncedAt } = await getMergedSchools();
    const filtered = filterSchools(schools, req.query);

    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '25'), 10) || 25));
    const compact = req.query.compact === '1' || req.query.compact === 'true';

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    const slice = filtered.slice(start, start + limit);

    const data = compact
      ? slice.map((s) => ({
          knecCode: s.knecCode,
          uic: s.uic,
          schoolName: s.schoolName,
          county: s.county,
          subCounty: s.subCounty,
          cluster: s.cluster,
          accommodationType: s.accommodationType,
          gender: s.gender,
          isOverride: Boolean(s.isOverride),
        }))
      : slice;

    res.setHeader('Cache-Control', 'public, max-age=10, stale-while-revalidate=30');
    res.json({
      data,
      pagination: {
        page: safePage,
        limit,
        total,
        totalPages,
        hasNext: safePage < totalPages,
        hasPrev: safePage > 1,
      },
      sync: {
        overrideCount,
        lastSyncedAt,
      },
    });
  });

  app.get('/api/schools/:knecCode', async (req, res) => {
    const knecCode = String(req.params.knecCode || '').trim();
    if (!knecCode || knecCode.length > 24) {
      res.status(400).json({ error: 'invalid_knec_code', message: 'Invalid KNEC code format.' });
      return;
    }

    const { schools, overrideCount, lastSyncedAt } = await getMergedSchools();
    const match = findSchoolByKnec(schools, knecCode);
    if (!match) {
      res.status(404).json({ error: 'school_not_found', message: `No Senior School found with KNEC code ${knecCode}.` });
      return;
    }

    if (req.query.track !== '0') {
      recordSchoolView({
        knecCode: match.knecCode,
        schoolName: match.schoolName,
        county: match.county,
      });
    }

    const related = schools
      .filter((s) => s.county === match.county && s.knecCode !== match.knecCode)
      .sort((a, b) => {
        const aSameSub = a.subCounty === match.subCounty ? 0 : 1;
        const bSameSub = b.subCounty === match.subCounty ? 0 : 1;
        return aSameSub - bSameSub || a.schoolName.localeCompare(b.schoolName);
      })
      .slice(0, 8);

    res.json({ data: match, related, sync: { overrideCount, lastSyncedAt } });
  });

  app.get('/api/county/:slug', async (req, res) => {
    const slug = slugify(String(req.params.slug || ''));
    const { schools, overrideCount, lastSyncedAt } = await getMergedSchools();
    const countySchools = schools.filter((s) => slugify(s.county) === slug);
    if (countySchools.length === 0) {
      res.status(404).json({ error: 'county_not_found', message: `No county matched "${slug}".` });
      return;
    }
    const countyName = countySchools[0].county;
    const region = countySchools[0].region;
    const subCounties = Array.from(new Set(countySchools.map((s) => s.subCounty))).sort();

    res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
    res.json({
      county: countyName,
      region,
      total: countySchools.length,
      subCounties,
      schools: countySchools,
      sync: { overrideCount, lastSyncedAt },
    });
  });

  app.post('/api/analytics/event', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const type = typeof body.type === 'string' ? body.type : '';
    const device = detectDeviceFromUa(req.headers['user-agent']);

    if (type === 'page_view') {
      const pagePath = typeof body.path === 'string' ? body.path : '/';
      const visitorId =
        typeof body.visitorId === 'string' && body.visitorId.trim()
          ? body.visitorId.trim()
          : crypto.createHash('sha256').update(getClientIp(req)).digest('hex').slice(0, 12);
      recordPageView({ visitorId, pagePath, device });
    } else if (type === 'search') {
      const queryStr = typeof body.query === 'string' ? body.query : '';
      const countyStr = typeof body.county === 'string' ? body.county : '';
      const resultsCount = Number.isFinite(Number(body.resultsCount)) ? Number(body.resultsCount) : 0;
      const source = body.source === 'home' ? 'home' : 'directory';
      recordSearchEvent({
        query: queryStr,
        county: countyStr,
        resultsCount,
        source,
      });
    } else if (
      type === 'embed_load' ||
      type === 'embed_search' ||
      type === 'embed_click' ||
      type === 'embed_snippet_copied'
    ) {
      const eventMap: Record<string, 'load' | 'search' | 'click' | 'snippet_copied'> = {
        embed_load: 'load',
        embed_search: 'search',
        embed_click: 'click',
        embed_snippet_copied: 'snippet_copied',
      };
      const queryStr = typeof body.query === 'string' ? body.query : '';
      const countyStr = typeof body.county === 'string' ? body.county : '';
      const hostStr =
        (typeof body.host === 'string' && body.host.trim()) ||
        (typeof body.siteTag === 'string' && body.siteTag.trim()) ||
        (typeof req.headers.referer === 'string' ? req.headers.referer : '');
      const pageUrl =
        (typeof body.pageUrl === 'string' && body.pageUrl.trim()) ||
        (typeof req.headers.referer === 'string' ? req.headers.referer : '');
      const platform =
        body.platform === 'wordpress' || body.platform === 'html' || body.platform === 'other'
          ? body.platform
          : 'embed';

      recordEmbedEvent({
        eventType: eventMap[type],
        host: hostStr,
        pageUrl,
        platform,
        county: countyStr,
        query: queryStr,
        knecCode: typeof body.knecCode === 'string' ? body.knecCode : '',
        theme: typeof body.theme === 'string' ? body.theme : 'light',
        siteTag: typeof body.siteTag === 'string' ? body.siteTag : '',
        device,
      });

      if (type === 'embed_search' && (queryStr.trim() || countyStr.trim())) {
        const resultsCount = Number.isFinite(Number(body.resultsCount)) ? Number(body.resultsCount) : 0;
        recordSearchEvent({
          query: queryStr,
          county: countyStr,
          resultsCount,
          source: 'embed',
        });
      }
    }

    res.status(204).end();
  });

  app.get('/embed.js', (req, res) => {
    const origin = getOrigin(req);
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(`(function () {
  var BASE = ${JSON.stringify(origin)};
  var scriptEl = document.currentScript;
  if (scriptEl && scriptEl.src) {
    try {
      BASE = new URL(scriptEl.src).origin;
    } catch (e) {}
  }

  function mountWidgets() {
    var nodes = document.querySelectorAll('#kenya-schools-widget, [data-kenya-schools-widget]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.getAttribute('data-ksf-mounted') === '1') continue;
      el.setAttribute('data-ksf-mounted', '1');

      var theme = (el.getAttribute('data-theme') || 'light').toLowerCase();
      if (theme !== 'dark' && theme !== 'light' && theme !== 'auto') theme = 'light';

      var county = (el.getAttribute('data-county') || '').trim().toUpperCase().slice(0, 64);
      var limitRaw = parseInt(el.getAttribute('data-limit') || '8', 10);
      var limit = isFinite(limitRaw) ? Math.min(20, Math.max(4, limitRaw)) : 8;

      var heightRaw = parseInt(el.getAttribute('data-height') || '560', 10);
      var height = isFinite(heightRaw) ? Math.min(1200, Math.max(360, heightRaw)) : 560;

      var siteTag = (el.getAttribute('data-site') || '').trim().slice(0, 100);
      var params = new URLSearchParams();
      params.set('theme', theme);
      params.set('limit', String(limit));
      if (county) params.set('county', county);
      if (siteTag) params.set('site', siteTag);
      try {
        if (window.location && window.location.hostname) {
          params.set('embedHost', window.location.hostname);
          params.set('embedUrl', window.location.href.slice(0, 300));
        }
      } catch (e) {}

      var iframe = document.createElement('iframe');
      iframe.src = BASE + '/embed?' + params.toString();
      iframe.title = 'Kenya Senior Schools Finder';
      iframe.width = '100%';
      iframe.height = String(height);
      iframe.loading = 'lazy';
      iframe.style.width = '100%';
      iframe.style.maxWidth = '100%';
      iframe.style.height = height + 'px';
      iframe.style.border = '1px solid #e2e8f0';
      iframe.style.borderRadius = '14px';
      iframe.style.display = 'block';
      iframe.style.background = theme === 'dark' ? '#090d16' : '#f8f7f4';
      iframe.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');

      while (el.firstChild) {
        el.removeChild(el.firstChild);
      }
      el.appendChild(iframe);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountWidgets);
  } else {
    mountWidgets();
  }
})();`);
  });

  async function verifySuperAdminRequest(req: Request, res: Response): Promise<boolean> {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'missing_bearer_token' });
      return false;
    }

    const fb = loadFirebaseConfig();
    if (!fb || !fb.projectId) {
      res.status(503).json({ error: 'firebase_not_configured' });
      return false;
    }

    try {
      const token = authHeader.slice(7).trim();
      const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
        issuer: `https://securetoken.google.com/${fb.projectId}`,
        audience: fb.projectId,
      });

      const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
      if (email !== 'martin.mbuco@gmail.com' || payload.email_verified !== true) {
        res.status(403).json({ error: 'super_admin_required' });
        return false;
      }
      return true;
    } catch {
      res.status(401).json({ error: 'invalid_firebase_token' });
      return false;
    }
  }

  app.get('/api/admin/overview', async (req, res) => {
    if (!(await verifySuperAdminRequest(req, res))) return;
    const queue = ensureGuestUpdatesLoaded();
    res.json({
      analytics: getAnalyticsSummary(),
      guestUpdateQueue: queue.slice(0, 100),
    });
  });

  app.post('/api/admin/persist-school', async (req, res) => {
    if (!(await verifySuperAdminRequest(req, res))) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const rawKnec = typeof body.knecCode === 'string' ? body.knecCode.trim() : '';
    if (!rawKnec || rawKnec.length < 4 || rawKnec.length > 20) {
      res.status(400).json({ error: 'invalid_knec_code', message: 'Valid KNEC code required.' });
      return;
    }

    const knecCode = normalizeKnecCode(rawKnec);
    const schools = loadBaseSchools();
    const idx = schools.findIndex(
      (s) => s.knecCode.toUpperCase() === rawKnec.toUpperCase() || s.knecCode.toUpperCase() === knecCode,
    );
    const existing = idx >= 0 ? schools[idx] : null;

    const updatedRecord: SchoolRecord = {
      serialNo: existing?.serialNo ?? schools.length + 1,
      knecCode,
      uic: (typeof body.uic === 'string' ? body.uic.trim().toUpperCase() : existing?.uic || 'PENDING').slice(0, 20),
      schoolName: (typeof body.schoolName === 'string' ? body.schoolName.trim() : existing?.schoolName || '').slice(0, 200),
      region: (typeof body.region === 'string' ? body.region.trim().toUpperCase() : existing?.region || 'KENYA').slice(0, 64),
      county: (typeof body.county === 'string' ? body.county.trim().toUpperCase() : existing?.county || '').slice(0, 64),
      subCounty: (typeof body.subCounty === 'string' ? body.subCounty.trim().toUpperCase() : existing?.subCounty || '').slice(0, 80),
      cluster:
        typeof body.cluster === 'string' && ['C1', 'C2', 'C3', 'C4'].includes(body.cluster.toUpperCase())
          ? body.cluster.toUpperCase()
          : existing?.cluster || 'C4',
      schoolCategory: (typeof body.schoolCategory === 'string' ? body.schoolCategory.trim().toUpperCase() : existing?.schoolCategory || 'PUBLIC').slice(0, 40),
      schoolType:
        typeof body.schoolType === 'string' && ['REGULAR', 'SNE', 'INTEGRATED'].includes(body.schoolType.toUpperCase())
          ? body.schoolType.toUpperCase()
          : existing?.schoolType || 'REGULAR',
      disabilityType: (typeof body.disabilityType === 'string' ? body.disabilityType.trim().toUpperCase() : existing?.disabilityType || 'NONE').slice(0, 80),
      accommodationType:
        typeof body.accommodationType === 'string' && ['BOARDING', 'DAY', 'HYBRID'].includes(body.accommodationType.toUpperCase())
          ? body.accommodationType.toUpperCase()
          : existing?.accommodationType || 'DAY',
      gender:
        typeof body.gender === 'string' && ['BOYS', 'GIRLS', 'MIXED'].includes(body.gender.toUpperCase())
          ? body.gender.toUpperCase()
          : existing?.gender || 'MIXED',
      revision: Math.max(1, Number(body.revision) || (existing?.revision ?? 0) + 1),
      updatedAt: new Date().toISOString(),
    };

    if (!updatedRecord.schoolName || !updatedRecord.county) {
      res.status(400).json({ error: 'validation_error', message: 'School name and county are required.' });
      return;
    }

    if (idx >= 0) {
      schools[idx] = updatedRecord;
    } else {
      schools.push(updatedRecord);
    }
    cachedBaseSchools = schools;
    cachedOverrides.set(knecCode, { ...updatedRecord, isOverride: true });
    overridesLastFetchedAt = Date.now();
    saveOverridesCacheToDisk(cachedOverrides);

    let diskSaved = false;
    try {
      fs.writeFileSync(SCHOOLS_FILE, JSON.stringify(schools, null, 2));
      diskSaved = true;
    } catch {
      // read-only serverless environments rely on Firestore permanent override
    }

    res.json({ persisted: true, diskSaved, data: updatedRecord });
  });

  app.post('/api/admin/guest-updates/:ticketId/resolve', async (req, res) => {
    if (!(await verifySuperAdminRequest(req, res))) return;
    const ticketId = String(req.params.ticketId || '').trim();
    const body = (req.body || {}) as Record<string, unknown>;
    const decision = body.status === 'approved' ? 'approved' : body.status === 'rejected' ? 'rejected' : '';
    if (!decision) {
      res.status(400).json({ error: 'invalid_decision' });
      return;
    }

    const queue = ensureGuestUpdatesLoaded();
    const target = queue.find((t) => t.ticketId === ticketId);
    if (!target) {
      res.status(404).json({ error: 'ticket_not_found' });
      return;
    }

    target.status = decision;
    target.resolvedAt = new Date().toISOString();
    if (typeof body.reviewerNote === 'string') {
      target.reviewerNote = body.reviewerNote.trim().slice(0, 500);
    }
    saveGuestUpdatesToDisk();
    res.json({ resolved: true, ticket: target });
  });

  app.get('/ads.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send('google.com, pub-4696915371021515, DIRECT, f08c47fec0942fa0\n');
  });

  app.get('/robots.txt', (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildRobotsTxt(getOrigin(req)));
  });

  app.get('/sitemap.xml', async (req, res) => {
    const { schools } = await getMergedSchools();
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildCompleteSitemapXml(getOrigin(req), schools));
  });

  app.get('/sitemap-schools.xml', async (req, res) => {
    const { schools } = await getMergedSchools();
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildAllSchoolsSitemapXml(getOrigin(req), schools));
  });

  app.get('/sitemaps/index.xml', async (req, res) => {
    const { schools } = await getMergedSchools();
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildSitemapIndexXml(getOrigin(req), schools.length));
  });

  app.get('/sitemaps/core.xml', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildCoreSitemapXml(getOrigin(req)));
  });

  app.get('/sitemaps/counties.xml', async (req, res) => {
    const { schools } = await getMergedSchools();
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildCountiesSitemapXml(getOrigin(req), schools));
  });

  app.get('/sitemaps/schools-:shard.xml', async (req, res) => {
    const shard = Number.parseInt(String(req.params.shard || ''), 10);
    if (!Number.isFinite(shard) || shard < 1) {
      res.status(404).send('Sitemap shard not found');
      return;
    }
    const { schools } = await getMergedSchools();
    const xml = buildSchoolsSitemapShardXml(getOrigin(req), schools, shard);
    if (!xml) {
      res.status(404).send('Sitemap shard not found');
      return;
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  });

  app.post('/api/updates', (req, res) => {
    const clientIp = getClientIp(req);
    const rl = checkRateLimit(ipRateLimits, `guest_update:${clientIp}`, 5, 60_000);
    res.setHeader('X-RateLimit-Limit', String(rl.limit));
    res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
    res.setHeader('X-RateLimit-Reset', String(rl.resetEpochSec));

    if (!rl.allowed) {
      res.status(429).json({
        error: 'rate_limit_exceeded',
        message: 'Too many update submissions. Please wait a minute before retrying.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const knecCode = typeof body.knecCode === 'string' ? body.knecCode.trim() : '';
    const schoolName = typeof body.schoolName === 'string' ? body.schoolName.trim() : '';
    const county = typeof body.county === 'string' ? body.county.trim() : '';
    const fieldToUpdate = typeof body.fieldToUpdate === 'string' ? body.fieldToUpdate.trim() : '';
    const proposedValue = typeof body.proposedValue === 'string' ? body.proposedValue.trim() : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    const contactName = typeof body.contactName === 'string' ? body.contactName.trim() : '';
    const contactEmail = typeof body.contactEmail === 'string' ? body.contactEmail.trim() : '';

    if (
      knecCode.length < 4 ||
      knecCode.length > 20 ||
      schoolName.length < 2 ||
      schoolName.length > 200 ||
      county.length < 2 ||
      county.length > 64 ||
      proposedValue.length < 1 ||
      proposedValue.length > 300 ||
      reason.length < 5 ||
      reason.length > 1000 ||
      contactName.length < 2 ||
      contactName.length > 120 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)
    ) {
      res.status(400).json({
        error: 'validation_error',
        message: 'Please fill out all required school update fields with valid lengths and email.',
      });
      return;
    }

    const queue = ensureGuestUpdatesLoaded();
    const ticketId = `TKT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const submission: GuestUpdateSubmission = {
      ticketId,
      knecCode: normalizeKnecCode(knecCode),
      schoolName,
      county,
      fieldToUpdate: fieldToUpdate || 'other',
      proposedValue,
      reason,
      contactName,
      contactEmail,
      submittedAt: new Date().toISOString(),
      status: 'queued',
    };

    queue.unshift(submission);
    if (queue.length > 1000) queue.length = 1000;
    saveGuestUpdatesToDisk();

    res.status(201).json({
      accepted: true,
      ticketId,
      submittedAt: submission.submittedAt,
      message: 'Correction request saved permanently and queued for directory review.',
    });
  });

  app.post('/api/dev/verify-token', async (req, res) => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'missing_bearer_token' });
      return;
    }

    const fb = loadFirebaseConfig();
    if (!fb || !fb.projectId) {
      res.status(503).json({ error: 'firebase_not_configured' });
      return;
    }

    try {
      const token = authHeader.slice(7).trim();
      const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
        issuer: `https://securetoken.google.com/${fb.projectId}`,
        audience: fb.projectId,
      });
      res.json({
        valid: true,
        uid: payload.sub,
        email: payload.email ?? null,
        emailVerified: Boolean(payload.email_verified),
      });
    } catch {
      res.status(401).json({ error: 'invalid_firebase_token' });
    }
  });

  // =========================================================================
  // Third-Party Developer REST API v1 (API Key Auth + Rate Limiting)
  // =========================================================================
  app.use('/api/v1', requireApiKeyMiddleware);

  app.get('/api/v1/schools', async (req, res) => {
    const { schools, overrideCount, lastSyncedAt } = await getMergedSchools();
    const filtered = filterSchools(schools, req.query);

    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '25'), 10) || 25));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    res.json({
      data: filtered.slice(start, start + limit),
      pagination: {
        page: safePage,
        limit,
        total,
        totalPages,
        hasNext: safePage < totalPages,
        hasPrev: safePage > 1,
      },
      sync: {
        overrideCount,
        lastSyncedAt,
      },
    });
  });

  app.get('/api/v1/schools/:knecCode', async (req, res) => {
    const knecCode = String(req.params.knecCode || '').trim();
    const { schools, overrideCount, lastSyncedAt } = await getMergedSchools();
    const match = findSchoolByKnec(schools, knecCode);
    if (!match) {
      res.status(404).json({ error: 'school_not_found', message: `School with KNEC code ${knecCode} not found.` });
      return;
    }
    res.json({ data: match, sync: { overrideCount, lastSyncedAt } });
  });

  app.get('/api/v1/counties', async (_req, res) => {
    const { schools, overrideCount, lastSyncedAt } = await getMergedSchools();
    const meta = buildMeta(schools, overrideCount, lastSyncedAt);
    res.json({
      totalCounties: meta.totalCounties,
      totalSchools: meta.totalSchools,
      counties: meta.counties,
      lastSyncedAt,
    });
  });

  app.get('/api/v1/sync', async (req, res) => {
    const sinceRaw = typeof req.query.since === 'string' ? req.query.since.trim() : '';
    const sinceMs = sinceRaw ? Date.parse(sinceRaw) : 0;
    const overrides = await getLiveOverrides(true);

    const records = Array.from(overrides.values()).filter((rec) => {
      if (!sinceMs || Number.isNaN(sinceMs)) return true;
      const updatedMs = rec.updatedAt ? Date.parse(rec.updatedAt) : 0;
      return updatedMs >= sinceMs;
    });

    res.json({
      serverTimestamp: new Date().toISOString(),
      since: sinceRaw || null,
      changedCount: records.length,
      records,
    });
  });

  app.post('/api/v1/updates', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const knecCode = typeof body.knecCode === 'string' ? body.knecCode.trim() : '';
    const schoolName = typeof body.schoolName === 'string' ? body.schoolName.trim() : '';
    const county = typeof body.county === 'string' ? body.county.trim() : '';
    const fieldToUpdate = typeof body.fieldToUpdate === 'string' ? body.fieldToUpdate.trim() : 'other';
    const proposedValue = typeof body.proposedValue === 'string' ? body.proposedValue.trim() : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

    if (!knecCode || !schoolName || !county || !proposedValue || reason.length < 5) {
      res.status(400).json({
        error: 'validation_error',
        message: 'Required fields: knecCode, schoolName, county, proposedValue, reason (min 5 chars).',
      });
      return;
    }

    const queue = ensureGuestUpdatesLoaded();
    const ticketId = `API-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const normKnec = normalizeKnecCode(knecCode);
    const submission: GuestUpdateSubmission = {
      ticketId,
      knecCode: normKnec,
      schoolName,
      county: county.toUpperCase(),
      fieldToUpdate,
      proposedValue,
      reason,
      contactName: 'Developer API Integration',
      contactEmail: 'api-submission@kenyaschools.local',
      submittedAt: new Date().toISOString(),
      status: 'queued',
    };
    queue.unshift(submission);
    if (queue.length > 1000) queue.length = 1000;
    saveGuestUpdatesToDisk();

    res.status(202).json({
      accepted: true,
      ticketId,
      knecCode: normKnec,
      fieldToUpdate,
      submittedAt: submission.submittedAt,
    });
  });

  return app;
}
