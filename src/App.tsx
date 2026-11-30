/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, onSnapshot } from 'firebase/firestore';
import { BookOpen, Code2, Edit3, Home, LogOut, Moon, ShieldCheck, Sun } from 'lucide-react';
import {
  ADMIN_EMAIL,
  auth,
  db,
  ensureUserProfileDocs,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { CountyPage } from './components/CountyPage';
import { DeveloperPortal } from './components/DeveloperPortal';
import { DirectoryView } from './components/DirectoryView';
import { EmbedCodePage } from './components/EmbedCodePage';
import { EmbedWidget } from './components/EmbedWidget';
import { HomePage } from './components/HomePage';
import { LegalPage } from './components/LegalPages';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SchoolDetailDrawer } from './components/SchoolDetailDrawer';
import { SchoolDetailPage } from './components/SchoolDetailPage';
import { SitemapPage } from './components/SitemapPage';
import { SuperAdminPanel } from './components/SuperAdminPanel';
import { UpdateContactForm } from './components/UpdateContactForm';
import type { DirectoryMeta, SchoolRecord } from './types';
import { trackPageView } from './utils/analyticsClient';
import { toTitleCase } from './utils/schoolLanguage';

function normalizeOverrideKnec(code: string): string {
  const clean = code.trim().toUpperCase();
  return /^\d{4,7}$/.test(clean) ? clean.padStart(8, '0') : clean;
}

function parseLocation() {
  if (typeof window === 'undefined') return { pathname: '/', search: '' };
  return {
    pathname: window.location.pathname.replace(/\/+$/, '') || '/',
    search: window.location.search,
  };
}

function getInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = localStorage.getItem('kss_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    // ignore
  }
  return 'light';
}

export default function App() {
  const [route, setRoute] = useState(parseLocation);
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [meta, setMeta] = useState<DirectoryMeta | null>(null);
  const [overridesMap, setOverridesMap] = useState<Record<string, SchoolRecord>>({});

  const [selectedSchool, setSelectedSchool] = useState<SchoolRecord | null>(null);
  const [updatePrefillSchool, setUpdatePrefillSchool] = useState<SchoolRecord | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('kss_theme', theme);
    } catch {
      // ignore storage error
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const navigate = useCallback((to: string) => {
    const url = new URL(to, window.location.origin);
    if (url.pathname + url.search !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', url.pathname + url.search);
    }
    setRoute({
      pathname: url.pathname.replace(/\/+$/, '') || '/',
      search: url.search,
    });
    setSelectedSchool(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(parseLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u && u.emailVerified) {
        try {
          await ensureUserProfileDocs(u);
        } catch {
          // handled inside ensureUserProfileDocs
        }
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    fetch('/api/meta')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: DirectoryMeta | null) => {
        if (data) setMeta(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!authReady) return;
    const unsub = onSnapshot(
      collection(db, 'schoolOverrides'),
      (snap) => {
        const next: Record<string, SchoolRecord> = {};
        snap.forEach((docSnap) => {
          const d = docSnap.data() as SchoolRecord;
          if (d.knecCode) {
            const norm = normalizeOverrideKnec(d.knecCode);
            next[norm] = { ...d, knecCode: norm, isOverride: true };
            next[d.knecCode] = next[norm];
          }
        });
        setOverridesMap(next);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'schoolOverrides');
      },
    );
    return () => unsub();
  }, [authReady]);

  // Client-side <title> & canonical synchronization on route navigation
  useEffect(() => {
    const path = route.pathname;
    if (path === '/embed') return;
    let nextTitle = 'Kenya Schools Finder – Senior Schools & KNEC Codes Directory';
    if (path === '/directory') {
      nextTitle = 'Find Senior Schools in Kenya by Name, KNEC Code & County';
    } else if (path === '/updates') {
      nextTitle = 'Suggest a School Update – Kenya Senior Schools Directory';
    } else if (path === '/developer') {
      nextTitle = 'Developer API & Keys – Kenya Senior Schools Directory';
    } else if (path === '/embed-code') {
      nextTitle = 'Embed School Widget on WordPress & HTML Sites – Kenya Schools Finder';
    } else if (path === '/admin') {
      nextTitle = 'Super Admin Console – Kenya Senior Schools Directory';
    } else if (path === '/sitemap') {
      nextTitle = 'Site Index & County Directory – Kenya Senior Schools';
    } else if (path === '/terms') {
      nextTitle = 'Usage Terms – Kenya Senior Schools Directory';
    } else if (path === '/privacy') {
      nextTitle = 'Privacy Policy – Kenya Senior Schools Directory';
    } else if (path.startsWith('/county/')) {
      const cSlug = toTitleCase(path.slice('/county/'.length).replace(/-/g, ' '));
      nextTitle = `${cSlug} County Senior Schools – KNEC Codes & Guide`;
    } else if (path.startsWith('/school/')) {
      const knec = decodeURIComponent(path.split('/')[2] || '');
      const slugTitle = path.split('/')[3]
        ? toTitleCase(decodeURIComponent(path.split('/')[3]).replace(/-/g, ' '))
        : `School ${knec}`;
      nextTitle = `${slugTitle} – KNEC Code ${knec} | Kenya Schools Finder`;
    }
    document.title = nextTitle;

    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) {
      canonical.setAttribute('href', window.location.origin + path);
    }

    trackPageView(path);
  }, [route.pathname]);

  const isAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase(),
  );

  const handleLogout = async () => {
    try {
      await signOut(auth);
      if (route.pathname === '/admin') {
        navigate('/');
      }
    } catch {
      // ignore signOut failure
    }
  };

  const handleOpenUpdateForSchool = (school: SchoolRecord) => {
    setSelectedSchool(null);
    setUpdatePrefillSchool(school);
    navigate('/updates');
  };

  const pathname = route.pathname;

  if (pathname === '/embed') {
    return (
      <EmbedWidget
        meta={meta}
        overridesMap={overridesMap}
        searchQueryString={route.search}
      />
    );
  }

  const searchParams = new URLSearchParams(route.search);
  const schoolMatch = pathname.match(/^\/school\/([^/]+)(?:\/([^/]+))?$/i);
  const countyMatch = pathname.match(/^\/county\/([^/]+)$/i);

  const renderMainContent = () => {
    if (schoolMatch) {
      return (
        <SchoolDetailPage
          knecCode={decodeURIComponent(schoolMatch[1])}
          overridesMap={overridesMap}
          isAdmin={isAdmin}
          adminUid={user?.uid}
          onNavigate={navigate}
          onRequestUpdate={handleOpenUpdateForSchool}
        />
      );
    }
    if (countyMatch) {
      return (
        <CountyPage
          countySlug={decodeURIComponent(countyMatch[1])}
          overridesMap={overridesMap}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/directory') {
      return (
        <DirectoryView
          key={route.search}
          meta={meta}
          overridesMap={overridesMap}
          initialQuery={searchParams.get('q') || ''}
          initialCounty={(searchParams.get('county') || '').toUpperCase()}
          onNavigate={navigate}
          onSelectSchool={(s) => setSelectedSchool(s)}
          onQuickUpdate={handleOpenUpdateForSchool}
        />
      );
    }
    if (pathname === '/updates') {
      return (
        <UpdateContactForm
          prefillSchool={updatePrefillSchool}
          counties={meta?.counties ?? []}
          user={user}
          isAdmin={isAdmin}
          onGoToLogin={() => navigate('/developer')}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/developer') {
      return <DeveloperPortal user={user} onNavigate={navigate} />;
    }
    if (pathname === '/embed-code') {
      return <EmbedCodePage meta={meta} user={user} onNavigate={navigate} />;
    }
    if (pathname === '/admin') {
      return <SuperAdminPanel user={user} onNavigate={navigate} />;
    }
    if (pathname === '/sitemap') {
      return <SitemapPage meta={meta} onNavigate={navigate} />;
    }
    if (pathname === '/terms') {
      return <LegalPage type="terms" onNavigate={navigate} />;
    }
    if (pathname === '/privacy') {
      return <LegalPage type="privacy" onNavigate={navigate} />;
    }
    return <HomePage meta={meta} overridesMap={overridesMap} onNavigate={navigate} />;
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0 overflow-x-clip transition-colors">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#F8F7F4]/95 dark:bg-[#090D16]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-6">
          {/* Zone 1: Clean single-element logo mark + wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="inline-flex items-center gap-2 sm:gap-2.5 font-display text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 min-w-0"
          >
            <img
              src="/assets/aistudio/Kenya_Schools_Finder_Promotional_Ad_f850153a.png"
              alt="Kenya Schools Finder logo"
              className="h-8 w-8 rounded-lg object-cover bg-white border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <span className="truncate">Kenya Schools Finder</span>
          </a>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400"
            aria-label="Main navigation"
          >
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('/');
              }}
              className={`hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors ${
                pathname === '/' ? 'text-emerald-900 dark:text-emerald-400 font-semibold underline' : ''
              }`}
            >
              Home
            </a>
            <a
              href="/directory"
              onClick={(e) => {
                e.preventDefault();
                navigate('/directory');
              }}
              className={`hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors ${
                pathname === '/directory' || schoolMatch || countyMatch
                  ? 'text-emerald-900 dark:text-emerald-400 font-semibold underline'
                  : ''
              }`}
            >
              Directory
            </a>
            <a
              href="/updates"
              onClick={(e) => {
                e.preventDefault();
                navigate('/updates');
              }}
              className={`hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors ${
                pathname === '/updates'
                  ? 'text-emerald-900 dark:text-emerald-400 font-semibold underline'
                  : ''
              }`}
            >
              Report Update
            </a>
            <a
              href="/developer"
              onClick={(e) => {
                e.preventDefault();
                navigate('/developer');
              }}
              className={`hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors ${
                pathname === '/developer'
                  ? 'text-emerald-900 dark:text-emerald-400 font-semibold underline'
                  : ''
              }`}
            >
              Developer API
            </a>
            <a
              href="/sitemap"
              onClick={(e) => {
                e.preventDefault();
                navigate('/sitemap');
              }}
              className={`hover:text-slate-900 dark:hover:text-slate-100 hover:underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors ${
                pathname === '/sitemap'
                  ? 'text-emerald-900 dark:text-emerald-400 font-semibold underline'
                  : ''
              }`}
            >
              Sitemap
            </a>
            {isAdmin && (
              <a
                href="/admin"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/admin');
                }}
                className={`inline-flex items-center gap-1 hover:text-amber-700 dark:hover:text-amber-300 hover:underline underline-offset-4 whitespace-nowrap shrink-0 transition-colors ${
                  pathname === '/admin'
                    ? 'text-amber-700 dark:text-amber-400 font-semibold underline'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Super Admin
              </a>
            )}
          </nav>

          {/* Zone 3: Install App + Theme Toggle + Primary Account Action + Logout */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigate(isAdmin ? '/admin' : '/developer')}
              className="px-2.5 sm:px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-emerald-900 text-white rounded-lg hover:bg-emerald-950 transition-colors whitespace-nowrap shrink-0"
            >
              {isAdmin ? 'Super Admin' : user ? user.displayName?.split(' ')[0] || 'Account' : 'Sign In'}
            </button>

            {user && (
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Log out"
                title="Logout"
                className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[38px] text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-red-50 hover:text-red-700 hover:border-red-300 dark:hover:bg-red-950/50 dark:hover:text-red-300 dark:hover:border-red-800 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full min-w-0 max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-8">
        {renderMainContent()}
      </main>

      {/* Quiet Civic Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/Kenya_Schools_Finder_Promotional_Ad_f850153a.png"
              alt="Kenya Schools Finder"
              className="h-9 w-9 rounded-lg object-cover bg-white border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="space-y-0.5">
              <div className="font-display font-bold text-slate-900 dark:text-slate-100">
                Kenya Schools Finder
              </div>
              <p className="text-slate-500 dark:text-slate-400">
                Verified KNEC Codes & 47-County School Guides · Permanent Records & Fast Mobile Access
              </p>
            </div>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a
              href="/directory"
              onClick={(e) => {
                e.preventDefault();
                navigate('/directory');
              }}
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline whitespace-nowrap"
            >
              Directory
            </a>
            <a
              href="/embed-code"
              onClick={(e) => {
                e.preventDefault();
                navigate('/embed-code');
              }}
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline whitespace-nowrap"
            >
              Embed Widget
            </a>
            <a
              href="/sitemap"
              onClick={(e) => {
                e.preventDefault();
                navigate('/sitemap');
              }}
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline whitespace-nowrap"
            >
              HTML Sitemap
            </a>
            <a
              href="/sitemap.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline whitespace-nowrap"
            >
              XML Sitemap
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                navigate('/terms');
              }}
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline whitespace-nowrap"
            >
              Usage Terms
            </a>
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                navigate('/privacy');
              }}
              className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline whitespace-nowrap"
            >
              Privacy Policy
            </a>
            {isAdmin && (
              <a
                href="/admin"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/admin');
                }}
                className="text-amber-700 dark:text-amber-400 font-semibold hover:underline whitespace-nowrap"
              >
                Super Admin
              </a>
            )}
          </nav>
        </div>
      </footer>

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Mobile bottom navigation"
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid h-[calc(4rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] ${
          isAdmin ? 'grid-cols-5' : 'grid-cols-4'
        }`}
      >
        <button
          type="button"
          onClick={() => navigate('/')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
            pathname === '/'
              ? 'text-emerald-900 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Home className="w-5 h-5" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={() => navigate('/directory')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
            pathname === '/directory' || schoolMatch || countyMatch
              ? 'text-emerald-900 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <BookOpen className="w-5 h-5" />
          <span>Directory</span>
        </button>

        <button
          type="button"
          onClick={() => navigate('/updates')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
            pathname === '/updates'
              ? 'text-emerald-900 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Edit3 className="w-5 h-5" />
          <span>Updates</span>
        </button>

        <button
          type="button"
          onClick={() => navigate('/developer')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
            pathname === '/developer'
              ? 'text-emerald-900 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Code2 className="w-5 h-5" />
          <span>API</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
              pathname === '/admin'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
            <span>Admin</span>
          </button>
        )}
      </nav>

      {/* Slide-Over School Detail Drawer */}
      <SchoolDetailDrawer
        school={selectedSchool}
        onClose={() => setSelectedSchool(null)}
        onNavigate={navigate}
        onRequestUpdate={handleOpenUpdateForSchool}
        isAdmin={isAdmin}
        adminUid={user?.uid}
      />

      <OfflineIndicator />
    </div>
  );
}
