import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  Check,
  Copy,
  Edit3,
  Globe,
  MapPin,
  Save,
  Share2,
  Users,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { SchoolRecord } from '../types';
import {
  buildPlainSchoolNarrative,
  describeAccommodation,
  describeCluster,
  describeGender,
  describeSchoolType,
  KNEC_CODE_GUIDE,
  toTitleCase,
} from '../utils/schoolLanguage';
import { getCountyPath, getSchoolPath } from '../utils/slugs';
import { AdUnit } from './AdUnit';

interface SchoolDetailPageProps {
  knecCode: string;
  overridesMap: Record<string, SchoolRecord>;
  isAdmin: boolean;
  adminUid?: string;
  onNavigate: (path: string) => void;
  onRequestUpdate: (school: SchoolRecord) => void;
}

export const SchoolDetailPage: React.FC<SchoolDetailPageProps> = ({
  knecCode,
  overridesMap,
  isAdmin,
  adminUid,
  onNavigate,
  onRequestUpdate,
}) => {
  const [school, setSchool] = useState<SchoolRecord | null>(null);
  const [related, setRelated] = useState<SchoolRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<SchoolRecord | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setEditing(false);

    fetch(`/api/schools/${encodeURIComponent(knecCode)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`School with KNEC code "${knecCode}" was not found.`);
        return res.json() as Promise<{ data: SchoolRecord; related?: SchoolRecord[] }>;
      })
      .then((json) => {
        if (!active) return;
        const ov = overridesMap[json.data.knecCode];
        const merged = ov ? { ...json.data, ...ov, isOverride: true } : json.data;
        setSchool(merged);
        setDraft(merged);
        setRelated(json.related ?? []);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load school page.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [knecCode, overridesMap]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-10 animate-pulse space-y-5">
        <div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
        <div className="h-10 w-2/3 bg-slate-200 dark:bg-slate-800 rounded" />
        <div className="h-24 w-full bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
      </div>
    );
  }

  if (error || !school || !draft) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          School Page Not Found
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">{error}</p>
        <button
          type="button"
          onClick={() => onNavigate('/directory')}
          className="px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-emerald-900 text-white rounded-lg"
        >
          Browse All Schools
        </button>
      </div>
    );
  }

  const prettyName = toTitleCase(school.schoolName);
  const prettyCounty = toTitleCase(school.county);
  const prettySubCounty = toTitleCase(school.subCounty);
  const prettyRegion = toTitleCase(school.region);

  const clusterInfo = describeCluster(school.cluster);
  const accomInfo = describeAccommodation(school.accommodationType);
  const genderText = describeGender(school.gender);
  const typeInfo = describeSchoolType(school.schoolType, school.disabilityType);
  const narrative = buildPlainSchoolNarrative(school);

  const schoolPath = getSchoolPath(school.knecCode, school.schoolName, school.county);
  const fullShareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${schoolPath}` : schoolPath;
  const countyHref = getCountyPath(school.county);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(school.knecCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const copyPageLink = async () => {
    try {
      await navigator.clipboard.writeText(fullShareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleAdminSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !adminUid) return;
    setSaving(true);
    try {
      const existingRev = overridesMap[school.knecCode]?.revision ?? school.revision ?? 0;
      const nextRevision = Math.max(1, existingRev + 1);
      const updatedFields = {
        knecCode: school.knecCode,
        uic: draft.uic.trim().toUpperCase().slice(0, 20),
        schoolName: draft.schoolName.trim().slice(0, 200),
        region: draft.region.trim().toUpperCase().slice(0, 64),
        county: draft.county.trim().toUpperCase().slice(0, 64),
        subCounty: draft.subCounty.trim().toUpperCase().slice(0, 80),
        cluster: ['C1', 'C2', 'C3', 'C4'].includes(draft.cluster) ? draft.cluster : 'C4',
        schoolCategory: draft.schoolCategory.trim().toUpperCase().slice(0, 40) || 'PUBLIC',
        schoolType: ['REGULAR', 'SNE', 'INTEGRATED'].includes(draft.schoolType)
          ? draft.schoolType
          : 'REGULAR',
        disabilityType: draft.disabilityType.trim().toUpperCase().slice(0, 80) || 'NONE',
        accommodationType: ['BOARDING', 'DAY', 'HYBRID'].includes(draft.accommodationType)
          ? draft.accommodationType
          : 'DAY',
        gender: ['BOYS', 'GIRLS', 'MIXED'].includes(draft.gender) ? draft.gender : 'MIXED',
        revision: nextRevision,
      };

      await setDoc(doc(db, 'schoolOverrides', school.knecCode), {
        ...updatedFields,
        updatedByUid: adminUid,
        updatedAt: serverTimestamp(),
      });

      const idToken = await auth.currentUser?.getIdToken().catch(() => '');
      if (idToken) {
        await fetch('/api/admin/persist-school', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(updatedFields),
        }).catch(() => {});
      }

      await fetch('/api/sync/refresh', { method: 'POST' }).catch(() => {});
      const refreshed: SchoolRecord = {
        ...school,
        ...updatedFields,
        isOverride: true,
        updatedAt: new Date().toISOString(),
      };
      setSchool(refreshed);
      setDraft(refreshed);
      setEditing(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `schoolOverrides/${school.knecCode}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className="space-y-6 sm:space-y-8 min-w-0">
      {/* Breadcrumb Navigation */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs text-slate-600 dark:text-slate-400"
      >
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline"
        >
          Home
        </a>
        <span aria-hidden="true">/</span>
        <a
          href={countyHref}
          onClick={(e) => {
            e.preventDefault();
            onNavigate(countyHref);
          }}
          className="hover:text-slate-900 dark:hover:text-slate-100 hover:underline"
        >
          {prettyCounty} County
        </a>
        <span aria-hidden="true">/</span>
        <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
          {prettyName}
        </span>
      </nav>

      {/* Modern School Hero Showcase */}
      <header className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-5 sm:p-8 lg:p-10 space-y-5 sm:space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-center">
            <div className="lg:col-span-8 min-w-0 space-y-4 sm:space-y-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-400">
                  <span>{prettyCounty} County</span>
                  <span aria-hidden="true">·</span>
                  <span>{prettySubCounty} Sub County</span>
                  <span aria-hidden="true">·</span>
                  <span>{accomInfo.label}</span>
                  {school.isOverride && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 dark:text-amber-400 font-semibold">
                        Recently Updated
                      </span>
                    </>
                  )}
                </div>

                <h1 className="text-2xl sm:text-4xl font-display font-bold text-slate-900 dark:text-slate-50 tracking-tight leading-[1.15]">
                  {prettyName}
                </h1>

                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                  {narrative}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={copyCode}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      Copied KNEC Code
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-slate-500" />
                      KNEC Code {school.knecCode}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={copyPageLink}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Share2 className="w-4 h-4 text-slate-500" />
                  {copiedUrl ? 'School Link Copied' : 'Share School Link'}
                </button>

                <button
                  type="button"
                  onClick={() => onRequestUpdate(school)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-emerald-900 text-white rounded-xl hover:bg-emerald-950"
                >
                  <Edit3 className="w-4 h-4" />
                  Suggest Correction
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setEditing((v) => !v)}
                    className="px-4 py-2.5 min-h-[44px] text-xs font-semibold border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 rounded-xl"
                  >
                    {editing ? 'Cancel Edit' : 'Admin Edit'}
                  </button>
                )}
              </div>
            </div>

            <a
              href="/directory"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/directory');
              }}
              className="lg:col-span-4 group block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white p-2.5 hover:border-emerald-700 dark:hover:border-emerald-500 transition-colors"
            >
              <img
                src="/assets/aistudio/Kenya_Schools_Finder_Promotional_Ad_f850153a.png"
                alt={`Kenya Schools Finder — ${prettyName} (KNEC Code ${school.knecCode})`}
                className="w-full aspect-[3/2] object-contain rounded-lg"
              />
              <div className="pt-2 px-1 flex items-center justify-between text-[11px] font-semibold text-slate-700 group-hover:text-emerald-800">
                <span>Kenya Schools Finder</span>
                <span className="inline-flex items-center gap-1 text-emerald-800">
                  Search Directory
                  <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            </a>
          </div>

          {/* 4-Column School At-a-Glance Summary Strip */}
          {!editing && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="bg-[#F8F7F4] dark:bg-slate-950 p-4 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>Location</span>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {prettySubCounty}, {prettyCounty}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {prettyRegion} Region
                </div>
              </div>

              <div className="bg-[#F8F7F4] dark:bg-slate-950 p-4 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Users className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>Students & Boarding</span>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {genderText}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{accomInfo.label}</div>
              </div>

              <div className="bg-[#F8F7F4] dark:bg-slate-950 p-4 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Award className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>School Placement Tier</span>
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {clusterInfo.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {school.schoolCategory === 'PUBLIC' ? 'Public Government School' : school.schoolCategory}
                </div>
              </div>

              <div className="bg-[#F8F7F4] dark:bg-slate-950 p-4 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <BookOpen className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>KNEC Code</span>
                </div>
                <div className="text-sm font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {school.knecCode}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  School ID: {school.uic}
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      <AdUnit slotKey={`school-top-${school.knecCode}`} />

      {/* Admin Edit Form OR Plain-Language School Guide */}
      {editing ? (
        <form
          onSubmit={handleAdminSave}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Update School Details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                School Name
              </label>
              <input
                type="text"
                required
                value={draft.schoolName}
                onChange={(e) => setDraft({ ...draft, schoolName: e.target.value })}
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Sub County
              </label>
              <input
                type="text"
                required
                value={draft.subCounty}
                onChange={(e) => setDraft({ ...draft, subCounty: e.target.value })}
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Cluster
              </label>
              <select
                value={draft.cluster}
                onChange={(e) => setDraft({ ...draft, cluster: e.target.value })}
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="C1">C1</option>
                <option value="C2">C2</option>
                <option value="C3">C3</option>
                <option value="C4">C4</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Learning Program
              </label>
              <select
                value={draft.schoolType}
                onChange={(e) => setDraft({ ...draft, schoolType: e.target.value })}
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="REGULAR">Regular</option>
                <option value="INTEGRATED">Inclusive / Integrated</option>
                <option value="SNE">Special Needs</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Boarding Setup
              </label>
              <select
                value={draft.accommodationType}
                onChange={(e) => setDraft({ ...draft, accommodationType: e.target.value })}
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="BOARDING">Full Boarding</option>
                <option value="DAY">Day School</option>
                <option value="HYBRID">Day & Boarding</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Admission Group
              </label>
              <select
                value={draft.gender}
                onChange={(e) => setDraft({ ...draft, gender: e.target.value })}
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="BOYS">Boys Only</option>
                <option value="GIRLS">Girls Only</option>
                <option value="MIXED">Mixed</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] text-xs font-semibold bg-emerald-900 text-white rounded-lg hover:bg-emerald-950 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving Changes...' : 'Save & Publish Update'}
          </button>
        </form>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Plain Language Breakdown */}
          <div className="lg:col-span-8 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-8 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                What These School Details Mean
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                A clear guide for parents, students, and guardians evaluating {prettyName}.
              </p>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              <div className="py-4 first:pt-0 space-y-1">
                <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                  Admissions & Placement Category — {clusterInfo.title}
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {clusterInfo.summary}
                </p>
              </div>

              <div className="py-4 space-y-1">
                <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                  Student Living & Commute — {accomInfo.label} ({genderText})
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {accomInfo.explanation} Enrollment is open to{' '}
                  {genderText === 'Mixed (Boys & Girls)' ? 'both boys and girls' : genderText.toLowerCase()}.
                </p>
              </div>

              <div className="py-4 space-y-1">
                <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                  Learning Program — {typeInfo.label}
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {typeInfo.explanation}
                </p>
              </div>

              <div className="py-4 last:pb-0 space-y-2">
                <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                  Official KNEC Code & Ministry School ID — {school.knecCode} / {school.uic}
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  KNEC code <strong className="font-mono">{school.knecCode}</strong> is the official
                  centre code assigned to {prettyName} by the Kenya National Examinations Council
                  (KNEC), while <strong className="font-mono">{school.uic}</strong> identifies the
                  school in Ministry of Education records. {KNEC_CODE_GUIDE.shortDefinition}
                </p>
                <div className="pt-1 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {KNEC_CODE_GUIDE.usagePoints.map((pt) => (
                    <div
                      key={pt.title}
                      className="p-3 rounded-lg bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {pt.title}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                        {pt.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Frequently Asked Questions about {prettyName}
              </h3>
              <dl className="space-y-2.5 text-xs">
                <div className="p-3 rounded-lg bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <dt className="font-semibold text-slate-900 dark:text-slate-100">
                    What is the KNEC code for {prettyName}?
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    The official KNEC code for {prettyName} in {prettyCounty} County is{' '}
                    <strong className="font-mono">{school.knecCode}</strong> (Ministry School ID:{' '}
                    <span className="font-mono">{school.uic}</span>).
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <dt className="font-semibold text-slate-900 dark:text-slate-100">
                    How is KNEC code {school.knecCode} used?
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Students, parents, and principals use KNEC code{' '}
                    <span className="font-mono">{school.knecCode}</span> for Senior School placement
                    selection, KNEC candidate registration, checking national assessment results, and
                    verifying official school transfers.
                  </dd>
                </div>
                <div className="p-3 rounded-lg bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                  <dt className="font-semibold text-slate-900 dark:text-slate-100">
                    What type of school is {prettyName}?
                  </dt>
                  <dd className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    It is a {clusterInfo.title} located in {prettySubCounty} Sub County,{' '}
                    {prettyCounty} County, serving {genderText.toLowerCase()} learners as a{' '}
                    {accomInfo.label.toLowerCase()} institution.
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Direct Web Link & Quick Navigation */}
          <aside className="lg:col-span-4 min-w-0 space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Globe className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Direct School Web Address</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Bookmark or share this permanent web address so parents and students can find{' '}
                {prettyName} directly.
              </p>
              <code className="block font-mono text-[11px] text-slate-800 dark:text-slate-200 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 break-all">
                {fullShareUrl}
              </code>
              <button
                type="button"
                onClick={copyPageLink}
                className="w-full py-2.5 min-h-[42px] text-xs font-semibold bg-slate-900 dark:bg-slate-800 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-slate-700"
              >
                {copiedUrl ? 'Copied to Clipboard' : 'Copy School Web Link'}
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <Building2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>See Something Outdated?</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                If boarding status, school name, or cluster placement has changed, submit a quick
                correction for review.
              </p>
              <button
                type="button"
                onClick={() => onRequestUpdate(school)}
                className="w-full py-2.5 min-h-[42px] text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Request Correction
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/directory')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-xl text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to School Directory
            </button>
          </aside>
        </div>
      )}

      <AdUnit slotKey={`school-bottom-${school.knecCode}`} />

      {/* Nearby Schools in Same County */}
      {related.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                More Senior Schools in {prettyCounty} County
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Explore nearby schools in {prettySubCounty} and across {prettyCounty}.
              </p>
            </div>
            <a
              href={countyHref}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(countyHref);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:underline"
            >
              View all in {prettyCounty}
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {related.map((peer) => {
              const peerHref = getSchoolPath(peer.knecCode, peer.schoolName, peer.county);
              return (
                <a
                  key={peer.knecCode}
                  href={peerHref}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(peerHref);
                  }}
                  className="p-4 border border-slate-200 dark:border-slate-800 rounded-xl hover:border-emerald-700 dark:hover:border-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/30 transition-colors space-y-1.5"
                >
                  <div className="text-[11px] font-mono text-emerald-800 dark:text-emerald-400 tabular-nums">
                    KNEC Code {peer.knecCode} · {peer.cluster}
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                    {toTitleCase(peer.schoolName)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {toTitleCase(peer.subCounty)} · {describeGender(peer.gender)}
                  </div>
                </a>
              );
            })}
          </div>
        </section>
      )}
    </article>
  );
};
