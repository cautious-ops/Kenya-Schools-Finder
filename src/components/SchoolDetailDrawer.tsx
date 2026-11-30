import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, Edit3, Save, X } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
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
import { getSchoolPath } from '../utils/slugs';

interface SchoolDetailDrawerProps {
  school: SchoolRecord | null;
  onClose: () => void;
  onNavigate: (path: string) => void;
  onRequestUpdate: (school: SchoolRecord) => void;
  isAdmin: boolean;
  adminUid?: string;
}

export const SchoolDetailDrawer: React.FC<SchoolDetailDrawerProps> = ({
  school,
  onClose,
  onNavigate,
  onRequestUpdate,
  isAdmin,
  adminUid,
}) => {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [draft, setDraft] = useState<SchoolRecord | null>(null);

  useEffect(() => {
    setDraft(school);
    setEditing(false);
    setSaveError('');
    setCopied(false);
  }, [school]);

  if (!school || !draft) return null;

  const schoolHref = getSchoolPath(school.knecCode, school.schoolName, school.county);
  const clusterInfo = describeCluster(school.cluster);
  const accomInfo = describeAccommodation(school.accommodationType);
  const genderLabel = describeGender(school.gender);
  const typeInfo = describeSchoolType(school.schoolType, school.disabilityType);

  const copyKnec = async () => {
    try {
      await navigator.clipboard.writeText(school.knecCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard blocked
    }
  };

  const handleAdminSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !adminUid) return;
    setSaving(true);
    setSaveError('');

    const path = `schoolOverrides/${school.knecCode}`;
    try {
      const nextRevision = Math.max(1, (school.revision ?? 0) + 1);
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
      setEditing(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save school update.');
      handleFirestoreError(err, OperationType.WRITE, path);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-end bg-slate-950/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-white dark:bg-slate-900 sm:h-full max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-none border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

        <div className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-800 dark:text-emerald-400 tracking-wide">
              <span className="tabular-nums font-semibold">KNEC Code {school.knecCode}</span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span className="tabular-nums">School ID {school.uic}</span>
              {school.isOverride && (
                <>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-amber-700 dark:text-amber-400 font-semibold">Updated</span>
                </>
              )}
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1 leading-snug">
              {toTitleCase(school.schoolName)}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close school details"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 flex-1">
          {!editing ? (
            <>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {buildPlainSchoolNarrative(school)}
              </p>

              <div className="flex flex-wrap gap-2">
                <a
                  href={schoolHref}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(schoolHref);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold bg-emerald-900 text-white rounded-lg hover:bg-emerald-950"
                >
                  Open Full School Page
                  <ArrowRight className="w-4 h-4" />
                </a>

                <button
                  type="button"
                  onClick={copyKnec}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      Copied KNEC Code
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-slate-500" />
                      Copy KNEC Code {school.knecCode}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onRequestUpdate(school)}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Edit3 className="w-4 h-4" />
                  Suggest Update
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 rounded-lg"
                  >
                    Admin Edit
                  </button>
                )}
              </div>

              <dl className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-sm">
                <div className="grid grid-cols-3 px-4 py-3 bg-slate-50/70 dark:bg-slate-950">
                  <dt className="text-slate-500 dark:text-slate-400 font-medium">County</dt>
                  <dd className="col-span-2 font-semibold text-slate-900 dark:text-slate-100">
                    {toTitleCase(school.county)}
                  </dd>
                </div>
                <div className="grid grid-cols-3 px-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400 font-medium">Sub County</dt>
                  <dd className="col-span-2 text-slate-900 dark:text-slate-100">
                    {toTitleCase(school.subCounty)}
                  </dd>
                </div>
                <div className="grid grid-cols-3 px-4 py-3 bg-slate-50/70 dark:bg-slate-950">
                  <dt className="text-slate-500 dark:text-slate-400 font-medium">Region</dt>
                  <dd className="col-span-2 text-slate-900 dark:text-slate-100">
                    {toTitleCase(school.region)}
                  </dd>
                </div>
                <div className="grid grid-cols-3 px-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400 font-medium">KNEC Code</dt>
                  <dd className="col-span-2 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {school.knecCode}
                  </dd>
                </div>
                <div className="grid grid-cols-3 px-4 py-3 bg-slate-50/70 dark:bg-slate-950">
                  <dt className="text-slate-500 dark:text-slate-400 font-medium">School ID</dt>
                  <dd className="col-span-2 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {school.uic}
                  </dd>
                </div>
                <div className="grid grid-cols-3 px-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400 font-medium">Placement Tier</dt>
                  <dd className="col-span-2 font-semibold text-slate-900 dark:text-slate-100">
                    {clusterInfo.title}
                  </dd>
                </div>
                <div className="grid grid-cols-3 px-4 py-3 bg-slate-50/70 dark:bg-slate-950">
                  <dt className="text-slate-500 dark:text-slate-400 font-medium">Ownership</dt>
                  <dd className="col-span-2 text-slate-900 dark:text-slate-100">
                    {school.schoolCategory === 'PUBLIC'
                      ? 'Public Government School'
                      : toTitleCase(school.schoolCategory)}
                  </dd>
                </div>
                <div className="grid grid-cols-3 px-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400 font-medium">Program</dt>
                  <dd className="col-span-2 text-slate-900 dark:text-slate-100">{typeInfo.label}</dd>
                </div>
                <div className="grid grid-cols-3 px-4 py-3 bg-slate-50/70 dark:bg-slate-950">
                  <dt className="text-slate-500 dark:text-slate-400 font-medium">Boarding</dt>
                  <dd className="col-span-2 text-slate-900 dark:text-slate-100">
                    {accomInfo.label}
                  </dd>
                </div>
                <div className="grid grid-cols-3 px-4 py-3">
                  <dt className="text-slate-500 dark:text-slate-400 font-medium">Students</dt>
                  <dd className="col-span-2 text-slate-900 dark:text-slate-100">{genderLabel}</dd>
                </div>
              </dl>

              <div className="p-3.5 rounded-xl bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 text-xs">
                <div className="font-semibold text-emerald-900 dark:text-emerald-400">
                  What is KNEC Code {school.knecCode}?
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                  {KNEC_CODE_GUIDE.shortDefinition} Used for Senior School placement selection,
                  candidate registration, results lookup, and transfers.
                </p>
              </div>
            </>
          ) : (
            <form onSubmit={handleAdminSave} className="space-y-4">
              {saveError && (
                <div className="p-3 text-xs text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg">
                  {saveError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  School Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={draft.schoolName}
                  onChange={(e) => setDraft({ ...draft, schoolName: e.target.value })}
                  className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    County
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={64}
                    value={draft.county}
                    onChange={(e) => setDraft({ ...draft, county: e.target.value })}
                    className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Sub County
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={draft.subCounty}
                    onChange={(e) => setDraft({ ...draft, subCounty: e.target.value })}
                    className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Placement Tier
                  </label>
                  <select
                    value={draft.cluster}
                    onChange={(e) => setDraft({ ...draft, cluster: e.target.value })}
                    className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="C1">National / Top Tier (C1)</option>
                    <option value="C2">Extra-County (C2)</option>
                    <option value="C3">County (C3)</option>
                    <option value="C4">Sub-County Community (C4)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Learning Program
                  </label>
                  <select
                    value={draft.schoolType}
                    onChange={(e) => setDraft({ ...draft, schoolType: e.target.value })}
                    className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="REGULAR">General Senior School</option>
                    <option value="INTEGRATED">Inclusive / Integrated</option>
                    <option value="SNE">Special Needs Education</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Boarding Setup
                  </label>
                  <select
                    value={draft.accommodationType}
                    onChange={(e) => setDraft({ ...draft, accommodationType: e.target.value })}
                    className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="BOARDING">Full Boarding</option>
                    <option value="DAY">Day School</option>
                    <option value="HYBRID">Day & Boarding</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Student Group
                  </label>
                  <select
                    value={draft.gender}
                    onChange={(e) => setDraft({ ...draft, gender: e.target.value })}
                    className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="BOYS">Boys Only</option>
                    <option value="GIRLS">Girls Only</option>
                    <option value="MIXED">Mixed (Boys & Girls)</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold bg-emerald-800 text-white rounded-lg hover:bg-emerald-900 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Live Update'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-4 py-2.5 min-h-[44px] text-sm font-medium border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
