# Design references: Docebo (visual) · Moodle & Canvas (structure)

**Status:** approved
**Applies to:** the web app (`apps/web`), learner and admin surfaces
**Companion:** [main and detail page UI guide](../../apps/web/src/components/detail-page.md)

## Purpose

We use **Docebo** as the primary *visual* reference (how the product should feel) and borrow the **course structure and progression model** from **Moodle** and **Canvas** (how content should be organized and navigated). This doc records what to take from each, how it maps to this codebase, and guardrails so the references don't fight our existing design system.

Rule of thumb: **Docebo sets the look; Moodle and Canvas set the bones.** Take layout, spacing, and progress treatment from Docebo. Take the module/section/completion model from Moodle and Canvas.

## Grounding

- Docebo and Canvas were reviewed via their public sites; their in‑app product UI is behind login, so product‑surface specifics (catalog cards, course player) are referenced from knowledge of the products and marked as such.
- Moodle was reviewed against the **live demo** (`school.moodledemo.net`, Moodle 5.3) logged in as a student, so its structure notes below are observed, not recalled.

## This repo's design system (source of truth)

Before adopting any reference, note what already exists in `apps/web/src/styles.css`:

- **Brand primary: teal `#255a66`** (dark: `#32707c`); `--ring` matches. This is the accent to build around — **not** Docebo's navy/coral.
- **Font: Geist Variable** (`--font-sans`, `--font-heading`); neutral grayscale foreground/muted/border tokens.
- **Radius `0.625rem`** with `--radius-sm…4xl` steps; surfaces are `rounded-lg`/`rounded-xl`.
- **Chart tokens `--chart-1…5` are grayscale** today (used by `chart-area-interactive.tsx` and `dashboard-breakdown-charts.tsx`).
- shadcn/ui primitives (`components/ui/*`), TanStack Router + React Query, i18n via `useI18n`.

**Consequence:** Docebo's *palette and marketing flash are out of scope*. We adopt its **layout density, card treatment, whitespace, type hierarchy, and progress visualization**, expressed through the teal token system above.

## Docebo — primary visual reference

**What it is good at (observed on docebo.com):** deep navy + vivid coral brand, large bold headings with small uppercase eyebrow labels, generous whitespace, soft white rounded cards on a tinted background, pill buttons, stat/testimonial cards, progress and badge motifs.

**Adopt (as principles, using our tokens):**

1. **Card‑first, airy layouts.** Content lives on rounded cards with comfortable padding and a hairline border, separated by whitespace — not packed tables/rules. Our `Card`, `rounded-lg border p-4` patterns already do this; lean further into it on catalog and learner surfaces.
2. **Strong type hierarchy per surface.** One clear page title (`PageHeader`), a muted one‑line subtitle, then content. Big numbers on dashboard stat cards (`SectionCards` already does `text-2xl/3xl font-semibold tabular-nums`).
3. **Prominent progress affordances.** Progress bars and completion states are first‑class and visible on cards, not buried. We have `ProgressBar` in `learning-home.tsx`; reuse it everywhere a course appears.
4. **Accent used sparingly.** One accent (teal `--primary`) for the primary action and active states; status colors reserved for meaning (completed = emerald, active = sky, locked/danger = muted/destructive) — matching what `learning-course.tsx` and `section-cards.tsx` already do.
5. **Friendly empty and loading states.** `empty-state.tsx` and `DetailPagePending` stay; keep copy product‑specific.

**Do not adopt:**

- Docebo's navy/coral hex palette, gradients, marketing hero sections, testimonial carousels, or oversized rounded‑2xl blobs. Our identity is teal + neutral shadcn.
- Gamification/badges/leaderboards — not in scope (no PRD capability selected).

**Where it lands:** `dashboard/*` (polish pass), the Courses **catalog/list**, and the learner **My Learning** home.

## Moodle — course structure reference

**What it is good at (observed in the live demo):** a course is a sequence of **sections** (topics/weeks), each holding **activities/resources**, with **completion tracking** shown both per section and per activity.

Observed specifics worth mirroring:

- **Student dashboard "Course overview"**: filter chips **All / In progress / Future / Past / Starred**, a course search, sort options (course name / last accessed / start date), and a **Card / List / Summary** display toggle. Each course **card** shows title, star, a **progress bar**, and an actions menu.
- **Course page**: a **left course menu** (Course, Participants, Activities, …) and a **"Section outline"** where each section collapses and shows **“Activities: N · Progress: x / y”**; individual activities show a completion affordance (**“Mark as done” / “To do”**) and a **“Go to section”** jump.

**Take:** the completion *language* and per‑section progress — this is already the shape of our data model.

**Do not take:** Moodle's dated block/bricky aesthetic, block drawer, or activity types (forum, quiz) — those are deferred capabilities.

**Mapping to this repo (already close):**

| Moodle idea | Our equivalent |
|---|---|
| Course → sections | `Course → modules` (`course-curriculum.tsx`, `learning-course.tsx` `CourseOutline`) |
| Section → activities/resources | `module → lessons` + lesson resources (`lesson-materials.tsx`) |
| Per‑section “Progress x/y” | add to `CourseOutline` module header |
| Activity “Mark as done / To do” | lesson `completed` / `locked` states + “Mark complete” button |
| Mandatory vs optional completion | `isMandatory` / `requireSequential` badges |

**Gaps to close for this direction:** show **per‑module progress** (e.g. “3 / 5”) in the learner `CourseOutline`, and a clearer **section‑level completion summary** in the authoring `CourseCurriculum`.

## Canvas — module progression reference

Canvas is the reference for **how a learner moves through ordered modules** (referenced from knowledge; live demo was not publicly reachable).

- **Modules** are the primary navigation unit, each rendered as a collapsible group with its items listed in order.
- Each module item may carry a **requirement** (“view”, “mark as done”, or a score threshold); **locked** items are visibly disabled until prerequisites are met, and there's a clear **next/previous** flow plus “resume where you left off”.
- A **left course‑navigation rail** gives persistent access to Home/Modules/etc. while content shows in the main pane.
- Course **dashboard cards** show the course color/identity, and the right rail surfaces **To Do / Coming Up**.

**Take:** per‑item requirement indicators, locked/unlocked clarity, next/previous navigation, and resume behavior.

**Do not take:** graded assignments, discussions, rubric/grading panels (that whole academic surface is `CAP-11/12/14`, deferred).

**Mapping to this repo (already close):**

| Canvas idea | Our equivalent |
|---|---|
| Left course nav rail | two‑column `CourseOutline` + `LessonBody` in `learning-course.tsx` |
| Locked module item | `lesson.locked` → `LockIcon` + “Complete the earlier lessons to unlock this one.” |
| Requirement indicator | `Mandatory` / `Sequential` badges (authoring) — not yet on the learner rail |
| Next/previous, resume | “advance to next unlocked lesson” in `complete` mutation; `resume` starts at first incomplete unlocked lesson |

**Gaps to close for this direction:** add a **previous/next lesson** control in `LessonBody`, surface **requirement chips** on each `CourseOutline` item, and keep the **resume cue** explicit (“Resuming where you left off”).

## Surface‑by‑surface plan

### Dashboard (`features/dashboard/*`)
- Docebo polish: keep `SectionCards` stat quartet; ensure consistent card padding, muted eyebrow labels, and one accent. Break down the wide `ChartAreaInteractive` with a short description like Docebo's “last 3 months” summary (already present).
- Keep grayscale `--chart-*` this increment (decided below); only change if a future visual pass shows it's needed, and then update tokens once in `styles.css`, not per‑chart.

### Courses (catalog / list — `features/courses/*`)
- This is the biggest visual shift. Today it's a server‑paginated **table** (`courses-table.tsx`), which is correct for the **admin** view (keep it — see the detail‑page guide).
- Add Docebo/Moodle‑style **course cards** as an **alternate display of the same server‑paginated list** (a table ⇄ cards toggle, decided below): title, code, delivery/status badges, capacity, and a progress bar when the viewer is enrolled. Reuse `ProgressBar` and `EmptyState`. A separate learner catalog route is **not** added.

### Learner home (`features/learning/learning-home.tsx`)
- Convert the current bordered rows into **Docebo‑style cards**: thumbnail/icon, title, code, progress bar, status badge, and a primary “Continue / Review” CTA. Add Moodle‑style **filter chips** (All / In progress / Completed) as client‑side filters over the existing list.

### Course player (`features/learning/learning-course.tsx`)
- Bring Canvas structure to the surface: **per‑module progress** in `CourseOutline`, **requirement chips** on lesson items, a **previous/next** control in `LessonBody`, and an explicit **resume** cue. Keep the existing lock/complete semantics.
- Keep the Docebo calm: sticky/nav rail on the left, content card on the right, progress header unchanged.

### Authoring (`features/courses/course-curriculum.tsx`)
- Show **module‑level progress/summary** (“N lessons · M mandatory”) to mirror Moodle’s section line. Keep the existing lock‑on‑enrollment behavior and `Can I="update" a="Course"` gating.

## Guardrails

1. **No new palette.** Translate Docebo into `--primary` (teal), neutral tokens, and existing status colors. Do not introduce navy/coral hex.
2. **Keep admin tables as tables.** The Courses `DataTable` is the server‑pagination reference; card views are additive, not a replacement for admin lists.
3. **Reuse, don't fork.** Prefer `Card`, `Badge`, `ProgressBar`, `EmptyState`, `RecordDetails`, `PageHeader`; extend them if needed rather than copying markup.
4. **Respect the structural lock.** Once a course has enrollments, curriculum/media stay locked (`hasEnrollments` in `course-curriculum.tsx`); UI changes must not weaken that.
5. **No grading/forum/quiz surfaces.** Borrow navigation and completion UX only; those capabilities are deferred (`CAP-11/12/14`).
6. **Accessibility.** Locked items need `aria-label` (as `LockIcon` already does); progress bars need `role="progressbar"` + `aria-valuenow` (as `ProgressBar` already does).
7. **i18n.** Any new copy goes through `t()`.

## Decisions

These were settled with the developer and drive the increment/slices in [scope.md § 3](../scope/scope.md):

1. **Catalog model → card view toggle on the existing Courses list.** Keeps the admin `DataTable` as the default and avoids a second data source; a separate learner catalog route is not added.
2. **Chart palette → keep grayscale `--chart-*`.** No palette change this increment; revisit only if the visual pass shows it's needed.
3. **Scope → one UI/UX increment, four vertical slices** (learner home cards, catalog card view, player structure, dashboard polish) — no new capabilities, no API/schema changes.

Result: increment **3 — Learner experience and catalog UI refresh** (planned) in [`docs/scope/scope.md`](../scope/scope.md).

## Verification

Docs‑only change: no app build required. Verify links resolve and the diff is documentation‑only (per the repo's boundary on documentation edits).
