import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { signOut, type User } from 'firebase/auth';
import {
  Check,
  Copy,
  Key,
  LogOut,
  Play,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Terminal,
} from 'lucide-react';
import { ADMIN_EMAIL, auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { ApiKeyItem } from '../types';
import { generateApiKeyMaterials } from '../utils/crypto';
import { AuthGatePanel } from './AuthGatePanel';

interface DeveloperPortalProps {
  user: User | null;
  onNavigate?: (path: string) => void;
}

export const DeveloperPortal: React.FC<DeveloperPortalProps> = ({ user, onNavigate }) => {
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [apiAccess, setApiAccess] = useState<'enabled' | 'suspended'>('enabled');
  const [label, setLabel] = useState('');
  const [creating, setCreating] = useState(false);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  // API Playground State
  const [testApiKey, setTestApiKey] = useState('');
  const [testEndpoint, setTestEndpoint] = useState('/api/v1/schools?county=NAIROBI&limit=5');
  const [testLoading, setTestLoading] = useState(false);
  const [testResponse, setTestResponse] = useState<{
    status: number;
    headers: Record<string, string>;
    body: string;
  } | null>(null);

  const isSuperAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase(),
  );

  useEffect(() => {
    if (!user || !user.emailVerified) {
      setKeys([]);
      setApiAccess('enabled');
      return;
    }

    const unsubUser = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { apiAccess?: string };
          setApiAccess(data.apiAccess === 'suspended' ? 'suspended' : 'enabled');
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
      },
    );

    const q = query(
      collection(db, 'apiKeys'),
      where('ownerUid', '==', user.uid),
      orderBy('createdAt', 'desc'),
    );

    const unsubKeys = onSnapshot(
      q,
      (snap) => {
        const list: ApiKeyItem[] = [];
        snap.forEach((d) => list.push(d.data() as ApiKeyItem));
        setKeys(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'apiKeys');
      },
    );

    return () => {
      unsubUser();
      unsubKeys();
    };
  }, [user]);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified || apiAccess === 'suspended') return;

    const cleanLabel = label.trim().slice(0, 80);
    if (cleanLabel.length < 2) {
      setError('Enter a descriptive key label (at least 2 characters).');
      return;
    }

    setError('');
    setCreating(true);
    try {
      const { rawKey, keyPrefix, keyHash, keyId } = await generateApiKeyMaterials();
      const batch = writeBatch(db);

      batch.set(doc(db, 'apiKeys', keyId), {
        keyId,
        ownerUid: user.uid,
        label: cleanLabel,
        keyPrefix,
        keyHash,
        tier: 'standard',
        rateLimitPerMinute: 60,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'keyHashes', keyHash), {
        keyHash,
        keyId,
        ownerUid: user.uid,
        tier: 'standard',
        rateLimitPerMinute: 60,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setNewlyCreatedKey(rawKey);
      setTestApiKey(rawKey);
      setLabel('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate API key.');
      handleFirestoreError(err, OperationType.WRITE, 'apiKeys');
    } finally {
      setCreating(false);
    }
  };

  const handleRevokeKey = async (item: ApiKeyItem) => {
    if (!user || item.status !== 'active') return;
    setRevokingId(item.keyId);
    setError('');
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'apiKeys', item.keyId), {
        status: 'revoked',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'keyHashes', item.keyHash), {
        status: 'revoked',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apiKeys/${item.keyId}`);
    } finally {
      setRevokingId(null);
    }
  };

  const handleRunPlayground = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (testApiKey.trim()) {
        headers['X-API-Key'] = testApiKey.trim();
      }
      const res = await fetch(testEndpoint, { headers });
      const rlHeaders: Record<string, string> = {};
      for (const h of [
        'x-ratelimit-limit',
        'x-ratelimit-remaining',
        'x-ratelimit-reset',
        'x-api-version',
        'retry-after',
      ]) {
        const val = res.headers.get(h);
        if (val) rlHeaders[h] = val;
      }
      const rawBody = await res.text();
      let formatted = rawBody;
      try {
        formatted = JSON.stringify(JSON.parse(rawBody), null, 2);
      } catch {
        // leave plain text
      }
      setTestResponse({ status: res.status, headers: rlHeaders, body: formatted });
    } catch (err) {
      setTestResponse({
        status: 0,
        headers: {},
        body: err instanceof Error ? err.message : 'Request failed',
      });
    } finally {
      setTestLoading(false);
    }
  };

  const copyNewKey = async () => {
    if (!newlyCreatedKey) return;
    try {
      await navigator.clipboard.writeText(newlyCreatedKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // clipboard blocked
    }
  };

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-app.vercel.app';

  return (
    <section className="space-y-6 min-w-0">
      {/* Top Developer Account / Auth Section */}
      {!user || !user.emailVerified ? (
        <AuthGatePanel user={user} />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-mono uppercase tracking-wide text-emerald-800 dark:text-emerald-400 font-semibold">
              Authenticated Developer Session
            </div>
            <div className="text-base font-bold text-slate-900 dark:text-slate-100">
              {user.displayName || user.email}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              {user.email} · {user.providerData?.[0]?.providerId || 'password'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('/embed-code')}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold border border-emerald-700/40 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
              >
                WP / HTML Embed Code
              </button>
            )}

            {isSuperAdmin && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('/admin')}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-amber-600 text-white rounded-lg hover:bg-amber-700"
              >
                <ShieldCheck className="w-4 h-4" />
                Super Admin Console
              </button>
            )}

            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-300 dark:hover:bg-red-950/50 dark:hover:text-red-300"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </div>
        </div>
      )}

      {/* API Keys Management (Available when verified) */}
      {user && user.emailVerified && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Third-Party Developer API Keys
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Standard keys enforce 60 requests/minute sliding rate limits with instant SHA-256
                revocation verification.
              </p>
            </div>
          </div>

          {apiAccess === 'suspended' && (
            <div className="p-4 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-xl flex items-start gap-3 text-xs text-red-800 dark:text-red-200">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">API Access Suspended</div>
                <p className="mt-0.5">
                  Your account API permissions are currently suspended by the Super Administrator.
                  Existing keys are inactive and new keys cannot be generated until restored.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200">
              {error}
            </div>
          )}

          {newlyCreatedKey && (
            <div className="p-4 bg-emerald-950 text-emerald-50 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
                  Save Your New API Key — Shown Once Only
                </span>
                <button
                  type="button"
                  onClick={copyNewKey}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-800 hover:bg-emerald-700 text-white rounded-md"
                >
                  {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey ? 'Copied' : 'Copy Key'}
                </button>
              </div>
              <code className="block font-mono text-xs sm:text-sm break-all bg-slate-900/70 px-3 py-2 rounded border border-emerald-800">
                {newlyCreatedKey}
              </code>
            </div>
          )}

          <form onSubmit={handleCreateKey} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              disabled={apiAccess === 'suspended'}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Integration name (e.g. School MIS Production)"
              className="flex-1 px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={creating || apiAccess === 'suspended'}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-emerald-800 text-white rounded-lg hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {creating ? 'Generating...' : 'Generate API Key'}
            </button>
          </form>

          {keys.length === 0 ? (
            <div className="py-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-500 dark:text-slate-400">
              No API keys created yet. Generate your first key above to call{' '}
              <code className="font-mono">/api/v1/*</code>.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              {keys.map((k) => (
                <div
                  key={k.keyId}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Key className="w-3.5 h-3.5 text-slate-400" />
                      <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                        {k.label}
                      </span>
                      <span
                        className={`font-mono text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                          k.status === 'active'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {k.status}
                      </span>
                    </div>
                    <div className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      {k.keyPrefix}•••••••• · {k.rateLimitPerMinute} req/min · {k.tier}
                    </div>
                  </div>

                  {k.status === 'active' && (
                    <button
                      type="button"
                      disabled={revokingId === k.keyId}
                      onClick={() => handleRevokeKey(k)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <ShieldOff className="w-3.5 h-3.5" />
                      {revokingId === k.keyId ? 'Revoking...' : 'Revoke Key'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Interactive API Playground & Rate-Limit Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-emerald-800 dark:text-emerald-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Live API Playground
            </h2>
          </div>

          <form onSubmit={handleRunPlayground} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                X-API-Key Header
              </label>
              <input
                type="text"
                value={testApiKey}
                onChange={(e) => setTestApiKey(e.target.value)}
                placeholder="Paste your kns_live_... key (or leave blank to test 401 guard)"
                className="w-full px-3 py-2.5 min-h-[44px] text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={testEndpoint}
                onChange={(e) => setTestEndpoint(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2.5 min-h-[44px] text-xs font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="/api/v1/schools?county=NAIROBI&limit=5">
                  GET /api/v1/schools?county=NAIROBI&limit=5
                </option>
                <option value="/api/v1/schools/01100004">GET /api/v1/schools/01100004</option>
                <option value="/api/v1/counties">GET /api/v1/counties</option>
                <option value="/api/v1/sync">GET /api/v1/sync (Real-Time Overrides)</option>
              </select>

              <button
                type="submit"
                disabled={testLoading}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-slate-900 dark:bg-emerald-800 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {testLoading ? 'Running...' : 'Send Request'}
              </button>
            </div>
          </form>

          {testResponse && (
            <div className="space-y-2.5 min-w-0">
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 tabular-nums">
                <span
                  className={`font-semibold ${
                    testResponse.status >= 200 && testResponse.status < 300
                      ? 'text-emerald-800 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  HTTP {testResponse.status}
                </span>
                {Object.entries(testResponse.headers).map(([k, v]) => (
                  <span key={k} className="text-slate-600 dark:text-slate-400">
                    {k}: <strong className="text-slate-900 dark:text-slate-100">{v}</strong>
                  </span>
                ))}
              </div>
              <pre className="bg-slate-950 text-slate-100 text-[11px] font-mono p-3.5 rounded-lg overflow-x-auto max-h-80 border border-slate-800">
                {testResponse.body}
              </pre>
            </div>
          )}
        </div>

        {/* REST API Reference */}
        <div className="lg:col-span-5 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 text-xs">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Developer API Specification
          </h2>
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
            All <code className="font-mono">/api/v1/*</code> endpoints require an active{' '}
            <code className="font-mono">X-API-Key</code> header and enforce sliding-window rate
            limiting (<code className="font-mono">X-RateLimit-Limit</code>,{' '}
            <code className="font-mono">X-RateLimit-Remaining</code>,{' '}
            <code className="font-mono">X-RateLimit-Reset</code>).
          </p>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            <div className="p-3 space-y-1">
              <div className="font-mono font-semibold text-emerald-900 dark:text-emerald-400">
                GET /api/v1/schools
              </div>
              <p className="text-slate-600 dark:text-slate-400">
                Paginated list filtered by <code className="font-mono">q</code>,{' '}
                <code className="font-mono">county</code>,{' '}
                <code className="font-mono">subCounty</code>,{' '}
                <code className="font-mono">cluster</code>,{' '}
                <code className="font-mono">accommodation</code>,{' '}
                <code className="font-mono">gender</code>.
              </p>
            </div>
            <div className="p-3 space-y-1">
              <div className="font-mono font-semibold text-emerald-900 dark:text-emerald-400">
                GET /api/v1/schools/:knecCode
              </div>
              <p className="text-slate-600 dark:text-slate-400">
                Fetch canonical record by KNEC Code with live sync.
              </p>
            </div>
            <div className="p-3 space-y-1">
              <div className="font-mono font-semibold text-emerald-900 dark:text-emerald-400">
                GET /api/v1/counties
              </div>
              <p className="text-slate-600 dark:text-slate-400">
                All 47 Kenyan counties, school counts, and subcounties.
              </p>
            </div>
            <div className="p-3 space-y-1">
              <div className="font-mono font-semibold text-emerald-900 dark:text-emerald-400">
                GET /api/v1/sync?since=ISO8601
              </div>
              <p className="text-slate-600 dark:text-slate-400">
                Delta feed of approved record overrides for low-bandwidth synchronization.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-slate-800 dark:text-slate-200">cURL Example</div>
            <pre className="bg-slate-950 text-slate-100 text-[11px] font-mono p-3 rounded-lg overflow-x-auto border border-slate-800">
              {`curl -s "${origin}/api/v1/schools?county=KIAMBU&limit=10" \\\n  -H "X-API-Key: kns_live_YOUR_API_KEY"`}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
};
