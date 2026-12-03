# Product Requirements: Learning Management System

## Product Goal

Give organizations a centralized platform to create, organize, deliver, manage, and evaluate learning and training — for corporate employers, educational institutions, government bodies, training centers, professional-development providers, NGOs, and independent trainers. Deployable for a single organization or for multiple organizations with isolated data (see CAP-22).

The product connects training administration, learning delivery, evaluation/compliance, and organizational knowledge through shared learner (employee/student), course, enrollment, training, and digital-library records. It covers self-paced online learning (including in-browser video streaming and downloadable/view-only document materials), instructor-led classroom and virtual training, blended programs, and a centralized digital document library. It replaces fragmented, manual learning and document administration with a consistent, auditable, permission-aware system that tracks progress, assessments, attendance, mandatory/compliance training where used, certification, document access, and document usage.

Complete e-learning delivery — video lessons, document/audio materials, assessments, and certificates — is first-class. Core business processes are connected lifecycles:

- **Training administration:** training needs → training plans → programs / learning paths → courses → approval.
- **Learning delivery:** enrollment → online learning / classroom / virtual → assessment → completion.
- **Evaluation and compliance:** results → certificates → mandatory training (where configured) → reports → management decisions.

## Users / Actors

SRS roles map onto finer product roles below (corporate specializations retained as core).

- **Super Administrator** *(SRS: System Administrator)* — System-wide configuration, administrative accounts, roles, permissions, integrations, audit logs, and system monitoring.
- **Platform Administrator** — Optional cross-organization administration for multi-organization deployments: manages the shared course library and platform-wide settings across organizations (see CAP-22).
- **LMS Administrator** *(SRS: Organization Administrator)* — Organization-scoped users, departments, categories, training operations, course administration, and organizational settings.
- **HR Administrator** — Learner/employee profiles, imports, mandatory training rules, compliance monitoring, and training history (corporate and workforce contexts).
- **Training Manager** — Training needs, plans, learning programs/paths, approvals, resources, enrollment coordination, and training effectiveness.
- **Training Coordinator** — Schedules, venues, rooms, participants, instructor coordination, attendance, and logistics.
- **Instructor / Trainer** — Assigned courses, learning content, sessions, assessments, grading, attendance, and learner feedback.
- **Department Manager** *(SRS: Supervisor / Manager)* — Oversight of assigned learners/employees, training needs, nominations, approvals, outstanding training, and departmental reports.
- **Employee / Learner** *(SRS: Learner / Student)* — Course access, enrollment, learning activities, assessments, assignments, feedback, progress, and certificates.
- **Auditor / Management Viewer** *(SRS: Auditor / Read-Only User)* — Read-only access to authorized learning, compliance, certificate, and audit reports.
- **Library Administrator / Document Manager** — Uploads and maintains library documents, categories, publication, versions, access, notifications, and library reports.

A user may hold multiple roles where authorized. Authorization is enforced by backend services, not by navigation visibility; UI visibility is never an access control.

**Intended deploying organizations:** corporate organizations, educational institutions, government organizations, training centers, professional development institutions, NGOs, and independent training providers.

## Core Workflows

1. **User / learner onboarding** — Administrator or HR creates the user/employee record; assigns organization unit, department, position, and manager where applicable; creates or links the LMS account; assigns roles and permissions; sends activation instructions; the user activates where required, authenticates, and sees the role-appropriate dashboard.
2. **Training program / learning path creation and approval** — Identify training needs and create a plan or learning program; group courses into programs with mandatory and optional items and ordered learning-path steps; define objectives, target groups, completion requirements, and resources; submit for approval where required; on approval activate the program, associate courses, assign a coordinator, schedule activities, and publish.
3. **Course creation and publishing** — Create the course and configure code, description, category, objectives, delivery method, visibility (public / private / restricted), availability period, and completion rules; create modules and lessons; upload or link materials; configure assessments, assignments, and prerequisites; duplicate or version as needed; submit for review where required; publish (or set inactive/archive later).
4. **Learner online learning** — Log in and view available/assigned courses; self-enroll where permitted or request enrollment where approval is required; after approval or assignment access the course; study modules/lessons and complete required activities; the system calculates progress and validates completion; on meeting all requirements the course is completed and a certificate is generated if eligible.
5. **Classroom / instructor-led training** — Training manager creates a program/activity; coordinator schedules sessions and assigns instructor and venue (or virtual session); participants are selected/enrolled and notified; instructor conducts training; attendance is recorded; assessments/evaluations are completed; the system determines completion and certificate eligibility.
6. **Blended learning** — Learner enrolled in a blended course completes required online modules and assessments; after online prerequisites are satisfied attends required classroom/virtual sessions; attendance and practical assessments are recorded; the system checks all online, classroom, assessment, and assignment requirements; the course is completed and a certificate issued if eligible.
7. **Mandatory training** — Administrator defines a mandatory training rule and target group; the rule specifies the course, deadline, recurrence, and completion conditions; the system creates compliance assignments for eligible learners; learners and managers receive notifications; the system tracks progress and marks incomplete assignments overdue after the deadline; managers/HR monitor compliance reports and record authorized exemptions with reasons.
8. **Digital Library document publication** — Authorized library administrators upload a document, enter metadata, assign a category and tags, configure access and download rules, and save a draft or publish it; authorized employees discover and open it in the library, read it online or download it when permitted, and the system records activity and preserves replacement versions.

```mermaid
flowchart TD
  subgraph Admin["Training administration"]
    A1["Identify training needs"] --> A2["Create training plan / learning program"]
    A2 --> A3["Submit plan/program for approval"]
    A3 --> A4{"Approved?"}
    A4 -- No --> A2
    A4 -- Yes --> A5["Activate program, paths, courses, and activities"]
  end
  subgraph Delivery["Learning delivery"]
    B1["Enroll / nominate / assign / self-enroll"] --> B2["Online learning and/or classroom / virtual sessions"]
    B2 --> B3["Assessments, assignments, and attendance"]
  end
  subgraph Outcome["Evaluation and compliance"]
    C1["Determine completion and certificate eligibility"] --> C2["Issue verifiable certificates"]
    C2 --> C3["Track mandatory training and produce reports"]
  end
  A5 --> B1
  B3 --> C1
```

## Global Business Rules

- **BR-001** — Every employee/learner record that uses workforce identity shall have a unique employee identification number within its organization.
- **BR-002** — Every course shall have a unique course code within its organization.
- **BR-003** — A learner shall not have duplicate active enrollment in the same course.
- **BR-004** — Learners may access only courses for which they are authorized or enrolled (respecting public / private / restricted visibility and availability periods).
- **BR-005** — Course and program completion shall follow configured completion requirements.
- **BR-006** — An assessment shall not be marked passed until its final grade satisfies the passing score.
- **BR-007** — Manual assessment grading shall be completed before the final result is released when subjective questions are present.
- **BR-008** — Certificates shall only be issued when defined certification requirements are satisfied.
- **BR-009** — Instructors shall only manage assigned courses unless separately authorized.
- **BR-010** — Managers shall only access learners within their authorized reporting scope.
- **BR-011** — User/learner deactivation shall not erase historical learning records.
- **BR-012** — Mandatory training shall be assigned according to configured organizational rules.
- **BR-013** — Attendance shall be recorded per classroom/virtual session.
- **BR-014** — Courses with historical records shall be archived rather than physically deleted; archived courses retain historical learner records.
- **BR-015** — Assessment attempts shall be retained separately and shall not overwrite prior attempts.
- **BR-016** — Certificate revocation shall preserve the original issuance record.
- **BR-017** — Course content changes shall not silently alter historical completion evidence.
- **BR-018** — Training and enrollment approvals shall follow configured authorization rules.
- **BR-019** — Uploaded learning content shall be validated against configured file-type and file-size limits before storage; unsupported or oversized files are rejected.
- **BR-020** — Learning materials marked view-only shall not be downloadable by learners; download-allowed materials may be saved.
- **BR-021** — Video and document content shall be served only to authorized, enrolled learners and assigned instructors through access-controlled delivery.
- **BR-022** — An organization shall not exceed its configured storage quota; uploads that would exceed the quota are rejected.
- **BR-023** — Every course, material, learner, enrollment, assignment, report, and learning record shall belong to exactly one organization, and tenant data shall not cross organization boundaries except through the shared course library.
- **BR-024** — Content in the shared course library shall be managed by a platform administrator, while each adopting organization's learning records, progress, and completions remain its own.
- **BR-025** — Organizational administrators shall not access another organization's restricted data unless explicitly authorized.
- **BR-026** — Enrollment shall be prevented when prerequisites are not satisfied.
- **BR-027** — Important changes to grades, certificates, and user permissions shall be auditable.
- **BR-028** — Business rules (approvals, completion, grading, notifications) shall be configurable rather than hard-coded to one institution type.
- **BR-029** — Every Digital Library document shall belong to exactly one category and shall have an auditable publication lifecycle.
- **BR-030** — Only authorized administrators may upload, replace, publish, archive, restore, or delete library documents; all published documents must be authorized for the requesting employee.
- **BR-031** — Library view and download permissions are independent: view-only access shall not expose or enable the original file through the LMS download controls.
- **BR-032** — Replacing a library document shall create a new version while preserving the document's reference and previous versions for authorized historical access.
- **BR-033** — Archived documents shall not appear in normal employee browsing or search and shall remain subject to retention and audit policy.
- **BR-034** — Restricted library access shall be checked whenever a document is opened or downloaded; direct file storage URLs shall not be publicly accessible.
- **BR-035** — Every employee document view and download shall be recorded with the document and version accessed, subject to authorized retention policy.

## Lifecycles

### Course

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> UnderReview : Authorized user submits for review
  UnderReview --> Draft : Reviewer requests revision
  UnderReview --> Published : Reviewer/administrator approves and publishes
  Draft --> Published : Direct publish when review not required
  Published --> Inactive : Administrator sets inactive
  Inactive --> Published : Administrator reactivates
  Published --> Archived : Administrator archives (records preserved)
  Inactive --> Archived : Administrator archives
  Published --> UnderReview : Published as new version (Should)
  Archived --> [*]
```

### Enrollment

```mermaid
stateDiagram-v2
  [*] --> Requested
  Requested --> PendingApproval : Approval required
  Requested --> Active : Auto-approved, self-enroll permitted, or direct assignment
  PendingApproval --> Active : Approver approves
  PendingApproval --> Rejected : Approver rejects
  Active --> Completed : Completion requirements met
  Active --> Withdrawn : Learner withdraws / administrator cancels
  Active --> Expired : Enrollment or course deadline passes without completion
  Completed --> [*]
  Rejected --> [*]
  Withdrawn --> [*]
  Expired --> [*]
```

### Assessment Attempt

```mermaid
stateDiagram-v2
  [*] --> InProgress : Learner starts attempt within availability window
  InProgress --> Submitted : Learner submits
  InProgress --> Submitted : Auto-submit on timeout
  Submitted --> AutoGraded : Objective questions graded
  Submitted --> PendingManualGrading : Contains subjective questions
  PendingManualGrading --> Graded : Instructor completes manual grading
  AutoGraded --> Graded : Passing score evaluated
  Graded --> Released : Instructor releases controlled result
  Released --> [*]
```

### Library Document

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Published : Library administrator publishes
  Draft --> Archived : Library administrator archives
  Published --> Unpublished : Library administrator withdraws or unpublishes
  Unpublished --> Published : Library administrator republishes
  Unpublished --> Archived : Library administrator archives
  Published --> Archived : Library administrator archives
  Published --> Published : Library administrator replaces file (new version)
  Archived --> Unpublished : Library administrator restores
  Unpublished --> [*]
  Published --> [*] : Retention policy deletes
  Archived --> [*] : Authorized retention-policy deletion
```

### Certificate

```mermaid
stateDiagram-v2
  [*] --> Issued : Completion criteria met and eligibility confirmed
  Issued --> Expired : Expiry date reached
  Issued --> Revoked : Administrator revokes (issuance record preserved)
  Issued --> ExpiryReminder : Approaching expiry (Should)
  ExpiryReminder --> Expired : Expiry date reached
  Expired --> [*]
  Revoked --> [*]
```

### Compliance Assignment

```mermaid
stateDiagram-v2
  [*] --> Assigned : Mandatory training rule applies to learner
  Assigned --> InProgress : Learner begins training
  InProgress --> Completed : Completion requirements met before/after deadline
  Assigned --> Overdue : Deadline passes while incomplete
  InProgress --> Overdue : Deadline passes while incomplete
  Overdue --> Completed : Completed late
  Assigned --> Exempted : Authorized exemption approved (reason + audit)
  Overdue --> Exempted : Authorized exemption approved
  Completed --> [*]
  Exempted --> [*]
```

### Training Program / Learning Program

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Submitted : Training manager submits for approval
  Submitted --> Draft : Rejected — returned for revision
  Submitted --> Approved : Approver approves
  Approved --> Active : Courses/paths/activities scheduled and published
  Active --> Completed : Planned activities delivered / program requirements met
  Active --> Archived : Administrator archives
  Completed --> Archived : Administrator archives
  Archived --> [*]
```

### Training Session

```mermaid
stateDiagram-v2
  [*] --> Scheduled
  Scheduled --> Confirmed : Venue, room, instructor, and time confirmed
  Confirmed --> Rescheduled : Coordinator reschedules
  Rescheduled --> Confirmed : New schedule confirmed
  Confirmed --> Completed : Session delivered and attendance recorded
  Scheduled --> Cancelled : Coordinator cancels
  Confirmed --> Cancelled : Coordinator cancels
  Completed --> [*]
  Cancelled --> [*]
```

## End-to-End User Journey

A learner is assigned mandatory training, placed on a learning path, or wants a course. They log in and see assigned and available courses on a personalized dashboard. If enrollment requires approval, they request it (or a manager nominates them); otherwise they self-enroll where permitted or are enrolled by an administrator. They work through online modules and lessons and/or attend scheduled classroom or virtual sessions, then take assessments and submit assignments. Instructors grade subjective work and release results under controlled timing. When all configured completion requirements are met, the course (and, where applicable, the program/path) is marked completed; if the learner is eligible, a verifiable certificate is issued. Throughout, notifications keep the learner, manager, and instructors informed, compliance status is tracked against deadlines where mandatory rules apply, and consequential actions are recorded in the audit trail and surfaced in reports and dashboards.

```mermaid
flowchart LR
  A["Learner needs or is assigned training"] --> B["Logs in, views assigned and available courses"]
  B --> C{"Enrollment approval required?"}
  C -- Yes --> D["Requests enrollment / manager nominates"]
  D --> E{"Approved?"}
  E -- No --> F["Notified of decision; may retry later"]
  E -- Yes --> G["Enrolled"]
  C -- No --> G
  G --> H["Completes online lessons and/or attends classroom / virtual sessions"]
  H --> I["Takes assessments and submits assignments"]
  I --> J{"Grading complete and results released?"}
  J -- No --> H
  J -- Yes --> K{"Completion requirements met?"}
  K -- No --> H
  K -- Yes --> L["Course / program marked completed"]
  L --> M{"Certificate eligible?"}
  M -- Yes --> N["Verifiable certificate issued"]
  M -- No --> O["Completion recorded without certificate"]
```

A separate Digital Library journey begins when an authorized library administrator prepares an organizational document. The administrator enters metadata, chooses a category and tags, defines employee/department access and view/download rights, and publishes or schedules it. An employee signs in and discovers the document through the homepage, category browsing, or search. The LMS verifies authentication, publication state, expiration, and document authorization before opening or downloading; the employee reads supported PDF content in the integrated viewer or downloads an allowed original file, and the library records the document version and activity. An administrator may replace the file to create a new version or archive/withdraw the document while retaining its historical record.

```mermaid
flowchart LR
  A["Library administrator selects a document"] --> B["Enters metadata, category, tags, access, and download rules"]
  B --> C{"Publish now or save draft?"}
  C -- Draft --> D["Document remains unavailable"]
  C -- Publish --> E["Authorized employees discover document"]
  E --> F{"Employee authorized and document published?"}
  F -- No --> G["Access denied; no file URL exposed"]
  F -- Yes --> H{"View, download, or both permitted?"}
  H -- View --> I["Open authorized online viewer"]
  H -- Download --> J["Download authorized original file"]
  H -- Both --> K["View or download document"]
  I --> L["Record view and reading activity"]
  J --> M["Record download"]
  K --> L
  K --> M
```

## Capabilities

> Priority follows the source requirements: **unmarked requirements are Must** (required for the complete product); `(Should)` and `(Could)` are annotated inline and may be sequenced later by `/scope`. Delivery increments and slice boundaries are decided by `/scope`, not here.

### CAP-01 — Authentication and Access Management

**Goal:** Secure, role-aware access so only authorized, active users reach protected resources.

**Actors:** All users; Super Administrator and LMS Administrator for administration.

**Requirements:**
- Allow registered users to log in using assigned credentials.
- Support authentication by email, employee ID, or username.
- Store passwords using a secure password-hashing algorithm.
- Provide password reset and recovery.
- Support account activation, deactivation, and suspension.
- Support account verification where required by organization policy.
- Enforce role-based permissions on the backend.
- Support multiple roles per user where authorized. `(Should)`
- Maintain login history and failed authentication attempts.
- Support configurable session expiration.
- Support multi-factor authentication. `(Should)`
- Support corporate / institutional single sign-on (SSO). `(Should)`
- Prevent inactive or suspended users from accessing protected resources.

**Dependencies:** none

**Open Questions:**
- Is multiple-role support enabled in the first increment, or single-role until later?

### CAP-02 — Employee / Learner Management

**Goal:** Reliable learner (employee/student) profiles and training histories that persist across organizational change and departure.

**Actors:** HR Administrator, LMS Administrator, Department Manager.

**Requirements:**
- Allow authorized administrators to create user/learner accounts and profiles.
- Allow authorized administrators to update profile information.
- Allow users to update their own profiles within configured limits.
- Support bulk user registration and import using XLSX or CSV.
- Prevent duplicate employee identification numbers within an organization.
- Associate learners with organizations, departments, business units, teams, and positions.
- Support transfers between departments while preserving training history.
- Deactivate LMS access when a learner leaves the organization.
- Retain historical learning records after deactivation.
- Support synchronization with an external HR / identity directory. `(Should)`
- Restrict managers to learners within their authorized organizational scope.
- Maintain user activity records for consequential actions (see CAP-20).

**Dependencies:** CAP-01, CAP-03

**Open Questions:**
- When an HR system is the authoritative source, which fields may local administrators still edit?
- For non-workforce institutions (schools, open training providers), which identity fields replace employee ID?

### CAP-03 — Organizational Structure Management

**Goal:** Model organizations so training targeting, approvals, and reporting respect hierarchy and scope.

**Actors:** Super Administrator, LMS Administrator, HR Administrator; Department Manager (read).

**Requirements:**
- Register and manage organizations; support multiple organizations on the platform (see CAP-22).
- Allow organizations to manage their profiles.
- Create and manage departments, divisions, branches, teams, and sections.
- Define department managers and reporting relationships.
- Assign learners to organizational units and positions.
- Maintain organizational hierarchy and historical assignments.
- Support organization-specific administrators.
- Restrict organizational data access according to permissions.
- Support configurable hierarchy depth and structure. `(Should)`

**Dependencies:** none

**Open Questions:**
- What maximum hierarchy depth and structure variability must the first release support?

### CAP-04 — Training Program, Learning Program, and Plan Management

**Goal:** Plan and approve structured training initiatives and learning programs/paths tied to organizational objectives and targets.

**Actors:** Training Manager, Training Coordinator, Department Manager, HR Administrator, LMS Administrator.

**Requirements:**
- Allow training managers and authorized administrators to create and manage training plans and learning programs.
- Allow a program to contain multiple courses and activities.
- Support mandatory and optional courses within a program.
- Support learning paths with ordered steps and prerequisites between courses/activities.
- Define training objectives, expected outcomes, and program completion requirements.
- Define target departments, positions, and learner groups.
- Assign learners to learning programs and track overall program progress.
- Support annual, quarterly, and other periodic training plans.
- Support configurable program approval workflows.
- Track planned versus completed training activities.
- Track program budgets and expenditure where enabled. `(Should)`
- Maintain program history and status changes.

**Dependencies:** CAP-02, CAP-03, CAP-06

**Open Questions:**
- Which programs and plans require approval, and what approval chains are configurable?
- How strictly must learning-path ordering be enforced versus advisory sequencing?

### CAP-05 — Training Needs Assessment

**Goal:** Identify skill and training gaps and turn approved needs into delivered training.

**Actors:** HR Administrator, Department Manager, Training Manager.

**Requirements:**
- Allow HR and managers to identify learner and departmental training needs.
- Define competencies and required proficiency levels for positions. `(Should)`
- Record learner competency assessments. `(Should)`
- Identify gaps between required and current competency levels. `(Should)`
- Prioritize training needs and convert approved needs into training plans.
- Maintain historical training needs assessments.

**Dependencies:** CAP-02, CAP-03, CAP-04

**Open Questions:**
- Is a full competency framework required in the first release, or are the competency capabilities later-scope for some sectors?

### CAP-06 — Course Management

**Goal:** Author, configure, version, publish, and retire courses for online, classroom, virtual, and blended delivery.

**Actors:** Instructors (assigned), Training Manager, LMS Administrator, Training Coordinator (read).

**Requirements:**
- Allow authorized users to create, update, and manage courses.
- Assign a unique course code to every course within an organization.
- Support course categories and classifications.
- Support course descriptions, learning objectives, duration, and estimated completion time.
- Support online, classroom, virtual, and blended delivery methods.
- Assign instructors to courses; support multiple instructors per course. `(Should)`
- Support course modules and lessons.
- Support course prerequisites.
- Configure course completion requirements.
- Configure course enrollment limits, availability periods, and enrollment deadlines.
- Support public, private, and restricted course visibility.
- Support draft, published, archived, and inactive course statuses.
- Allow courses to be duplicated.
- Support course review and publishing approval. `(Should)`
- Maintain course version history. `(Should)`
- Prevent deletion of courses with historical learning records; allow archival instead.

**Dependencies:** CAP-01, CAP-07

**Open Questions:**
- Which courses require review before publishing, and who approves per category?
- How do public vs restricted visibility interact with multi-organization and shared-library courses?

### CAP-07 — Learning Content and Curriculum Management

**Goal:** Build and maintain the lesson-level curriculum and learning materials learners consume, including uploaded video and document resources stored in object storage.

**Actors:** Instructors (assigned), LMS Administrator; all others read.

**Requirements:**
- Create, edit, reorder, and archive course modules; create lessons within modules; organize content as course → module → lesson (and optionally topic groupings within a module).
- **Upload and store video lessons** to object storage (see CAP-23 for storage, streaming, size limits, supported formats, quotas, and backup).
- **Upload and store learning materials:** PDF documents, PowerPoint presentations, Word documents, audio files, images, and other permitted material types.
- Support text-based learning materials and external learning resource links.
- **Support downloadable and view-only materials:** each resource is flagged download-allowed or view-only, and view-only resources must not expose a direct download URL.
- **Allow instructors to update, replace, or remove learning materials**, with the previous version retained where version history applies.
- Embed external learning resources where permitted. `(Should)`
- Configure lesson availability, access conditions, and sequential or flexible completion rules.
- Mark lessons as mandatory or optional.
- Track learner access and lesson completion.
- Support multiple learning resources of mixed types per lesson.
- Preview content before publishing.
- Maintain content version history. `(Should)`
- Maintain content access permissions.
- Validate file types, sizes, and access permissions on upload; reject unsupported or oversized files with a deliberate 4xx.

**Dependencies:** CAP-06

**Open Questions:**
- What file-type, size, and storage limits apply per organization and per lesson? (Defaults are defined in CAP-23; whether they are configurable per organization remains open.)

### CAP-08 — Enrollment Management

**Goal:** Reliably enroll the right learners into the right courses through requests, nominations, direct assignment, self-enrollment, bulk enrollment, and mandatory enrollment.

**Actors:** Learners (request / self-enroll), Department Managers (nominate/approve), Administrators and Training Coordinators (direct/approve/bulk).

**Requirements:**
- Allow learners to request enrollment in eligible courses.
- Allow self-enrollment where the course permits it.
- Allow managers to nominate learners for training.
- Allow administrators to enroll learners directly and in bulk.
- Support configurable enrollment approval workflows.
- Support enrollment deadlines and cancellation.
- Prevent duplicate active enrollments in the same course.
- Enforce course capacity limits.
- Validate course prerequisites before enrollment.
- Support mandatory training enrollment.
- Allow instructors to view enrolled learners for their courses.
- Track enrollment status and maintain enrollment history.
- Notify learners of enrollment decisions.

**Dependencies:** CAP-02, CAP-06

**Open Questions:**
- Which courses require approval, and does approval flow to the manager, the training coordinator, or both?

### CAP-09 — Online Learning Experience

**Goal:** Let learners progress through online content with accurate progress, resumption, and completion tracking.

**Actors:** Employees / Learners.

**Requirements:**
- Provide a personalized learner dashboard.
- Display enrolled courses, modules, and lessons.
- Allow learners to access enrolled courses and learning resources.
- Track lesson and course progress, including completed and pending lessons.
- Allow learners to learn at their own pace where the course allows.
- Allow learners to resume from their last learning activity.
- Enforce configured prerequisite lesson completion and sequential access where configured.
- Display course completion requirements and deadlines.
- **Play video lessons directly inside the LMS via streamed playback** (no download required) with standard playback controls: play, pause, seek, volume, and fullscreen.
- **Remember and restore the learner's last playback position** per video lesson.
- **Track video completion and viewing progress** (percent watched / watched position) and mark a video lesson complete under the configured completion rule.
- **Support subtitles/captions and multiple video resolutions** where the source provides them.
- Track learning hours where applicable.
- Record relevant learning activity timestamps.
- Support course discussions and interactions where enabled (see CAP-14).

**Dependencies:** CAP-07, CAP-08, CAP-23

**Open Questions:**
- Which completion rules (lesson completion, assessment pass, video watched %, attendance) combine into course completion per course?
- What watched-percentage or position threshold marks a video lesson complete by default?

### CAP-10 — Classroom and Instructor-Led Training

**Goal:** Schedule and deliver instructor-led sessions with correct venues, instructors, participants, and conflict prevention — including scheduled virtual sessions.

**Actors:** Training Coordinator, Instructor / Trainer, Training Manager.

**Requirements:**
- Allow coordinators to schedule classroom and virtual training sessions.
- Support multiple sessions for a course.
- Assign venues, rooms, dates, and times.
- Support scheduled virtual learning sessions and virtual meeting links. `(Should)`
- Prevent overlapping confirmed room bookings.
- Prevent instructor scheduling conflicts.
- Enforce session capacity limits.
- Assign enrolled participants to sessions.
- Notify participants of schedules and changes.
- Support session rescheduling and cancellation.
- Record attendance for each session.
- Support QR-code attendance verification. `(Could)`

**Dependencies:** CAP-03, CAP-06, CAP-08

**Open Questions:**
- How are participants distributed across multiple sessions of one course (manual, automatic, or capacity-based)?

### CAP-11 — Assessment and Examination Management

**Goal:** Author, deliver, grade, and release assessments with reliable attempt history and pass/fail integrity.

**Actors:** Instructors, Training Manager, Employees / Learners.

**Requirements:**
- Create assessments associated with courses or lessons.
- Support question banks and question categories.
- Support multiple-choice, true/false, short-answer, essay, matching, fill-in-the-blank, multiple-select, and file-submission questions.
- Assign marks and configure passing scores.
- Support random question selection and randomized answer options where configured. `(Should)`
- Configure assessment duration, start/end dates, and availability windows.
- Configure maximum attempts and retake policies.
- Automatically grade objective questions.
- Support manual grading of subjective questions.
- Support weighted grading across assessment components.
- Calculate assessment scores and final course grades.
- Support pass, fail, and incomplete result statuses.
- Support instructor feedback and controlled result release / publication.
- Allow authorized grade adjustments with audit records.
- Maintain assessment attempt and grading history.
- Record start and submission times and auto-submit on timeout.
- Display assessment results according to configured rules.

**Dependencies:** CAP-06, CAP-08

**Open Questions:**
- What are the default retake, randomization, and result-release policies per course or assessment?

### CAP-12 — Assignment Management

**Goal:** Let instructors issue assignments and learners submit work with clear deadlines, grading, and feedback.

**Actors:** Instructors, Employees / Learners.

**Requirements:**
- Allow instructors to create assignments and instructions.
- Set submission deadlines and maximum marks.
- Support text and file submissions.
- Configure accepted file types and submission limits.
- Allow learners to update submissions before deadlines where permitted.
- Record submission timestamps and late submissions according to configured policies.
- Allow instructors to review submissions, assign grades, and provide written feedback.
- Track submission status.
- Support returned assignments and resubmission where configured. `(Should)`
- Maintain assignment submission history.

**Dependencies:** CAP-06, CAP-08

**Open Questions:**
- What is the default late-submission and resubmission policy?

### CAP-13 — Attendance Management

**Goal:** Record accurate per-session attendance with auditable corrections and threshold reporting.

**Actors:** Instructor / Trainer, Training Coordinator; managers and administrators (read/report).

**Requirements:**
- Record attendance for each scheduled training session.
- Support Present, Absent, Late, and Excused statuses.
- Restrict attendance updates to authorized instructors and coordinators.
- Maintain attendance correction history.
- Calculate attendance percentages and identify learners below thresholds.
- Generate attendance reports.

**Dependencies:** CAP-10

**Open Questions:**
- What attendance-threshold rules determine completion eligibility, and are they configurable per course?

### CAP-14 — Course Evaluation, Feedback, and Collaboration

**Goal:** Collect learner feedback, enable course discussions and instructor interaction, and aggregate feedback to measure course and instructor effectiveness.

**Actors:** Employees / Learners (respond / discuss), Instructors (interact / moderate), Training Manager and Instructors (analyze).

**Requirements:**
- Create configurable training evaluation questionnaires.
- Support rating-scale and text-based questions.
- Support anonymous feedback where configured. `(Should)`
- **Provide per-course discussion forums** where learners can post questions and feedback and instructors can reply. `(Should)`
- Support comments on learning materials where enabled. `(Should)`
- Allow authorized users to moderate discussions. `(Should)`
- Aggregate course and instructor evaluation results.
- Generate course effectiveness reports. `(Should)`

**Dependencies:** CAP-06, CAP-08

**Open Questions:**
- When is feedback anonymous vs attributed, and who may view individual responses?
- Are course discussions moderated by default, and who can view or remove posts?

### CAP-15 — Certification Management

**Goal:** Issue, verify, and maintain certificates that trace to completion records.

**Actors:** LMS Administrator and Training Manager (configure/issue), Employees / Learners (receive/verify), Auditors (read).

**Requirements:**
- Generate certificates when configured completion criteria are met (including passing score where applicable).
- Allow administrators to configure certificate templates.
- Generate unique certificate identifiers / numbers and verification codes.
- Include learner, course, completion, issue, and expiry information as applicable.
- Generate downloadable PDF certificates.
- Provide certificate verification.
- Maintain certificate issuance and revocation history.
- Support certificate expiration where applicable.
- Support certificate revocation by authorized users.
- Notify learners before certificates expire. `(Should)`

**Dependencies:** CAP-08, CAP-09, CAP-10, CAP-11, CAP-12

**Open Questions:**
- What certificate validity periods and re-issuance rules apply per course or program?

### CAP-16 — Mandatory and Compliance Training

**Goal:** Ensure required training is assigned, tracked, escalated, and reportable with auditable exemptions.

**Actors:** HR Administrator, LMS Administrator, Department Manager, Employees / Learners.

**Requirements:**
- Define mandatory training courses and requirements.
- Assign mandatory training by department, position, or learner group.
- Configure completion deadlines and recurrence intervals.
- Track learner compliance status.
- Notify learners of upcoming deadlines.
- Notify managers of overdue learners.
- Identify outstanding training requirements for managers.
- Generate compliance reports.
- Support approved exemptions with reason and audit history.

**Dependencies:** CAP-06, CAP-08, CAP-17

**Open Questions:**
- Who is authorized to approve exemptions, and how is recurrence handled when a learner changes role mid-cycle?

### CAP-17 — Notifications and Communication

**Goal:** Deliver timely, reliable notifications across channels without losing or duplicating business transactions.

**Actors:** All users (recipients); administrators (templates).

**Requirements:**
- Provide in-app / system notifications.
- Notify users about enrollment, upcoming sessions, assignment deadlines, examination schedules, published results, and course completion.
- Support email notifications.
- Support SMS notifications through an integrated provider. `(Should)`
- Provide configurable notification templates and preferences.
- Track notification delivery attempts and statuses; maintain notification history.
- Retry temporary delivery failures without duplicating business transactions.

**Dependencies:** CAP-01

**Open Questions:**
- Which events are notification-worthy by default, and which channels are enabled per organization?

### CAP-18 — Reporting and Analytics

**Goal:** Give administrators, managers, and auditors accurate, permission-scoped, exportable learning, training, and compliance insight.

**Actors:** All roles with report permissions; Auditor read-only.

**Requirements:**
- Provide an administrative dashboard with totals for users, active learners, courses, programs, enrollments, and completions.
- Report on learners, departments, courses, enrollments, and training activity.
- Report course progress, completion, dropout, pass, and failure rates.
- Display learner performance and training attendance statistics.
- Provide individual learner reports and training histories / certificate records.
- Report instructor assignments, sessions, grading, and learner performance.
- Generate organization-level reports.
- Compare planned and delivered training.
- Report mandatory training completion, overdue items, and exemptions.
- Support filters by date, organization, department, course, employee/learner, instructor, and status.
- Export authorized reports to common formats (PDF and Excel).
- Provide historical reporting; enforce report-level permissions and record generation timestamps.

**Dependencies:** CAP-02, CAP-06, CAP-08, CAP-09, CAP-10, CAP-11, CAP-15, CAP-16

**Open Questions:**
- Are reports generated on demand, scheduled, or both in the first release?

### CAP-19 — Role-Specific Dashboards

**Goal:** Give each role a focused, actionable landing view of their responsibilities and status.

**Actors:** Administrators, Training Managers, Instructors, Department Managers, Employees / Learners.

**Requirements:**
- Provide role-specific dashboards after authentication based on roles and permissions.
- Show administrators system, user, course, and completion metrics.
- Show training managers plans, approvals, programs, and implementation status.
- Show instructors courses, sessions, learners, and pending grading.
- Show department managers departmental training and compliance status.
- Show learners assigned courses, progress, deadlines, and certificates.

**Dependencies:** CAP-18, CAP-09, CAP-10, CAP-11, CAP-16

**Open Questions:**
- Which metrics are authoritative on each dashboard vs. drill-down reports?

### CAP-20 — Audit and Activity Management

**Goal:** Provide a trustworthy, tamper-resistant record of consequential actions for accountability and compliance.

**Actors:** Super Administrator, Auditor / Management Viewer; all actors generate events.

**Requirements:**
- Record user creation, deactivation, suspension, and role/permission changes.
- Record course, content, enrollment, grading, attendance, and certificate changes.
- Record critical configuration changes and compliance exemptions.
- Capture actor, action, entity, timestamp, and relevant before/after values.
- Protect audit records from modification by ordinary users.
- Support review of authorized audit information by auditors.

**Dependencies:** CAP-01

**Open Questions:**
- What is the required audit retention period, and who besides auditors may inspect audit records?

### CAP-21 — System Administration and Configuration

**Goal:** Let administrators configure organization-wide settings that govern the product for one organization (each organization configures its own instance settings; see CAP-22 for multi-organization isolation).

**Actors:** Super Administrator, LMS Administrator.

**Requirements:**
- Configure organization name, logo, and branding.
- Configure default language, time zone, and date/time formats.
- Configure password policy and session expiration.
- Configure enrollment and approval policies.
- Configure course completion rules and assessment / grading defaults.
- Configure attendance thresholds and certificate validity rules.
- Configure certificate and notification templates.
- Configure course categories and training periods.
- Configure file upload limits, allowed extensions, and per-organization storage quotas.
- Configure approval workflows and reminder schedules.
- Monitor system activities; manage integrations with external systems.
- Support data backup and restoration procedures (operational; see Cross-Cutting).
- Settings are organization-scoped: each organization maintains its own configuration and data isolation (see CAP-22).

**Dependencies:** CAP-17, CAP-18

**Open Questions:**
- Which settings are organization-wide vs. overridable per department, course, or program?

### CAP-22 — Multi-Organization Support

**Goal:** Support multiple organizations on one platform with isolated courses, content, people, assignments, reports, and records, while allowing an optional platform-managed shared course library.

**Actors:** Platform Administrator (shared library / cross-organization administration), and per-organization Super Administrator, LMS Administrator, and HR Administrator.

**Requirements:**
- Every course, learning material, video/document/audio asset, learner, instructor, administrator, training program, learning assignment, report, and learning record belongs to exactly one organization.
- Each organization maintains its own **courses and learning materials**, **videos and document storage**, **learners, instructors, and administrators**, **training programs and learning assignments**, and **reports and learning records**.
- Enforce tenant data isolation on every backend query and mutation; a user may only access data for organizations they are a member of. Authorization is enforced by backend services, not by navigation.
- A **Platform Administrator** may optionally curate and manage a **shared course library** that multiple organizations can access. Courses shared from the library are read-only copies or references in the consuming organization; each organization's learning records, progress, and completions remain its own.
- Organizations cannot see each other's people, content, progress, or reports unless content is explicitly shared via the shared course library.
- Organization membership and roles are administered per organization; a platform administrator's cross-organization rights are explicitly granted and audited.

**Dependencies:** CAP-01, CAP-02, CAP-06, CAP-07, CAP-08, CAP-15

**Open Questions:**
- Is multi-organization mandatory in the initial release, or a later increment layered on a single-organization deployment?
- When a shared-library course is adopted by an organization, is it copied at adoption time or referenced live?
- Who governs platform-administrator access and the shared course library, and how are cross-organization actions audited?

### CAP-23 — Video and Content Storage, Streaming, and Delivery

**Goal:** Reliably store, stream, and deliver video and document learning content with defined limits, access control, quotas, and backup.

**Actors:** Super Administrator and LMS Administrator (configure), Instructors (upload), platform/DevOps (operate); Employees / Learners (consume).

**Requirements:**
- **Storage:** Store uploaded videos and documents in object storage (e.g. S3-compatible), not in the application database; keep only metadata and object keys in the database.
- **Video streaming:** Stream video for in-browser playback (HTTP range/segmented streaming) without requiring a full download; support adaptive/multiple resolutions and subtitle tracks where available.
- **File-size limits:** Enforce configurable maximum file size per file and per upload type (default defined per organization); reject oversized uploads with a deliberate 4xx before storing.
- **Supported formats:** Accept a defined allowlist of formats — at minimum video (e.g. MP4/H.264, WebM), documents (PDF, DOCX, PPTX), audio (MP3, M4A), and images (PNG, JPEG); reject unsupported types.
- **Access permissions:** Serve content only to authorized learners/instructors through authenticated, time-limited URLs or a gated streaming endpoint; view-only materials must not expose a downloadable source; enforce access at the backend per enrollment/authorization.
- **Storage quotas:** Enforce a per-organization storage quota (and optionally per-course limits); surface usage and block uploads that would exceed the quota.
- **Backup:** Back up object storage/documents/media on a defined schedule consistent with the platform backup targets (see Backup and Disaster Recovery); backups encrypted and restorable.
- **Retention:** Retain or purge media per organization retention policy without breaking historical completion records.

**Dependencies:** CAP-07, CAP-09, CAP-22

**Open Questions:**
- What are the concrete default per-file size limits, allowed format allowlist, and per-organization storage quotas?
- Is transcoding to multiple resolutions required in the initial release, or only pass-through streaming of pre-encoded sources?
- Which object-storage provider and CDN are used per deployment, and what is the media backup/restore RPO/RTO?

### CAP-24 — Digital Library Document Administration

**Goal:** Let authorized administrators upload, describe, organize, publish, replace, archive, and retain organizational documents.

**Actors:** System Administrator and Library Administrator / Document Manager (manage); Employees / Learners (consume published documents).

**Requirements:**
- Allow authorized administrators to upload PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, and TXT documents.
- Let administrators configure the organization-wide allowed document formats.
- Require document title and allow description, category and subcategory, tags and keywords, author or issuing department, publication date, language, optional cover image, access policy, and publication status.
- Support draft, published, unpublished, and archived document statuses.
- Allow scheduled publication and optional expiration dates. `(Should)`
- Allow administrators to search, filter, edit, feature, mark important, publish, unpublish, archive, restore, and delete documents according to retention policy.
- Replace a document file without creating a separate library entry.
- Create a new document version on replacement and preserve the document reference, version number, uploader, upload date, and optional change description.
- Keep previous versions available to authorized administrators.
- Allow optional employee notifications when a document is published or materially updated.
- Prevent deletion of documents where it would conflict with configured organizational retention or audit requirements.
- Validate uploaded files for type and size and reject unsupported or oversized files with a deliberate error.
- Where operationally available, scan uploaded files for malware before publication. `(Should)`

**Dependencies:** CAP-01, CAP-02, CAP-03, CAP-17, CAP-20, CAP-23

**Open Questions:**
- What are the maximum file size, default allowed-format allowlist, and upload interruption/recovery behavior?
- Does deletion require a configurable retention period and dual authorization, or can authorized administrators delete after retention has elapsed?

### CAP-25 — Digital Library Organization and Discovery

**Goal:** Help employees find the published documents they are authorized to access through categories, metadata, and search.

**Actors:** Library Administrator / Document Manager (organize); Employees / Learners (browse and search).

**Requirements:**
- Provide an employee Digital Library homepage with search, categories, recently added, featured, popular, most downloaded, recommended documents where enabled, and recently viewed documents where enabled.
- Support configurable hierarchical categories and subcategories.
- Allow employees to browse by category, subcategory, publication date, document type, issuing department, and tags or keywords.
- Return only published, unexpired, and authorized documents in employee browsing and search results.
- Search by document title, description, tags, keywords, author or issuing department, and category.
- Support full-text search within indexed PDF documents where the organization enables indexing. `(Should)`
- Exclude archived documents from normal employee library results.
- Display document details including title, description, category, author or issuing department, publication date, file type and size, current version, availability, online reading, and download options.

**Dependencies:** CAP-24

**Open Questions:**
- Are recommendations and popularity rankings required in the initial release or deferred to later analytics?
- When full-text indexing is enabled, what is the acceptable search result latency and re-indexing behavior after replacement?

### CAP-26 — Digital Library Viewing and Downloading

**Goal:** Give authorized employees a secure in-browser reading experience and enforce independent online-view and download permissions.

**Actors:** Employees / Learners (view/download); Library Administrator / Document Manager (configure).

**Requirements:**
- Provide an integrated PDF reader within the LMS for supported PDF documents.
- Support PDF page navigation, zoom, text search, fit-to-page, fit-to-width, fullscreen, and standard reading controls.
- Use a responsive reader experience on desktop, tablet, and mobile browsers.
- Remember the employee's last PDF page where practical, without asserting that remembered reading activity proves understanding.
- Validate authentication, publication status, authorization, and expiration on every viewer or download request.
- Serve document files only through access-controlled delivery; do not expose private files through public or direct storage URLs.
- Support view online only, download only, view and download, and restricted access for selected departments, teams, groups, or employees.
- Allow PDF reading without requiring a download when viewing is permitted.
- Provide the original file in its original format when downloading is permitted and record the download and document version.
- Hide or disable unauthorized download controls, and do not expose the original download source for view-only documents.
- Treat online-only access as LMS download prevention, not absolute protection against device-level screenshots or copying.
- Support printing when the document policy permits it. `(Should)`
- Support HTTP range requests or equivalent streaming for large PDF files where appropriate.

**Dependencies:** CAP-24, CAP-25

**Open Questions:**
- For DOC, DOCX, PPT, XLS, and TXT files, is online viewing supported through conversion/previews or is download the only employee action?
- What print, screenshot, and browser capability restrictions are configurable versus merely recommendations?

### CAP-27 — Digital Library Access, Activity, and Reporting

**Goal:** Restrict confidential documents and provide administrators with trustworthy usage and operational reports.

**Actors:** System Administrator, Library Administrator / Document Manager (manage/report); Employees / Learners (generate activity); Department Managers and Auditors (read authorized reports).

**Requirements:**
- Grant document access to all employees or selected departments, divisions, teams, groups, or specific employees.
- Keep restricted document metadata and content hidden from unauthorized employees.
- Record confidential or restricted access attempts where policy requires it.
- Record document views and downloads with document, employee, date/time, activity type, and document version.
- Optionally record reading progress or last-viewed page and identify reading activity as an indicator rather than proof of completion.
- Provide administrators totals for published and archived documents, views, downloads, category counts, issuing departments, and recently accessed documents.
- Provide most-viewed and most-downloaded reports, date-range usage reports, department usage, and employee document access history subject to report permissions.
- Support filtering document and usage reports by category, issuing department, publication date, employee, department, and date range.
- Export authorized library reports to PDF and Excel.
- Record administrative document, access-policy, replacement, publication, archive, restore, and deletion actions for audit.
- Notify eligible employees when a new document is published or an important document is updated; support department and employee targeting. `(Should)`
- Send expiration reminders where a document has an expiration date. `(Should)`
- Allow notification events and channels to be configured to prevent unnecessary messages.

**Dependencies:** CAP-24, CAP-25, CAP-26, CAP-17, CAP-18, CAP-20

**Open Questions:**
- How long must document activity records and access-attempt records be retained?
- Which report dimensions and export volumes require scheduled report generation in the first release?

## Cross-Cutting Requirements

### Authorization model

- Role-Based Access Control (RBAC); a user may hold multiple roles where authorized. Authorization is enforced by backend services; navigation visibility is not a control.
- Instructor permissions apply only to assigned courses and sessions. Resource-ownership and organizational-scope restrictions are enforced everywhere.
- Managers are limited to learners within their authorized reporting scope; learners are limited to their own records and courses for which they are authorized or enrolled.
- Library Administrators may manage authorized document areas, while employees may view or download only documents and versions granted by the document access policy.

**Module × role permission summary** (CRUD = create/read/update/delete; RU/R = read/update or read only; `Own` = own records; `Request` = request/approve actions):

| Module | Admin | HR | Training Mgr | Coordinator | Instructor | Dept. Mgr | Learner | Auditor |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Users | CRUD | RU | R | R | R | R | Own | R |
| Organization | CRUD | RU | R | R | - | R | - | R |
| Courses | CRUD | R | CRUD | R | CRUD* | R | R | R |
| Training plans | CRUD | RU | CRUD | RU | R | R | R | R |
| Enrollment | CRUD | RU | CRUD | RU | R | A/R | Request | R |
| Content | CRUD | R | R | R | CRUD* | - | R | R |
| Sessions | CRUD | R | CRUD | CRUD | RU* | R | R | R |
| Assessment | CRUD | R | R | R | CRUD* | R | Own | R |
| Attendance | CRUD | R | R | CRUD | RU* | R | Own | R |
| Certificates | CRUD | R | RU | R | R | R | Own | R |
| Reports | CRUD | RU | RU | R | R | R | Own | R |
| Settings | CRUD | - | - | - | - | - | - | - |

\* Instructor permissions apply only to assigned courses and sessions.

### Performance (initial acceptance targets)

- Standard page response: 95% under 3 seconds under normal load.
- Standard API response: 95% under 500 ms, excluding long-running operations.
- Dashboard load under 3 seconds; typical search under 2 seconds; typical report generation under 30 seconds.
- Efficient searching, filtering, and reporting for expected data volumes.
- Initial capacity target of 1,000 concurrent users; these are acceptance targets, not guaranteed infrastructure benchmarks, and load testing establishes actual capacity.
- Library searches, category filters, and the library homepage shall meet the standard page/search response targets.
- Large PDF documents shall support controlled streaming or HTTP range requests and shall remain usable for multiple simultaneous readers.

### Security

- HTTPS for all application communications.
- Passwords hashed with Argon2id or an appropriately configured bcrypt implementation.
- Sensitive data encrypted at rest where applicable; backup files protected.
- Backend authorization using least privilege; protection against common OWASP vulnerabilities (injection, XSS, CSRF, broken access control).
- Uploaded files validated with size/type restrictions, enforced per-organization storage quotas, and restricted access; view-only materials are served without a downloadable source (see CAP-23).
- Digital Library uploads shall be validated by type and size, scanned for malware where enabled before publication, stored outside public URLs, and delivered only after authorization of the employee and document version.
- Rate-limited authentication; protected session and refresh-token handling.
- MFA supported for privileged accounts. Secrets kept outside source code; restricted database credentials.
- Role-based access enforced on every protected resource; organizational data isolation enforced for multi-organization deployments.

### Availability, Reliability, and Scalability

- Target monthly availability of at least 99.5%.
- Automated database backups; failed background jobs retried per defined policy; critical failures logged and monitored; tested restoration procedures; graceful handling of temporary external-service failures and unexpected failures; maintain data consistency.
- Support growth in organizations, users, courses, enrollments, and multimedia content storage; architecture shall allow additional modules and integrations; background jobs for large imports, notifications, and reports; pagination and caching for large datasets; object storage and CDN where appropriate for large content.

### Usability and Accessibility

- Responsive desktop, tablet, and mobile-browser interfaces.
- Role-specific navigation and consistent forms across modules; meaningful validation and error messages.
- Keyboard navigation and conformance target **WCAG 2.2 AA**.
- Configurable organizational branding.
- Support modern web browsers and common learning content formats.

### Backup and Disaster Recovery (initial targets)

- Daily full database backup; transaction-log backup every 15 minutes where supported.
- **Object storage / media backup:** back up uploaded videos and documents (object storage) on a defined schedule with the same encryption and restore guarantees as the database, so learning content is recoverable (see CAP-23).
- **RPO** 15 minutes; **RTO** 4 hours.
- Backup retention at least 30 days; backup encryption required; recovery tested at least quarterly.

### Data privacy and retention

- Process personal data per organizational policy and applicable law; collect only what learning operations require.
- Restrict profile access by role and organizational scope; record access to sensitive administrative data where required.
- Establish retention, archival, and deletion periods; support authorized correction of personal information; soft-delete where business rules require historical retention.
- Protect assessment and certificate records from unauthorized modification; restrict bulk exports to authorized users; protect backups and document deletion procedures.
- Historical learning records retained per organizational retention policy even after an account is deactivated.

### Integrations

- **Email service providers** — account and training notifications (`Must`).
- **Object storage / document storage** — learning content (`Must`).
- **HR management system** — synchronize learner and organizational records where one exists; HR remains authoritative for employment data, LMS owns training records (`Should`).
- **SMS gateway** — reminders and alerts (`Should`).
- **Identity provider / SSO** — single sign-on (`Should`).
- **Video conferencing** — virtual instructor-led training (`Should`).
- **ERP systems** — organizational/learner sync where required (`Could`).
- **External content providers** — linked or embedded learning resources (`Could`).
- **Calendar** — synchronize training schedules (`Could`).
- **BI / reporting platforms** — advanced management analytics (`Could`).
- Integrations shall use secure communication and appropriate authentication. External integrations may require separate accounts or service agreements.
- Notification delivery tracks attempts/provider responses, retries temporary failures with controlled backoff, prevents duplicate notifications for the same event, and maintains history.

### Data import

- **Learner / employee import:** upload XLSX/CSV; validate structure and required fields; detect duplicate identifiers and invalid organizational references; show row-level validation errors; confirm valid records; import and report outcome; provide downloadable summary/error file.
- **Course and historical data migration:** bulk course/category creation where practical; material upload and association; import of historical training and certificate records where source data is reliable; migrated records clearly identified and not presented as newly completed LMS activity.

### Audit

- Consequential changes across identity, content, enrollment, grading, attendance, certificates, configuration, and exemptions are recorded with actor, action, entity, timestamp, and before/after values, and are protected from ordinary-user modification (see CAP-20).

### Acceptance (product-level)

The product is functionally acceptable when administrators can manage users, roles, and permissions; organizations can manage their own learning environments; instructors can create, publish, and manage courses with modules, lessons, and materials; learners can enroll and complete learning activities; instructors can create assessments and assignments with recorded results; progress and completion are determined correctly; certificates can be generated and verified; reports and analytics are available; notifications can be delivered through configured channels; and security plus organizational access restrictions are enforced — meeting agreed performance, availability, and usability targets.

The Digital Library is acceptable when an authorized administrator can upload and publish a PDF with metadata and access controls; an authorized employee can discover, filter, search, and open or download it according to policy; unauthorized employees cannot access restricted document content or direct file URLs; replacement preserves version history; and views, downloads, and consequential administrative actions are recorded.

## Optional / Deferred Requirements

- **Explicitly out of scope for the initial product design:** payroll, salary processing, recruitment, leave management, and full HRIS functionality; external commercial course marketplace and public learner subscriptions / payment processing; advanced AI tutoring and personalized recommendations as product features.
- **Multi-organization:** specified by CAP-22. Whether it is mandatory in the initial release or a later increment layered on a single-organization MVP is an open question; it is not permanently out of scope.
- **Future enhancements (architecture should allow later):** native mobile learning applications; offline learning and synchronization; AI learning assistants; personalized learning recommendations; AI-assisted assessment creation; automated content generation; advanced learning analytics; gamification and learning achievements; digital badges; competency and skills management beyond CAP-05 baselines; learning experience interoperability standards (SCORM/xAPI); external course marketplace; subscription and payment management; multi-language support.
- **Marked later by prior MVP planning:** advanced competency analytics (`TNA` competency depth), AI recommendations, SCORM/xAPI, and advanced HR integration.
- **Priority-later capabilities to sequence with `/scope`:** multi-factor authentication and SSO (`Should`), SMS notifications (`Should`), multiple instructors per course (`Should`), course review/publishing approval and version history (`Should`), content version history (`Should`), adaptive transcoding to multiple resolutions where not present in the source (`Should`), course discussions and material comments (`Should`), virtual meeting links (`Should`), QR-code attendance (`Could`), anonymous feedback (`Should`), course effectiveness reports (`Should`), certificate expiry notifications (`Should`), assessment randomization (`Should`), assignment resubmission (`Should`), ERP / calendar / BI / external content integrations (`Could`).
- **Digital Library enhancements:** full-text PDF indexing and OCR for scanned documents (`Should`/future), document approval workflows, bookmarks and favorites, ratings and feedback, comments and discussions, advanced recommendations, external document repositories, mandatory-reading acknowledgments, automatic expiration and review reminders, selected-document watermarking, and advanced document analytics.

> Video playback, resume, progress tracking, and subtitle/resolution support remain **core** requirements for e-learning (CAP-09, CAP-23), not deferred items. Mandatory/compliance training (CAP-16), training needs (CAP-05), and finer corporate roles remain **core**.

## Unresolved Product Questions

- Which `Should` and `Could` requirements belong in the initial release versus a later increment? Decided by `/scope` against the MVP boundary.
- For multi-sector deployments, which identity model is default — workforce employee ID, student ID, or generic user ID — and which CAP-02 fields are sector-optional?
- Is a full competency framework (skills, proficiency levels, gap analysis in CAP-05) part of the first release, or deferred as advanced competency analytics for some sectors?
- What depth of configurable approval workflows is required across plans, programs, courses, and enrollments — one shared workflow model, or per-domain chains?
- What are the organization-wide defaults for completion rules, attendance thresholds, certificate validity, retake policy, and notification events, versus per-course overrides?
- Is multi-organization (CAP-22) required in the initial release or a later increment, and when a shared-library course is adopted is it copied or referenced live?
- What are the default per-file size limits, allowed format allowlist, per-organization storage quotas, and media backup RPO/RTO (CAP-23)?
- What file-size limits, allowed Digital Library formats, upload recovery behavior, malware-scanning integration, and document retention periods apply initially (CAP-24)?
- Is full-text indexing and which in-browser formats beyond PDF are required for the initial release (CAP-25, CAP-26)?
- What notification, report, and activity-retention defaults apply to the Digital Library (CAP-27)?
- Which organizations' retention, privacy, and branding/localization policies must the initial release encode as defaults?
