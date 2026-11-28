# Security Specification: Kenya Senior Schools Directory & Developer API

## 1. Data Invariants

1. **Identity & Email Verification**: All user-initiated writes (`users`, `updateRequests`, `apiKeys`, `keyHashes`) require an authenticated session with `request.auth.token.email_verified == true`.
2. **Self-Assigned Role Prevention**: Standard users creating `/users/{userId}` can only set `role: "developer"` and cannot create `/admins/{userId}`. Admin privileges are reserved for the bootstrapped admin email (`martin.mbuco@gmail.com` with `email_verified == true`) or existing documents in `/admins/{uid}`.
3. **PII Isolation**: Contact emails and organization metadata are isolated in `/users/{userId}/private/{docId}` and `/updateRequests/{requestId}`. Non-owners and unauthenticated users cannot read or list another user's private profile or update request.
4. **Atomic Key Synchronization (`existsAfter` / `getAfter`)**: Every `/apiKeys/{keyId}` creation must atomically create its corresponding `/keyHashes/{keyHash}` lookup document in the same `WriteBatch`, and revoking an API key must atomically mark its `/keyHashes/{keyHash}` status as `"revoked"`.
5. **Terminal State Locking**: Once an `/updateRequests/{requestId}` document moves to `"approved"` or `"rejected"`, non-admin users cannot modify it. Once an `/apiKeys/{keyId}` or `/keyHashes/{keyHash}` reaches `"revoked"`, non-admin users cannot reactivate it.
6. **Temporal & Immutable Field Integrity**: `createdAt` must equal `request.time` on creation and never change on update. `updatedAt` must equal `request.time` on both creation and update. Ownership fields (`uid`, `ownerUid`, `submitterUid`, `keyId`, `keyHash`) are immutable after creation.
7. **Zero-Enumeration Key Verification**: `/keyHashes/{keyHash}` forbids `list` (`allow list: if false`) and restricts `get` strictly to valid 64-character lowercase SHA-256 hex IDs containing zero PII.
8. **Public Directory Integrity**: `/schoolOverrides/{knecCode}` is publicly readable for real-time directory sync (`get`, `list`), but writes are strictly locked to verified Admins.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Identity Spoofing (API Key)**: Authenticated user `user_a` creates `/apiKeys/key_1` with `ownerUid: "user_b"`. -> `PERMISSION_DENIED`.
2. **Self-Assigned Admin Escalation**: Authenticated user `user_a` creates `/users/user_a` with `role: "admin"` or creates `/admins/user_a`. -> `PERMISSION_DENIED`.
3. **Shadow / Ghost Field Injection**: Authenticated user `user_a` creates `/updateRequests/req_1` with an extra `isVerifiedAdmin: true` ghost field. -> `PERMISSION_DENIED`.
4. **Email Spoofing Without Verification**: User creates a token with `email: "martin.mbuco@gmail.com"` and `email_verified: false` to write `/schoolOverrides/123456`. -> `PERMISSION_DENIED`.
5. **PII Blanket Read**: Authenticated user `user_a` calls `get` or `list` on `/users/user_b/private/profile` or lists all `/updateRequests` without `submitterUid == user_a`. -> `PERMISSION_DENIED`.
6. **Orphaned Key Write (Atomicity Bypass)**: Authenticated user `user_a` writes `/apiKeys/key_2` without atomically creating `/keyHashes/<hash>` in the same batch. -> `PERMISSION_DENIED`.
7. **Key Reactivation After Terminal Revocation**: Authenticated user `user_a` updates `/apiKeys/key_revoked` from `status: "revoked"` back to `status: "active"`. -> `PERMISSION_DENIED`.
8. **Update Request Status Shortcutting**: Submitter `user_a` creates `/updateRequests/req_2` with `status: "approved"` or updates their pending request to `status: "approved"`. -> `PERMISSION_DENIED`.
9. **Resource Poisoning (Oversized ID / String)**: User attempts `setDoc` on `/apiKeys/<1500-char-id>` or submits `reason` > 1000 chars. -> `PERMISSION_DENIED`.
10. **Value Poisoning on Allowed Update Keys**: User updates `/apiKeys/key_1` modifying `rateLimitPerMinute: 999999` or setting `status: 12345` instead of `"revoked"`. -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: User creates `/apiKeys/key_3` with backdated `createdAt` or `updatedAt` != `request.time`. -> `PERMISSION_DENIED`.
12. **Key Hash Enumeration**: Attacker or signed-in user calls `list` (`getDocs(collection(db, 'keyHashes'))`) to scrape API key hashes. -> `PERMISSION_DENIED`.
