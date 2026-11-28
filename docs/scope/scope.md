# Scope: Corporate Learning Management System

Active delivery area: the **MVP — Online learning loop**, the first increment. It proves the product's core value proposition with a thin but complete journey: an administrator publishes an online course, an employee is enrolled, the employee completes the lessons, and a verifiable certificate is issued on completion. Classroom, assessment, compliance, and org-structure capabilities follow in later increments.

**Build approach:** Vertical Tracer Bullets — one independently verifiable user/business outcome per slice.

## At a glance

| # | Increment | Phase | Status |
|---|-----------|-------|--------|
| A | Starter platform infrastructure (accounts, RBAC, audit, notifications, user/role admin) | Existing | existing |
| 1 | MVP — Online learning loop | Current | done |

## Existing / Released

### A. Starter platform infrastructure · existing
Repository-grounded, reused as-is (always included in the kit, not product requirements):

- **Identity & sessions** — Better Auth `user`, `session`, `account`, `verification` (`libs/db/src/schemas/auth-schema.ts`); login/logout/session via `apps/api/src/auth.ts`.
- **RBAC** — `role`, `permission`, `role_permission`, `user_role` (+ CASL `AppAbility`), seeded `admin` (manage all) and `user` roles (`apps/api/src/authz/permissions.ts`); `SUBJECTS` catalog in `libs/contracts/src/index.ts`; `@UsePermision` / `@Conditions()` enforcement in `apps/api/src/authz`.
- **Audit logging** — `audit` schema and `@InjectAudit()` / `this.audit?.record(...)` (`apps/api/src/audit`).
- **Notifications** — in-app notification store and module (`apps/api/src/notifications`, `notification-schema.ts`). Infrastructure reused; product notifications are deferred (see Deferred).
- **Administration & shell** — users, roles, permissions modules; dashboard shell; web routes for settings/users, settings/roles, audit-logs, notifications, dashboard.
- **Demo domains (to be replaced)** — `Project`, `Task`, `Tag` schemas, API modules, web features, `SUBJECTS`, and seed data. These are examples, not product requirements; removed in S6.

## Current Increment

### 1. MVP — Online learning loop · done

**Issue:** #1

**Goal:** Deliver one complete, permission-enforced learning journey — course authoring and publishing, direct employee enrollment, self-paced lesson completion with progress tracking, and automatic issuance of a verifiable certificate on completion — so the central "learning delivery" value proposition is proven end to end.

**In scope:**
- Minimal **Employee** profile linked to a `user` account (unique employee number; department/position optional and deferred), managed by authorized administrators.
- **Course** authoring for `online` delivery: unique course code, title, description, status; **modules** and **lessons** with ordered text content, mandatory/optional flag, and sequential-completion rule; publish/unpublish; archive instead of delete once enrolled.
- **Direct enrollment** of an employee into a published course, with duplicate-active-enrollment prevention, capacity enforcement, and enrollment status/history.
- **Learner home** listing enrolled courses and a course player: view modules/lessons, mark lessons complete, timestamped progress, resume, prerequisite/sequential enforcement, and course completion when all mandatory lessons are done.
- **Certificate issuance** on eligible completion with a unique certificate number and verification code, plus a **verification** lookup.
- **RBAC** reuse: new subjects (Employee, Course, Enrollment, Certificate) with role grants, including a learner role scoped to own records via `@Conditions()`.
- **Audit** of course publication, enrollment, lesson completion, and certificate issuance (existing infrastructure).

**Out of scope (this increment):**
- Organizational structure (departments/business units/positions hierarchies) — `CAP-03`.
- Training needs, plans, programs, and approval workflows — `CAP-04`, `CAP-05`.
- Classroom/instructor-led delivery, sessions, venues, attendance — `CAP-10`, `CAP-13`.
- Assessments, assignments, grading — `CAP-11`, `CAP-12`.
- Course evaluations — `CAP-14`.
- Mandatory/compliance training and exemptions — `CAP-16`.
- Product notifications (email/in-app events) — `CAP-17` (infrastructure retained but unused by the flow).
- Reporting/analytics and role-specific dashboards beyond the learner home — `CAP-18`, `CAP-19`.
- System administration/configuration, branding, integrations — `CAP-21`.
- File/object-storage content upload, PDF certificate rendering/templates, version history, prerequisites between courses, self-request/nomination enrollment, course review approval.

**Done when:** An administrator can publish an online course with ordered modules and lessons; enroll an employee who then sees it on their learner home; the employee completes the lessons in enforced order with accurate progress; and on meeting completion requirements the employee automatically receives a certificate with a unique verification code that can be looked up to confirm its validity — with every action authorized on the backend, and the Project/Task/Tag demo domains removed.

**End-to-end user journey:** An administrator authors an online course, then publishes it. The administrator enrolls an employee. The employee signs in, sees the course on their learner home, opens it, and marks lessons complete in order; the system tracks and enforces progress. When all mandatory lessons are complete, the enrollment is marked completed and a certificate with a verification code is issued automatically. Anyone can verify the certificate by its code. Denied paths: a non-enrolled learner cannot open the course; an employee without completion requirements met is not issued a certificate.

```mermaid
flowchart LR
  A["Administrator authors online course: modules + lessons"] --> B["Administrator publishes course"]
  B --> C["Administrator enrolls an employee"]
  C --> D["Employee sees the course on learner home"]
  D --> E["Employee opens lessons and marks them complete in order"]
  E --> F{"All mandatory lessons complete?"}
  F -- No --> E
  F -- Yes --> G["Enrollment completed; certificate issued with verification code"]
  G --> H["Anyone verifies the certificate by its code"]
  D -. "not enrolled / not authorized" .-> X["Denied: course access blocked"]
  F -. "requirements unmet" .-> Y["No certificate issued"]
  C -. "duplicate active enrollment" .-> Z["Enrollment rejected"]
```

### Vertical slices

#### S1 — Employee profile and learner access · done
**Issue:** #2

**Outcome:** An administrator can create an Employee profile (unique employee number) linked to an existing user account, and that user can view their own employee profile, while unauthorized users are denied.

**Acceptance:**
- An administrator creates an Employee with an employee number and a linked user; the record persists and appears in an employee list.
- Creating a second employee with the same employee number is rejected with a deliberate 4xx (BR-001).
- The linked user can read their own employee profile through the API and sees a "My profile" view in the web app.
- A user without employee-management permission is denied creating employees (backend 403) and cannot read another employee's profile.

**Depends on:** none

**Demo / proof:** Sign in as admin → create an employee for a user; a duplicate employee number is rejected. Sign in as that user → see own profile. Attempt creation as a non-privileged user → denied at the HTTP boundary.

#### S2 — Course authoring and publishing · done
**Issue:** #3

**Outcome:** An authorized author can create an online course with a unique code, add ordered modules and lessons with text content, mark lessons mandatory/optional with a sequential-completion rule, and publish it; unpublished courses are hidden from learners.

**Acceptance:**
- An authorized author creates a course with code, title, description, and `online` delivery; a duplicate course code is rejected (BR-002).
- The author adds modules and lessons in order with text content; each lesson can be mandatory or optional and can require sequential completion (CNT-001, CNT-002, CNT-005, CNT-006).
- The author publishes the course; a draft course is not visible to learners, and publishing makes it eligible for enrollment.
- A user without course-manage permission cannot create or publish a course (backend denial).

**Depends on:** none

**Demo / proof:** Create a course with two modules and several lessons, publish it; confirm the draft was not learner-visible and the published course is. Non-privileged user cannot create/publish.

#### S3 — Enrollment and learner home · done
**Issue:** #4

**Outcome:** An administrator can enroll an employee into a published course; the employee sees it on their learner home and can open it; duplicate active enrollment and capacity overflow are prevented.

**Acceptance:**
- An administrator enrolls an employee into a published course; an enrollment is created in an active status and the employee sees the course on their learner home and can open it (ENR-003, ENR-010, LRN-001, LRN-002).
- A second active enrollment for the same employee and course is rejected (BR-003, ENR-005).
- Enrolling beyond the course's configured capacity is rejected (ENR-006), and enrolling into an unpublished course is rejected.
- A learner cannot open a course they are not enrolled in or authorized for (BR-004); the learner role is scoped to own records via conditions.
- A course with an active enrollment cannot be deleted, only archived (BR-014).

**Depends on:** S1, S2

**Demo / proof:** Admin enrolls an employee; the employee signs in and sees the course on their home and opens its lesson list. Duplicate and over-capacity enrollment attempts are rejected; a non-enrolled learner is denied access.

#### S4 — Online learning progress and completion · done
**Issue:** #5

**Outcome:** An enrolled employee can consume lessons, mark them complete under sequential/prerequisite enforcement, resume where they left off, see progress, and have the course marked completed when all mandatory lessons are complete.

**Acceptance:**
- The learner opens an enrolled course and views its modules, lessons, and lesson content (LRN-002).
- The learner marks a lesson complete; progress updates and the completion is timestamped (LRN-003, LRN-008, CNT-007).
- Sequential completion is enforced: a later lesson cannot be completed before its required predecessor (LRN-005, CNT-005).
- The learner can resume from their last activity (LRN-004) and sees the course's completion requirements (LRN-006).
- When all mandatory lessons are complete, a course completion record is created and the enrollment moves to completed; optional lessons do not block completion (BR-005).
- A learner cannot mark lessons complete in a course they are not enrolled in (BR-004).

**Depends on:** S3

**Demo / proof:** Complete lessons in order (an out-of-order attempt is blocked), watch progress rise, resume after reload, and confirm completing the mandatory lessons marks the course completed.

#### S5 — Certificate issuance and verification · done
**Issue:** #6

**Outcome:** On eligible completion, the system issues a certificate with a unique number and verification code; anyone can verify a certificate by its code; ineligible learners receive none.

**Acceptance:**
- On eligible completion, a certificate is issued automatically with a unique certificate number and verification code, recording learner, course, completion date, and issue date (CRT-001, CRT-003, CRT-004).
- A verification page/endpoint returns the certificate's valid details for a known code and a clear "not found / invalid" result for an unknown code (CRT-006).
- A learner whose completion requirements are unmet is not issued a certificate (BR-008).
- Certificate issuance is retained as history and cannot be altered by ordinary users (CRT-007, BR-016); revocation, PDF export, and templates are deferred.

**Depends on:** S4

**Demo / proof:** Complete the final mandatory lesson → a certificate is auto-issued; verify its code to see valid details; an unknown code returns invalid; a not-yet-eligible learner has no certificate.

#### S6 — Replace starter demo domains · done
**Issue:** #7

**Outcome:** The Project/Task/Tag demo domains are removed and navigation, search, dashboard, empty states, permission subjects, and seed reflect only the LMS product; the LMS journey is the verified browser scenario.

**Acceptance:**
- Project/Task/Tag routes, API modules, web features, schemas, `SUBJECTS` entries, and demo seed data are removed with no dangling references; build, typecheck, and unit tests pass.
- Sidebar, global search, and dashboard counts reflect Courses, Enrollments, Certificates, and Employees instead of demo concepts; empty states are product-appropriate.
- The browser e2e scenario covers the LMS journey (publish → enroll → learn → certificate) plus a critical access boundary (a non-privileged/unassigned user is denied).
- The seed creates role-appropriate LMS users; account, session, role, permission, and user-administration infrastructure is preserved.

**Depends on:** S1, S2, S3, S4, S5

**Demo / proof:** The running app shows only LMS navigation; the LMS e2e journey and denial scenario pass; a search confirms no Project/Task/Tag product references remain.

## Deferred

Deferred capabilities/requirements from `docs/product/prd.md` not selected for this increment (by PRD ID):

- `CAP-03` Organizational structure — no org hierarchy needed for a thin single-course loop.
- `CAP-04` Training programs & plans · `CAP-05` Training needs assessment — administration-layer capabilities, not required to prove learner value.
- `CAP-06` remainder — categories (CRS-003), multiple instructors (CRS-005), course prerequisites (CRS-007), review/publish approval (CRS-010), version history (CRS-011); only create/publish/online/completion are in S2.
- `CAP-07` remainder — file/object-storage uploads (CNT-003), downloadable/view-only materials, instructor replace/remove of materials, external embeds (CNT-004), multiple resources per lesson (CNT-008), content version history (CNT-010), preview (CNT-009); S2 uses text lesson content. Video/document storage and streaming specifics are defined in `CAP-23` (see below).
- `CAP-08` remainder — self-request (ENR-001), nomination (ENR-002), configurable approval (ENR-004), prerequisite validation (ENR-007), mandatory enrollment (ENR-008), enrollment notifications (ENR-009); S3 uses direct assignment.
- `CAP-09` remainder — in-browser video streaming with playback controls, last-position resume, video completion/viewing progress, and subtitles/multiple resolutions (core e-learning module requirements, with `CAP-23`); S4 tracks text-lesson completion only.
- `CAP-10`–`CAP-14` — classroom/ILT, attendance, assessments, assignments, evaluations (later increments). `CAP-14` course discussions and instructor interaction are also deferred.
- `CAP-15` remainder — configurable templates (CRT-002), PDF download (CRT-005), expiry notifications (CRT-008), revocation workflow (CRT-007 partial); S5 issues and verifies only.
- `CAP-16` Mandatory/compliance training — later increment.
- `CAP-17` Notifications — product email/in-app events deferred; reusable infrastructure retained.
- `CAP-18`–`CAP-19` Reporting and role dashboards beyond learner home — later increment.
- `CAP-20` Audit — infrastructure reused (events recorded); no dedicated audit UI work in this increment.
- `CAP-21` System administration/configuration, branding, integrations — later increment.
- `CAP-22` Multi-organization support (per-organization isolation, shared course library) — later increment; the MVP ships single-organization.
- `CAP-23` Video and content storage/streaming/limits/quotas/backup — later increment; the MVP uses text lesson content with no uploads.
- `CAP-01` `Should` items — MFA (AUTH-010) and SSO (AUTH-011) deferred; existing login/RBAC reused.

## Product Learnings

- None yet — pre-implementation. Record durable learnings from real user feedback here as they emerge.
