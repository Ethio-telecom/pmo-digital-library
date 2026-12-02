# Scope: Learning Management System

Active delivery area: **Increment 4 — Assessed learning with managed enrollment**. Increments 1–3 are complete (online learning loop, e-learning media delivery, learner/catalog UI refresh). This increment adds organizational departments and manager scope; self-enrollment and approval; assessments and assignments that feed completion; downloadable PDF certificates; and product notifications for the new events.

**Build approach:** Vertical Tracer Bullets — one independently verifiable user/business outcome per slice.

## At a glance

| # | Increment | Phase | Status |
|---|-----------|-------|--------|
| A | Starter platform infrastructure (accounts, RBAC, audit, notifications infra, user/role admin) | Existing | existing |
| 1 | MVP — Online learning loop | Released | done |
| 2 | E-learning content and video delivery | Released | done |
| 3 | Learner experience and catalog UI refresh | Released | done |
| 4 | Assessed learning with managed enrollment | Current | in-progress |

## Existing / Released

### A. Starter platform infrastructure · existing
Repository-grounded, reused as-is (always included in the kit, not product requirements):

- **Identity & sessions** — Better Auth `user`, `session`, `account`, `verification` (`libs/db/src/schemas/auth-schema.ts`); login/logout/session via `apps/api/src/auth.ts`.
- **RBAC** — `role`, `permission`, `role_permission`, `user_role` (+ CASL `AppAbility`), seeded `admin` (manage all) and `user` roles (`apps/api/src/authz/permissions.ts`); `SUBJECTS` catalog in `libs/contracts/src/index.ts`; `@UsePermision` / `@Conditions()` enforcement in `apps/api/src/authz`.
- **Audit logging** — `audit` schema and `@InjectAudit()` / `this.audit?.record(...)` (`apps/api/src/audit`).
- **Notifications** — in-app + email via `NotificationDispatcher` / `MailPort`, `notification_delivery` attempts, org reminder settings, and product hooks (enrollment, results, completion, certificate) from Increment 4 S6.
- **Administration & shell** — users, roles, permissions modules; dashboard shell; web routes for settings/users, settings/roles, audit-logs, notifications, dashboard.
- **Demo domains** — Project/Task/Tag removed in Increment 1 S6.

### 1. MVP — Online learning loop · done

**Issue:** #1

**Goal:** Deliver one complete, permission-enforced learning journey — course authoring and publishing, direct employee enrollment, self-paced lesson completion with progress tracking, and automatic issuance of a verifiable certificate on completion.

**Done when:** An administrator can publish an online course with ordered modules and lessons; enroll an employee who then sees it on their learner home; the employee completes the lessons in enforced order with accurate progress; and on meeting completion requirements the employee automatically receives a certificate with a unique verification code that can be looked up — with every action authorized on the backend, and the Project/Task/Tag demo domains removed.

### 2. E-learning content and video delivery · done

**Issue:** _added by `/to-issues`_

**Goal:** Let instructors attach real learning materials — uploaded video, PDF/Word/PowerPoint documents, audio, and images — to lessons, and let enrolled learners stream video in the browser (with resume and progress) and open/download documents — served from object storage under file limits, storage quota, access control, download vs view-only rules, and media backup.

**Done when:** An instructor uploads a video and a document to a lesson; an enrolled learner streams the video with resume and threshold completion, opens documents per view-only/download rules; unsupported/oversized/over-quota uploads are rejected with deliberate 4xx; non-enrolled learners are denied at the backend; stored media is backed up.

### 3. Learner experience and catalog UI refresh · done

**Issue:** #11

**Goal:** Refresh learner home, courses list, course player, and dashboard visuals (Docebo-style cards / Canvas-style progression) without adding product capability.

**Done when:** My Learning shows course cards with progress and status filters; Courses list toggles table⇄cards; the player shows module progress, requirement indicators, prev/next, and resume cue; dashboard cards share a consistent treatment — authorization and lock rules unchanged.

## Current Increment

### 4. Assessed learning with managed enrollment · in-progress

**Issue:** #7

**Goal:** Extend the verified learning loop so organizations can structure learners into departments with manager oversight; learners can self-enroll or request enrollment with approval and prerequisite checks; courses can require assessments and assignments; completion issues a **downloadable PDF certificate**; and users receive **in-app and email notifications** for enrollment decisions, deadlines, results, and completion — proving the “managed enrollment → assessed learning → certified outcome” path end to end.

**In scope:**
- **Org structure (CAP-03, thin):** create/manage **departments** and nested **sections** (`Department → Section`); assign employees to a **section** (department inferred); designate **department managers** and **section managers**; managers may view and act on learners in their scope (nominations/approvals below). Business units, deep multi-level hierarchies beyond department→section, transfers history, and teams are deferred.
- **Enrollment workflows (CAP-08):** course setting for **self-enrollment** where permitted; **enrollment request → approval/rejection** by authorized manager or administrator; **course prerequisite** check before enrollment; keep existing **direct admin enrollment**; enrollment status/history and denial paths (duplicate active, capacity, unpublished, unmet prerequisites). Bulk enrollment, enrollment deadlines, and mandatory enrollment rules are deferred.
- **Assessments (CAP-11, thin but complete):** instructor creates an assessment on a course/lesson with **multiple-choice and true/false** (auto-grade) plus **short-answer/essay** (manual grade); configure passing score, attempt limit, and availability window; learner starts/submits attempts; objective questions auto-grade; instructor manually grades subjective answers, releases results; attempt history retained; assessment pass can be required for **course completion** alongside mandatory lessons.
- **Assignments (CAP-12, thin):** instructor creates an assignment with instructions and deadline; learner submits **text and/or file**; instructor grades and provides written feedback; late policy = reject after deadline unless a simple “allow late” flag is set; submission history retained; assignment completion can be required for course completion.
- **Certificate PDFs (CAP-15 remainder):** configurable **certificate template** (org-level defaults: title, issuer name, optional logo); on eligible completion generate a **downloadable PDF** including learner, course, completion/issue dates, certificate number, and verification code; existing verification lookup retained; revocation UI and expiry notifications deferred.
- **Product notifications (CAP-17):** in-app + **email** for enrollment approved/rejected, assignment deadline reminder (configurable lead time), assessment results published, course completed, and certificate issued; reuse existing notification store; basic templates; delivery attempt recording. SMS and full preference UI deferred.
- **RBAC / audit:** new subjects as needed (`Department`, `Assessment`, `Assignment`, and related); manager scope via `@Conditions()`; audit enrollment decisions, grading, certificate PDF issuance, and notification-triggering events.

**Out of scope (this increment):**
- Training needs, programs/learning paths, plan approval — `CAP-04`, `CAP-05`.
- Classroom/ILT, sessions, venues, attendance — `CAP-10`, `CAP-13`.
- Course discussions / evaluation questionnaires — `CAP-14`.
- Mandatory/compliance rules and exemptions — `CAP-16`.
- Reporting/analytics and new role dashboards beyond what’s needed to exercise the flows — `CAP-18`, `CAP-19`.
- Multi-organization / shared library — `CAP-22`.
- Rich question types beyond MCQ/TF/short/essay (matching, fill-in, file-in-question), question banks, randomization — later `CAP-11`.
- Weighted multi-component final grades beyond “required assessment/assignment pass for completion”; grade adjustment workflow — later.
- Adaptive video transcoding / CDN beyond Increment 2 — `CAP-23` remainder.
- MFA/SSO — `CAP-01` Should items.
- SMS notifications; full notification preference center — `CAP-17` remainder.
- Certificate revocation UI, expiry reminders — `CAP-15` remainder.
- Teams, configurable deep hierarchy beyond department→section, org profile branding beyond certificate logo — `CAP-03` / `CAP-21` remainder.

**Done when:** An administrator creates departments with sections, assigns employees to sections, and designates department and/or section managers; a learner self-enrolls in an open course or requests enrollment that a manager approves (prerequisites enforced); the learner completes required lessons, passes a required assessment (auto + manual grading with released results), and submits a graded assignment; the course completes and a **PDF certificate** is downloadable and verifiable; and the learner (and manager where relevant) receive **in-app and email** notifications for enrollment decision, results, completion, and certificate — with unauthorized and unmet-prerequisite paths denied at the backend.

**End-to-end user journey:** An administrator sets up Department A with Section S, Department Manager M and/or Section Manager Sm, and Learner L in S. An instructor publishes a course that allows self-enrollment (or requires approval), has a prerequisite course if configured, includes a required assessment and assignment, and uses the org certificate template. L self-enrolls or requests enrollment; M or Sm approves if required; L studies lessons, takes the assessment, submits the assignment; the instructor grades subjective work and releases results; when all completion requirements are met a PDF certificate is issued. Notifications fire for enrollment decision, results, completion, and certificate. Denied paths: unmet prerequisites; rejected enrollment; capacity/duplicate; non-enrolled access; results not released; incomplete requirements → no certificate.

```mermaid
flowchart LR
  A["Admin creates departments + sections;<br/>assigns learners + dept/section managers"] --> B["Instructor publishes course<br/>self-enroll / approval + assessment + assignment"]
  B --> C{"Enrollment path"}
  C -- Self-enroll allowed --> D["Learner enrolls"]
  C -- Approval required --> E["Learner requests enrollment"]
  E --> F{"Manager / admin decides"}
  F -- Reject --> X["Notified; not enrolled"]
  F -- Approve --> D
  D --> G["Learner completes lessons,<br/>assessment, assignment"]
  G --> H["Instructor grades + releases results"]
  H --> I{"All completion requirements met?"}
  I -- No --> G
  I -- Yes --> J["Course completed; PDF certificate issued"]
  J --> K["In-app + email notifications delivered"]
  C -. "prerequisites unmet / capacity / duplicate" .-> Y["Enrollment rejected"]
```

**Assumptions being validated:**
- Department → Section with department- and section-level managers is enough for first approval workflows (no deeper hierarchy yet).
- Assessment + assignment “required to complete” flags are sufficient without a full weighted gradebook.
- Existing notification infrastructure + email provider config is enough for Must-channel delivery.
- One org-level certificate template covers PDF issuance for this increment.

### Vertical slices

#### S1 — Departments and manager scope · done
**Issue:** #8

**Outcome:** An administrator can create departments, assign employees to a department, designate a department manager, and that manager can list only learners in their department; unauthorized users cannot.

**Acceptance:**
- An administrator creates/updates/lists departments; an employee can be assigned to a department (CAP-03).
- A user can be designated department manager; they can list employees in that department and are denied employees outside it (BR-010).
- Employee create/update accepts optional department; existing unique employee number rules still hold (BR-001).
- A user without department-manage permission is denied create/update (backend 403).

**Depends on:** none

**Demo / proof:** Create two departments; assign learners; as manager of Dept A list only A’s people; attempt to read Dept B’s employee → denied.

#### S1b — Sections under departments · done
**Issue:** _to be linked_

**Outcome:** Company structure is **Department → Section**. Administrators create sections under a department; employees are assigned to a section (department inferred); both department managers and section managers can list and act on learners in their scope.

**Acceptance:**
- An administrator creates/updates/lists sections under a department; section name is unique within the department (CAP-03).
- An employee is assigned to an optional **section** only; department is derived from the section (no direct employee→department assignment).
- A user designated as **department manager** can list/act on employees in any section of that department (BR-010).
- A user designated as **section manager** can list/act on employees in that section only; they cannot see employees in other sections (including other sections of the same department) unless they also manage the department.
- Enrollment approval uses the same combined manager scope (BR-010).
- A user without section-manage permission is denied create/update (backend 403).

**Depends on:** S1

**Demo / proof:** Create Dept A with sections S1 and S2; assign learners; as section manager of S1 list only S1; as department manager of A list S1+S2; cross-section/cross-dept reads denied.

#### S2 — Self-enrollment, approval, and prerequisites · done
**Issue:** #9

**Outcome:** A published course can allow self-enrollment or require approval; learners can request or self-enroll; managers/admins approve or reject; course prerequisites block enrollment until satisfied; direct admin enrollment remains.

**Acceptance:**
- Course settings include enrollment mode (`open` self-enroll / `approval` / `invite-only` direct) and optional prerequisite course(s) (CAP-08, CAP-06).
- On `open`, an eligible learner self-enrolls into Active; on `approval`, a request becomes PendingApproval until a department manager or admin approves (Active) or rejects (Rejected) (enrollment lifecycle).
- Enrollment is rejected when prerequisites are unmet, capacity is exceeded, the course is unpublished, or a duplicate active enrollment exists (BR-003, BR-026).
- Manager approval is limited to learners in their department (BR-010); admins may approve any.
- Learner home shows requested/active enrollments appropriately; non-enrolled learners still cannot open course content (BR-004).

**Depends on:** S1

**Demo / proof:** Self-enroll into an open course; request enrollment into an approval course and approve as manager; attempt enrollment with unmet prerequisite → rejected; invite-only course rejects self-enroll.

#### S3 — Assessments: author, attempt, auto-grade, manual grade, release · done
**Issue:** #10

**Outcome:** An instructor authors an assessment with objective and subjective questions; an enrolled learner attempts it within the window; objective items auto-grade; the instructor manually grades the rest, releases results; attempt history is kept; a required assessment gate can block course completion until passed.

**Acceptance:**
- Instructor creates an assessment on a course (or lesson) with MCQ/true-false and short-answer/essay items, marks, passing score, max attempts, and availability window (CAP-11).
- Enrolled learner starts and submits an attempt; timeout or window end auto-submits when configured; prior attempts are retained separately (BR-015).
- Objective questions auto-grade; subjective questions require instructor grading before the attempt is fully Graded (BR-007).
- Instructor releases results; learner sees score/pass-fail per configured rules; unreleased results are not shown as final.
- Course completion requirements may include “pass this assessment”; unmet → enrollment stays Active and no certificate (BR-005, BR-006, BR-008).
- Non-enrolled users cannot start attempts (403).

**Depends on:** S2

**Demo / proof:** Publish a course with a required quiz (mix of auto + essay); learner submits; instructor grades essay and releases; failing score blocks completion; passing + lessons complete allows completion path.

#### S4 — Assignments: create, submit, grade, feedback · done
**Issue:** #11

**Outcome:** An instructor creates an assignment; an enrolled learner submits text and/or a file before the deadline; the instructor grades with written feedback; a required assignment can gate course completion.

**Acceptance:**
- Instructor creates an assignment with instructions, deadline, max marks, accepted file types/size (aligned with media limits), and optional allow-late flag (CAP-12).
- Enrolled learner submits text and/or file; updates allowed before deadline when permitted; late submit rejected unless allow-late (CAP-12).
- Instructor reviews, assigns a grade, and provides written feedback; submission status tracked; history retained.
- Course completion may require a submitted/graded assignment per configuration (BR-005).
- Non-enrolled users cannot submit (403); file-type/size validation returns deliberate 4xx (BR-019).

**Depends on:** S3

**Demo / proof:** Create a required assignment; learner submits a PDF; instructor grades with feedback; course completion waits until assignment requirements are met together with lessons/assessment.

#### S5 — Certificate PDF template and download · done
**Issue:** #12

**Outcome:** Administrators configure an organization certificate template; on eligible completion the learner downloads a PDF certificate that includes identity, course, dates, number, and verification code; public verification still works.

**Acceptance:**
- Admin configures template fields (title, issuer name, optional logo) used for newly issued certificates (CAP-15).
- On eligible completion, certificate issuance includes a generated **PDF** the learner can download; PDF shows learner name, course, completion/issue dates, certificate number, and verification code (CRT-005).
- Verification-by-code still returns valid details for issued certificates (existing behavior).
- Ineligible learners still receive no certificate (BR-008); ordinary users cannot alter issuance records (BR-016).

**Depends on:** S3, S4

**Demo / proof:** Complete a course that required lessons + assessment + assignment → download PDF certificate → verify code on the public verification view.

#### S6 — Product notifications for enrollment, results, completion · done
**Issue:** #13

**Outcome:** Learners and managers receive in-app and email notifications for enrollment decisions, assessment results published, assignment deadline reminders, course completion, and certificate issuance, with delivery attempts recorded.

**Acceptance:**
- Events trigger in-app notifications and email: enrollment approved/rejected, assessment results published, assignment deadline reminder (lead time configurable at org or assignment level), course completed, certificate issued (CAP-17).
- Notification records show delivery attempt status; temporary email failures can be retried without duplicating the business event.
- Manager receives enrollment-request notification for learners in their department; learner receives decision and results/completion/certificate notices.
- Users without email still get in-app notifications; missing email provider config fails soft for email only (in-app still works).

**Depends on:** S2, S3, S4, S5

**Demo / proof:** Request enrollment → manager notified → approve → learner notified; publish results → learner notified; approach assignment deadline → reminder; complete course → completion + certificate emails/in-app appear.

## Deferred

Deferred capabilities/requirements from `docs/product/prd.md` not selected for Increment 4 (by PRD ID):

- `CAP-01` Should — MFA, SSO; multiple roles per user if not already enabled.
- `CAP-03` remainder — divisions/branches/teams, deep configurable hierarchy beyond department→section, historical assignments, org profile beyond department.
- `CAP-04` Training programs, learning paths, plans, program approval.
- `CAP-05` Training needs / competency framework.
- `CAP-06` remainder — categories depth, multiple instructors, review/publish approval, version history, public/private/restricted visibility matrix, availability periods, inactive status polish beyond what’s needed for enrollment modes.
- `CAP-07` remainder — external embeds, content version history, publish preview.
- `CAP-08` remainder — bulk enrollment, enrollment deadlines, mandatory enrollment rules (see `CAP-16`).
- `CAP-09` remainder — learning-hours analytics; discussion entry points wait on `CAP-14`.
- `CAP-10`–`CAP-13` — classroom/ILT, virtual session logistics depth, attendance thresholds (virtual meeting links remain Should/later).
- `CAP-11` remainder — matching/fill-in/file questions, question banks, randomization, full weighted gradebook, grade-adjustment workflow UI.
- `CAP-12` remainder — resubmission workflows beyond simple update-before-deadline.
- `CAP-14` Course evaluation questionnaires and discussion forums.
- `CAP-15` remainder — revocation UI, expiry reminders, per-course template overrides.
- `CAP-16` Mandatory/compliance training and exemptions.
- `CAP-17` remainder — SMS, full preference center, exhaustive event catalog.
- `CAP-18`–`CAP-19` Reporting/analytics and expanded role dashboards.
- `CAP-20` — infrastructure reused; no dedicated audit-product UI work in this increment.
- `CAP-21` System branding/settings beyond certificate template and notification lead time.
- `CAP-22` Multi-organization and shared course library.
- `CAP-23` remainder — adaptive transcoding, CDN beyond storage origin.

## Product Learnings

- None yet — record durable learnings from real user feedback here as they emerge.
