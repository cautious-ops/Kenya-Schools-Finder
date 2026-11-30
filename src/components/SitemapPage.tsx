import React, { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, ExternalLink, Search } from 'lucide-react';
import type { DirectoryMeta, SchoolRecord } from '../types';
import { toTitleCase } from '../utils/schoolLanguage';
import { getCountyPath, getSchoolPath, slugify } from '../utils/slugs';
import { AdUnit } from './AdUnit';

interface SitemapPageProps {
  meta: DirectoryMeta | null;
  onNavigate: (path: string) => void;
}

export const SitemapPage: React.FC<SitemapPageProps> = ({ meta, onNavigate }) => {
  const [knecLookup, setKnecLookup] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [finding, setFinding] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Browsable Complete School Index state
  const [selectedCounty, setSelectedCounty] = useState<string>('');
  const [schoolPage, setSchoolPage] = useState(1);
  const [indexSchools, setIndexSchools] = useState<SchoolRecord[]>([]);
  const [indexTotal, setIndexTotal] = useState(0);
  const [indexTotalPages, setIndexTotalPages] = useState(1);
  const [indexLoading, setIndexLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setIndexLoading(true);

    if (selectedCounty) {
      fetch(`/api/county/${encodeURIComponent(slugify(selectedCounty))}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((res: { schools?: SchoolRecord[]; total?: number } | null) => {
          if (!active || !res?.schools) return;
          setIndexSchools(res.schools);
          setIndexTotal(res.total ?? res.schools.length);
          setIndexTotalPages(1);
          setIndexLoading(false);
        })
        .catch(() => {
          if (active) setIndexLoading(false);
        });
    } else {
      fetch(`/api/schools?limit=100&page=${schoolPage}&compact=1`)
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (
            res: {
              data?: SchoolRecord[];
              pagination?: { total: number; totalPages: number };
            } | null,
          ) => {
            if (!active || !res?.data) return;
            setIndexSchools(res.data);
            setIndexTotal(res.pagination?.total ?? 0);
            setIndexTotalPages(res.pagination?.totalPages ?? 1);
            setIndexLoading(false);
          },
        )
        .catch(() => {
          if (active) setIndexLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [selectedCounty, schoolPage]);

  const handleJumpToSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = knecLookup.trim();
    if (!q) return;
    setFinding(true);
    setLookupError('');
    try {
      const res = await fetch(`/api/schools/${encodeURIComponent(q)}`);
      if (res.ok) {
        const json = (await res.json()) as { data: SchoolRecord };
        onNavigate(getSchoolPath(json.data.knecCode, json.data.schoolName, json.data.county));
        return;
      }
      onNavigate(`/directory?q=${encodeURIComponent(q)}`);
    } catch {
      setLookupError('Unable to open school page right now.');
    } finally {
      setFinding(false);
    }
  };

  const handleCopySitemapUrl = async () => {
    try {
      const url = `${window.location.origin}/sitemap.xml`;
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const totalSchools = meta?.totalSchools ?? 9569;
  const shardCount = Math.max(1, Math.ceil(totalSchools / 2000));

  return (
    <section className="space-y-8">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-50">
            Site Map & Complete School Index
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Every section, all 47 Kenyan counties, and every single one of the{' '}
            {totalSchools.toLocaleString()} Senior School pages is submitted in our XML sitemaps and
            browseable directly below.
          </p>
        </div>

        <form onSubmit={handleJumpToSchool} className="flex flex-col sm:flex-row gap-2.5 max-w-xl">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={knecLookup}
              onChange={(e) => setKnecLookup(e.target.value)}
              placeholder="Jump to a school page by KNEC code (e.g. 01100004) or school name"
              className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={finding}
            className="px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-emerald-900 text-white rounded-lg hover:bg-emerald-950 whitespace-nowrap"
          >
            {finding ? 'Finding...' : 'Open School Page'}
          </button>
        </form>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Search any Senior School by name or enter its unique KNEC code (with or without leading zeros)
          used for placement, assessment registration, and results checking.
        </p>
        {lookupError && <p className="text-xs text-red-700 dark:text-red-400">{lookupError}</p>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
        <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Main Site Pages</h2>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {[
              { path: '/', label: 'Homepage — Overview & Featured Schools' },
              { path: '/directory', label: 'Searchable Senior Schools Directory' },
              { path: '/updates', label: 'Report a School Record Correction' },
              { path: '/developer', label: 'Developer Portal & API Keys' },
              { path: '/terms', label: 'Usage Terms' },
              { path: '/privacy', label: 'Privacy Policy' },
            ].map((item) => (
              <li key={item.path} className="py-2.5">
                <a
                  href={item.path}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(item.path);
                  }}
                  className="text-emerald-800 dark:text-emerald-400 font-medium hover:underline"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Search Engine XML Sitemaps
            </h2>
            <button
              type="button"
              onClick={handleCopySitemapUrl}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {copiedUrl ? (
                <>
                  <Check className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                  Copied /sitemap.xml
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy /sitemap.xml
                </>
              )}
            </button>
          </div>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs font-mono">
            <li className="py-2.5 flex items-center justify-between gap-2">
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-800 dark:text-emerald-400 font-semibold hover:underline"
              >
                /sitemap.xml (Complete: All {totalSchools.toLocaleString()} Schools + Counties)
              </a>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </li>
            <li className="py-2.5 flex items-center justify-between gap-2">
              <a
                href="/sitemap-schools.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-800 dark:text-emerald-400 font-semibold hover:underline"
              >
                /sitemap-schools.xml (All {totalSchools.toLocaleString()} Schools)
              </a>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </li>
            <li className="py-2.5 flex items-center justify-between gap-2">
              <a
                href="/sitemaps/index.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-800 dark:text-emerald-400 hover:underline"
              >
                /sitemaps/index.xml (Sharded Index)
              </a>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </li>
            <li className="py-2.5 flex items-center justify-between gap-2">
              <a
                href="/sitemaps/core.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-800 dark:text-emerald-400 hover:underline"
              >
                /sitemaps/core.xml
              </a>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </li>
            <li className="py-2.5 flex items-center justify-between gap-2">
              <a
                href="/sitemaps/counties.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-800 dark:text-emerald-400 hover:underline"
              >
                /sitemaps/counties.xml (47 Counties)
              </a>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </li>
            {Array.from({ length: shardCount }).map((_, idx) => {
              const shard = idx + 1;
              return (
                <li key={shard} className="py-2.5 flex items-center justify-between gap-2">
                  <a
                    href={`/sitemaps/schools-${shard}.xml`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-800 dark:text-emerald-400 hover:underline"
                  >
                    /sitemaps/schools-{shard}.xml
                  </a>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </li>
              );
            })}
            <li className="py-2.5 flex items-center justify-between gap-2">
              <a
                href="/robots.txt"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-800 dark:text-emerald-400 hover:underline"
              >
                /robots.txt
              </a>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </li>
          </ul>
        </div>
      </div>

      <AdUnit slotKey="sitemap-mid" />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
          All 47 County Directories ({totalSchools.toLocaleString()} Schools)
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 text-xs">
          {(meta?.counties ?? []).map((c) => {
            const href = getCountyPath(c.county);
            return (
              <a
                key={c.county}
                href={href}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(href);
                }}
                className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg hover:border-emerald-700 dark:hover:border-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 flex items-center justify-between gap-2"
              >
                <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {toTitleCase(c.county)}
                </span>
                <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  {c.count}
                </span>
              </a>
            );
          })}
        </div>
      </div>

      {/* Complete Individual School URL Index */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Complete School Index ({indexTotal ? indexTotal.toLocaleString() : totalSchools.toLocaleString()} Schools)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Direct index links to every individual school page. Filter by county or browse page by page.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter school index by county"
              value={selectedCounty}
              onChange={(e) => {
                setSelectedCounty(e.target.value);
                setSchoolPage(1);
              }}
              className="px-3 py-2 min-h-[40px] text-xs bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            >
              <option value="">All 47 Counties (Paginated)</option>
              {(meta?.counties ?? []).map((c) => (
                <option key={c.county} value={c.county}>
                  {toTitleCase(c.county)} ({c.count})
                </option>
              ))}
            </select>
          </div>
        </div>

        {indexLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {indexSchools.map((s) => {
              const href = getSchoolPath(s.knecCode, s.schoolName, s.county);
              return (
                <a
                  key={s.knecCode}
                  href={href}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(href);
                  }}
                  className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg hover:border-emerald-700 dark:hover:border-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors flex flex-col gap-0.5 min-w-0"
                >
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {toTitleCase(s.schoolName)}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    KNEC Code {s.knecCode} · {toTitleCase(s.county)}
                  </span>
                </a>
              );
            })}
          </div>
        )}

        {!selectedCounty && indexTotalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <span className="text-slate-600 dark:text-slate-400 tabular-nums">
              Page {schoolPage} of {indexTotalPages} · Showing {(schoolPage - 1) * 100 + 1}–
              {Math.min(schoolPage * 100, indexTotal)} of {indexTotal.toLocaleString()} schools
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={schoolPage <= 1 || indexLoading}
                onClick={() => setSchoolPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] font-semibold border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <button
                type="button"
                disabled={schoolPage >= indexTotalPages || indexLoading}
                onClick={() => setSchoolPage((p) => Math.min(indexTotalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] font-semibold border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
