import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Filter,
  RotateCcw,
  Search,
  Wifi,
} from 'lucide-react';
import type { DirectoryMeta, PaginatedSchoolsResponse, SchoolRecord } from '../types';
import { trackSearchEvent } from '../utils/analyticsClient';
import {
  describeAccommodation,
  describeCluster,
  describeGender,
  describeSchoolType,
  toTitleCase,
} from '../utils/schoolLanguage';
import { getCountyPath, getSchoolPath } from '../utils/slugs';
import { AdUnit } from './AdUnit';

interface DirectoryViewProps {
  meta: DirectoryMeta | null;
  overridesMap: Record<string, SchoolRecord>;
  initialQuery?: string;
  initialCounty?: string;
  onNavigate: (path: string) => void;
  onSelectSchool: (school: SchoolRecord) => void;
  onQuickUpdate: (school: SchoolRecord) => void;
}

export const DirectoryView: React.FC<DirectoryViewProps> = ({
  meta,
  overridesMap,
  initialQuery = '',
  initialCounty = '',
  onNavigate,
  onSelectSchool,
  onQuickUpdate,
}) => {
  const [searchInput, setSearchInput] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [county, setCounty] = useState(initialCounty);
  const [subCounty, setSubCounty] = useState('');
  const [cluster, setCluster] = useState('');
  const [accommodation, setAccommodation] = useState('');
  const [gender, setGender] = useState('');
  const [schoolType, setSchoolType] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [lowBandwidth, setLowBandwidth] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [response, setResponse] = useState<PaginatedSchoolsResponse | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const availableSubCounties = useMemo(() => {
    if (!meta || !county) return [];
    const found = meta.counties.find((c) => c.county === county);
    return found ? found.subCounties : [];
  }, [meta, county]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (county) params.set('county', county);
    if (subCounty) params.set('subCounty', subCounty);
    if (cluster) params.set('cluster', cluster);
    if (accommodation) params.set('accommodation', accommodation);
    if (gender) params.set('gender', gender);
    if (schoolType) params.set('type', schoolType);
    params.set('page', String(page));
    params.set('limit', String(limit));
    if (lowBandwidth) params.set('compact', '1');

    const cacheKey = `kss_dir_${params.toString()}`;

    async function loadPage() {
      setLoading(true);
      setError('');

      try {
        const cached = sessionStorage.getItem(cacheKey);
        if (cached && active) {
          const parsed = JSON.parse(cached) as PaginatedSchoolsResponse;
          setResponse(parsed);
        }
      } catch {
        // ignore cache error
      }

      try {
        const res = await fetch(`/api/schools?${params.toString()}`);
        if (!res.ok) throw new Error(`Could not load schools right now (${res.status})`);
        const text = await res.text();
        if (!active) return;
        const parsed = JSON.parse(text) as PaginatedSchoolsResponse;
        setResponse(parsed);
        if (page === 1 && (debouncedQuery || county)) {
          trackSearchEvent({
            query: debouncedQuery,
            county,
            resultsCount: parsed.pagination.total,
            source: 'directory',
          });
        }
        try {
          sessionStorage.setItem(cacheKey, text);
        } catch {
          // storage quota ignored
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load school directory.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadPage();
    return () => {
      active = false;
    };
  }, [
    debouncedQuery,
    county,
    subCounty,
    cluster,
    accommodation,
    gender,
    schoolType,
    page,
    limit,
    lowBandwidth,
  ]);

  const rows = useMemo(() => {
    const base = response?.data ?? [];
    return base.map((item) => {
      const liveOverride = overridesMap[item.knecCode];
      if (!liveOverride) return item;
      return {
        ...item,
        ...liveOverride,
        serialNo: item.serialNo,
        isOverride: true,
      };
    });
  }, [response, overridesMap]);

  const activeFilterCount = [county, subCounty, cluster, accommodation, gender, schoolType].filter(
    Boolean,
  ).length;

  const resetAllFilters = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setCounty('');
    setSubCounty('');
    setCluster('');
    setAccommodation('');
    setGender('');
    setSchoolType('');
    setPage(1);
  };

  return (
    <section className="space-y-4 min-w-0">
      {/* Header & Metrics Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Senior Schools in Kenya Directory
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Look up any senior secondary school by name, KNEC code (with or without leading zeros),
              or county in clear, simple language.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            <div>
              <span className="text-slate-400 dark:text-slate-500 uppercase tracking-wider mr-1.5">
                Schools
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {meta ? meta.totalSchools.toLocaleString() : '9,569'}
              </span>
            </div>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <div>
              <span className="text-slate-400 dark:text-slate-500 uppercase tracking-wider mr-1.5">
                Counties
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {meta ? meta.totalCounties : 47}
              </span>
            </div>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <button
              type="button"
              onClick={() => setLowBandwidth((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                lowBandwidth
                  ? 'bg-emerald-800 text-white border-emerald-800'
                  : 'bg-[#F8F7F4] dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="Use lighter pages when on slow mobile data"
            >
              <Wifi className="w-3.5 h-3.5" />
              {lowBandwidth ? 'Data Saver On' : 'Data Saver'}
            </button>
          </div>
        </div>

        {/* Search + Primary County Filter */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search school name or KNEC code (e.g. Bura Girls or 01100004)..."
              aria-label="Search schools by name or KNEC code"
              className="w-full pl-10 pr-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-800 dark:focus:border-emerald-500"
            />
          </div>

          <div className="md:col-span-4">
            <select
              value={county}
              onChange={(e) => {
                setCounty(e.target.value);
                setSubCounty('');
                setPage(1);
              }}
              aria-label="Filter by County"
              className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-800 dark:focus:border-emerald-500"
            >
              <option value="">All 47 Counties</option>
              {(meta?.counties ?? []).map((c) => (
                <option key={c.county} value={c.county}>
                  {toTitleCase(c.county)} ({c.count.toLocaleString()})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex gap-2">
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[44px] text-xs font-semibold border rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                showFilters || activeFilterCount > 0
                  ? 'border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </button>
          </div>
        </div>

        {/* Collapsible Secondary Filters */}
        {showFilters && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <select
              value={subCounty}
              disabled={!county}
              onChange={(e) => {
                setSubCounty(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by Sub County"
              className="w-full px-3 py-2 min-h-[44px] text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-900 disabled:text-slate-400"
            >
              <option value="">
                {county ? `All Sub Counties (${availableSubCounties.length})` : 'Select County first'}
              </option>
              {availableSubCounties.map((sc) => (
                <option key={sc} value={sc}>
                  {toTitleCase(sc)}
                </option>
              ))}
            </select>

            <select
              value={cluster}
              onChange={(e) => {
                setCluster(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by Placement Tier"
              className="w-full px-3 py-2 min-h-[44px] text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="">All Placement Tiers</option>
              <option value="C1">National / Top Tier (C1)</option>
              <option value="C2">Extra-County (C2)</option>
              <option value="C3">County (C3)</option>
              <option value="C4">Sub-County Community (C4)</option>
            </select>

            <select
              value={accommodation}
              onChange={(e) => {
                setAccommodation(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by Boarding Setup"
              className="w-full px-3 py-2 min-h-[44px] text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="">Day & Boarding (All)</option>
              <option value="BOARDING">Full Boarding</option>
              <option value="DAY">Day School</option>
              <option value="HYBRID">Day & Boarding</option>
            </select>

            <select
              value={gender}
              onChange={(e) => {
                setGender(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by Student Group"
              className="w-full px-3 py-2 min-h-[44px] text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="">All Student Groups</option>
              <option value="BOYS">Boys Only</option>
              <option value="GIRLS">Girls Only</option>
              <option value="MIXED">Mixed (Boys & Girls)</option>
            </select>

            <div className="flex gap-2">
              <select
                value={schoolType}
                onChange={(e) => {
                  setSchoolType(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by Learning Program"
                className="flex-1 px-3 py-2 min-h-[44px] text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">All Programs</option>
                <option value="REGULAR">General Senior School</option>
                <option value="INTEGRATED">Inclusive & Integrated</option>
                <option value="SNE">Special Needs Education</option>
              </select>

              <button
                type="button"
                onClick={resetAllFilters}
                title="Reset all filters"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-slate-300 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <AdUnit slotKey={`dir-${county || 'all'}-p${page}`} />

      {/* Results Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600 dark:text-slate-400">
        <div className="tabular-nums">
          {loading && !response ? (
            <span>Loading schools...</span>
          ) : (
            <span>
              Showing{' '}
              <strong className="text-slate-900 dark:text-slate-100 font-semibold">
                {response?.pagination.total.toLocaleString() ?? 0}
              </strong>{' '}
              matching schools
              {county ? ` in ${toTitleCase(county)} County` : ''}
              {lowBandwidth && (
                <span className="ml-2 text-emerald-700 dark:text-emerald-400 font-medium">
                  · Data Saver Active
                </span>
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="rows-per-page" className="text-slate-500 dark:text-slate-400">
            Per page:
          </label>
          <select
            id="rows-per-page"
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
            className="px-2 py-1 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded text-xs font-mono tabular-nums"
          >
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Mobile-First Touch List (< md) */}
      <div className="md:hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {loading && rows.length === 0 ? (
          Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="p-4 space-y-2 animate-pulse">
              <div className="h-3 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-3 w-1/2 bg-slate-100 dark:bg-slate-800/60 rounded" />
            </div>
          ))
        ) : rows.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              No schools matched your criteria.
            </p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-slate-900 dark:bg-slate-800 text-white rounded-lg"
            >
              Clear Search & Filters
            </button>
          </div>
        ) : (
          rows.map((school) => {
            const schoolHref = getSchoolPath(school.knecCode, school.schoolName, school.county);
            const accomLabel = describeAccommodation(school.accommodationType).label;
            const genderLabel = describeGender(school.gender);
            const clusterLabel = describeCluster(school.cluster).title;
            return (
              <div
                key={school.knecCode}
                className="p-4 flex items-center justify-between gap-3 active:bg-slate-50 dark:active:bg-slate-800/50"
              >
                <a
                  href={schoolHref}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(schoolHref);
                  }}
                  className="flex-1 min-w-0 text-left space-y-1"
                >
                  <div className="flex items-center gap-2 text-xs font-mono text-emerald-800 dark:text-emerald-400 tabular-nums">
                    <span className="font-semibold">KNEC Code {school.knecCode}</span>
                    {school.isOverride && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-amber-700 dark:text-amber-400 font-semibold">
                          Updated
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {toTitleCase(school.schoolName)}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    {toTitleCase(school.county)} County · {toTitleCase(school.subCounty)} Sub County
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {clusterLabel} · {accomLabel} · {genderLabel}
                  </div>
                </a>

                <button
                  type="button"
                  onClick={() => onQuickUpdate(school)}
                  aria-label={`Suggest update for ${school.schoolName}`}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (md+) */}
      <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F7F4] dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">KNEC Code</th>
                <th className="py-3 px-4">School Name</th>
                <th className="py-3 px-4">County & Area</th>
                <th className="py-3 px-4">Placement Tier</th>
                <th className="py-3 px-4">Student & Boarding Details</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {loading && rows.length === 0 ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="py-3 px-4">
                      <div className="h-4 w-20 bg-slate-200 dark:bg-slate-800 rounded" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 w-56 bg-slate-200 dark:bg-slate-800 rounded" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 w-36 bg-slate-100 dark:bg-slate-800/60 rounded" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 w-20 bg-slate-100 dark:bg-slate-800/60 rounded" />
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-4 w-36 bg-slate-100 dark:bg-slate-800/60 rounded" />
                    </td>
                    <td className="py-3 px-4" />
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200 mb-3">
                      No Senior Schools matched your current filters.
                    </p>
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="px-4 py-2 text-xs font-semibold bg-slate-900 dark:bg-slate-800 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-slate-700"
                    >
                      Reset Filters
                    </button>
                  </td>
                </tr>
              ) : (
                rows.map((school) => {
                  const schoolHref = getSchoolPath(school.knecCode, school.schoolName, school.county);
                  const countyHref = getCountyPath(school.county);
                  const accomLabel = describeAccommodation(school.accommodationType).label;
                  const genderLabel = describeGender(school.gender);
                  const typeLabel =
                    school.schoolType && school.schoolType !== 'REGULAR'
                      ? describeSchoolType(school.schoolType).label
                      : '';
                  return (
                    <tr
                      key={school.knecCode}
                      className="hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors cursor-pointer"
                      onClick={() => onSelectSchool(school)}
                    >
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-emerald-900 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                        {school.knecCode}
                        <span className="block text-[11px] font-normal text-slate-400 dark:text-slate-500">
                          ID {school.uic}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                        <a
                          href={schoolHref}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onNavigate(schoolHref);
                          }}
                          className="hover:text-emerald-800 dark:hover:text-emerald-400 hover:underline"
                        >
                          {toTitleCase(school.schoolName)}
                        </a>
                        {school.isOverride && (
                          <span className="ml-2 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                            · Updated
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700 dark:text-slate-300">
                        <a
                          href={countyHref}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onNavigate(countyHref);
                          }}
                          className="font-semibold text-slate-800 dark:text-slate-200 hover:text-emerald-800 dark:hover:text-emerald-400 hover:underline"
                        >
                          {toTitleCase(school.county)}
                        </a>
                        <div className="text-slate-500 dark:text-slate-400">
                          {toTitleCase(school.subCounty)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium text-slate-700 dark:text-slate-300">
                        {describeCluster(school.cluster).title.split(' (')[0]}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {accomLabel} · {genderLabel}
                        {typeLabel ? ` · ${typeLabel}` : ''}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onQuickUpdate(school);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Update
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {response && response.pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-3 sm:px-4 py-3 text-xs">
          <button
            type="button"
            disabled={!response.pagination.hasPrev}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 min-h-[44px] font-semibold border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
            Prev
          </button>

          <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
            Page {response.pagination.page} / {response.pagination.totalPages.toLocaleString()}
          </span>

          <button
            type="button"
            disabled={!response.pagination.hasNext}
            onClick={() => setPage((p) => p + 1)}
            className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 min-h-[44px] font-semibold border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
};
