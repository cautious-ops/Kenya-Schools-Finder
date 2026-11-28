import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { DirectoryMeta, PaginatedSchoolsResponse, SchoolRecord } from '../types';
import { trackEmbedEvent } from '../utils/analyticsClient';
import { describeAccommodation, describeGender, toTitleCase } from '../utils/schoolLanguage';
import { getSchoolPath } from '../utils/slugs';

interface EmbedWidgetProps {
  meta: DirectoryMeta | null;
  overridesMap: Record<string, SchoolRecord>;
  searchQueryString: string;
}

export const EmbedWidget: React.FC<EmbedWidgetProps> = ({
  meta,
  overridesMap,
  searchQueryString,
}) => {
  const params = useMemo(() => new URLSearchParams(searchQueryString), [searchQueryString]);

  const themeParam = (params.get('theme') || 'light').toLowerCase();
  const resolvedDark = useMemo(() => {
    if (themeParam === 'dark') return true;
    if (themeParam === 'auto' && typeof window !== 'undefined') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  }, [themeParam]);

  const initialCounty = (params.get('county') || '').trim().toUpperCase();
  const initialQuery = (params.get('q') || '').trim();
  const limitRaw = Number.parseInt(params.get('limit') || '8', 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(20, Math.max(4, limitRaw)) : 8;
  const siteTag = (params.get('site') || '').trim().slice(0, 100);

  const hostContext = useMemo(() => {
    if (typeof window === 'undefined') {
      return { host: siteTag || 'external-site', pageUrl: '' };
    }
    const embedHostParam = (params.get('embedHost') || '').trim();
    const embedUrlParam = (params.get('embedUrl') || '').trim();
    const ref = document.referrer || '';
    let detectedHost = embedHostParam || siteTag;
    if (!detectedHost && ref) {
      try {
        detectedHost = new URL(ref).host;
      } catch {
        // ignore invalid referrer
      }
    }
    if (!detectedHost) {
      detectedHost = window.location.host || 'direct-embed';
    }
    return {
      host: detectedHost,
      pageUrl: embedUrlParam || ref || '',
    };
  }, [params, siteTag]);

  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [county, setCounty] = useState(initialCounty);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const loadTrackedRef = useRef(false);
  const lastSearchTrackedRef = useRef('');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedDark);
  }, [resolvedDark]);

  useEffect(() => {
    if (loadTrackedRef.current) return;
    loadTrackedRef.current = true;
    trackEmbedEvent({
      eventType: 'embed_load',
      host: hostContext.host,
      pageUrl: hostContext.pageUrl,
      platform: 'embed',
      county: initialCounty,
      theme: themeParam,
      siteTag,
    });
  }, [hostContext, initialCounty, siteTag, themeParam]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, 220);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const qs = new URLSearchParams();
    qs.set('compact', '1');
    qs.set('limit', String(limit));
    qs.set('page', String(page));
    if (debouncedQuery.trim()) qs.set('q', debouncedQuery.trim());
    if (county) qs.set('county', county);

    fetch(`/api/schools?${qs.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json: PaginatedSchoolsResponse | null) => {
        if (!active || !json) return;
        const merged = json.data.map((s) =>
          overridesMap[s.knecCode] ? { ...s, ...overridesMap[s.knecCode] } : s,
        );
        setSchools(merged);
        setTotal(json.pagination.total);
        setTotalPages(json.pagination.totalPages);

        if (debouncedQuery.trim() || (county && county !== initialCounty)) {
          const sig = `${debouncedQuery.trim()}|${county}`;
          if (lastSearchTrackedRef.current !== sig) {
            lastSearchTrackedRef.current = sig;
            trackEmbedEvent({
              eventType: 'embed_search',
              host: hostContext.host,
              pageUrl: hostContext.pageUrl,
              platform: 'embed',
              county,
              query: debouncedQuery.trim(),
              resultsCount: json.pagination.total,
              theme: themeParam,
              siteTag,
            });
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [debouncedQuery, county, page, limit, overridesMap, hostContext, initialCounty, siteTag, themeParam]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div
      className={`min-h-screen w-full flex flex-col justify-between p-3 sm:p-4 ${
        resolvedDark ? 'bg-[#090D16] text-slate-100' : 'bg-[#F8F7F4] text-slate-900'
      }`}
    >
      <div className="space-y-3 min-w-0">
        {/* Compact Widget Header */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/assets/aistudio/Kenya_Schools_Finder_Promotional_Ad_f850153a.png"
              alt="Kenya Schools Finder"
              className="w-7 h-7 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-display text-xs sm:text-sm font-bold truncate">
                Kenya Senior Schools Finder
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {meta ? `${meta.totalSchools.toLocaleString()} schools · ${meta.totalCounties} counties` : '9,569 schools · 47 counties'}
              </div>
            </div>
          </div>
          <a
            href={`${origin}/directory`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
          >
            Full Directory
            <ArrowUpRight className="w-3 h-3" />
          </a>
        </div>

        {/* Search & County Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="sm:col-span-7 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search school name or KNEC code..."
              aria-label="Search Kenyan senior schools"
              className="w-full pl-9 pr-3 py-2 min-h-[40px] text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-800"
            />
          </div>
          <div className="sm:col-span-5">
            <select
              value={county}
              onChange={(e) => {
                setCounty(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by County"
              className="w-full px-3 py-2 min-h-[40px] text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-800"
            >
              <option value="">All 47 Counties</option>
              {(meta?.counties ?? []).map((c) => (
                <option key={c.county} value={c.county}>
                  {toTitleCase(c.county)} ({c.count})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Results Count */}
        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-0.5 tabular-nums">
          <span>{loading ? 'Loading schools...' : `${total.toLocaleString()} matching schools`}</span>
          <span>Page {page} of {totalPages}</span>
        </div>

        {/* School List */}
        <div className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="p-3 animate-pulse space-y-1.5">
                <div className="h-3 w-24 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
              </div>
            ))
          ) : schools.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No Senior Schools matched your search. Try another name, KNEC code, or county.
            </div>
          ) : (
            schools.map((school) => {
              const href = `${origin}${getSchoolPath(school.knecCode, school.schoolName, school.county)}`;
              return (
                <a
                  key={school.knecCode}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackEmbedEvent({
                      eventType: 'embed_click',
                      host: hostContext.host,
                      pageUrl: hostContext.pageUrl,
                      platform: 'embed',
                      county: school.county,
                      knecCode: school.knecCode,
                      theme: themeParam,
                      siteTag,
                    })
                  }
                  className="flex items-center justify-between gap-2.5 p-3 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[11px] font-mono text-emerald-800 dark:text-emerald-400 font-semibold tabular-nums">
                      KNEC {school.knecCode} · {school.cluster} · {describeAccommodation(school.accommodationType).label}
                    </div>
                    <div className="text-xs sm:text-sm font-semibold truncate">
                      {toTitleCase(school.schoolName)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {toTitleCase(school.county)} County · {toTitleCase(school.subCounty)} · {describeGender(school.gender)}
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
                </a>
              );
            })
          )}
        </div>
      </div>

      {/* Pagination & Attribution */}
      <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Prev
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 disabled:opacity-40"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <a
          href={origin || '/'}
          target="_blank"
          rel="noopener noreferrer"
          className="hover:underline truncate"
        >
          Powered by Kenya Schools Finder
        </a>
      </div>
    </div>
  );
};
