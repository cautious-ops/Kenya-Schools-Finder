import React, { useEffect, useState } from 'react';
import { ArrowRight, BookOpenCheck, CheckCircle2, Edit3, Landmark, Search } from 'lucide-react';
import type { DirectoryMeta, SchoolRecord } from '../types';
import {
  describeAccommodation,
  describeGender,
  KNEC_CODE_GUIDE,
  toTitleCase,
} from '../utils/schoolLanguage';
import { getCountyPath, getSchoolPath } from '../utils/slugs';
import { AdUnit } from './AdUnit';

interface HomePageProps {
  meta: DirectoryMeta | null;
  overridesMap: Record<string, SchoolRecord>;
  onNavigate: (path: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ meta, overridesMap, onNavigate }) => {
  const [heroQuery, setHeroQuery] = useState('');
  const [heroCounty, setHeroCounty] = useState('');
  const [featuredSchools, setFeaturedSchools] = useState<SchoolRecord[]>([]);
  const [heroImgOk, setHeroImgOk] = useState(true);

  useEffect(() => {
    fetch('/api/schools?cluster=C1&limit=6')
      .then((r) => (r.ok ? r.json() : null))
      .then((res: { data?: SchoolRecord[] } | null) => {
        if (res?.data) {
          setFeaturedSchools(
            res.data.map((s) => (overridesMap[s.knecCode] ? { ...s, ...overridesMap[s.knecCode] } : s)),
          );
        }
      })
      .catch(() => {});
  }, [overridesMap]);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (heroQuery.trim()) params.set('q', heroQuery.trim());
    if (heroCounty) params.set('county', heroCounty);
    const qs = params.toString();
    onNavigate(qs ? `/directory?${qs}` : '/directory');
  };

  return (
    <div className="space-y-8 sm:space-y-14 min-w-0">
      {/* 1. Architectural Hero Split */}
      <section className="space-y-5 sm:space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-stretch">
          <div className="lg:col-span-7 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-8 lg:p-10 flex flex-col justify-between gap-5 sm:gap-6">
            <div className="space-y-3 sm:space-y-4">
              <p className="text-[11px] sm:text-xs font-medium uppercase tracking-widest text-emerald-800 dark:text-emerald-400">
                Republic of Kenya · National Senior School Guide
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.12]"
                style={{ fontSize: 'clamp(1.7rem, 3.8vw, 3.25rem)' }}
              >
                Find Every Senior School in Kenya in Seconds.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                Search by school name, KNEC code, or county to read clear, everyday profiles of
                senior secondary schools across all 47 Kenyan counties — including boarding setup,
                admission group, and school placement tier.
              </p>
            </div>

            <form onSubmit={handleHeroSearch} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-7 relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={heroQuery}
                    onChange={(e) => setHeroQuery(e.target.value)}
                    placeholder="Enter school name or KNEC code (e.g. 01100004)..."
                    aria-label="Search schools by name or KNEC code"
                    className="w-full pl-10 pr-3 py-3 min-h-[46px] text-sm bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-800"
                  />
                </div>

                <div className="sm:col-span-5">
                  <select
                    value={heroCounty}
                    onChange={(e) => setHeroCounty(e.target.value)}
                    aria-label="Select County"
                    className="w-full px-3 py-3 min-h-[46px] text-sm bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-800"
                  >
                    <option value="">All 47 Counties</option>
                    {(meta?.counties ?? []).map((c) => (
                      <option key={c.county} value={c.county}>
                        {toTitleCase(c.county)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] text-sm font-semibold bg-emerald-900 text-white rounded-xl hover:bg-emerald-950 transition-colors whitespace-nowrap shrink-0"
                >
                  Search Schools
                  <ArrowRight className="w-4 h-4" />
                </button>

                <a
                  href="/updates"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/updates');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] text-sm font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Edit3 className="w-4 h-4 text-slate-500" />
                  Report a Correction
                </a>
              </div>
            </form>
          </div>

          <div className="lg:col-span-5 min-w-0 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 min-h-[240px] sm:min-h-[280px] flex items-center justify-center p-3 sm:p-4">
            {heroImgOk ? (
              <img
                src="/assets/aistudio/Kenya_Schools_Finder_Promotional_Ad_f850153a.png"
                alt="Kenya Schools Finder — Find Every Senior School in Kenya in Seconds"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgOk(false)}
                className="w-full h-full max-h-[360px] sm:max-h-[420px] object-contain rounded-xl"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 p-8 flex flex-col justify-end text-white rounded-xl">
                <Landmark className="w-8 h-8 text-emerald-300 mb-3" />
                <p className="font-display text-lg font-semibold">Kenya Schools Finder</p>
                <p className="text-xs text-emerald-200 mt-1">
                  9,569 Schools · 47 Counties · Plain-Language Guides
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Full-Width Quantitative Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-1">
            <div className="text-xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-50 tabular-nums">
              {meta ? meta.totalSchools.toLocaleString() : '9,569'}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Individual school profile pages
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-1">
            <div className="text-xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-50 tabular-nums">
              {meta ? meta.totalCounties : 47}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Kenyan counties organized clearly
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-1">
            <div className="text-xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-50 tabular-nums">
              4 Tiers
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              National, Extra-County, County & Sub-County
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-1">
            <div className="text-xl sm:text-3xl font-display font-bold text-emerald-800 dark:text-emerald-400 tabular-nums">
              Live
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Verified school updates published immediately
            </div>
          </div>
        </div>
      </section>

      <AdUnit slotKey="home-top" />

      {/* 2. Featured School Profiles + Plain-Language Story */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        <div className="lg:col-span-7 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
                Featured Senior School Pages
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Every school has its own dedicated page with a plain-English summary of location,
                boarding options, and official KNEC code.
              </p>
            </div>
            <a
              href="/directory"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/directory');
              }}
              className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:underline whitespace-nowrap"
            >
              Browse all schools →
            </a>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {featuredSchools.length === 0 ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="p-4 animate-pulse space-y-2">
                  <div className="h-3 w-24 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-4 w-2/3 bg-slate-200 dark:bg-slate-800 rounded" />
                </div>
              ))
            ) : (
              featuredSchools.map((school) => {
                const href = getSchoolPath(school.knecCode, school.schoolName, school.county);
                return (
                  <a
                    key={school.knecCode}
                    href={href}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate(href);
                    }}
                    className="block p-4 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-mono text-emerald-800 dark:text-emerald-400 tabular-nums">
                          KNEC Code {school.knecCode} · {describeAccommodation(school.accommodationType).label}
                        </div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {toTitleCase(school.schoolName)}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {toTitleCase(school.county)} County · {toTitleCase(school.subCounty)} ·{' '}
                          {describeGender(school.gender)}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                  </a>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-5 min-w-0 flex flex-col gap-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              What Every School Profile Shows
            </h3>
            <ul className="space-y-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">Official KNEC Code:</strong>{' '}
                  Complete 8-digit or 9-digit Kenya National Examinations Council centre codes with
                  leading zeros preserved.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">Placement Tier & Boarding:</strong>{' '}
                  Clear breakdown of National, Extra-County, County, or Sub-County status plus Day or Boarding setup.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">Admission Group & Nearby Options:</strong>{' '}
                  Boys, Girls, or Mixed intake alongside similar senior schools in the same county.
                </span>
              </li>
            </ul>
          </div>

          <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Clear Information for Families, Teachers & Schools
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Whether you are choosing a Senior School placement, confirming a school&apos;s KNEC code,
                or checking day versus boarding options in your home county, every school page
                explains the facts in plain everyday language and stays fast on mobile data.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href="/updates"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/updates');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Submit School Update
              </a>
              <a
                href="/sitemap"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/sitemap');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Explore All Counties
              </a>
              <a
                href="/embed-code"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/embed-code');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold border border-emerald-700/40 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 rounded-lg text-emerald-900 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
              >
                Embed on WP / HTML
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* What Is a KNEC Code & How Is It Used */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <BookOpenCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50">
              What Is a KNEC Code &amp; How Is It Used?
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
              {KNEC_CODE_GUIDE.shortDefinition}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {KNEC_CODE_GUIDE.usagePoints.map((pt, idx) => (
            <div
              key={pt.title}
              className="p-4 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-1.5"
            >
              <div className="text-xs font-mono uppercase tracking-wider text-emerald-800 dark:text-emerald-400 font-semibold">
                0{idx + 1} · How It Is Used
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{pt.title}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {pt.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      <AdUnit slotKey="home-mid" />

      {/* 3. All 47 Kenyan Counties Index Grid */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
              Browse Senior Schools by County (47 Counties)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
              Select a county below to see its sub-counties and open any individual school page.
            </p>
          </div>
          <a
            href="/directory"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/directory');
            }}
            className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:underline"
          >
            Open Search Directory →
          </a>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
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
                className="p-3 border border-slate-200 dark:border-slate-800 rounded-xl hover:border-emerald-700 dark:hover:border-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors flex flex-col justify-between gap-1"
              >
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {toTitleCase(c.county)}
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {c.count.toLocaleString()} schools
                </span>
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
};
