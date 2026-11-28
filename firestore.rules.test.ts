/**
 * Firestore Security Rules Test Suite ("Dirty Dozen" Verification Specification)
 * Intended for @firebase/rules-unit-testing against the Firebase Firestore Emulator.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list';
  actor: { uid: string | null; email?: string; email_verified?: boolean };
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on API Key creation',
    collection: 'apiKeys/key_spoof_01',
    operation: 'create',
    actor: { uid: 'user_a', email: 'dev_a@example.com', email_verified: true },
    payload: {
      keyId: 'key_spoof_01',
      ownerUid: 'user_b',
      label: 'Spoofed Key',
      keyPrefix: 'kns_live_1234',
      keyHash: 'a'.repeat(64),
      tier: 'standard',
      rateLimitPerMinute: 60,
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Self-Assigned Admin Role Escalation',
    collection: 'users/user_a',
    operation: 'create',
    actor: { uid: 'user_a', email: 'dev_a@example.com', email_verified: true },
    payload: {
      uid: 'user_a',
      displayName: 'Attacker',
      providerId: 'password',
      role: 'admin',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Ghost Field Injection in UpdateRequest',
    collection: 'updateRequests/req_ghost_01',
    operation: 'create',
    actor: { uid: 'user_a', email: 'dev_a@example.com', email_verified: true },
    payload: {
      requestId: 'req_ghost_01',
      knecCode: '1100004',
      schoolName: 'BURA GIRLS',
      county: 'TAITA TAVETA',
      fieldToUpdate: 'cluster',
      proposedValue: 'C1',
      reason: 'Ghost field injection test',
      contactName: 'User A',
      contactEmail: 'dev_a@example.com',
      submitterUid: 'user_a',
      status: 'pending',
      isVerifiedAdmin: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Admin Email Spoof Attack',
    collection: 'schoolOverrides/1100004',
    operation: 'create',
    actor: { uid: 'attacker', email: 'martin.mbuco@gmail.com', email_verified: false },
    payload: {
      knecCode: '1100004',
      schoolName: 'HIJACKED SCHOOL',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Cross-User Private Profile PII Read',
    collection: 'users/user_b/private/profile',
    operation: 'get',
    actor: { uid: 'user_a', email: 'dev_a@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Orphaned API Key Write Without Atomic keyHashes Batch',
    collection: 'apiKeys/key_orphan_01',
    operation: 'create',
    actor: { uid: 'user_a', email: 'dev_a@example.com', email_verified: true },
    payload: {
      keyId: 'key_orphan_01',
      ownerUid: 'user_a',
      label: 'Orphan Key',
      keyPrefix: 'kns_live_9999',
      keyHash: 'b'.repeat(64),
      tier: 'standard',
      rateLimitPerMinute: 60,
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Reactivating a Terminally Revoked API Key',
    collection: 'apiKeys/key_revoked_01',
    operation: 'update',
    actor: { uid: 'user_a', email: 'dev_a@example.com', email_verified: true },
    payload: {
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Submitter Self-Approving Pending Update Request',
    collection: 'updateRequests/req_01',
    operation: 'update',
    actor: { uid: 'user_a', email: 'dev_a@example.com', email_verified: true },
    payload: {
      status: 'approved',
      reviewerNote: 'Self-approved',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Resource Poisoning With Oversized Document ID',
    collection: `apiKeys/${'x'.repeat(300)}`,
    operation: 'create',
    actor: { uid: 'user_a', email: 'dev_a@example.com', email_verified: true },
    payload: { label: 'Overflow' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Value Poisoning on API Key Rate Limit Field',
    collection: 'apiKeys/key_01',
    operation: 'update',
    actor: { uid: 'user_a', email: 'dev_a@example.com', email_verified: true },
    payload: {
      status: 'revoked',
      rateLimitPerMinute: 999999,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client-Forged Timestamp Backdating',
    collection: 'updateRequests/req_time_01',
    operation: 'create',
    actor: { uid: 'user_a', email: 'dev_a@example.com', email_verified: true },
    payload: {
      requestId: 'req_time_01',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Scraping Key Hashes via List Query',
    collection: 'keyHashes',
    operation: 'list',
    actor: { uid: 'user_a', email: 'dev_a@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
];
