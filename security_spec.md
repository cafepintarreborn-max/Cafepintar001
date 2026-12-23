# Security Specification — Cafepintar Community Hub Firestore

## Data Invariants
1. Every `/programs/{programId}` and `/activityReports/{reportId}` document must have a valid `ownerId` matching `request.auth.uid` on creation and immutable thereafter.
2. Only verified Google accounts (`request.auth.token.email_verified == true`) may create, update, or delete records.
3. Timestamps `createdAt` and `updatedAt` must equal `request.time` on create; `createdAt` is immutable and `updatedAt` must equal `request.time` on update.
4. No arbitrary/shadow fields are allowed (`keys().hasOnly(...)`).
5. Terminal state locking: non-admin owners cannot edit a program or report after `status` reaches `'Selesai'`.
6. List queries are strictly restricted on the rule side to `ownerId == request.auth.uid || isAdmin()`.
7. All string fields enforce bounded `.size()` checks; numeric counters enforce `0 <= n <= 100000`.
8. Document IDs match `^[a-zA-Z0-9_\-]+$` with length 1–128.
9. Documentation URLs allow only empty string or `http://` / `https://` URLs.
10. `/admins/{adminId}` cannot be written from clients.

## Dirty Dozen Payloads (Must All Be Denied)
1. **Unauthenticated Create** — `POST /programs/p1` without `request.auth`.
2. **Unverified Email Create** — `request.auth.token.email_verified == false` attempting admin spoof with `cafepintarreborn@gmail.com`.
3. **Identity Spoofing** — `ownerId: "victim-uid"` when `request.auth.uid == "attacker-uid"`.
4. **Shadow Field Injection** — Valid program payload plus extra key `isApproved: true`.
5. **Client Timestamp Forgery** — `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
6. **ID Poisoning** — Document ID containing invalid characters or length > 128 chars.
7. **Invalid Enum Status** — `status: "Hacked"` outside allowlist.
8. **Negative Target Count** — `targetCount: -50` or `attendeesCount: -1`.
9. **Oversized Summary Payload** — `summary` string exceeding 2000 characters.
10. **Owner Mutation on Update** — Changing `ownerId` or `createdAt` on an existing document.
11. **Terminal State Bypass** — Non-admin modifying a document whose existing `status == 'Selesai'`.
12. **JavaScript URI Injection** — `documentationUrl: "javascript:alert(1)"`.
