# Design: MVP — Online Learning Loop

**Status:** approved
**Scope:** [MVP — Online learning loop](../scope/scope.md)

## Approach

Add a new `learning` domain to the NestJS API that follows the Projects/Tasks module pattern exactly: one NestJS module per bounded resource (`employees`, `courses`, `enrollments`, `certificates`), each with a controller using `@UsePermision`/`@Conditions` and a service using `AuthzService.assert`, `db.transaction`, `@InjectAudit()`, the shared `list-query` pagination helpers, and the `apiError` 4xx shape. Persistence lives in one new `learning-schema.ts` with a single generated migration; the reusable account/session/RBAC/audit/notification infrastructure is untouched. The web app adds product routes and features under `apps/web/src/features/*` and `apps/web/src/routes/_main/*` (plus one public verification route) replicating the Projects list/detail and Tasks form patterns.

Existing patterns reused and not redesigned: session-derived actor (Better Auth global guard), CASL ability loading, `@Conditions()`→SQL row filtering (`conditionToSql` supports only flat primitive columns of the subject table — which drives the identity decision below), `listQuerySchema`/`paginate`, `createTableSearch`, `DataTable`/`RowActions`, `auditChanges`, and `@AllowAnonymous()` for public endpoints.

## Data model

All tables use `text` UUID ids and `createdAt`/`updatedAt` timestamps (matching existing schemas). New file `libs/db/src/schemas/learning-schema.ts`, exported from `libs/db/src/schema.ts`.

```ts
// enums
courseStatus     = pgEnum("course_status", ["draft", "published", "archived"])
deliveryType     = pgEnum("delivery_type", ["online"])          // classroom/blended later
enrollmentStatus = pgEnum("enrollment_status", ["active", "completed"])
certificateStatus = pgEnum("certificate_status", ["issued", "revoked"])

employee(id PK REFERENCES user(id) ON DELETE RESTRICT, employeeNumber text NOT NULL UNIQUE,
         createdAt, updatedAt)
  // shared identity: employee.id = user.id; FK restrict preserves training history

course(id PK, code text NOT NULL UNIQUE, title text NOT NULL, description text,
       deliveryType NOT NULL default 'online', status NOT NULL default 'draft',
       capacity int,                        // null = unlimited
       createdBy text REFERENCES user(id), archivedAt timestamp, createdAt, updatedAt)
  index course_status_idx(status, createdAt)

course_module(id PK, courseId NOT NULL REFERENCES course(id) ON DELETE CASCADE,
              title NOT NULL, position int NOT NULL, createdAt, updatedAt)
  unique course_module_course_position_uidx(courseId, position)

lesson(id PK, moduleId NOT NULL REFERENCES course_module(id) ON DELETE CASCADE,
       title NOT NULL, content text NOT NULL default '',
       isMandatory boolean NOT NULL default true,
       requireSequential boolean NOT NULL default true,
       position int NOT NULL, createdAt, updatedAt)
  unique lesson_module_position_uidx(moduleId, position)

enrollment(id PK, employeeId NOT NULL REFERENCES employee(id),
           courseId NOT NULL REFERENCES course(id),
           status NOT NULL default 'active',
           enrolledAt timestamp NOT NULL, completedAt timestamp,
           createdBy text REFERENCES user(id), createdAt, updatedAt)
  // BR-003: partial unique index over active rows only
  unique enrollment_active_uidx(employeeId, courseId) WHERE status = 'active'
  index enrollment_employee_status_idx(employeeId, status)
  index enrollment_course_status_idx(courseId, status)

lesson_progress(id PK, enrollmentId NOT NULL REFERENCES enrollment(id) ON DELETE CASCADE,
                lessonId NOT NULL REFERENCES lesson(id),
                completedAt timestamp NOT NULL, createdAt NOT NULL)
  unique lesson_progress_enrollment_lesson_uidx(enrollmentId, lessonId)

course_completion_record(id PK, enrollmentId NOT NULL UNIQUE REFERENCES enrollment(id),
                completedAt timestamp NOT NULL, createdAt NOT NULL)

certificate(id PK, enrollmentId NOT NULL UNIQUE REFERENCES enrollment(id),
            employeeId NOT NULL REFERENCES employee(id),
            courseId NOT NULL REFERENCES course(id),
            certificateNumber text NOT NULL UNIQUE,
            verificationCode text NOT NULL UNIQUE,
            status NOT NULL default 'issued',
            issuedAt timestamp NOT NULL, revokedAt timestamp, createdAt, updatedAt)
  unique certificate_number_uidx(certificateNumber)
  unique certificate_verification_code_uidx(verificationCode)
  index certificate_employee_idx(employeeId)
```

Relations added mirroring existing `relations()` style (`course → modules → lessons`, `enrollment → progress/completion/certificate`, `employee → enrollments`). Only `course` and `course_module` cascade-delete children; `enrollment`, `lesson_progress`, `completion`, and `certificate` are never hard-deleted (BR-011/BR-014/BR-016). Migration: `pnpm db:generate` produces one additive migration; review that the partial unique index and the two verification/certificate unique indexes are emitted.

**Identity (decided: shared PK).** `employee` is a separate table holding training-specific data (`employeeNumber`) with `employee.id = user.id` (FK to `user`, `ON DELETE RESTRICT`). This keeps training data separate from auth while letting the CASL condition builder reference `employee.id`/`enrollment.employeeId` directly as `${user.id}`, so learner reads scope with the standard `@Conditions()` model. Accounts are deactivated, never deleted, so history is preserved.

## API

All under `/api/v1`, session actor from Better Auth, standard `apiError` 4xx (`{ success:false, message, errorCode? }`). Lists that paginate use `listQuerySchema` + `paginate` returning `{ items, total }`; full-list reads return arrays for selectors.

| Route | Input | Response | Errors | Permission |
|---|---|---|---|---|
| `GET /employees` | `pageQuery` (+ search) | `{ items, total }` (`id, employeeNumber, name, email`) | 403 | read `Employee` |
| `POST /employees` | `{ employeeNumber, userId }` | created employee | 400 dup/unknown user, 403 | create `Employee` |
| `GET /employees/:id` | — | employee | 403/404 | read `Employee` (+`@Conditions`) |
| `GET /courses` | `courseListQuery` (search/filter/sort) | `{ items, total }` | 403 | read `Course` |
| `POST /courses` | `{ code, title, description, capacity }` | course | 400 dup code, 403 | create `Course` |
| `GET /courses/:id` | — | course with `modules[].lessons[]` | 403/404 | read `Course` |
| `PATCH /courses/:id` | `{ title, description, capacity }` | course | 400/403/404 | update `Course` (+`@Conditions`) |
| `POST /courses/:id/publish` | — | course | 400 empty-course/illegal status, 403 | update `Course` (+`@Conditions`) |
| `POST /courses/:id/archive` | — | course | 400/403 | update `Course` (+`@Conditions`) |
| `POST /courses/:id/modules` | `{ title }` | module | 400/403 | update `Course` (+`@Conditions`) |
| `PATCH /modules/:id` | `{ title, position }` | module | 400/403 | update `Course` |
| `DELETE /modules/:id` | — | `{ ok }` | 400 has-progress, 403 | update `Course` |
| `POST /modules/:id/lessons` | `{ title, content, isMandatory, requireSequential }` | lesson | 400/403 | update `Course` |
| `PATCH /lessons/:id` | lesson fields | lesson | 400/403 | update `Course` |
| `DELETE /lessons/:id` | — | `{ ok }` | 400 has-progress, 403 | update `Course` |
| `GET /enrollments` | `enrollmentListQuery` | `{ items, total }` | 403 | read `Enrollment` |
| `POST /enrollments` | `{ courseId, employeeId }` | enrollment (`active`) | 400 unpublished/full/dup/unknown, 403 | create `Enrollment` |
| `GET /learning/my-courses` | — | enrollments (own) + course + progress summary | 403 | read `Enrollment` (+`@Conditions` own) |
| `GET /learning/courses/:courseId` | — | course + modules/lessons + own progress | 403 no enrollment, 404 | read `Enrollment` (+`@Conditions` own) |
| `POST /learning/lessons/:lessonId/complete` | — | `{ lessonProgress, progress, completed }` | 400 out-of-order/not-enrolled, 403 | update `Enrollment` (+`@Conditions` own) |
| `GET /certificates` | `pageQuery` | `{ items, total }` (own or all by role) | 403 | read `Certificate` (+`@Conditions`) |
| `GET /certificates/verify/:code` | — | `{ valid, learnerName, courseTitle, certificateNumber, issuedAt, status }` or `{ valid:false }` | 404 unknown | **anonymous** (`@AllowAnonymous()`) |

Notes: `POST /learning/lessons/:lessonId/complete` and `GET /learning/courses/:courseId` gate on the learner's **own** enrollment via `@Conditions()` then verify the specific enrollment/lesson linkage in the service ("related data checked separately" — the guard condition and the in-service course/lesson lookup are two separate checks). `courseListQuery`/`enrollmentListQuery` extend `listQuerySchema` with the fields each list searches/filters/sorts.

## States

Enrollment (the only learner-visible lifecycle in this increment):

```mermaid
stateDiagram-v2
  [*] --> active: admin enrolls (course published, capacity ok, no active dup)
  active --> completed: all mandatory lessons complete (system)
  completed --> [*]
```

Course status is also a small lifecycle (`draft → published → archived`, plus `published → draft` unpublish). One enforcement point per entity: `CourseService` asserts legal status transitions on publish/unpublish/archive; `EnrollmentsService` owns `active → completed` and rejects any other transition. No other module writes these status columns.

| From | Event | Guard | To | Permission | Side effect |
|---|---|---|---|---|---|
| (none) | enroll | course `published`; active count < `capacity` (or null); no existing active enrollment | active | create `Enrollment` | audit `ENROLLMENT_CREATED` |
| active | complete lessons | every `isMandatory` lesson has a `lesson_progress` row | completed | update `Enrollment` (own) | write `course_completion_record`; issue certificate; audit `ENROLLMENT_COMPLETED`, `CERTIFICATE_ISSUED` |
| draft | publish | course has ≥1 mandatory lesson | published | update `Course` | audit `COURSE_PUBLISHED` |
| published | unpublish | — | draft | update `Course` | audit `COURSE_UNPUBLISHED` |
| draft/published | archive | — | archived | update `Course` | audit `COURSE_ARCHIVED` |
| active | (any cancel/withdraw) | — | *rejected this increment* | — | — |

## Access

New `SUBJECTS`: `Employee`, `Course`, `Enrollment`, `Certificate` (module/lesson authoring is governed by `Course` `update`; no separate subjects keep the surface small). Add matching `SUBJECT_TABLES` entries (`Employee→employee`, `Course→course`, `Enrollment→enrollment`, `Certificate→certificate`).

Seeded roles (replacing demo grants in S6; see Roles open decision):
- `admin` — `manage all` (unchanged): full authoring, employee + enrollment administration, all reads.
- `learner` — `read Employee` condition `{ id: "${user.id}" }` (own profile); `read Enrollment` condition `{ employeeId: "${user.id}" }`; `update Enrollment` condition `{ employeeId: "${user.id}" }` (lesson completion); `read Certificate` condition `{ employeeId: "${user.id}" }`. No `Course` grant — learner course access is gated by own-`Enrollment` and the service's enrollment→course lookup.

This requires enrollment/employee/certificate rows to carry a column equal to the acting `user.id` — the identity/link decision below must make this hold. Related-data checks (course published for enrollment, lesson belongs to the enrollment's course, employee exists) happen in services independently of the guard, per the "check related data separately" rule. Every mutating endpoint asserts the candidate with `AuthzService.assert` including changed fields (matches Projects/Tasks).

## Web

Routes (TanStack Router under `apps/web/src/routes`):
- `_main/courses/index.tsx` — Courses list (server-paginated via `createTableSearch`): code, title, status, delivery; row actions edit/publish/archive; Add gated by `CanView a="Course"`.
- `_main/courses/$courseId.tsx` — Course authoring detail: overview label/value, modules+lessons editor (add/reorder/edit), publish/archive, and an Enrollments section (enroll employee, list progress). Tabs per detail-page guide.
- `_main/employees/index.tsx` — Employees list + Add dialog (`employeeNumber`, user picker).
- `_main/learning/index.tsx` — Learner home: enrolled courses with progress % and completion/certificate badges (empty state when none).
- `_main/learning/$courseId.tsx` — Course player: module/lesson nav, lesson body, Mark complete (disabled until sequential predecessor done), progress bar, completion banner + certificate link.
- `_main/certificates/index.tsx` — own certificates (learner) or all (admin).
- `certificates/verify.tsx` (public, outside `_main` auth) — code lookup form → valid/invalid result.
- Sidebar/global-search/dashboard counts updated in S6 to Courses, Employees, My Learning, Certificates.

States for each screen: loading (query pending), empty (`empty-state.tsx`), error (`RouteError`), denied (`CanView`/`ForbiddenView`, `requirePageAbility` in `beforeLoad`). Query keys include every server input (`page`, `perPage`, `search`, `filter`, `sort`); mutations invalidate the affected list/detail and dashboard keys. API clients in `features/<x>/<x>-api.ts` mirror `projects-api.ts` (typed `queryOptions`, `api()` + `json()`).

## Slices

| Slice | Touches | Proven at |
|---|---|---|
| S1 | `learning-schema.ts` (employee), `contracts` (employee + subject), `employees` module/controller/service, seed `learner` role + `SUBJECT_TABLES`, web `employees` feature/route, sidebar | `apps/api/test/learning.integration.test.ts` (create/dup 400/unknown user 400/own-read 200/other-read + create 403); web list render |
| S2 | `course`,`course_module`,`lesson` schema; `courses` module/controller/service; contracts + list query; web `courses` list + detail authoring | integration: create course, dup code 400, publish hides draft from learner, module/lesson order, non-author 403; unit for transition guard |
| S3 | `enrollment` schema + partial unique index; `enrollments` module; learner endpoints + `@Conditions` learner grants; web `learning` home + enroll tab | integration: enroll active, dup 400, over-capacity 400, unpublished 400, learner A cannot read B's enrollment (403/empty) |
| S4 | `lesson_progress`; complete-lesson endpoint; sequential enforcement; progress summary; web course player | integration: out-of-order 400, ordered completion 200, progress %, mandatory-only completion; learner cannot complete in others' enrollment |
| S5 | `course_completion_record`,`certificate`; issuance in complete-lesson tx (idempotent); `certificates` module; public verify route + web verify page | integration: cert auto-issued once (repeat complete → still one), verify valid/invalid, ineligible → no cert; e2e verify page |
| S6 | remove Project/Task/Tag schemas/modules/features/routes/`SUBJECTS`/seed; reseed LMS roles + sample users/employee/course; sidebar, `global-search`, dashboard counts, empty states; replace e2e | `apps/web/e2e/core-flows.spec.ts` (publish→enroll→learn→certificate + denial), `pnpm build/typecheck/test`, `rg` for demo symbols |

## Risks

- **Cross-learner leak via conditions.** If the learner `Enrollment` condition doesn't resolve to `user.id`, one learner could read another's enrollment/certificate. Contain: identity decision makes `${user.id}` a real column value; integration test explicitly asserts learner A gets 403/empty for learner B's records.
- **Duplicate certificate / double completion.** Completing the final lesson twice must not issue two certificates. Contain: `certificate.enrollmentId` and `course_completion_record.enrollmentId` are UNIQUE; issuance and completion run in one transaction that first locks the enrollment row `FOR UPDATE` and checks status; repeat calls are idempotent no-ops.
- **Concurrent capacity/duplicate enrollment.** Contain: partial unique index for active enrollment (DB-enforced); capacity checked inside a transaction that counts active rows, accepting the documented MVP race window (load tests later) — the unique index still prevents true duplicates.
- **Editing published courses rewrites completion evidence (BR-017).** Contain: per the edit-after-enrollment decision, structural edits (add/remove/reorder lessons, toggle flags) are blocked once any enrollment exists; `lesson_progress` rows already recorded remain valid. Lesson body text edits do not invalidate completion (completion is keyed by `lessonId`).
- **Public verification endpoint exposure.** Contain: high-entropy opaque `verificationCode`, endpoint returns only non-sensitive fields, global throttler applies, invalid codes return 404.
- **`@Conditions()` misuse.** The authz lib throws if a handler has conditional rules but no `@Conditions()`; every scoped read/write must declare it. Contain: follow Tasks controller exactly; integration tests hit each scoped route as a learner.

## Decisions

- **Module layout** — one Nest module per resource (`employees`, `courses`, `enrollments`, `certificates`) following Projects/Tasks; not a single mega-module. Reason: matches the repo pattern and keeps `@UsePermision` subjects clean.
- **Coarse subjects** — `Employee`, `Course`, `Enrollment`, `Certificate`; module/lesson authoring under `Course` `update`. Reason: fewer subjects, and modules/lessons have no independent authorization need this increment.
- **Completion rule** — course completes when all `isMandatory` lessons have progress rows; optional lessons never block. Reason: matches LRN requirement and keeps completion deterministic.
- **Sequential enforcement** — flat course order = `(module.position, lesson.position)`; a lesson with `requireSequential` requires all earlier lessons complete. Reason: simple, index-friendly, matches S4 acceptance.
- **Certificate identity** — `certificateNumber` (human-readable, unique) + `verificationCode` (opaque, unique, indexed) for public lookup; one certificate per enrollment (`UNIQUE`). Reason: verification needs a non-guessable lookup key distinct from a display number.
- **Verification is anonymous** — `GET /certificates/verify/:code` uses `@AllowAnonymous()`, returns limited fields, 404 for unknown. Reason: product intent is "anyone can verify"; opacity + throttling contain exposure.
- **Response shape** — raw JSON per starter services, `apiError` for 4xx; paginated lists return `{ items, total }`. Reason: consistency with existing API.
- **Seed roles** — `admin` (manage all) + `learner` (own-read/own-update). Reason: smallest set that proves the journey and the denial boundary; instructor/author as a distinct role is a later increment.
- **Employee identity (shared PK)** — `employee.id = user.id` (FK, `ON DELETE RESTRICT`), separate table for training data. Reason: keeps learner scoping inside the standard `@Conditions()` CASL model; one identity; history preserved because accounts are deactivated, not deleted.
- **Edit-after-enrollment** — block structural edits (add/remove/reorder lessons, toggle mandatory/sequential) once a course has any enrollment; lesson body text stays editable; archive-only. Reason: never silently changes completion requirements for active learners, satisfying BR-017 without versioning.
- **Synchronous completion + issuance** — complete-lesson runs one transaction that locks the enrollment `FOR UPDATE`, writes progress, conditionally writes the completion record and certificate, and is idempotent on repeat. Reason: no queue wiring in-repo; a job adds eventual consistency to a user-visible result.
- **Role set** — `admin` + `learner` only for MVP. Reason: smallest coherent set; a distinct instructor/author role belongs to the later classroom/instructor increment.

## Open decisions

None — all four open decisions were resolved with the developer and recorded under **Decisions** above (shared-PK identity, block-structural edits after enrollment, synchronous issuance, admin+learner roles).
