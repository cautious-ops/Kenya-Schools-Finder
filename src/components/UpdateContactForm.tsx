import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { CheckCircle2, Clock, Search, Send, XCircle } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { CountyStat, SchoolRecord, UpdateField, UpdateRequestItem } from '../types';
import { generateSafeId } from '../utils/crypto';
import { toTitleCase } from '../utils/schoolLanguage';

interface UpdateContactFormProps {
  prefillSchool: SchoolRecord | null;
  counties: CountyStat[];
  user: User | null;
  isAdmin: boolean;
  onGoToLogin: () => void;
  onNavigate?: (path: string) => void;
}

export const UpdateContactForm: React.FC<UpdateContactFormProps> = ({
  prefillSchool,
  counties,
  user,
  isAdmin,
  onGoToLogin,
  onNavigate,
}) => {
  const [knecCode, setKnecCode] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [county, setCounty] = useState('');
  const [fieldToUpdate, setFieldToUpdate] = useState<UpdateField>('schoolName');
  const [proposedValue, setProposedValue] = useState('');
  const [reason, setReason] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');

  const [lookupResult, setLookupResult] = useState<SchoolRecord | null>(null);
  const [lookupStatus, setLookupStatus] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState('');
  const [submitError, setSubmitError] = useState('');

  const [requests, setRequests] = useState<UpdateRequestItem[]>([]);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  useEffect(() => {
    if (prefillSchool) {
      setKnecCode(prefillSchool.knecCode);
      setSchoolName(prefillSchool.schoolName);
      setCounty(prefillSchool.county);
      setLookupResult(prefillSchool);
      setLookupStatus(`Verified match: ${toTitleCase(prefillSchool.schoolName)}`);
    }
  }, [prefillSchool]);

  useEffect(() => {
    if (user) {
      if (!contactName && user.displayName) setContactName(user.displayName);
      if (!contactEmail && user.email) setContactEmail(user.email);
    }
  }, [user, contactName, contactEmail]);

  useEffect(() => {
    if (!user) {
      setRequests([]);
      return;
    }

    const q = isAdmin
      ? query(collection(db, 'updateRequests'), orderBy('createdAt', 'desc'))
      : query(
          collection(db, 'updateRequests'),
          where('submitterUid', '==', user.uid),
          orderBy('createdAt', 'desc'),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: UpdateRequestItem[] = [];
        snap.forEach((d) => {
          list.push(d.data() as UpdateRequestItem);
        });
        setRequests(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'updateRequests');
      },
    );

    return () => unsub();
  }, [user, isAdmin]);

  const handleKnecLookup = async () => {
    const code = knecCode.trim();
    if (code.length < 4) return;
    setLookupStatus('Checking KNEC code...');
    try {
      const res = await fetch(`/api/schools/${encodeURIComponent(code)}`);
      if (!res.ok) {
        setLookupResult(null);
        setLookupStatus(`KNEC code ${code} was not found in the directory.`);
        return;
      }
      const json = (await res.json()) as { data: SchoolRecord };
      setLookupResult(json.data);
      setSchoolName(json.data.schoolName);
      setCounty(json.data.county);
      setLookupStatus(
        `Matched: ${toTitleCase(json.data.schoolName)} (${toTitleCase(json.data.county)} County)`,
      );
    } catch {
      setLookupStatus('School lookup unavailable right now.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitMessage('');
    setSubmitError('');

    const payload = {
      knecCode: knecCode.trim().slice(0, 20),
      schoolName: schoolName.trim().slice(0, 200),
      county: county.trim().toUpperCase().slice(0, 64),
      fieldToUpdate,
      proposedValue: proposedValue.trim().slice(0, 300),
      reason: reason.trim().slice(0, 1000),
      contactName: contactName.trim().slice(0, 120),
      contactEmail: contactEmail.trim().slice(0, 254),
    };

    try {
      if (user && user.emailVerified) {
        const requestId = generateSafeId('req');
        const reqPath = `updateRequests/${requestId}`;
        try {
          await setDoc(doc(db, 'updateRequests', requestId), {
            requestId,
            ...payload,
            submitterUid: user.uid,
            status: 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setSubmitMessage(
            `Submitted for review (Reference: ${requestId}). Status updates appear below automatically.`,
          );
          setProposedValue('');
          setReason('');
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.CREATE, reqPath);
        }
      } else {
        const res = await fetch('/api/updates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { ticketId?: string; message?: string };
        if (!res.ok) {
          throw new Error(data.message || 'Submission failed.');
        }
        setSubmitMessage(
          `Correction request received (Reference ${data.ticketId}). Sign in to follow review progress live.`,
        );
        setProposedValue('');
        setReason('');
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not submit update request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminDecision = async (
    item: UpdateRequestItem,
    decision: 'approved' | 'rejected',
  ) => {
    if (!isAdmin || !user) return;
    setReviewingId(item.requestId);
    const reqRef = doc(db, 'updateRequests', item.requestId);

    try {
      if (decision === 'rejected') {
        const batch = writeBatch(db);
        batch.update(reqRef, {
          status: 'rejected',
          reviewerNote: 'Reviewed by administrator — more verification details needed.',
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } else {
        let base: SchoolRecord | null = null;
        try {
          const res = await fetch(`/api/schools/${encodeURIComponent(item.knecCode)}`);
          if (res.ok) {
            const j = (await res.json()) as { data: SchoolRecord };
            base = j.data;
          }
        } catch {
          // fallback below
        }

        const nextRevision = Math.max(1, (base?.revision ?? 0) + 1);
        const persistFields = {
          knecCode: base?.knecCode || item.knecCode,
          uic: base?.uic || 'PENDING',
          schoolName: base?.schoolName || item.schoolName,
          region: base?.region || 'KENYA',
          county: base?.county || item.county,
          subCounty: base?.subCounty || item.county,
          cluster:
            base?.cluster && ['C1', 'C2', 'C3', 'C4'].includes(base.cluster) ? base.cluster : 'C4',
          schoolCategory: base?.schoolCategory || 'PUBLIC',
          schoolType:
            base?.schoolType && ['REGULAR', 'SNE', 'INTEGRATED'].includes(base.schoolType)
              ? base.schoolType
              : 'REGULAR',
          disabilityType: base?.disabilityType || 'NONE',
          accommodationType:
            base?.accommodationType && ['BOARDING', 'DAY', 'HYBRID'].includes(base.accommodationType)
              ? base.accommodationType
              : 'DAY',
          gender:
            base?.gender && ['BOYS', 'GIRLS', 'MIXED'].includes(base.gender)
              ? base.gender
              : 'MIXED',
          revision: nextRevision,
        };

        if (item.fieldToUpdate !== 'other' && item.fieldToUpdate in persistFields) {
          const val =
            item.fieldToUpdate === 'schoolName'
              ? item.proposedValue.trim().slice(0, 200)
              : item.proposedValue.trim().toUpperCase().slice(0, 80);
          (persistFields as Record<string, unknown>)[item.fieldToUpdate] = val;
        }

        const updated: Record<string, unknown> = {
          ...persistFields,
          updatedByUid: user.uid,
          updatedAt: serverTimestamp(),
        };

        const batch = writeBatch(db);
        batch.set(doc(db, 'schoolOverrides', persistFields.knecCode), updated);
        batch.update(reqRef, {
          status: 'approved',
          reviewerNote: 'Approved and permanently published to directory.',
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        const idToken = await user.getIdToken().catch(() => '');
        if (idToken) {
          await fetch('/api/admin/persist-school', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify(persistFields),
          }).catch(() => {});
        }
        await fetch('/api/sync/refresh', { method: 'POST' }).catch(() => {});
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `updateRequests/${item.requestId}`);
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
      {/* Main Update Contact Form */}
      <div className="lg:col-span-7 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Suggest a School Record Correction
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Notice an outdated school name, boarding setup, or KNEC code? Send a correction below and
            our team will review and permanently publish verified updates across the directory.
          </p>
        </div>

        {!user && (
          <div className="p-3.5 bg-[#F8F7F4] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-700 dark:text-slate-300">
              Sign in with Google, Facebook, or Email to track your request live.
            </span>
            <button
              type="button"
              onClick={onGoToLogin}
              className="px-3 py-1.5 min-h-[36px] font-semibold bg-slate-900 dark:bg-slate-800 text-white rounded-md hover:bg-slate-800 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              Sign In
            </button>
          </div>
        )}

        {submitMessage && (
          <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-900 dark:text-emerald-200">
            {submitMessage}
          </div>
        )}
        {submitError && (
          <div className="p-3.5 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200">
            {submitError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                KNEC Code *
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={20}
                  value={knecCode}
                  onChange={(e) => setKnecCode(e.target.value)}
                  placeholder="e.g. 01100004"
                  className="w-full px-3 py-2.5 min-h-[44px] text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleKnecLookup}
                  title="Look up KNEC code"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Enter the 8- or 9-digit KNEC centre code (with or without leading zeros).
              </p>
              {lookupStatus && (
                <p
                  className={`text-[11px] mt-1 ${
                    lookupResult
                      ? 'text-emerald-800 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {lookupStatus}
                </p>
              )}
            </div>

            <div className="sm:col-span-7">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                School Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={200}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="Official Senior School Name"
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                County *
              </label>
              <select
                required
                value={county}
                onChange={(e) => setCounty(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">Select County</option>
                {counties.map((c) => (
                  <option key={c.county} value={c.county}>
                    {toTitleCase(c.county)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Detail to Update *
              </label>
              <select
                value={fieldToUpdate}
                onChange={(e) => setFieldToUpdate(e.target.value as UpdateField)}
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="schoolName">School Name</option>
                <option value="county">County</option>
                <option value="subCounty">Sub County</option>
                <option value="cluster">Placement Tier (C1–C4)</option>
                <option value="accommodationType">Boarding / Day Status</option>
                <option value="gender">Boys / Girls / Mixed</option>
                <option value="schoolType">Learning Program (General / Integrated / Special Needs)</option>
                <option value="disabilityType">Special Needs Support Area</option>
                <option value="other">Other Correction</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Correct Information *
            </label>
            <input
              type="text"
              required
              minLength={1}
              maxLength={300}
              value={proposedValue}
              onChange={(e) => setProposedValue(e.target.value)}
              placeholder="Enter the verified update"
              className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Source or Reason *
            </label>
            <textarea
              required
              minLength={5}
              maxLength={1000}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Share a Ministry circular, school notice, or brief explanation..."
              className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Your Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Principal / Teacher / Parent / Officer"
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contact Email *
              </label>
              <input
                type="email"
                required
                maxLength={254}
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="official@school.ac.ke"
                className="w-full px-3 py-2.5 min-h-[44px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] text-sm font-semibold bg-emerald-800 text-white rounded-lg hover:bg-emerald-900 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Sending Request...' : 'Submit Correction'}
          </button>
        </form>
      </div>

      {/* Live Request Queue */}
      <div className="lg:col-span-5 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isAdmin ? 'Admin Review Queue' : 'My Submitted Updates'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Live status updates appear here automatically
            </p>
          </div>
          {isAdmin && onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2.5 py-1 rounded hover:underline whitespace-nowrap"
            >
              Super Admin
            </button>
          )}
        </div>

        {!user ? (
          <div className="py-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg px-4 space-y-2">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Sign in to view your submitted requests and track review progress.
            </p>
          </div>
        ) : requests.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg px-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No correction requests submitted yet.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            {requests.map((item) => (
              <div key={item.requestId} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold text-emerald-900 dark:text-emerald-400 tabular-nums">
                      KNEC Code {item.knecCode} · {toTitleCase(item.county)}
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {toTitleCase(item.schoolName)}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[11px] font-semibold uppercase shrink-0 ${
                      item.status === 'approved'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : item.status === 'rejected'
                          ? 'bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-800'
                          : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                    }`}
                  >
                    {item.status === 'approved' && <CheckCircle2 className="w-3 h-3" />}
                    {item.status === 'rejected' && <XCircle className="w-3 h-3" />}
                    {item.status === 'pending' && <Clock className="w-3 h-3" />}
                    {item.status}
                  </span>
                </div>

                <div className="bg-[#F8F7F4] dark:bg-slate-950 p-2.5 rounded border border-slate-200 dark:border-slate-800 space-y-1">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Change:</span>{' '}
                    <span className="font-mono font-medium text-slate-800 dark:text-slate-200">
                      {item.fieldToUpdate}
                    </span>{' '}
                    → <strong className="text-slate-900 dark:text-slate-100">{item.proposedValue}</strong>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{item.reason}</p>
                </div>

                {item.reviewerNote && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                    {item.reviewerNote}
                  </p>
                )}

                {isAdmin && item.status === 'pending' && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={reviewingId === item.requestId}
                      onClick={() => handleAdminDecision(item, 'approved')}
                      className="flex-1 py-2 min-h-[36px] text-xs font-semibold bg-emerald-800 text-white rounded hover:bg-emerald-900 disabled:opacity-50"
                    >
                      Approve & Publish
                    </button>
                    <button
                      type="button"
                      disabled={reviewingId === item.requestId}
                      onClick={() => handleAdminDecision(item, 'rejected')}
                      className="px-3 py-2 min-h-[36px] text-xs font-semibold border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 rounded hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
