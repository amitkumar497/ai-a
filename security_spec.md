# AMIT EDU AI — Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: No document is readable or writable unless explicitly matched and authorized.
2. **PII Isolation**: `/users/{userId}` contains `email`, `parentEmail`, and student profile data; only the authenticated owner (`request.auth.uid == userId`) or a verified admin (`isAdmin()`) may `get` or write it. List access on `/users` is strictly restricted to `isAdmin()`.
3. **No Self-Assigned Privilege**: On user creation, `role` MUST be `'student'` and `plan` MUST be `'free'`. Non-admins cannot alter `role` or `createdAt` or `uid` on update.
4. **Verified Identity**: All writes require `isSignedIn() && request.auth.token.email_verified == true`.
5. **Subcollection Parent Gate**: `/users/{userId}/savedQuestions/{questionId}`, `/users/{userId}/quizAttempts/{attemptId}`, and `/users/{userId}/learningHistory/{entryId}` require the parent `/users/{userId}` document to exist (`exists(...)`), `userId` path variable to match `request.auth.uid` (or `isAdmin()`), and `incoming().userId == userId`.
6. **Temporal Integrity**: `createdAt` on create must equal `request.time`; `updatedAt` on update must equal `request.time`.
7. **Admin-Only Catalog & Announcements**: `/courses`, `/announcements`, and `/admins` writes are strictly restricted to `isAdmin()`.
8. **Secure List Queries**: Every `allow list` rule evaluates `resource.data` or `isAdmin()`, never delegating filtering solely to the client.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated read** of `/users/student1` -> Denied.
2. **Cross-user PII read** (`student2` reading `/users/student1`) -> Denied.
3. **Self-privilege escalation on create** (`student1` creating `/users/student1` with `role: 'admin'`) -> Denied.
4. **Shadow field injection** (`student1` creating `/users/student1` with extra `ghostFlag: true`) -> Denied by `hasOnly(...)`.
5. **Role tampering on update** (`student1` updating `/users/student1` `role` from `'student'` to `'admin'`) -> Denied.
6. **Unverified email spoofing** (`email: 'amardeep989690@gmail.com'`, `email_verified: false`) trying admin read -> Denied.
7. **Orphan subcollection write** (`student1` writing `/users/student1/savedQuestions/q1` before `/users/student1` exists) -> Denied by Master Gate `exists(...)`.
8. **ID Poisoning** (`student1` writing `/users/student1/savedQuestions/bad$id!with*invalid` or >128 chars) -> Denied by `isValidId()`.
9. **Value Poisoning** (`student1` writing `question` > 2000 chars or non-integer `score`) -> Denied by `isValidSavedQuestion()` / `isValidQuizAttempt()`.
10. **Client timestamp forgery** (`student1` setting `createdAt` to a past timestamp instead of `request.time`) -> Denied.
11. **Non-admin course/announcement tamper** (`student1` writing to `/courses/c1` or `/announcements/a1`) -> Denied.
12. **Cross-user receipt scraping** (`student2` listing `/paymentReceipts` without `userId == student2` or `isAdmin()`) -> Denied by `resource.data.userId == request.auth.uid`.
