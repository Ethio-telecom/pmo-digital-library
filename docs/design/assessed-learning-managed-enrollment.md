# Design: Assessed learning with managed enrollment

**Status:** approved
**Scope:** [Increment 4 — Assessed learning with managed enrollment](../scope/scope.md)

## Approach

Extend the existing NestJS learning domain the same way Increment 1–2 did: one module per bounded resource (`departments`, expand `employees` / `courses` / `enrollments`, new `assessments`, `assignments`, expand `certificates` + `notifications`), each with `@UsePermision` / `@Conditions`, `AuthzService.assert`, `db.transaction`, `@InjectAudit()`, and `apiError` 4xx. Persistence stays in Drizzle schemas with additive migrations. Completion and certificate issuance remain owned solely by `EnrollmentsService` (the single writer of `enrollment.status` and certificate rows), now consulting assessment/assignment pass gates. Media uploads for assignment files reuse the Increment 2 `StoragePort`. In-app notifications reuse `NotificationsService.create`; email is a new `MailPort` beside it. Web features follow list/detail and learning-player patterns under `apps/web/src/features/*`.

Existing patterns reused and not redesigned: shared `employee.id = user.id`, CASL ability loading with `${user.id}` interpolation, `conditionToSql` flat-column filters, course structure lock once enrollments exist, lesson/video completion transaction, certificate unique number/code issuance helpers, presigned object storage.

## Data model

Additive changes across `learning-schema.ts` (and small satellite schemas if preferred for assessments/assignments). One or more generated migrations via `pnpm db:generate`; review enum alters and partial unique index rewrites carefully (Postgres enum add is additive; widening the enrollment partial unique index requires drop/recreate).

```ts
// --- Org (S1 / S1b) ---
department(id PK, name text NOT NULL, managerId text NULL REFERENCES employee(id) ON DELETE SET NULL,
  createdAt, updatedAt)
  unique department_name_uidx(name)   // org-scoped later with CAP-22

section(id PK, departmentId NOT NULL REFERENCES department(id) ON DELETE CASCADE,
  name text NOT NULL, managerId text NULL REFERENCES employee(id) ON DELETE SET NULL,
  createdAt, updatedAt)
  unique section_department_name_uidx(departmentId, name)
  index section_department_idx(departmentId)

employee += sectionId text NULL REFERENCES section(id) ON DELETE SET NULL
  index employee_section_idx(sectionId)
  // Department is inferred via section.departmentId (no employee.departmentId).

// --- Course enrollment settings (S2) ---
enrollmentMode = pgEnum("enrollment_mode", ["open", "approval", "invite_only"])
course += enrollmentMode NOT NULL DEFAULT 'invite_only'
// Existing admin POST /enrollments remains the invite_only path.

coursePrerequisite(id PK, courseId NOT NULL REFERENCES course(id) ON DELETE CASCADE,
  prerequisiteCourseId NOT NULL REFERENCES course(id) ON DELETE RESTRICT,
  createdAt)
  unique course_prereq_uidx(courseId, prerequisiteCourseId)
  // Reject self-reference and cycles in service (simple: no path where A requires A).

enrollmentStatus = pgEnum(... existing + "pending_approval", "rejected")
// Partial unique: at most one open row per (employee, course)
unique enrollment_open_uidx(employeeId, courseId)
  WHERE status IN ('active', 'pending_approval')
enrollment += decidedAt timestamp NULL, decidedBy text NULL REFERENCES user(id)

// --- Assessments (S3) ---
questionType = pgEnum("question_type", ["multiple_choice", "true_false", "short_answer", "essay"])
attemptStatus = pgEnum("attempt_status", [
  "in_progress", "submitted", "pending_manual_grading", "graded", "released"
])

assessment(id PK, courseId NOT NULL REFERENCES course(id) ON DELETE CASCADE,
  lessonId text NULL REFERENCES lesson(id) ON DELETE SET NULL,  // optional anchor
  title text NOT NULL, passingScorePercent int NOT NULL DEFAULT 70,
  maxAttempts int NULL,               // null = unlimited
  timeLimitSeconds int NULL,
  availableFrom timestamp NULL, availableUntil timestamp NULL,
  requiredForCompletion boolean NOT NULL DEFAULT false,
  createdBy text REFERENCES user(id), createdAt, updatedAt)
  index assessment_course_idx(courseId)

assessmentQuestion(id PK, assessmentId NOT NULL REFERENCES assessment(id) ON DELETE CASCADE,
  type questionType NOT NULL, prompt text NOT NULL, position int NOT NULL,
  marks int NOT NULL DEFAULT 1,
  // objective answer key (MCQ option id / boolean); null for subjective
  correctOptionId text NULL, correctBoolean boolean NULL,
  createdAt, updatedAt)
  unique assessment_question_position_uidx(assessmentId, position)

assessmentQuestionOption(id PK, questionId NOT NULL REFERENCES assessment_question(id) ON DELETE CASCADE,
  label text NOT NULL, position int NOT NULL)

assessmentAttempt(id PK, assessmentId NOT NULL, enrollmentId NOT NULL REFERENCES enrollment(id),
  status attemptStatus NOT NULL DEFAULT 'in_progress',
  scorePercent int NULL, passed boolean NULL,
  startedAt timestamp NOT NULL, submittedAt timestamp NULL,
  gradedAt timestamp NULL, releasedAt timestamp NULL,
  createdAt, updatedAt)
  index assessment_attempt_enrollment_idx(enrollmentId, assessmentId)
  // BR-015: many attempts; no overwrite

assessmentAnswer(id PK, attemptId NOT NULL REFERENCES assessment_attempt(id) ON DELETE CASCADE,
  questionId NOT NULL, selectedOptionId text NULL, booleanAnswer boolean NULL,
  textAnswer text NULL, marksAwarded int NULL, feedback text NULL)

// --- Assignments (S4) ---
submissionStatus = pgEnum("submission_status", ["submitted", "graded"])

assignment(id PK, courseId NOT NULL REFERENCES course(id) ON DELETE CASCADE,
  title text NOT NULL, instructions text NOT NULL DEFAULT '',
  deadlineAt timestamp NOT NULL, maxMarks int NOT NULL DEFAULT 100,
  allowLate boolean NOT NULL DEFAULT false,
  acceptMimeTypes text[] NULL,        // null = org media allowlist
  maxFileBytes int NULL,
  requiredForCompletion boolean NOT NULL DEFAULT false,
  // S6: hours before deadline to remind (null = org default)
  reminderHoursBefore int NULL,
  createdBy text REFERENCES user(id), createdAt, updatedAt)

assignmentSubmission(id PK, assignmentId NOT NULL, enrollmentId NOT NULL REFERENCES enrollment(id),
  status submissionStatus NOT NULL DEFAULT 'submitted',
  textAnswer text NULL,
  objectKey text NULL, mimeType text NULL, sizeBytes bigint NULL,  // StoragePort
  submittedAt timestamp NOT NULL, gradeMarks int NULL, feedback text NULL,
  gradedAt timestamp NULL, gradedBy text REFERENCES user(id),
  createdAt, updatedAt)
  // One current submission per (assignment, enrollment); updates before deadline overwrite content
  // but keep graded history by inserting a new row only when re-open is added later.
  unique assignment_submission_uidx(assignmentId, enrollmentId)

// --- Certificate template + PDF (S5) ---
certificateTemplate(id text PK DEFAULT 'default', title text NOT NULL,
  issuerName text NOT NULL, logoObjectKey text NULL, updatedAt)
certificate += pdfObjectKey text NULL   // written at issuance; download via signed URL

// --- Notifications delivery (S6) ---
notificationDelivery(id PK, notificationId NOT NULL REFERENCES notification(id) ON DELETE CASCADE,
  channel text NOT NULL,              // 'in_app' | 'email'
  status text NOT NULL,               // 'pending' | 'sent' | 'failed'
  attemptCount int NOT NULL DEFAULT 0,
  lastError text NULL, sentAt timestamp NULL, createdAt, updatedAt)
  index notification_delivery_status_idx(status, updatedAt)

organizationSettings(id text PK DEFAULT 'default',
  assignmentReminderHoursBefore int NOT NULL DEFAULT 24,
  updatedAt)
```

**Backfill:** Existing courses get `enrollmentMode = 'invite_only'` (preserves current admin-only enroll behavior). Existing enrollments stay `active`/`completed`. Seed a default `certificateTemplate` and `organizationSettings` row.

**Completion rule (single evaluator in `EnrollmentsService`):** enrollment may move `active → completed` only when (1) all mandatory lessons have `lesson_progress`, (2) every `assessment` on the course with `requiredForCompletion` has a **released** attempt with `passed = true`, (3) every `assignment` with `requiredForCompletion` has a **graded** submission. Certificate insert + PDF render run in the same transaction/after-commit hook as today.

## API

All under `/api/v1`. Session actor; `apiError` 4xx. Lists use `listQuerySchema` + `paginate` where noted.

### Departments & employees (S1)

| Route | Input | Response | Errors | Permission |
|---|---|---|---|---|
| `GET /departments` | pageQuery | `{ items, total }` | 403 | read `Department` |
| `POST /departments` | `{ name, managerId? }` | department | 400 dup name / unknown manager, 403 | create `Department` |
| `PATCH /departments/:id` | `{ name?, managerId? }` | department | 400/403/404 | update `Department` |
| `GET /sections` | pageQuery + `departmentId?` | `{ items, total }` | 403 | read `Section` |
| `POST /sections` | `{ departmentId, name, managerId? }` | section | 400 dup name / unknown dept/manager, 403 | create `Section` |
| `PATCH /sections/:id` | `{ name?, managerId? }` | section | 400/403/404 | update `Section` |
| `GET /employees` | pageQuery | `{ items, total }` | 403 | read `Employee` (+ service scope for managers) |
| `POST /employees` | `{ employeeNumber, userId, sectionId? }` | employee | 400/403 | create `Employee` |
| `PATCH /employees/:id` | `{ employeeNumber?, sectionId? }` | employee | 400/403/404 | update `Employee` |

### Enrollment modes & prerequisites (S2)

| Route | Input | Response | Errors | Permission |
|---|---|---|---|---|
| `PATCH /courses/:id` | + `enrollmentMode?` | course | 400/403 | update `Course` |
| `PUT /courses/:id/prerequisites` | `{ prerequisiteCourseIds: string[] }` | prerequisites | 400 cycle/self, 403 | update `Course` |
| `POST /enrollments` | `{ courseId, employeeId }` | enrollment `active` | existing + mode≠usable by admin always | create `Enrollment` (admin) |
| `POST /learning/enrollments` | `{ courseId }` | enrollment `active` or `pending_approval` | 400 unpublished / mode / prereq / capacity / dup, 403 | create `Enrollment` (own) |
| `POST /enrollments/:id/approve` | — | enrollment `active` | 400 illegal status, 403 out-of-dept | update `Enrollment` (manager/admin) |
| `POST /enrollments/:id/reject` | — | enrollment `rejected` | 400/403 | update `Enrollment` |
| `GET /enrollments` | filters + `status` | `{ items, total }` | 403 | read `Enrollment` (scoped) |
| `GET /learning/catalog` | pageQuery | published courses learner may request/join + eligibility flags | 403 | read `Course` (published) |

### Assessments (S3)

| Route | Input | Response | Errors | Permission |
|---|---|---|---|---|
| `POST /courses/:courseId/assessments` | title, scores, window, `requiredForCompletion`, questions[] | assessment | 400/403 | update `Course` |
| `PATCH /assessments/:id` | fields / replace questions (blocked once attempts exist, except soft flags) | assessment | 400 locked/403 | update `Course` |
| `DELETE /assessments/:id` | — | `{ ok }` | 400 has attempts, 403 | update `Course` |
| `POST /learning/assessments/:id/attempts` | — | attempt | 400 window/max attempts/not enrolled, 403 | update `Enrollment` (own) |
| `PATCH /learning/attempts/:id/answers` | answers[] | attempt | 400 not in_progress, 403 | update `Enrollment` (own) |
| `POST /learning/attempts/:id/submit` | — | attempt (`submitted`→auto path) | 400/403 | update `Enrollment` (own) |
| `POST /assessments/attempts/:id/grade` | `{ answers: [{ questionId, marksAwarded, feedback? }] }` | attempt | 400/403 | update `Course` (instructor) |
| `POST /assessments/attempts/:id/release` | — | attempt `released` | 400 not graded, 403 | update `Course` |
| `GET /learning/assessments/:id` | — | assessment (no keys for unreleased) + own attempts summary | 403 | read `Enrollment` (own) |

### Assignments (S4)

| Route | Input | Response | Errors | Permission |
|---|---|---|---|---|
| `POST /courses/:courseId/assignments` | title, instructions, deadline, flags… | assignment | 400/403 | update `Course` |
| `PATCH /assignments/:id` | fields | assignment | 400/403 | update `Course` |
| `POST /learning/assignments/:id/submission/upload-url` | `{ filename, contentType, sizeBytes }` | `{ uploadUrl, objectKey }` | 400 type/size, 403 | update `Enrollment` (own) |
| `PUT /learning/assignments/:id/submission` | `{ textAnswer?, objectKey? }` | submission | 400 late/locked, 403 | update `Enrollment` (own) |
| `POST /assignments/:id/submissions/:submissionId/grade` | `{ gradeMarks, feedback }` | submission `graded` | 400/403 | update `Course` |
| `GET /learning/assignments/:id` | — | assignment + own submission | 403 | read `Enrollment` (own) |

### Certificates PDF (S5)

| Route | Input | Response | Errors | Permission |
|---|---|---|---|---|
| `GET /certificate-template` | — | template | 403 | read `CertificateTemplate` / manage settings |
| `PUT /certificate-template` | `{ title, issuerName, logoObjectKey? }` | template | 400/403 | manage `CertificateTemplate` |
| `GET /certificates/:id/pdf` | — | `{ url }` signed download | 403/404 | read `Certificate` (+`@Conditions`) |

### Notifications (S6)

No new learner-facing list API beyond existing notifications module. Internal `NotificationDispatcher.notify({ userId, type, title, message, actionUrl, data })` writes in-app row + `notificationDelivery` email attempt via `MailPort`. Admin/config:

| Route | Input | Response | Errors | Permission |
|---|---|---|---|---|
| `GET/PATCH /organization-settings` | `{ assignmentReminderHoursBefore? }` | settings | 403 | manage settings |

## States

### Enrollment

```mermaid
stateDiagram-v2
  [*] --> active: admin enroll OR learner self-enroll (open)
  [*] --> pending_approval: learner request (approval mode)
  pending_approval --> active: approve
  pending_approval --> rejected: reject
  active --> completed: completion requirements met (system)
  rejected --> [*]
  completed --> [*]
```

| From | Event | Guard | To | Permission | Side effect |
|---|---|---|---|---|---|
| — | admin `POST /enrollments` | published, capacity, no open dup, prereqs met | active | create `Enrollment` | audit |
| — | learner self-enroll | mode=`open`, same guards | active | create `Enrollment` (own) | audit; notify (S6) |
| — | learner request | mode=`approval`, same guards | pending_approval | create `Enrollment` (own) | notify manager (S6) |
| pending_approval | approve | manager of learner’s dept or admin | active | update `Enrollment` | `decidedAt/By`; notify learner |
| pending_approval | reject | same | rejected | update `Enrollment` | notify learner |
| active | system complete | lessons + required assessment/assignment gates | completed | (internal) | completion record + certificate + PDF; notify |

Transitions not listed are rejected. **`EnrollmentsService` is the only writer of `enrollment.status`.**

### Assessment attempt

```mermaid
stateDiagram-v2
  [*] --> in_progress: start attempt
  in_progress --> submitted: submit / timeout
  submitted --> graded: all objective (no subjective)
  submitted --> pending_manual_grading: has subjective
  pending_manual_grading --> graded: instructor grades
  graded --> released: instructor releases
  released --> [*]
```

| From | Event | Guard | To | Permission | Side effect |
|---|---|---|---|---|---|
| — | start | enrolled active; within window; under maxAttempts | in_progress | update `Enrollment` (own) | — |
| in_progress | submit | own attempt | submitted | update `Enrollment` (own) | auto-grade objective; branch |
| submitted | auto | no subjective left | graded | (system) | compute score/passed |
| submitted | — | has subjective | pending_manual_grading | (system) | — |
| pending_manual_grading | grade | instructor | graded | update `Course` | score/passed |
| graded | release | instructor | released | update `Course` | notify learner; maybe complete course |

**`AssessmentsService` is the only writer of `assessment_attempt.status`.**

### Assignment submission

```mermaid
stateDiagram-v2
  [*] --> submitted: learner submit/update before deadline (or allowLate)
  submitted --> graded: instructor grades
  graded --> [*]
```

| From | Event | Guard | To | Permission | Side effect |
|---|---|---|---|---|---|
| — / submitted | upsert submission | enrolled; before deadline or allowLate | submitted | update `Enrollment` (own) | store text/file |
| submitted | grade | instructor | graded | update `Course` | notify (optional); maybe complete course |

**`AssignmentsService` is the only writer of `assignment_submission.status`.**

## Access

New / extended subjects in `SUBJECTS`: `Department`, `Section`, `Assessment`, `Assignment`, `CertificateTemplate` (and keep using `Course` / `Enrollment` / `Certificate` / `Employee`).

| Role (seed) | Grants |
|---|---|
| `admin` | `manage` `all` (unchanged) |
| `learner` | existing own Employee/Enrollment/Certificate; **create** `Enrollment` with `{ employeeId: ${user.id} }` for self-enroll/request; read published Course; own attempt/submission via Enrollment update |
| `manager` **(new)** | read `Department` / `Section` (optional); read `Employee` (coarse); read/update `Enrollment` for approve/reject — **org scope enforced in service** (see Decisions); read Course published |

Instructors continue as users with Course update (admin today). No separate instructor role this increment unless already present.

Manager org scope cannot be expressed as a static CASL `${user.id}` condition on `Employee` without joining `section` / `department.managerId`. Pattern: grant coarse permission, then **related-data check** in the service: actor manages the employee’s section (`section.managerId === actor.id`) **or** the section’s department (`department.managerId === actor.id`). Same for listing employees and pending enrollments.

## Web

- **Departments** — `/departments` list/detail; Sections tab on department detail; assign department manager.
- **Sections** — create/edit under a department; assign section manager.
- **Employees** — section field on create/edit (show department via section); managers get a filtered “My team” list.
- **Courses** — enrollment mode + prerequisites editor; Assessments and Assignments tabs on course detail (authoring).
- **Catalog / My Learning** — catalog for open/approval courses; pending badge on requests; player gains Assessment and Assignment panels.
- **Grading queues** — instructor views: pending attempts, pending submissions (course-scoped).
- **Certificates** — download PDF button on certificate detail / learning completion.
- **Settings** — certificate template + reminder hours.
- Query keys include server inputs; invalidate enrollment/learning/assessment/assignment keys on mutations; gate protected queries with `Can`.
- States: loading / empty / error / denied per [detail-page.md](../../apps/web/src/components/detail-page.md).

## Slices

| Slice | Touches | Proven at |
|---|---|---|
| S1 Departments + manager scope | `department` schema, employees API/UI, seed `manager` role, service scope checks | HTTP integration: manager lists only own dept; cross-dept 403 |
| S1b Sections under departments | `section` schema; employee→`sectionId`; dept + section manager scope; department detail Sections UI | HTTP: section CRUD; section manager lists only own section; dept manager lists all sections in dept; cross-scope 403/404 |
| S2 Enrollment modes + prereqs | course fields, prerequisites, enrollment status enum + transitions, learning enroll/approve UI | HTTP: self-enroll / request+approve / prereq 400 / invite-only denied; E2E path fragment |
| S3 Assessments | assessments module, attempt lifecycle, completion gate hook in `EnrollmentsService` | HTTP: attempt/grade/release; completion blocked until pass; security 403 |
| S4 Assignments | assignments module, StoragePort upload, completion gate | HTTP: submit/grade/late 400; completion waits on graded required assignment |
| S5 Certificate PDF | template settings, PDF render → object storage, download URL | HTTP: PDF url for owner; verify code still works; E2E download smoke |
| S6 Notifications | dispatcher, MailPort, delivery rows, reminder scheduler | HTTP/unit: events create in-app + email attempt; soft-fail without mail config; reminder job dry-run |

## Risks

- **Two writers on completion** — Mitigate by keeping all `active→completed` + certificate + PDF triggers inside `EnrollmentsService.evaluateCompletion(enrollmentId)` called from lesson complete, assessment release, and assignment grade only.
- **Enrollment partial unique index change** — Migrate carefully; include `pending_approval` in the open-row unique predicate.
- **Manager scope vs CASL** — Document service-side checks; add integration tests so UI hiding is never treated as enforcement.
- **Email without provider** — MailPort no-op/fails soft; in-app still satisfies partial demo; mark email attempts `failed` with reason.
- **Scheduled reminders without infra** — Introduce minimal `@nestjs/schedule` (or equivalent) poller; idempotent reminder keyed by `(assignmentId, enrollmentId, deadlineAt)` in delivery data to prevent duplicates.
- **Assessment edit after attempts** — Lock question content once any attempt exists; allow only `availableUntil` / `requiredForCompletion` toggles with audit.

## Decisions

- Follow existing Nest module + Drizzle + CASL + audit patterns; no new API style.
- `EnrollmentsService` remains the sole enrollment status and certificate issuance writer; completion gates are consulted, not duplicated.
- Assignment files reuse Increment 2 `StoragePort` (presigned upload, metadata in DB).
- Certificate PDF bytes stored in object storage at issuance (`pdfObjectKey`); download is a signed URL.
- Default `enrollmentMode = invite_only` preserves current admin-enroll behavior for existing courses.
- Prerequisite satisfied when the learner has a **completed** enrollment in the prerequisite course (certificate optional).
- Manager scope = service-side related-data checks after coarse permissions (CASL interpolator unchanged this increment).
- **OD-1** Seed a `manager` role plus `department.managerId` / `section.managerId` (explicit permissions; admin assigns the role). Employee belongs to a section; department is inferred.
- **OD-2** Assessments are course-level with optional `lessonId` for player placement (not lesson-scoped grading).
- **OD-3** Generate certificate PDFs with `pdf-lib` (no native binary; text/logo into object storage).
- **OD-4** Email via `MailPort` + SMTP/env (Mailhog/Ethereal in dev; SMTP/Resend in prod); fails soft when unset.
- **OD-5** Assignment deadline reminders via `@nestjs/schedule` hourly poller; idempotent per `(assignmentId, enrollmentId, deadlineAt)`.
- **OD-6** Required assignment completion gate = **graded** submission (any score); no separate pass mark this increment.

## Open decisions

_(none — ready for approval)_
