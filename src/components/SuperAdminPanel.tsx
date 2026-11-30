import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { signOut, type User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  Clock,
  ExternalLink,
  Eye,
  Globe,
  Key,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Users,
} from 'lucide-react';
import { ADMIN_EMAIL, auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ApiKeyItem,
  EmbedWidgetItem,
  ManagedUserItem,
  SchoolRecord,
  UpdateRequestItem,
} from '../types';
import { toTitleCase } from '../utils/schoolLanguage';
import { getSchoolPath } from '../utils/slugs';

interface SuperAdminPanelProps {
  user: User | null;
  onNavigate: (path: string) => void;
}

interface AdminAnalyticsOverview {
  analytics: {
    startedAt: string;
    totalPageViews: number;
    uniqueVisitors: number;
    visitorsLast24h: number;
    pageViewsLast24h: number;
    deviceBreakdown: { mobile: number; desktop: number };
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
    embedSites: Array<{
      host: string;
      loads: number;
      searches: number;
      clicks: number;
      snippetCopies: number;
      lastCounty: string;
      lastTheme: string;
      samplePageUrl: string;
      lastSeenAt: string;
    }>;
    recentSearches: Array<{
      query: string;
      county: string;
      resultsCount: number;
      source: string;
      timestamp: string;
    }>;
    recentVisitors: Array<{
      visitorId: string;
      path: string;
      device: 'mobile' | 'desktop';
      timestamp: string;
    }>;
    recentApiEvents: Array<{
      endpoint: string;
      status: number;
      tier: string;
      timestamp: string;
    }>;
    recentEmbedEvents: Array<{
      eventType: 'load' | 'search' | 'click' | 'snippet_copied';
      host: string;
      pageUrl: string;
      platform: string;
      county: string;
      query: string;
      knecCode: string;
      theme: string;
      siteTag: string;
      device: 'mobile' | 'desktop';
      timestamp: string;
    }>;
  };
  guestUpdateQueue: Array<{
    ticketId: string;
    knecCode: string;
    schoolName: string;
    county: string;
    fieldToUpdate: string;
    proposedValue: string;
    reason?: string;
    contactName: string;
    contactEmail: string;
    submittedAt: string;
    status?: 'queued' | 'approved' | 'rejected';
    resolvedAt?: string;
    reviewerNote?: string;
  }>;
}

function formatTimeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export const SuperAdminPanel: React.FC<SuperAdminPanelProps> = ({ user, onNavigate }) => {
  const isSuperAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase(),
  );

  const [tab, setTab] = useState<'visitors' | 'searches' | 'embeds' | 'users' | 'keys'>('visitors');
  const [users, setUsers] = useState<ManagedUserItem[]>([]);
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [updateRequests, setUpdateRequests] = useState<UpdateRequestItem[]>([]);
  const [embedWidgets, setEmbedWidgets] = useState<EmbedWidgetItem[]>([]);
  const [overview, setOverview] = useState<AdminAnalyticsOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);

  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');

  const fetchOverview = useCallback(async () => {
    if (!user || !isSuperAdmin) return;
    setLoadingOverview(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = (await res.json()) as AdminAnalyticsOverview;
        setOverview(json);
      }
    } catch {
      // ignore transient analytics fetch errors
    } finally {
      setLoadingOverview(false);
    }
  }, [user, isSuperAdmin]);

  useEffect(() => {
    if (!isSuperAdmin) {
      setUsers([]);
      setKeys([]);
      setUpdateRequests([]);
      setEmbedWidgets([]);
      setOverview(null);
      return;
    }

    fetchOverview();
    const poll = setInterval(fetchOverview, 15_000);

    const usersQ = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
    const unsubUsers = onSnapshot(
      usersQ,
      async (snap) => {
        const baseList: ManagedUserItem[] = [];
        snap.forEach((d) => {
          const data = d.data() as ManagedUserItem;
          baseList.push({
            ...data,
            apiAccess: data.apiAccess === 'suspended' ? 'suspended' : 'enabled',
          });
        });

        const enriched = await Promise.all(
          baseList.map(async (u) => {
            try {
              const privSnap = await getDoc(doc(db, 'users', u.uid, 'private', 'profile'));
              if (privSnap.exists()) {
                const p = privSnap.data() as { email?: string; organization?: string };
                return { ...u, email: p.email, organization: p.organization };
              }
            } catch {
              // ignore private profile read errors
            }
            return u;
          }),
        );
        setUsers(enriched);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'users');
      },
    );

    const keysQ = query(collection(db, 'apiKeys'), orderBy('createdAt', 'desc'));
    const unsubKeys = onSnapshot(
      keysQ,
      (snap) => {
        const list: ApiKeyItem[] = [];
        snap.forEach((d) => list.push(d.data() as ApiKeyItem));
        setKeys(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'apiKeys');
      },
    );

    const reqsQ = query(collection(db, 'updateRequests'), orderBy('createdAt', 'desc'));
    const unsubReqs = onSnapshot(
      reqsQ,
      (snap) => {
        const list: UpdateRequestItem[] = [];
        snap.forEach((d) => list.push(d.data() as UpdateRequestItem));
        setUpdateRequests(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'updateRequests');
      },
    );

    const embedsQ = query(collection(db, 'embedWidgets'), orderBy('createdAt', 'desc'));
    const unsubEmbeds = onSnapshot(
      embedsQ,
      (snap) => {
        const list: EmbedWidgetItem[] = [];
        snap.forEach((d) => list.push(d.data() as EmbedWidgetItem));
        setEmbedWidgets(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'embedWidgets');
      },
    );

    return () => {
      clearInterval(poll);
      unsubUsers();
      unsubKeys();
      unsubReqs();
      unsubEmbeds();
    };
  }, [isSuperAdmin, fetchOverview]);

  const userKeyCounts = useMemo(() => {
    const map: Record<string, { active: number; total: number }> = {};
    for (const k of keys) {
      if (!map[k.ownerUid]) map[k.ownerUid] = { active: 0, total: 0 };
      map[k.ownerUid].total += 1;
      if (k.status === 'active') map[k.ownerUid].active += 1;
    }
    return map;
  }, [keys]);

  const userEmailByUid = useMemo(() => {
    const map: Record<string, string> = {};
    for (const u of users) {
      map[u.uid] = u.email || u.displayName;
    }
    return map;
  }, [users]);

  if (!isSuperAdmin) {
    return (
      <section className="max-w-xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Super Admin Access Required
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          This area is restricted to the verified Super Administrator account (
          <span className="font-mono">{ADMIN_EMAIL}</span>) to monitor visitors, search activity,
          registered users, and API keys.
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onNavigate('/developer')}
            className="px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-emerald-900 text-white rounded-lg hover:bg-emerald-950"
          >
            Sign In as Super Admin
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="px-4 py-2.5 min-h-[44px] text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Return Home
          </button>
        </div>
      </section>
    );
  }

  const toggleUserApiAccess = async (target: ManagedUserItem) => {
    const nextState = target.apiAccess === 'enabled' ? 'suspended' : 'enabled';
    setBusyId(target.uid);
    setFeedback('');
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        apiAccess: nextState,
        updatedAt: serverTimestamp(),
      });

      if (nextState === 'suspended') {
        const activeUserKeys = keys.filter((k) => k.ownerUid === target.uid && k.status === 'active');
        if (activeUserKeys.length > 0) {
          const batch = writeBatch(db);
          for (const k of activeUserKeys) {
            batch.update(doc(db, 'apiKeys', k.keyId), {
              status: 'revoked',
              updatedAt: serverTimestamp(),
            });
            batch.update(doc(db, 'keyHashes', k.keyHash), {
              status: 'revoked',
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }
      }

      setFeedback(
        `${target.email || target.displayName} API access set to ${nextState.toUpperCase()}.`,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const updateKeyState = async (
    key: ApiKeyItem,
    updates: { status?: 'active' | 'revoked'; tier?: 'standard' | 'partner'; rateLimitPerMinute?: number },
  ) => {
    setBusyId(key.keyId);
    setFeedback('');
    try {
      const batch = writeBatch(db);
      const payload = {
        ...updates,
        updatedAt: serverTimestamp(),
      };
      batch.update(doc(db, 'apiKeys', key.keyId), payload);
      batch.update(doc(db, 'keyHashes', key.keyHash), payload);
      await batch.commit();
      setFeedback(`Updated API key "${key.label}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `apiKeys/${key.keyId}`);
    } finally {
      setBusyId(null);
    }
  };

  const toggleEmbedStatus = async (widget: EmbedWidgetItem) => {
    const nextStatus = widget.status === 'active' ? 'paused' : 'active';
    setBusyId(widget.widgetId);
    setFeedback('');
    try {
      await updateDoc(doc(db, 'embedWidgets', widget.widgetId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      setFeedback(`Embed "${widget.siteName}" marked as ${nextStatus.toUpperCase()}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `embedWidgets/${widget.widgetId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleAdminLogout = async () => {
    try {
      await signOut(auth);
      onNavigate('/');
    } catch {
      // ignore logout error
    }
  };

  const stats = overview?.analytics;
  const guestTickets = overview?.guestUpdateQueue ?? [];
  const pendingUpdatesCount = updateRequests.filter((r) => r.status === 'pending').length;

  const mobileCount = stats?.deviceBreakdown.mobile ?? 0;
  const desktopCount = stats?.deviceBreakdown.desktop ?? 0;
  const totalDevViews = mobileCount + desktopCount;
  const mobilePct = totalDevViews > 0 ? Math.round((mobileCount / totalDevViews) * 100) : 0;

  const q = search.trim().toLowerCase();
  const filteredUsers = users.filter(
    (u) =>
      !q ||
      u.displayName.toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      u.uid.toLowerCase().includes(q),
  );
  const filteredKeys = keys.filter(
    (k) =>
      !q ||
      k.label.toLowerCase().includes(q) ||
      k.keyPrefix.toLowerCase().includes(q) ||
      (userEmailByUid[k.ownerUid] || '').toLowerCase().includes(q),
  );

  return (
    <section className="space-y-6 min-w-0">
      {/* Header + Executive KPI Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-emerald-800 dark:text-emerald-400 font-semibold">
              Super Administrator Console · {user?.email}
            </p>
            <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100 mt-1">
              Visitors, Searches, Embeds & API Control
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Real-time overview of visitor traffic, search trends, WordPress &amp; HTML embeds,
              pending school updates, developer accounts, and API keys.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fetchOverview}
              disabled={loadingOverview}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
              Refresh Stats
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/updates')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-emerald-900 text-white rounded-xl hover:bg-emerald-950 whitespace-nowrap"
            >
              Pending Updates ({pendingUpdatesCount + guestTickets.length})
            </button>

            <button
              type="button"
              onClick={handleAdminLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 rounded-xl hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </div>

        {/* 8 KPI Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="text-slate-500 dark:text-slate-400">Unique Visitors</div>
            <div className="text-xl font-bold font-display text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {(stats?.uniqueVisitors ?? 0).toLocaleString()}
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
              {stats?.visitorsLast24h ?? 0} active in 24h
            </div>
          </div>

          <div className="p-3.5 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="text-slate-500 dark:text-slate-400">Total Page Views</div>
            <div className="text-xl font-bold font-display text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {(stats?.totalPageViews ?? 0).toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {mobilePct}% mobile traffic
            </div>
          </div>

          <div className="p-3.5 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="text-slate-500 dark:text-slate-400">School Searches</div>
            <div className="text-xl font-bold font-display text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {(stats?.totalSearches ?? 0).toLocaleString()}
            </div>
            <div className="text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
              {stats?.zeroResultQueries.length ?? 0} zero-result terms
            </div>
          </div>

          <div className="p-3.5 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="text-slate-500 dark:text-slate-400">Registered Users</div>
            <div className="text-xl font-bold font-display text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {users.length}
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
              {users.filter((u) => u.apiAccess !== 'suspended').length} API enabled
            </div>
          </div>

          <div className="p-3.5 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="text-slate-500 dark:text-slate-400">Active API Keys</div>
            <div className="text-xl font-bold font-display text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {keys.filter((k) => k.status === 'active').length}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {(stats?.totalApiRequests ?? 0).toLocaleString()} API requests
            </div>
          </div>

          <div className="p-3.5 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="text-slate-500 dark:text-slate-400">Pending Reviews</div>
            <div className="text-xl font-bold font-display text-amber-700 dark:text-amber-400 tabular-nums mt-0.5">
              {pendingUpdatesCount + guestTickets.length}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {stats?.totalRateLimitBlocks ?? 0} rate-limit blocks
            </div>
          </div>

          <div className="p-3.5 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="text-slate-500 dark:text-slate-400">WP &amp; HTML Embeds</div>
            <div className="text-xl font-bold font-display text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {(stats?.totalEmbedLoads ?? 0).toLocaleString()}
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
              {stats?.totalEmbedSites ?? 0} external sites
            </div>
          </div>

          <div className="p-3.5 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="text-slate-500 dark:text-slate-400">Embed Engagement</div>
            <div className="text-xl font-bold font-display text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {((stats?.totalEmbedSearches ?? 0) + (stats?.totalEmbedClicks ?? 0)).toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {embedWidgets.length} registered widgets
            </div>
          </div>
        </div>

        {/* Navigation Tabs + Search Filter */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
          <div className="inline-flex flex-wrap p-1 bg-slate-100 dark:bg-slate-800 rounded-xl self-start gap-1 max-w-full">
            <button
              type="button"
              onClick={() => setTab('visitors')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'visitors'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Visitors & Pages
            </button>
            <button
              type="button"
              onClick={() => setTab('searches')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'searches'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Searches & Trends
            </button>
            <button
              type="button"
              onClick={() => setTab('embeds')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'embeds'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              WP & HTML Embeds ({stats?.totalEmbedSites ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'users'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Users ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('keys')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'keys'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Key className="w-3.5 h-3.5" />
              API Keys & Traffic ({keys.length})
            </button>
          </div>

          {(tab === 'users' || tab === 'keys') && (
            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  tab === 'users' ? 'Search user email or name...' : 'Search key label or owner...'
                }
                className="w-full pl-9 pr-3 py-2 min-h-[40px] text-xs bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          )}
        </div>

        {feedback && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-900 dark:text-emerald-200">
            {feedback}
          </div>
        )}
      </div>

      {/* TAB 1: Visitors & Most Viewed Schools */}
      {tab === 'visitors' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-6 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Most Viewed School Pages
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">Live hits</span>
            </div>

            {!stats || stats.topSchoolsViewed.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                No individual school views recorded yet. Views appear here as visitors open school
                pages.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {stats.topSchoolsViewed.map((s) => {
                  const href = getSchoolPath(s.knecCode, s.schoolName, s.county);
                  return (
                    <a
                      key={s.knecCode}
                      href={href}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(href);
                      }}
                      className="flex items-center justify-between gap-3 p-3.5 text-xs hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {toTitleCase(s.schoolName)}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 font-mono">
                          KNEC Code {s.knecCode} · {toTitleCase(s.county)}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-emerald-800 dark:text-emerald-400 tabular-nums shrink-0">
                        {s.views} views
                      </span>
                    </a>
                  );
                })}
              </div>
            )}

            <div className="pt-2 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Most Visited Routes
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {(stats?.topPages ?? []).length === 0 ? (
                  <p className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                    No page views recorded yet.
                  </p>
                ) : (
                  stats!.topPages.map((p) => (
                    <div
                      key={p.path}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                        {p.path}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                        {p.views}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Recent Visitor Activity
              </h2>
              <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                <Smartphone className="w-3.5 h-3.5" />
                {mobileCount} mobile / {desktopCount} desktop
              </span>
            </div>

            {!stats || stats.recentVisitors.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                Waiting for incoming visitor sessions...
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {stats.recentVisitors.map((v, idx) => (
                  <div
                    key={`${v.visitorId}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-slate-900 dark:text-slate-100 truncate">
                        {v.path}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        Visitor {v.visitorId} · {v.device}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                      <Clock className="w-3 h-3" />
                      {formatTimeAgo(v.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Searches, Zero-Result Gaps & Counties */}
      {tab === 'searches' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-6 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5">
            <div className="space-y-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Top Search Queries
              </h2>
              {!stats || stats.topQueries.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  No searches recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {stats.topQueries.map((item) => (
                    <div
                      key={item.query}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.query}
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        {item.count} searches · {item.lastResults} matches
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-bold text-amber-800 dark:text-amber-400">
                Zero-Result Searches (Missing Terms)
              </h3>
              {!stats || stats.zeroResultQueries.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  No unmatched search terms recorded.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-amber-200 dark:border-amber-900 rounded-xl overflow-hidden">
                  {stats.zeroResultQueries.map((item) => (
                    <div
                      key={item.query}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs bg-amber-50/40 dark:bg-amber-950/20"
                    >
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {item.query}
                      </span>
                      <span className="text-amber-800 dark:text-amber-300 font-mono tabular-nums">
                        {item.count}x · {formatTimeAgo(item.lastSeenAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5">
            <div className="space-y-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Most Searched Counties
              </h2>
              {!stats || stats.topCountiesSearched.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  No county filters recorded yet.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {stats.topCountiesSearched.map((c) => (
                    <div
                      key={c.county}
                      className="p-2.5 border border-slate-200 dark:border-slate-800 rounded-lg text-xs flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {toTitleCase(c.county)}
                      </span>
                      <span className="font-mono text-emerald-800 dark:text-emerald-400 font-semibold tabular-nums">
                        {c.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Recent Search Feed
              </h3>
              {!stats || stats.recentSearches.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  Search feed will populate as visitors query schools.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {stats.recentSearches.map((s, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {s.query ? `"${s.query}"` : 'County Filter Only'}
                          {s.county ? ` in ${toTitleCase(s.county)}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {s.resultsCount} matches · {s.source} · {formatTimeAgo(s.timestamp)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: WordPress & HTML Embeds Telemetry + Registered Sites */}
      {tab === 'embeds' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* External Sites Using Embed */}
            <div className="lg:col-span-6 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Connected WordPress &amp; HTML Sites
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('/embed-code')}
                  className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:underline"
                >
                  Open Embed Generator →
                </button>
              </div>

              {!stats || stats.embedSites.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  No external WordPress or HTML embed loads recorded yet. Embed activity logs here
                  automatically whenever an external page loads or searches the widget.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {stats.embedSites.map((site) => (
                    <div key={site.host} className="p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100 truncate">
                          {site.host}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatTimeAgo(site.lastSeenAt)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-3 font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                        <span>{site.loads} loads</span>
                        <span>{site.searches} searches</span>
                        <span>{site.clicks} school clicks</span>
                        {site.snippetCopies > 0 && <span>{site.snippetCopies} copies</span>}
                        {site.lastCounty && <span>{site.lastCounty}</span>}
                      </div>
                      {site.samplePageUrl && /^https?:\/\//i.test(site.samplePageUrl) && (
                        <a
                          href={site.samplePageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-emerald-800 dark:text-emerald-400 hover:underline truncate max-w-full"
                        >
                          <span className="truncate">{site.samplePageUrl}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Registered Embed Widgets from Firestore */}
              <div className="pt-2 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Registered Partner Embeds (Firestore)
                </h3>
                {embedWidgets.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                    No saved site registrations yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
                    {embedWidgets.map((w) => (
                      <div key={w.widgetId} className="p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {w.siteName}{' '}
                            <span className="font-mono text-[10px] uppercase text-emerald-800 dark:text-emerald-400">
                              ({w.platform})
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {w.siteDomain} · {w.county || 'ALL COUNTIES'} · {w.theme}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === w.widgetId}
                          onClick={() => toggleEmbedStatus(w)}
                          className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border shrink-0 ${
                            w.status === 'active'
                              ? 'border-emerald-700 text-emerald-800 dark:text-emerald-300'
                              : 'border-slate-300 dark:border-slate-700 text-slate-500'
                          }`}
                        >
                          {w.status === 'active' ? 'Active' : 'Paused'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Live Embed Event Log */}
            <div className="lg:col-span-6 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Live Embed Activity Log
                </h2>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  WP &amp; HTML telemetry
                </span>
              </div>

              {!stats || stats.recentEmbedEvents.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  Waiting for embed events...
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
                  {stats.recentEmbedEvents.map((ev, idx) => (
                    <div key={idx} className="p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            {ev.eventType}
                          </span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {ev.host}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                          {ev.query ? `q="${ev.query}" ` : ''}
                          {ev.county ? `county=${ev.county} ` : ''}
                          {ev.knecCode ? `school=${ev.knecCode} ` : ''}
                          · {ev.device} · {ev.theme}
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                        {formatTimeAgo(ev.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Users Management */}
      {tab === 'users' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {filteredUsers.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No registered developer users found.
            </div>
          ) : (
            filteredUsers.map((u) => {
              const counts = userKeyCounts[u.uid] || { active: 0, total: 0 };
              const suspended = u.apiAccess === 'suspended';
              return (
                <div
                  key={u.uid}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {u.displayName}
                      </span>
                      <span
                        className={`font-mono text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${
                          suspended
                            ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                            : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        }`}
                      >
                        {suspended ? 'API Suspended' : 'API Enabled'}
                      </span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-400 font-mono truncate">
                      {u.email || u.uid} · Provider: {u.providerId}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {counts.active} active keys ({counts.total} total)
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === u.uid}
                    onClick={() => toggleUserApiAccess(u)}
                    className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                      suspended
                        ? 'border-emerald-700 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        : 'border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40'
                    }`}
                  >
                    {suspended ? (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Restore API Access
                      </>
                    ) : (
                      <>
                        <ShieldOff className="w-3.5 h-3.5" />
                        Suspend API Access
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: API Keys, Live API Traffic & Guest Update Queue */}
      {tab === 'keys' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {filteredKeys.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No API keys match your filter.
              </div>
            ) : (
              filteredKeys.map((k) => (
                <div
                  key={k.keyId}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {k.label}
                      </span>
                      <span
                        className={`font-mono text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${
                          k.status === 'active'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {k.status}
                      </span>
                      <span className="font-mono text-[11px] text-amber-800 dark:text-amber-300 uppercase">
                        {k.tier} · {k.rateLimitPerMinute} req/min
                      </span>
                    </div>
                    <div className="font-mono text-slate-600 dark:text-slate-400 truncate">
                      {k.keyPrefix}•••••••• · Owner: {userEmailByUid[k.ownerUid] || k.ownerUid}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === k.keyId}
                      onClick={() =>
                        updateKeyState(k, {
                          tier: k.tier === 'partner' ? 'standard' : 'partner',
                          rateLimitPerMinute: k.tier === 'partner' ? 60 : 300,
                        })
                      }
                      className="px-3 py-2 min-h-[38px] text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      {k.tier === 'partner' ? 'Set Standard (60/m)' : 'Promote Partner (300/m)'}
                    </button>

                    <button
                      type="button"
                      disabled={busyId === k.keyId}
                      onClick={() =>
                        updateKeyState(k, {
                          status: k.status === 'active' ? 'revoked' : 'active',
                        })
                      }
                      className={`px-3 py-2 min-h-[38px] text-xs font-semibold border rounded-lg whitespace-nowrap ${
                        k.status === 'active'
                          ? 'border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40'
                          : 'border-emerald-700 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                      }`}
                    >
                      {k.status === 'active' ? 'Revoke Key' : 'Reactivate Key'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Recent API v1 Requests
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {stats?.totalAuthFailures ?? 0} auth 401 · {stats?.totalRateLimitBlocks ?? 0} rate 429
                </span>
              </div>

              {!stats || stats.recentApiEvents.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  No external API calls recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs font-mono">
                  {stats.recentApiEvents.map((ev, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="truncate text-slate-800 dark:text-slate-200">
                        {ev.endpoint}
                      </span>
                      <span
                        className={`shrink-0 font-semibold ${
                          ev.status < 300
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {ev.status} · {formatTimeAgo(ev.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Guest Update Submissions
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('/updates')}
                  className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:underline"
                >
                  Open Firestore Review Queue →
                </button>
              </div>

              {guestTickets.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  No anonymous guest submissions in the queue.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
                  {guestTickets.map((t) => {
                    const status = t.status || 'queued';
                    const resolveTicket = async (decision: 'approved' | 'rejected') => {
                      if (!user || !isSuperAdmin) return;
                      setBusyId(t.ticketId);
                      setFeedback('');
                      try {
                        const token = await user.getIdToken();
                        if (decision === 'approved') {
                          let base: SchoolRecord | null = null;
                          try {
                            const r = await fetch(`/api/schools/${encodeURIComponent(t.knecCode)}`);
                            if (r.ok) {
                              const j = (await r.json()) as { data: SchoolRecord };
                              base = j.data;
                            }
                          } catch {
                            // fallback below
                          }
                          const nextRevision = Math.max(1, (base?.revision ?? 0) + 1);
                          const persistFields: Record<string, unknown> = {
                            knecCode: base?.knecCode || t.knecCode,
                            uic: base?.uic || 'PENDING',
                            schoolName: base?.schoolName || t.schoolName,
                            region: base?.region || 'KENYA',
                            county: base?.county || t.county,
                            subCounty: base?.subCounty || t.county,
                            cluster:
                              base?.cluster && ['C1', 'C2', 'C3', 'C4'].includes(base.cluster)
                                ? base.cluster
                                : 'C4',
                            schoolCategory: base?.schoolCategory || 'PUBLIC',
                            schoolType:
                              base?.schoolType &&
                              ['REGULAR', 'SNE', 'INTEGRATED'].includes(base.schoolType)
                                ? base.schoolType
                                : 'REGULAR',
                            disabilityType: base?.disabilityType || 'NONE',
                            accommodationType:
                              base?.accommodationType &&
                              ['BOARDING', 'DAY', 'HYBRID'].includes(base.accommodationType)
                                ? base.accommodationType
                                : 'DAY',
                            gender:
                              base?.gender && ['BOYS', 'GIRLS', 'MIXED'].includes(base.gender)
                                ? base.gender
                                : 'MIXED',
                            revision: nextRevision,
                          };
                          if (t.fieldToUpdate !== 'other' && t.fieldToUpdate in persistFields) {
                            persistFields[t.fieldToUpdate] =
                              t.fieldToUpdate === 'schoolName'
                                ? t.proposedValue.trim().slice(0, 200)
                                : t.proposedValue.trim().toUpperCase().slice(0, 80);
                          }
                          await setDoc(doc(db, 'schoolOverrides', String(persistFields.knecCode)), {
                            ...persistFields,
                            updatedByUid: user.uid,
                            updatedAt: serverTimestamp(),
                          });
                          await fetch('/api/admin/persist-school', {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${token}`,
                            },
                            body: JSON.stringify(persistFields),
                          });
                        }

                        await fetch(`/api/admin/guest-updates/${encodeURIComponent(t.ticketId)}/resolve`, {
                          method: 'POST',
                          headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${token}`,
                          },
                          body: JSON.stringify({
                            status: decision,
                            reviewerNote:
                              decision === 'approved'
                                ? 'Approved and permanently published.'
                                : 'Rejected by administrator.',
                          }),
                        });
                        await fetch('/api/sync/refresh', { method: 'POST' }).catch(() => {});
                        await fetchOverview();
                        setFeedback(
                          decision === 'approved'
                            ? `Approved ticket ${t.ticketId} and permanently saved KNEC Code ${t.knecCode}.`
                            : `Marked ticket ${t.ticketId} as rejected.`,
                        );
                      } catch (err) {
                        setFeedback(
                          err instanceof Error ? err.message : 'Unable to resolve update ticket.',
                        );
                      } finally {
                        setBusyId(null);
                      }
                    };

                    return (
                      <div key={t.ticketId} className="p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 font-mono text-emerald-800 dark:text-emerald-400">
                          <span>
                            {t.ticketId} · KNEC Code {t.knecCode}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                                status === 'approved'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : status === 'rejected'
                                    ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                                    : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                              }`}
                            >
                              {status}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {formatTimeAgo(t.submittedAt)}
                            </span>
                          </div>
                        </div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {toTitleCase(t.schoolName)} — {t.fieldToUpdate}: {t.proposedValue}
                        </div>
                        {t.reason && (
                          <div className="text-slate-600 dark:text-slate-300">{t.reason}</div>
                        )}
                        <div className="text-slate-500 dark:text-slate-400">
                          {t.contactName} ({t.contactEmail})
                        </div>
                        {status === 'queued' && (
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              disabled={busyId === t.ticketId}
                              onClick={() => resolveTicket('approved')}
                              className="px-3 py-1.5 text-[11px] font-semibold bg-emerald-800 text-white rounded-md hover:bg-emerald-900 disabled:opacity-50"
                            >
                              Approve &amp; Save Permanently
                            </button>
                            <button
                              type="button"
                              disabled={busyId === t.ticketId}
                              onClick={() => resolveTicket('rejected')}
                              className="px-3 py-1.5 text-[11px] font-semibold border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 rounded-md hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
