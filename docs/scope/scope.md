# Scope: Corporate Learning Management System

Active delivery area: **Increment 2 — E-learning content and video delivery**. Increment 1 (MVP — Online learning loop) is complete: course authoring → enrollment → text-lesson completion → verifiable certificate. This increment adds the media layer that makes it a full e-learning module — uploaded video, documents, audio, and images attached to lessons; in-browser video streaming with resume and progress; downloadable vs view-only materials; and real object storage with file limits, storage quota, access control, and backup. Assessments, classroom, compliance, multi-organization, and org structure follow in later increments.

**Build approach:** Vertical Tracer Bullets — one independently verifiable user/business outcome per slice.

## At a glance

| # | Increment | Phase | Status |
|---|-----------|-------|--------|
| A | Starter platform infrastructure (accounts, RBAC, audit, notifications, user/role admin) | Existing | existing |
| 1 | MVP — Online learning loop | Released | done |
| 2 | E-learning content and video delivery | Current | in-progress |
| 3 | Learner experience and catalog UI refresh | Next | planned |

## Existing / Released

### A. Starter platform infrastructure · existing
Repository-grounded, reused as-is (always included in the kit, not product requirements):

- **Identity & sessions** — Better Auth `user`, `session`, `account`, `verification` (`libs/db/src/schemas/auth-schema.ts`); login/logout/session via `apps/api/src/auth.ts`.
- **RBAC** — `role`, `permission`, `role_permission`, `user_role` (+ CASL `AppAbility`), seeded `admin` (manage all) and `user` roles (`apps/api/src/authz/permissions.ts`); `SUBJECTS` catalog in `libs/contracts/src/index.ts`; `@UsePermision` / `@Conditions()` enforcement in `apps/api/src/authz`.
- **Audit logging** — `audit` schema and `@InjectAudit()` / `this.audit?.record(...)` (`apps/api/src/audit`).
- **Notifications** — in-app notification store and module (`apps/api/src/notifications`, `notification-schema.ts`). Infrastructure reused; product notifications are deferred (see Deferred).
- **Administration & shell** — users, roles, permissions modules; dashboard shell; web routes for settings/users, settings/roles, audit-logs, notifications, dashboard.
- **Demo domains (to be replaced)** — `Project`, `Task`, `Tag` schemas, API modules, web features, `SUBJECTS`, and seed data. These are examples, not product requirements; removed in S6.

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

## Current Increment

### 2. E-learning content and video delivery · in-progress

**Issue:** _added by `/to-issues`_

**Goal:** Let instructors attach real learning materials — uploaded video, PDF/Word/PowerPoint documents, audio, and images — to lessons, and let enrolled learners stream video in the browser (with resume and progress) and open/download documents — all served from real object storage under file-type/size limits, a per-organization storage quota, backend access control, download vs view-only rules, and media backup — so the platform becomes a complete e-learning module instead of text-only lessons.

**In scope:**
- **Learning resources** (CAP-07): upload PDF/PowerPoint/Word, audio, and images to a course/lesson; each resource carries a name, type, and a **download-allowed vs view-only** flag. Bytes live in object storage; the database keeps metadata and the object key. Instructors can list, name, **replace, and remove** resources.
- **Video lessons** (CAP-07 + CAP-09 + CAP-23): attach one **video** to a lesson (single video per lesson this increment); **stream in-browser** via HTTP range/segmented delivery with play/pause/seek/volume/fullscreen; **restore the learner's last playback position**; **track viewing progress** and complete the video lesson at a configured threshold; surface **subtitles and multiple resolutions when the source provides them**. View-only media is never downloadable.
- **Learner content player** (CAP-09): a lesson shows its video and/or attached resources; the learner opens or downloads per the view-only vs download rule; content is served only to authorized, enrolled learners via backend-checked, time-limited access.
- **Authoring safety** (CAP-07 + BR-017): instructors replace/remove media on draft courses; media changes are restricted once a course has enrollments so historical completion evidence is never silently altered.
- **Storage & delivery foundation** (CAP-23): S3-compatible object storage, presigned upload/download or a gated streaming endpoint, file-type allowlist + per-file size limit, **per-organization storage quota**, and media **backup**.
- **RBAC** reuse: resource/video authoring under `Course` update; learner read gated by own `Enrollment` via `@Conditions`; audit of upload/replace/remove and video-progress milestones.

**Out of scope (this increment):**
- Quizzes, exams, assignments, grading — `CAP-11`, `CAP-12`.
- Course discussions / instructor interaction threads — `CAP-14`.
- **Adaptive transcoding** to generated renditions and CDN wiring beyond the storage origin (pass-through streaming of pre-encoded sources only).
- External embeds (YouTube/Vimeo) — `CNT-004`; content version history — `CNT-010`; publish preview — `CNT-009`.
- Multi-organization isolation and shared course library — `CAP-22` (org-scoped storage/quota tables are laid down, but the increment runs single-organization).
- Classroom/ILT, attendance, assessments, reporting, notifications, org structure — `CAP-03`, `CAP-04`, `CAP-05`, `CAP-10`, `CAP-11`, `CAP-12`, `CAP-13`, `CAP-16`, `CAP-17`, `CAP-18`, `CAP-19`.

**Done when:** An instructor uploads a video and a document to a lesson; an enrolled learner opens the lesson, streams the video with controls and no download for view-only, seeks and later **resumes at the saved position**, watched progress is tracked and the **video lesson completes at the threshold**; a view-only document cannot be downloaded while a download-allowed one can; unsupported/oversized uploads and uploads exceeding the org storage quota are rejected with deliberate 4xx; a non-enrolled learner is denied content at the backend; and stored media is backed up.

**End-to-end user journey:** An instructor opens a course, uploads a video and a PDF to a lesson (setting download vs view-only), and publishes. An enrolled employee opens the lesson, streams the video in-browser, pauses and later returns to **resume at the saved position**; watching past the threshold marks the video lesson complete and advances progress; they open the attached PDF according to its view-only/download rule. Denied paths: a non-enrolled learner gets 403/empty on content; an unsupported or oversized file is rejected; an organization over its storage quota cannot upload.

```mermaid
flowchart LR
  A["Instructor uploads video + PDF to a lesson<br/>(set download vs view-only)"] --> B["Instructor publishes course"]
  B --> C["Enrolled learner opens the lesson"]
  C --> D["Learner streams video in-browser<br/>play / pause / seek / fullscreen"]
  D --> E["Player saves last position; on return, resumes there"]
  E --> F{"Watched past completion threshold?"}
  F -- No --> D
  F -- Yes --> G["Video lesson marked complete; course progress advances"]
  C --> H["Learner opens attached document<br/>download or view-only per flag"]
  C -. "not enrolled / not authorized" .-> X["Denied: 403 / no content"]
  A -. "unsupported / oversized / over quota" .-> Y["Upload rejected (4xx)"]
```

### Vertical slices

#### S1 — Media storage foundation and learning resources · done
**Issue:** _added by `/to-issues`_

**Outcome:** An instructor uploads a document/audio/image resource to a course lesson; an enrolled learner opens it; a view-only resource cannot be downloaded while a download-allowed one can; storage is real object storage behind a gated, backend-authorized download.

**Acceptance:**
- An instructor uploads a PDF, PowerPoint, Word, audio, or image resource to a lesson; it persists (bytes in object storage, metadata in the DB) and appears in the lesson's resource list (CNT-003).
- An enrolled learner can open a resource; a **download-allowed** resource is retrievable and a **view-only** resource is not exposed as a direct-download source (BR-020).
- A non-enrolled learner and an unauthorized user are denied resource access at the backend (403), not just hidden in the UI (BR-004, BR-021).
- Upload is validated against the file-type allowlist and per-file size limit; unsupported or oversized files are rejected with a deliberate 4xx (BR-019).
- Download/stream URLs are time-limited/authorized; audit records resource upload (and later replace/remove).

**Depends on:** none

**Demo / proof:** Upload a PDF and an image to a lesson; as an enrolled learner open the PDF (download) vs the view-only image (no download); as a non-enrolled user confirm 403 on the resource endpoint; upload a `.exe` and confirm 4xx rejection.

#### S2 — Video lessons with in-browser streaming · done
**Issue:** _added by `/to-issues`_

**Outcome:** An instructor attaches a video to a lesson and an enrolled learner plays it inside the LMS with standard playback controls (no download), including subtitles and resolution options when the source provides them.

**Acceptance:**
- An instructor uploads a video to a lesson and can replace/remove it on a draft course; the video is stored in object storage and recorded on the lesson (CAP-07).
- An enrolled learner plays the video in-browser via a streamed endpoint (HTTP range) with play, pause, seek, volume, and fullscreen controls; no full-download link is exposed for a view-only video (CAP-09, BR-021).
- Subtitles/captions render and alternative resolutions are selectable when the source provides them; absent tracks are simply not shown.
- A non-enrolled learner cannot stream the video (403); a learner cannot stream a video not belonging to an enrolled course.
- Video upload obeys the file-type allowlist and size limit from S1; audit records video upload/replace.

**Depends on:** S1

**Demo / proof:** Upload an MP4 to a lesson, publish, enroll; as the learner play/pause/seek/fullscreen the video in the browser with no download option; toggle a subtitle track and a resolution option when present; confirm a non-enrolled user gets 403 on the stream endpoint.

#### S3 — Video resume, viewing progress, and lesson completion · done
**Issue:** _added by `/to-issues`_

**Outcome:** The learner's playback position is remembered and restored, viewing progress is tracked, and the video lesson is marked complete once the configured watch threshold is met, advancing course progress.

**Acceptance:**
- While playing, the system records the learner's last playback position per (enrollment, lesson); on reopening, the player resumes at or near that position (LRN-004).
- Viewing progress (watched position / percent) is persisted and reflected in lesson progress (LRN-007).
- When watched progress crosses the configured threshold, the video lesson is marked complete (timestamped) and course progress updates; optional/sequential rules from increment 1 still apply (CNT-007, LRN-005).
- Completing video lessons toward course completion integrates with the existing completion/certificate flow (mandatory video lessons count like other mandatory lessons).
- A learner cannot record progress against another learner's enrollment (BR-004).

**Depends on:** S2

**Demo / proof:** Play partway, close, reopen → resumes at the saved position; watch past the threshold → the video lesson shows complete and overall progress rises; complete all mandatory lessons → course completes and a certificate issues as before.

#### S4 — Storage limits, quota, backup, and access hardening · done
**Issue:** _added by `/to-issues`_

**Outcome:** Uploads enforce per-organization storage quota in addition to type/size limits, administrators can see quota usage, stored media is backed up, and content delivery/authorization is hardened against direct access and view-only leakage.

**Acceptance:**
- A per-organization storage quota is enforced: an upload that would exceed the quota is rejected with a deliberate 4xx and a clear message; quota usage is queryable/visible (BR-022).
- File-type allowlist and per-file size limits are applied uniformly to every upload path (resource + video) with consistent error responses (BR-019).
- Media backup is configured and documented (object-storage backup on the platform schedule with encryption/restore), meeting the platform backup targets (see Backup and DR).
- Access hardening: view-only content never exposes a directly downloadable source; delivery URLs are authenticated and time-limited; the e2e scenario proves a non-privileged/unassigned user is denied (BR-021).

**Depends on:** S1, S2, S3

**Demo / proof:** Fill the org quota with uploads then confirm the next upload is rejected with a clear 4xx and visible usage; confirm both a document and a video hit the same type/size errors; show the backup configuration; run the e2e denial scenario.

## Planned Increment

### 3. Learner experience and catalog UI refresh · planned

**Issue:** #11

**Goal:** Make the existing LMS surfaces feel like Docebo — card-first, airy, with prominent progress — while borrowing Moodle/Canvas course structure for navigation, **without adding any new capability**. This is a UI/UX pass over data and authorization the app already has; no API or schema changes. Reference and guardrails: [Design references](../design/ui-references.md).

**In scope:**
- **Learner home cards** (`features/learning/learning-home.tsx`): Docebo-style course cards with title, code, progress bar, status badge, and a Continue/Review action, plus Moodle-style status filter chips (All / In progress / Completed) filtering the enrolled list client-side.
- **Courses list card view** (`features/courses/*`): an additive table ⇄ cards display toggle on the server-paginated Courses list, reusing the existing query state. The admin table stays the default.
- **Course player structure** (`features/learning/learning-course.tsx`): Canvas-style module progression — per-module progress in the outline, requirement indicators per lesson, previous/next lesson navigation, and an explicit resume cue — with lock/completion semantics unchanged.
- **Dashboard visual consistency** (`features/dashboard/*`): consistent Docebo-style card treatment (padding, radius, eyebrow labels, single accent) across stat and chart cards.
- **Adherence:** teal token system only (`--primary #255a66`, neutral grays, existing status colors); reuse `Card`, `Badge`, `ProgressBar`, `EmptyState`; accessibility (`role="progressbar"`, aria-labels on locked items); all copy via `t()`.

**Out of scope (this increment):**
- Any new product capability — quizzes/assignments/grading, discussions/forums, external embeds, gamification/badges/leaderboards, certificate PDFs, product notifications, org structure, multi-organization, adaptive transcoding.
- New palette/branding (no Docebo navy/coral); API endpoint or data-model changes; a separate learner catalog route (decision: card toggle on the existing list).
- Changing the admin Courses `DataTable` as the default list; weakening the enrollment structural/media lock.

**Done when:** A learner sees course cards with progress and can filter by status on My Learning; an authorized user can switch the Courses list between table and cards while pagination/search/filter/sort keep working from the same query state; the course player shows per-module progress, per-lesson requirement indicators, previous/next navigation, and a clear resume cue without bypassing lock/sequential rules; and the dashboard cards share a consistent treatment — all using only the existing teal tokens with existing authorization preserved. Build, typecheck, and unit tests pass, and the LMS e2e journey still passes.

**End-to-end user journey:** A learner opens My Learning and sees enrolled courses as cards with progress bars, filters to "In progress", and opens one; in the player the outline shows module progress and requirement chips, and Previous/Next plus a resume cue move them through lessons under the same lock rules as before. An administrator switches the Courses list to the card view, filters and pages without losing state, and returns to the table. Denied paths are unchanged: access control and the enrollment lock behave exactly as today.

### Vertical slices

#### S1 — Learner home cards and status filters · done
**Issue:** #12

**Outcome:** The learner's My Learning home renders enrolled courses as cards with a progress bar, status badge, and a primary Continue/Review action, plus status filter chips that filter the list.

**Acceptance:**
- Each enrolled course appears as a card showing title, code, a progress bar, and an Active/Completed status badge.
- Filter chips (All / In progress / Completed) filter the list client-side; labels/counts are accurate and a filtered empty state uses `EmptyState`.
- Continue/Review opens the course player as today; `ProgressBar` is reused; all copy goes through `t()`; progress bars and controls are accessible.

**Depends on:** none

**Demo / proof:** As a learner with mixed enrollments, view cards with progress, filter by status, and open a course; confirm the filtered empty state appears when a status has no courses.

#### S2 — Courses list card view · planned
**Issue:** #13

**Outcome:** The Courses list can be shown as cards as well as the existing table; the table remains the default and server pagination/search/filter/sort are preserved in both.

**Acceptance:**
- A display toggle switches the list between the table and a card view; the choice persists (session or route search param).
- Cards show code, title, status/delivery badges, and capacity; selecting a card opens the course detail.
- Pagination, search, filters, and sort keep working from the same query state in both views — no second data source.
- Add/edit actions and row actions remain gated by `Can I="update" a="Course"`; the admin table is unchanged by default.

**Depends on:** none

**Demo / proof:** Switch the Courses list to cards, page/filter/search, and open a course; switch back to the table and confirm the same state and admin behavior.

#### S3 — Course player structure (Moodle/Canvas progression) · planned
**Issue:** #14

**Outcome:** The learner course player shows per-module progress, per-lesson requirement indicators, previous/next lesson navigation, and an explicit resume cue — without changing lock or completion semantics.

**Acceptance:**
- Module headers in the outline show progress (e.g., "3 / 5 lessons").
- Lesson items show Mandatory/Optional (and Sequential) indicators plus a locked state with `aria-label`.
- Previous/Next controls move between lessons, disable at the bounds, and cannot bypass lock/sequential rules.
- On open, the player resumes at the first incomplete unlocked lesson with a visible "resuming where you left off" cue.
- Completion actions and the progress header remain unchanged and accurate.

**Depends on:** none

**Demo / proof:** Open an in-progress course: outline shows module progress and requirement chips, Previous/Next move through lessons (blocked where locked), and the player resumes at the last unlocked incomplete lesson.

#### S4 — Dashboard visual consistency · planned
**Issue:** #15

**Outcome:** Dashboard stat and chart cards adopt a consistent Docebo-style treatment (padding, radius, label hierarchy, single accent) without changing data or chart color tokens.

**Acceptance:**
- Section cards and chart cards share consistent padding, radius, and label hierarchy (eyebrow-style descriptions, one accent).
- Charts keep the existing grayscale `--chart-*` tokens (no palette change).
- No data or API changes; loading and empty states remain intact.

**Depends on:** none

**Demo / proof:** Open the dashboard and confirm stat and chart cards share a consistent treatment, data is unchanged, and charts render with the existing tokens in light and dark mode.

## Deferred

Deferred capabilities/requirements from `docs/product/prd.md` not selected for this increment (by PRD ID):

- `CAP-03` Organizational structure — no org hierarchy needed for a thin single-course loop.
- `CAP-04` Training programs & plans · `CAP-05` Training needs assessment — administration-layer capabilities, not required to prove learner value.
- `CAP-06` remainder — categories (CRS-003), multiple instructors (CRS-005), course prerequisites (CRS-007), review/publish approval (CRS-010), version history (CRS-011); only create/publish/online/completion are in S2.
- `CAP-07` remainder — external embeds (CNT-004), content version history (CNT-010), preview (CNT-009); uploads of video/documents/audio/images, multiple resources per lesson, and download-vs-view-only now ship in Increment 2.
- `CAP-08` remainder — self-request (ENR-001), nomination (ENR-002), configurable approval (ENR-004), prerequisite validation (ENR-007), mandatory enrollment (ENR-008), enrollment notifications (ENR-009); S3 uses direct assignment.
- `CAP-09` remainder — in-browser video streaming, last-position resume, and viewing progress now ship in Increment 2 (with `CAP-23`); assessment-driven progress stays with `CAP-11`.
- `CAP-10`–`CAP-14` — classroom/ILT, attendance, assessments, assignments, evaluations (later increments). `CAP-14` course discussions and instructor interaction are also deferred.
- `CAP-15` remainder — configurable templates (CRT-002), PDF download (CRT-005), expiry notifications (CRT-008), revocation workflow (CRT-007 partial); S5 issues and verifies only.
- `CAP-16` Mandatory/compliance training — later increment.
- `CAP-17` Notifications — product email/in-app events deferred; reusable infrastructure retained.
- `CAP-18`–`CAP-19` Reporting and role dashboards beyond learner home — later increment.
- `CAP-20` Audit — infrastructure reused (events recorded); no dedicated audit UI work in this increment.
- `CAP-21` System administration/configuration, branding, integrations — later increment.
- `CAP-22` Multi-organization support (per-organization isolation, shared course library) — later increment; the MVP and Increment 2 ship single-organization.
- `CAP-23` remainder — **adaptive transcoding** to generated renditions and CDN wiring beyond the storage origin are deferred; object storage, streaming, file limits, quota, access control, and media backup ship in Increment 2.
- `CAP-01` `Should` items — MFA (AUTH-010) and SSO (AUTH-011) deferred; existing login/RBAC reused.

## Product Learnings

- None yet — pre-implementation. Record durable learnings from real user feedback here as they emerge.
