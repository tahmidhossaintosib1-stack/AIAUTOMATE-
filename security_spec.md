# Security Specification — FLOWX AUTOMATE

## Data Invariants
1. All top-level documents belong strictly to their authenticated, email-verified `ownerId` (or `uid` matching `userId` in `/users/{userId}`).
2. No user can read, list, update, or delete another user's workflows, execution logs, webhooks, API presets, schedules, or audit logs.
3. Document IDs are validated with `^[a-zA-Z0-9_-]+$` and bounded to `<= 128` characters.
4. `ownerId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. No raw OAuth tokens or API keys are stored in Firestore; all secrets remain encrypted server-side in `.flowx-vault.json`.

## Dirty Dozen Adversarial Payloads
1. Cross-tenant workflow read: `get /workflows/other_user_wf` -> PERMISSION_DENIED
2. Unbounded list scraping: `list /workflows` without `where('ownerId', '==', auth.uid)` -> PERMISSION_DENIED
3. Owner spoofing on create: `{ ownerId: 'victim_uid', ... }` -> PERMISSION_DENIED
4. Shadow field injection: `{ ownerId: auth.uid, ..., isAdmin: true }` -> PERMISSION_DENIED
5. Owner mutation on update: changing `ownerId` -> PERMISSION_DENIED
6. Timestamp backdating: `{ createdAt: Timestamp(2020-01-01) }` -> PERMISSION_DENIED
7. Unverified email write: `auth.token.email_verified == false` -> PERMISSION_DENIED
8. Resource exhaustion ID poisoning: `docId` of 500 chars -> PERMISSION_DENIED
9. Unbounded array injection: `nodes` with 200 items -> PERMISSION_DENIED
10. PII leak on `/users/{otherUid}` -> PERMISSION_DENIED
11. Execution log tampering: updating terminal `executions/{id}` -> PERMISSION_DENIED
12. Audit log tampering/deletion: updating or deleting `auditLogs/{id}` -> PERMISSION_DENIED
