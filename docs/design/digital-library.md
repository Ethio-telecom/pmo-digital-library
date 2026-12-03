# Design: Digital Library

**Status:** approved
**Scope:** [Increment 5 — Digital Library](../scope/scope.md)

## Approach

The Digital Library follows the existing media and course vertical slices: Zod contracts, Nest controllers/services, Drizzle/PostgreSQL, private object storage, `@UsePermision` plus `@Conditions()` authorization, and TanStack/Vite routes.

Each document is a stable library record with one current version, zero or more immutable historical versions, category metadata, access policy, and activity records. Object bytes live in storage; PostgreSQL stores metadata, object keys, version records, policy targets, and activity.

## Data model

Add a library schema with:

- `library_category`: id, name, description, parent category id, status, timestamps.
- `library_document`: id, title, description, category id, subcategory id (nullable), author, issuing department id (nullable), publication date, language, cover object key (nullable), publication status, featured/important flags, current version id (nullable), published/expiration dates (nullable), created/updated fields.
- `library_document_version`: id, document id, version number, object key, original file name, MIME type, size, uploader, upload timestamp, change description.
- `library_document_access`: one policy per document with view and download booleans plus access scope (`all`, `department`, `section`, `employee`); department, section, and employee targets are represented by junction tables.
- `library_document_tag`: document id plus normalized tag/keyword.
- `library_document_activity`: document id, employee id, activity type (`view`/`download`), version id, timestamp, optional reading page/session details.
- `library_document_reading_progress`: document id, employee id, version id, last page, updated timestamp, unique per document/version/employee.

Indexes cover category/status discovery, document publication/expiration, tag lookup, access targets, activity document/employee time, and version document/version number.

Generate one migration for the new tables and keep all migration files immutable. Soft-status transitions preserve archived records; document physical deletion is blocked without an authorized retention-policy decision.

## API

| Route | Input | Response | Errors | Permission |
|---|---|---|---|---|
| `POST /library/categories` | name, description, parent category id, status | created category | 400, 404, 403 | create `LibraryCategory` |
| `PATCH /library/categories/:id` | name, description, parent id, status | updated category | 400, 404, 409, 403 | update `LibraryCategory` |
| `GET /library/categories` | bounded list query | paginated categories | 403 | read `LibraryCategory` |
| `POST /library/documents/upload-url` | file name, MIME type, declared size | private upload URL, object key, expiry | 400, 403 | create `LibraryDocument` |
| `POST /library/documents` | title, description, category, subcategory, tags, author, department, language, dates, cover key, access scope/targets, status, file key | created document/current version | 400, 404, 409, 403 | create `LibraryDocument` |
| `PATCH /library/documents/:id` | mutable metadata, access policy, status, featured/important flags | updated document | 400, 404, 409, 403 | update `LibraryDocument` |
| `POST /library/documents/:id/versions` | new file key, change description | new current version | 400, 404, 409, 403 | update `LibraryDocument` |
| `POST /library/documents/:id/archive` | none | archived document | 400, 404, 409, 403 | update `LibraryDocument` |
| `POST /library/documents/:id/restore` | none | restored document | 400, 404, 409, 403 | update `LibraryDocument` |
| `DELETE /library/documents/:id` | retention confirmation | deleted or deliberate retention denial | 400, 404, 409, 403 | delete `LibraryDocument` |
| `GET /library/documents` | server-paginated search/filter/sort query | authorized employee list plus total | 403 | read `LibraryDocument` |
| `GET /library/documents/:id` | document id | authorized detail/current version/actions | 403, 404 | read `LibraryDocument` |
| `GET /library/documents/:id/view-url` | optional version id | private range-capable inline URL | 403, 404 | read `LibraryDocument` |
| `GET /library/documents/:id/download-url` | optional version id | private attachment URL | 403, 404 | read `LibraryDocument` |
| `PUT /library/documents/:id/progress` | version id, last page | saved progress | 400, 403, 404 | read `LibraryDocument` |
| `GET /library/reports/usage` | bounded date/category/department/user filters | usage totals, rankings, recent activity | 403 | read `LibraryReport` |

Every route derives the actor from the session. Existing-record reads use `@Conditions()` and services re-run document authorization and policy checks before detail, view, or download. The object key is never returned to unauthorized callers.

## States

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Published : Publish
  Draft --> Archived : Archive
  Published --> Unpublished : Unpublish or withdraw
  Unpublished --> Published : Republish
  Published --> Archived : Archive
  Unpublished --> Archived : Archive
  Archived --> Unpublished : Restore
  Published --> Published : Replace file
```

| From | Event | Guard | To | Permission | Side effect |
|---|---|---|---|---|---|
| Draft | Publish | valid category, file, metadata, and access policy | Published | update LibraryDocument | audit; optional notification |
| Draft/Published/Unpublished | Archive | current retention policy permits | Archived | update LibraryDocument | audit; remove from normal employee discovery |
| Archived | Restore | authorized, retention policy permits | Unpublished | update LibraryDocument | audit |
| Published/Unpublished | Republish | document still exists and is unexpired | Published | update LibraryDocument | audit |
| Published/Unpublished/Archived | Replace | file validates and object exists | same state | update LibraryDocument | new immutable version; audit |

## Access

Add `LibraryCategory`, `LibraryDocument`, and `LibraryReport` subjects. Use `manage` for System Administrator, `create/read/update/delete` for Library Administrator as granted by seed policy, and `read` for authorized employees.

Document access is enforced independently of RBAC:

- `all`: active, published, unexpired employee access;
- `department`: selected department or its sections;
- `section`: selected section;
- `employee`: selected employees;
- `canView` and `canDownload` are independent and never inferred from publication status.

Manager scope and employee department/section relations are checked through existing employee/department/section records. UI visibility is never an access-control decision.

## Web

Add employee routes under `_main/library`:

- library homepage and search/results;
- category browse;
- document details;
- responsive PDF reader.

Add administrator routes under `_main/settings/library` or `_main/library/admin`:

- category management;
- document management and upload/edit;
- access management;
- version history;
- activity/usage report.

Follow the existing detail/list guide, courses server-pagination patterns, and React Query route/data patterns. Every search/filter/page input belongs in the query key. Protected queries stay gated until the session is available.

PDF viewing uses a bundled PDF.js-style responsive reader over a private, range-capable URL. Downloads use a separate private attachment URL and remain hidden or disabled for view-only documents.

## Slices

| Slice | Touches | Proven at |
|---|---|---|
| S1 | category/document schemas, contracts, module/controller/service, upload-url flow, lifecycle states, audit | HTTP integration tests plus unauthorized create/publish/archive requests |
| S2 | access policy tables/service checks, server-paginated discovery, category/search/detail UI | HTTP integration tests for department/section/employee denial and server-filtered totals |
| S3 | private range/attachment delivery, PDF reader UI, progress/activity records | HTTP boundary test for direct URL denial and view/download policy, plus Playwright reader journey |
| S4 | version creation/history, usage queries, admin report UI | HTTP integration test for replacement/current-version behavior and view/download aggregation |

## Risks

- Signed URLs are bearer-like: TTL is short, keys stay private, and every URL issuance revalidates the current document policy and version.
- Replaced files must not mutate historical version metadata or activity; create a new version row and only update the document's current version.
- Upload reservation and quota accounting must clean up pending objects after interrupted uploads or failed attach transactions.
- PDF range responses in the memory/dev adapter and S3/S3-compatible adapters must preserve 206 behavior and inline content type.
- Restricted metadata must be filtered before serialization and not appear in employee lists, search, global search, or report drill-down.

## Decisions

- Reuse the existing object-storage module and presigned PUT/GET patterns; do not store file bytes or public object URLs in PostgreSQL.
- Use a 100 MB default file limit per existing `MEDIA_MAX_BYTES`, with an organization setting still allowing tighter limits.
- Support the PRD's PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, and TXT formats; office files are download-only in Increment 5 unless a later preview/conversion integration is approved.
- Reuse existing `Department` and `Section` scope plus specific employees for document targets; arbitrary organizational groups are deferred.
- Use a bundled PDF.js-style reader to provide consistent navigation, zoom, fit, search, fullscreen, and mobile behavior.
- Defer malware scanning until the deployment supplies a concrete scanner and operating policy; file type, size, private-storage, and authorization validation remain required.
- Keep full-text indexing/OCR, scheduled publication/expiration, report export, notifications, and watermarking behind explicit later decisions.
- Record view/download activity synchronously in a transaction or best-effort activity write with the serving decision; never infer a download from page load.

## Open decisions
None.
