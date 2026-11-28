# Design: E-learning content and video delivery

**Status:** approved
**Scope:** [Increment 2 — E-learning content and video delivery](../scope/scope.md)

## Approach

Add a `media` capability to the NestJS API that follows the existing learning-module pattern: one module/controller using `@UsePermision`/`@Conditions`, a service using `AuthzService.assert`, `db.transaction`, `@InjectAudit()`, and the `apiError` 4xx shape. Bytes never pass through the API — the browser uploads/downloads/streams directly to S3-compatible object storage via short-lived presigned URLs, and the API only issues those URLs after authorization and records metadata. A single `StoragePort` interface hides the provider (S3 in dev/prod, an in-memory adapter for tests). Video progress and resume ride on the existing enrollment/lesson-completion machinery; a video lesson completes when watched progress crosses a threshold, reusing the current completion + certificate transaction.

Existing patterns reused and not redesigned: `lesson`/`lesson_progress` and the `EnrollmentsService.completeLesson` transaction; `CoursesService.lockCourse` + `assertStructureEditable` (extended to media); `@Conditions()` own-record scoping; the `apiError` shape; `listQuerySchema`/`paginate`; `auditChanges`.

## Data model

New file `libs/db/src/schemas/media-schema.ts`, exported from `libs/db/src/schema.ts`; migration is one additive `pnpm db:generate`. `bigint` columns use Drizzle `bigint({ mode: "number" })`.

```ts
mediaKind   = pgEnum("media_kind", ["document", "audio", "image"])

// A downloadable or view-only learning material attached to a lesson.
courseResource(id PK, lessonId NOT NULL REFERENCES lesson(id) ON DELETE CASCADE,
  kind mediaKind NOT NULL, title text NOT NULL,
  objectKey text NOT NULL, mimeType text NOT NULL, sizeBytes bigint NOT NULL,
  downloadAllowed boolean NOT NULL DEFAULT true,
  uploadedBy text REFERENCES user(id), createdAt, updatedAt)
  unique course_resource_object_key_uidx(objectKey)     // objectKey unique across resources
  index  course_resource_lesson_idx(lessonId)

// The single in-browser video for a lesson (one per lesson this increment).
lessonVideo(id PK, lessonId NOT NULL UNIQUE REFERENCES lesson(id) ON DELETE CASCADE,
  objectKey text NOT NULL, mimeType text NOT NULL, sizeBytes bigint NOT NULL,
  durationSeconds int, completionThresholdPercent int NOT NULL DEFAULT 90,
  uploadedBy text REFERENCES user(id), createdAt, updatedAt)
  unique lesson_video_object_key_uidx(objectKey)

// Optional subtitle/caption tracks (WebVTT) for a lesson video.
lessonVideoCaption(id PK, videoId NOT NULL REFERENCES lesson_video(id) ON DELETE CASCADE,
  language text NOT NULL, label text NOT NULL, objectKey text NOT NULL, createdAt)
  unique lesson_video_caption_video_lang_uidx(videoId, language)

// Optional alternate renditions, uploaded by the instructor ("where available").
lessonVideoRendition(id PK, videoId NOT NULL REFERENCES lesson_video(id) ON DELETE CASCADE,
  label text NOT NULL, heightPx int NOT NULL, objectKey text NOT NULL, createdAt)
  unique lesson_video_rendition_video_label_uidx(videoId, label)

// Last playback position + watched percent per (enrollment, lesson). Distinct from
// lesson_progress (which records *completion*); this row accumulates viewing.
videoProgress(id PK, enrollmentId NOT NULL REFERENCES enrollment(id) ON DELETE CASCADE,
  lessonId NOT NULL REFERENCES lesson(id), positionSeconds int NOT NULL DEFAULT 0,
  durationSeconds int, percent int NOT NULL DEFAULT 0, createdAt, updatedAt)
  unique video_progress_enrollment_lesson_uidx(enrollmentId, lessonId)

// Per-organization storage quota. Single seeded row ('default') this increment;
// resources/videos gain an orgId in CAP-22 (noted below, not added now).
organizationStorage(id text PK, quotaBytes bigint NOT NULL, createdAt, updatedAt)
```

Relations mirror existing `relations()` style (`lesson → resources/video`, `video → captions/renditions`, `enrollment → videoProgress`). Only `lesson`/`lesson_video`/`enrollment` cascade delete children; confirmed media rows are removed by explicit instructor action (audited), never silently. No change to existing tables; `lesson.content` stays as the text body.

## API

All routes under `/api/v1`. Session actor from Better Auth; `apiError` 4xx. Upload/download/stream URLs are presigned (short TTL); the API stores only metadata + `objectKey`.

| Route | Input | Response | Errors | Permission |
|---|---|---|---|---|
| `POST /lessons/:lessonId/media/upload-url` | `{ purpose: "video"\|"resource", filename, contentType, sizeBytes }` | `{ uploadUrl, objectKey, expiresAt }` | 400 type/size/quota, 403, 404 | update `Course` (+`@Conditions`) |
| `POST /lessons/:lessonId/video` | `{ objectKey, durationSeconds? }` | `lessonVideo` (HeadObject-verified) | 400 bad/large/dup, 403, 404 | update `Course` (+`@Conditions`) |
| `DELETE /lessons/:lessonId/video` | — | `{ ok }` | 400 enrolled-lock, 403, 404 | update `Course` |
| `POST /lessons/:lessonId/video/captions/upload-url` | `{ language, label, filename, sizeBytes }` | `{ uploadUrl, objectKey }` | 400/403 | update `Course` |
| `POST /lessons/:lessonId/video/captions` | `{ objectKey, language, label }` | caption | 400/403/404 | update `Course` |
| `POST /lessons/:lessonId/video/renditions/upload-url` | `{ label, heightPx, filename, sizeBytes }` | `{ uploadUrl, objectKey }` | 400/403 | update `Course` |
| `POST /lessons/:lessonId/video/renditions` | `{ objectKey, label, heightPx }` | rendition | 400/403/404 | update `Course` |
| `POST /lessons/:lessonId/resources` | `{ objectKey, kind, title, downloadAllowed }` | `courseResource` | 400/403/404 | update `Course` |
| `PATCH /resources/:id` | `{ title?, downloadAllowed? }` | `courseResource` | 400/403/404 | update `Course` |
| `DELETE /resources/:id` | — | `{ ok }` | 400 enrolled-lock, 403 | update `Course` |
| `GET /learning/lessons/:lessonId/media` | — | `{ video: {streamUrl, captions[], renditions[], completionThresholdPercent, lastPositionSeconds, percent} \| null, resources: [{id,title,kind,downloadAllowed,url}] }` | 403 not enrolled, 404 | read `Enrollment` (+`@Conditions` own) |
| `POST /learning/lessons/:lessonId/video-progress` | `{ positionSeconds, durationSeconds }` | `{ percent, completed, lessonCompleted, progress }` | 400 not-enrolled/out-of-order, 403 | update `Enrollment` (+`@Conditions` own) |
| `GET /learning/resources/:id/url` | — | `{ url, disposition: "attachment"\|"inline" }` | 403, 404 | read `Enrollment` (+`@Conditions` own) |

Notes: authoring endpoints resolve `lessonId → module → course`, then `CoursesService`-style `lockCourse` + `authz.assert` on `Course update`; they also call the extended `assertMediaEditable` (blocked once any enrollment exists). Learner endpoints gate on the actor's **own** enrollment via `@Conditions()` and then verify the media belongs to that enrollment's course in the service (related data checked separately). The `media` response omits `objectKey` and raw bucket names; only signed URLs leave the API.

## States

The only new lifecycle is **video viewing progress** per (enrollment, lesson); completion itself is the existing `lesson_progress`/enrollment transition.

```mermaid
stateDiagram-v2
  [*] --> in_progress: first video-progress post
  in_progress --> in_progress: position/percent updated (< threshold)
  in_progress --> completed: percent >= completionThresholdPercent
  completed --> [*]
```

| From | Event | Guard | To | Permission | Side effect |
|---|---|---|---|---|---|
| (none) | `POST video-progress` | own active enrollment; video exists | in_progress | update `Enrollment` (own) | upsert `videoProgress`; audit `VIDEO_PROGRESS` (throttled) |
| in_progress | `POST video-progress` | percent ≥ threshold | completed | update `Enrollment` (own) | write `lesson_progress` (idempotent) + run existing completion/certificate transaction |
| any | `DELETE /resources/:id`, `DELETE /video` | course has **no** enrollments | — | update `Course` | delete row + object; audit |

Transitions not listed are rejected. `EnrollmentsService` owns the video-progress → lesson-complete → course-complete path; `MediaService`/`CoursesService` own media CRUD.

## Access

- **No new subjects.** Media authoring is governed by `Course update` (same decision as modules/lessons in increment 1); learner access is gated by own `Enrollment`, exactly like the course player.
- Authoring: resolve lesson→course, row-lock and `authz.assert(actor, "update", an("Course", course))`; check `assertMediaEditable(courseId)` (no enrollments) before add/replace/remove.
- Learner: `GET media`, `video-progress`, resource URL all declare `@Conditions()` on `Enrollment` scoped to `employeeId = ${user.id}` (existing learner grants). Services then verify `lesson → module → course` matches an enrollment of the actor; media not in an enrolled course returns 403/404.
- Related data checked separately: the guard conditions scope to the actor's enrollment rows; the service re-checks the specific lesson/resource linkage.
- Audit: `MEDIA_UPLOADED`, `MEDIA_REPLACED`, `MEDIA_REMOVED`, `VIDEO_UPLOADED`, `VIDEO_REMOVED`, `VIDEO_PROGRESS` (throttled/milestone), reusing `@InjectAudit()`.

## Web

Routes unchanged (`_main/courses/$courseId`, `_main/learning/$courseId`); features extended.

- **Authoring** (`features/courses/lesson-form.tsx`, `course-curriculum.tsx`): a media panel per lesson — upload video (progress bar), add/remove captions and renditions, add resources with a download/view-only toggle, replace/remove. Upload flow: `upload-url` → `PUT` to storage → confirm. Shows per-file limit + quota usage; disabled with an explanation once the course has enrollments. Query keys `["courses", ...]`; mutations invalidate course detail + media.
- **Player** (`features/learning/learning-course.tsx`, `LessonBody`): render `<video controls>` from `streamUrl`, restore `lastPositionSeconds` on load, POST `video-progress` throttled (~every 15s, on pause/seek/`visibilitychange`), show progress % and a "resumes where you left off" cue, subtitle `<track>` per caption, a resolution selector when >1 rendition, and a resource list with Open (inline) / Download buttons driven by `downloadAllowed`. Text `lesson.content` still renders below.
- States per the detail-page guide: loading (`DetailPagePending`), empty (no media yet), error (`RouteError`), denied (`requirePageAbility` + service 403). Query keys include course id; invalidate `["learning"]` on progress/completion.

## Slices

| Slice | Touches | Proven at |
|---|---|---|
| S1 | `StoragePort` + S3 + in-memory adapters; `media-schema` (`courseResource`, `organizationStorage`); `media` module (upload-url, resource create/patch/delete), learner `GET media` + `GET resource url`; `assertMediaEditable`; MinIO in `compose.yaml` + env; web lesson resource panel + player resource list | `apps/api/test/media.integration.test.ts` (upload→confirm→learner open→403 non-enrolled→reject bad type/size) |
| S2 | `lessonVideo`, `lessonVideoCaption`, `lessonVideoRendition` schema + endpoints; player `<video>` streaming, captions, renditions; signed stream URL | `media.integration.test.ts` (video upload/presign, stream URL 200 vs non-enrolled 403) + `core-flows.spec.ts` plays video with controls |
| S3 | `videoProgress` schema; `POST /learning/lessons/:lessonId/video-progress`; resume + threshold completion reusing completeLesson transaction; player resume + progress posts | `learning-progress.integration.test.ts` (resume position, threshold completes lesson, out-of-order still blocked) + e2e resume |
| S4 | quota enforcement (SUM over resource+video+rendition sizes) at upload-url/confirm; uniform type/size validation; backup config docs; access hardening | `media.integration.test.ts` (over-quota 400, uniform errors) + `security.integration.test.ts` denial + documented backup |

## Risks

- **Large files through the API** — contain by presigned direct-to-storage upload; the API never buffers media.
- **Quota race** — presign checks the running SUM; confirm re-verifies actual `Content-Length` via HeadObject and rejects if over. A small race window remains (documented, like capacity); the actual-size check at confirm bounds it.
- **View-only leakage** — view-only resources get a short-TTL presigned GET with `Content-Disposition: inline` and no download affordance; a determined user can still save the bytes. Accepted for this increment (documented); a gated proxy that strips disposition is a future hardening.
- **Orphaned objects** — a presigned PUT may succeed without a follow-up confirm; objects are tagged `pending` and a sweep job (or `mc rm` policy) cleans untagged/orphaned keys. Note in ops docs; not a slice.
- **Cross-enrollment leak** — learner reads gate on own `Enrollment` `@Conditions()` and re-check lesson→enrollment in the service; integration test asserts learner A 403s on learner B's lesson media.
- **Editing media after enrollment (BR-017)** — `assertMediaEditable` blocks add/replace/remove once any enrollment exists, matching the existing structural lock; completed evidence can't be silently altered.
- **Storage credentials** — supplied via env (`S3_*`), never committed; validated in `env.ts`.
- **No transcoding** — subtitles/resolutions exist only when the instructor uploads them; a single progressive MP4 streams as one resolution. Documented; adaptive transcoding is out of scope.

## Decisions

- **Presigned direct-to-storage uploads** — API issues URLs after authz + validation; bytes bypass the API. Reason: `bodyParser: false`, no multipart stack, and video sizes must not be buffered in memory.
- **`StoragePort` with S3 + in-memory adapters** — in-memory adapter keeps integration tests hermetic (no MinIO required in CI); S3/MinIO used in dev/prod. Reason: matches `start-app` test harness, avoids external services in tests.
- **Media authoring under `Course update`; learner access under own `Enrollment`** — no new subjects; reuses increment-1 authorization. Reason: smallest coherent surface, consistent with modules/lessons.
- **One video per lesson; captions/renditions as child rows** — matches "attach a video to a lesson"; resolutions only "where available". Reason: bounded scope without a transcoding pipeline.
- **Video progress in a separate `videoProgress` table from `lesson_progress`** — viewing accumulates across sessions; completion remains the single `lesson_progress` write. Reason: resume needs a mutable position without corrupting the immutable completion timestamp.
- **Threshold completion reuses the existing completion/certificate transaction** — a video lesson behaves like any mandatory lesson once watched. Reason: no second completion path.
- **`assertMediaEditable` blocks media changes once enrolled** — extends the existing structural lock to media. Reason: BR-017.
- **Quota as a seeded `organizationStorage` row + computed SUM** — usage derived, never drifted; org-scoped table lays groundwork for CAP-22 (resources/videos gain `orgId` later). Reason: single-org now, honest multi-org later.
- **Upload strategy = presigned direct-to-storage** — confirmed with the developer. Bytes never transit the API.
- **View-only = short-TTL inline presigned URL + no download affordance** — confirmed; accepted that a determined user can still save bytes (API-proxied stripping deferred).
- **Resolutions/subtitles = instructor-uploaded only, no transcoding** — confirmed; multiple renditions/caption tracks exist only when uploaded.
- **Media edits after enrollment = blocked** (add/replace/remove) once any enrollment exists — confirmed; matches the structural lock (BR-017).
- **Dev/test storage = MinIO in `compose.yaml` for dev + in-memory `StoragePort` adapter for tests** — confirmed; keeps CI hermetic.
- **Default limits = video 2 GB, document/audio/image 100 MB; allowlist mp4/webm, pdf/docx/pptx, mp3/m4a/wav, png/jpeg/webp, vtt; default org quota 50 GB** — confirmed.

## Open decisions

None — all six decisions were resolved with the developer and recorded under **Decisions** above.
