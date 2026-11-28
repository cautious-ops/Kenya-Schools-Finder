import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import type { SchoolRecord } from '../types';
import { describeAccommodation, describeGender, toTitleCase } from '../utils/schoolLanguage';
import { getSchoolPath } from '../utils/slugs';
import { AdUnit } from './AdUnit';

interface CountyPageProps {
  countySlug: string;
  overridesMap: Record<string, SchoolRecord>;
  onNavigate: (path: string) => void;
}

interface CountyPayload {
  county: string;
  region: string;
  total: number;
  subCounties: string[];
  schools: SchoolRecord[];
}

export const CountyPage: React.FC<CountyPageProps> = ({
  countySlug,
  overridesMap,
  onNavigate,
}) => {
  const [data, setData] = useState<CountyPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedSub, setSelectedSub] = useState('');
  const [filterText, setFilterText] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setSelectedSub('');
    setFilterText('');

    fetch(`/api/county/${encodeURIComponent(countySlug)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('County directory not found.');
        return res.json() as Promise<CountyPayload>;
      })
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load county.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [countySlug]);

  const filteredSchools = useMemo(() => {
    if (!data) return [];
    const q = filterText.trim().toUpperCase();
    return data.schools
      .map((s) => (overridesMap[s.knecCode] ? { ...s, ...overridesMap[s.knecCode] } : s))
      .filter((s) => {
        if (selectedSub && s.subCounty !== selectedSub) return false;
        if (q) {
          return (
            s.schoolName.toUpperCase().includes(q) ||
            s.knecCode.toUpperCase().includes(q) ||
            s.subCounty.toUpperCase().includes(q)
          );
        }
        return true;
      });
  }, [data, overridesMap, selectedSub, filterText]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 animate-pulse space-y-4">
        <div className="h-6 w-56 bg-slate-200 dark:bg-slate-800 rounded" />
        <div className="h-40 w-full bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">County Not Found</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">{error}</p>
        <button
          type="button"
          onClick={() => onNavigate('/sitemap')}
          className="px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-emerald-900 text-white rounded-lg"
        >
          View All 47 Counties
        </button>
      </div>
    );
  }

  const prettyCounty = toTitleCase(data.county);
  const prettyRegion = toTitleCase(data.region);

  return (
    <section className="space-y-5 sm:space-y-6 min-w-0">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400"
      >
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          className="hover:underline"
        >
          Home
        </a>
        <span>/</span>
        <a
          href="/sitemap"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/sitemap');
          }}
          className="hover:underline"
        >
          Counties
        </a>
        <span>/</span>
        <span className="font-semibold text-slate-900 dark:text-slate-100">{prettyCounty}</span>
      </nav>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 sm:space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-emerald-800 dark:text-emerald-400">
              {prettyRegion} Region · Kenya
            </p>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-50 mt-1">
              Senior Schools in {prettyCounty} County
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
              {data.total.toLocaleString()} senior schools across {data.subCounties.length}{' '}
              sub-counties. Click any school to open its dedicated page.
            </p>
          </div>

          <div className="relative w-full sm:w-72 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`Search in ${prettyCounty}...`}
              className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-xs bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
            />
          </div>
        </div>

        <div className="flex sm:flex-wrap gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setSelectedSub('')}
            className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
              selectedSub === ''
                ? 'bg-emerald-900 text-white border-emerald-900'
                : 'bg-[#F8F7F4] dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            All Sub Counties
          </button>
          {data.subCounties.map((sub) => (
            <button
              key={sub}
              type="button"
              onClick={() => setSelectedSub(sub)}
              className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
                selectedSub === sub
                  ? 'bg-emerald-900 text-white border-emerald-900'
                  : 'bg-[#F8F7F4] dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {toTitleCase(sub)}
            </button>
          ))}
        </div>
      </div>

      <AdUnit slotKey={`county-${countySlug}`} />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {filteredSchools.map((s) => {
          const href = getSchoolPath(s.knecCode, s.schoolName, s.county);
          return (
            <a
              key={s.knecCode}
              href={href}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(href);
              }}
              className="p-4 flex items-center justify-between gap-4 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors"
            >
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-mono text-emerald-800 dark:text-emerald-400 tabular-nums">
                  Exam Code {s.knecCode} · Cluster {s.cluster}
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {toTitleCase(s.schoolName)}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {toTitleCase(s.subCounty)} · {describeAccommodation(s.accommodationType).label} ·{' '}
                  {describeGender(s.gender)}
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
            </a>
          );
        })}
      </div>
    </section>
  );
};
