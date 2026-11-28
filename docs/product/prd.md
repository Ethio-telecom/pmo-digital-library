# Product Requirements: Corporate Learning Management System

## Product Goal

Give corporate organizations a centralized platform to plan, organize, deliver, monitor, and evaluate employee training and professional development — deployed for a single organization or for multiple organizations with isolated data (see CAP-22). The product connects training administration, learning delivery, and evaluation/compliance through shared employee, course, enrollment, and training records — covering self-paced online learning (including in-browser video streaming and downloadable/view-only document materials), instructor-led classroom training, and blended programs. It replaces fragmented, manual training administration with a consistent, auditable, permission-aware system that tracks mandatory/compliance training, progress, assessment outcomes, attendance, and certification.

The product is a corporate training management platform, not merely a video-watching website, but complete e-learning delivery — video lessons, document/audio materials, assessments, and certificates — is a first-class part of it. Its core business processes are connected lifecycles:

- **Training administration:** training needs → training plans → programs → courses → approval.
- **Learning delivery:** enrollment → online learning / classroom → assessment → completion.
- **Evaluation and compliance:** results → certificates → mandatory training → reports → management decisions.

## Users / Actors

- **Super Administrator** — System-wide configuration, administrative accounts, roles, permissions, integrations, audit logs, and system monitoring.
- **Platform Administrator** — Optional cross-organization administration for multi-organization deployments: manages the shared course library and platform-wide settings across organizations (see CAP-22).
- **LMS Administrator** — User accounts, departments, categories, training operations, course administration, and general system operations.
- **HR Administrator** — Employee profiles, imports, mandatory training rules, compliance monitoring, and employee training history.
- **Training Manager** — Training needs, annual plans, program creation, approvals, resources, and training effectiveness.
- **Training Coordinator** — Schedules, venues, rooms, participants, instructor coordination, attendance, and logistics.
- **Instructor / Trainer** — Assigned courses, learning content, sessions, assessments, grading, attendance, and learner feedback.
- **Department Manager** — Department employee oversight, training needs, nominations, approvals, and departmental reports.
- **Employee / Learner** — Course access, enrollment requests, learning activities, assessments, assignments, feedback, and certificates.
- **Auditor / Management Viewer** — Read-only access to authorized training, compliance, certificate, and audit reports.

A user may hold multiple roles where authorized. Authorization is enforced by backend services, not by navigation visibility; UI visibility is never an access control.

## Core Workflows

1. **Employee onboarding** — HR/administrator creates the employee record; assigns department, business unit, position, and manager; creates or links the LMS user account; assigns roles and permissions; sends an activation notification; the employee activates the account, logs in, and sees the employee dashboard.
2. **Training program creation and approval** — Identify training needs and create a training plan; define objectives, target employees, expected outcomes, and resources; submit the plan/program for approval; on rejection return for revision, on approval create or activate the program; associate courses, assign a coordinator, schedule activities, and publish.
3. **Course creation and publishing** — Create the course and configure code, description, category, objectives, delivery method, and completion rules; create modules and lessons; upload or link materials; configure assessments, assignments, and prerequisites; submit for review where required; publish to eligible learners.
4. **Employee online learning** — Log in and view available/assigned courses; request enrollment where approval is required; after approval or assignment access the course; study modules/lessons and complete required activities; the system calculates progress and validates completion; on meeting all requirements the course is completed and a certificate is generated if eligible.
5. **Classroom training** — Training manager creates a program/activity; coordinator schedules sessions and assigns instructor and venue; participants are selected/enrolled and notified; instructor conducts training; attendance is recorded per session participant; assessments/evaluations are completed; the system determines completion and certificate eligibility.
6. **Blended learning** — Employee enrolled in a blended course completes required online modules and assessments; after online prerequisites are satisfied attends required classroom sessions; attendance and practical assessments are recorded; the system checks all online, classroom, assessment, and assignment requirements; the course is completed and a certificate issued if eligible.
7. **Mandatory training** — Administrator defines a mandatory training rule and target group; the rule specifies the course, deadline, recurrence, and completion conditions; the system creates compliance assignments for eligible employees; employees and managers receive notifications; the system tracks progress and marks incomplete assignments overdue after the deadline; managers/HR monitor compliance reports and record authorized exemptions with reasons.

```mermaid
flowchart TD
  subgraph Admin["Training administration"]
    A1["Identify training needs"] --> A2["Create training plan"]
    A2 --> A3["Submit plan/program for approval"]
    A3 --> A4{"Approved?"}
    A4 -- No --> A2
    A4 -- Yes --> A5["Activate program, courses, and activities"]
  end
  subgraph Delivery["Learning delivery"]
    B1["Enroll / nominate / assign employees"] --> B2["Online learning and/or classroom sessions"]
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

- **BR-001** — Every employee shall have a unique employee identification number.
- **BR-002** — Every course shall have a unique course code.
- **BR-003** — A learner shall not have duplicate active enrollment in the same course.
- **BR-004** — Employees may access only courses for which they are authorized or enrolled.
- **BR-005** — Course completion shall follow configured completion requirements.
- **BR-006** — An assessment shall not be marked passed until its final grade satisfies the passing score.
- **BR-007** — Manual assessment grading shall be completed before the final result is released.
- **BR-008** — Certificates shall only be issued to eligible learners.
- **BR-009** — Instructors shall only manage assigned courses unless separately authorized.
- **BR-010** — Managers shall only access employees within their authorized reporting scope.
- **BR-011** — Employee deactivation shall not erase historical training records.
- **BR-012** — Mandatory training shall be assigned according to configured organizational rules.
- **BR-013** — Attendance shall be recorded per classroom session.
- **BR-014** — Courses with historical records shall be archived rather than physically deleted.
- **BR-015** — Assessment attempts shall be retained separately and shall not overwrite prior attempts.
- **BR-016** — Certificate revocation shall preserve the original issuance record.
- **BR-017** — Course content changes shall not silently alter historical completion evidence.
- **BR-018** — Training and enrollment approvals shall follow configured authorization rules.
- **BR-019** — Uploaded learning content shall be validated against configured file-type and file-size limits before storage; unsupported or oversized files are rejected.
- **BR-020** — Learning materials marked view-only shall not be downloadable by learners; download-allowed materials may be saved.
- **BR-021** — Video and document content shall be served only to authorized, enrolled learners and assigned instructors through access-controlled delivery.
- **BR-022** — An organization shall not exceed its configured storage quota; uploads that would exceed the quota are rejected.
- **BR-023** — Every course, material, employee, enrollment, assignment, report, and learning record shall belong to exactly one organization, and tenant data shall not cross organization boundaries except through the shared course library.
- **BR-024** — Content in the shared course library shall be managed by a platform administrator, while each adopting organization's learning records, progress, and completions remain its own.

## Lifecycles

### Course

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> UnderReview : Authorized user submits for review
  UnderReview --> Draft : Reviewer requests revision
  UnderReview --> Published : Reviewer/administrator approves and publishes
  Draft --> Published : Direct publish when review not required
  Published --> Archived : Administrator archives (records preserved)
  Published --> UnderReview : Published as new version (Should)
  Archived --> [*]
```

### Enrollment

```mermaid
stateDiagram-v2
  [*] --> Requested
  Requested --> PendingApproval : Approval required
  Requested --> Active : Auto-approved or direct assignment
  PendingApproval --> Active : Approver approves
  PendingApproval --> Rejected : Approver rejects
  Active --> Completed : Completion requirements met
  Active --> Withdrawn : Learner withdraws / administrator cancels
  Active --> Expired : Deadline passes without completion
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
  [*] --> Assigned : Mandatory training rule applies to employee
  Assigned --> InProgress : Employee begins training
  InProgress --> Completed : Completion requirements met before/after deadline
  Assigned --> Overdue : Deadline passes while incomplete
  InProgress --> Overdue : Deadline passes while incomplete
  Overdue --> Completed : Completed late
  Assigned --> Exempted : Authorized exemption approved (reason + audit)
  Overdue --> Exempted : Authorized exemption approved
  Completed --> [*]
  Exempted --> [*]
```

### Training Program

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Submitted : Training manager submits for approval
  Submitted --> Draft : Rejected — returned for revision
  Submitted --> Approved : Approver approves
  Approved --> Active : Courses/activities scheduled and published
  Active --> Completed : Planned activities delivered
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

An employee either is assigned mandatory training or wants a course. They log in and see assigned and available courses on a personalized dashboard. If enrollment requires approval, they request it (or a manager nominates them); otherwise they are enrolled automatically or by an administrator. They work through online modules and lessons and/or attend scheduled classroom sessions, then take assessments and submit assignments. Instructors grade subjective work and release results under controlled timing. When all configured completion requirements are met, the course is marked completed; if the learner is eligible, a verifiable certificate is issued. Throughout, notifications keep the learner, manager, and instructors informed, compliance status is tracked against deadlines, and every material action is recorded in the audit trail and surfaced in reports and dashboards.

```mermaid
flowchart LR
  A["Employee needs or is assigned training"] --> B["Logs in, views assigned and available courses"]
  B --> C{"Enrollment approval required?"}
  C -- Yes --> D["Requests enrollment / manager nominates"]
  D --> E{"Approved?"}
  E -- No --> F["Notified of decision; may retry later"]
  E -- Yes --> G["Enrolled"]
  C -- No --> G
  G --> H["Completes online lessons and/or attends classroom sessions"]
  H --> I["Takes assessments and submits assignments"]
  I --> J{"Grading complete and results released?"}
  J -- No --> H
  J -- Yes --> K{"Completion requirements met?"}
  K -- No --> H
  K -- Yes --> L["Course marked completed"]
  L --> M{"Certificate eligible?"}
  M -- Yes --> N["Verifiable certificate issued"]
  M -- No --> O["Completion recorded without certificate"]
```

## Capabilities

> Priority follows the source requirements: **unmarked requirements are Must** (required for the initial production release); `(Should)` and `(Could)` are annotated inline and may be delivered in a later release. A delivery increment and slice boundaries are decided by `/scope`, not here.

### CAP-01 — Authentication and Access Management

**Goal:** Secure, role-aware access so only authorized, active users reach protected resources.

**Actors:** All users; Super Administrator and LMS Administrator for administration.

**Requirements:**
- Allow registered users to log in using assigned credentials.
- Support authentication by email, employee ID, or username.
- Store passwords using a secure password-hashing algorithm.
- Provide password reset and recovery.
- Support account activation and deactivation.
- Enforce role-based permissions on the backend.
- Support multiple roles per user where authorized. `(Should)`
- Maintain login history and failed authentication attempts.
- Support configurable session expiration.
- Support multi-factor authentication. `(Should)`
- Support corporate single sign-on (SSO). `(Should)`
- Prevent inactive employees from accessing protected resources.

**Dependencies:** none

**Open Questions:**
- Is multiple-role support enabled in the first increment, or single-role until later?

### CAP-02 — Employee Management

**Goal:** Reliable employee profiles and training histories that persist across organizational change and departure.

**Actors:** HR Administrator, LMS Administrator, Department Manager.

**Requirements:**
- Allow authorized administrators to create employee records.
- Allow authorized administrators to update employee profiles.
- Support bulk employee import using XLSX or CSV.
- Prevent duplicate employee identification numbers.
- Associate employees with departments, business units, and positions.
- Support employee transfers between departments.
- Preserve training history after organizational transfers.
- Deactivate LMS access when an employee leaves the organization.
- Retain historical training records after employee deactivation.
- Support synchronization with an external HR system. `(Should)`
- Restrict managers to employees within their authorized organizational scope.

**Dependencies:** CAP-01, CAP-03

**Open Questions:**
- When an HR system is the authoritative source, which fields may local administrators still edit?

### CAP-03 — Organizational Structure Management

**Goal:** Model the organization so training targeting, approvals, and reporting respect hierarchy and scope.

**Actors:** Super Administrator, LMS Administrator, HR Administrator; Department Manager (read).

**Requirements:**
- Create and manage business units, departments, teams, and sections.
- Define department managers and reporting relationships.
- Assign employees to organizational units and positions.
- Maintain organizational hierarchy and historical assignments.
- Support configurable hierarchy depth and structure. `(Should)`

**Dependencies:** none

**Open Questions:**
- What maximum hierarchy depth and structure variability must the first release support?

### CAP-04 — Training Program and Plan Management

**Goal:** Plan and approve structured training initiatives tied to organizational objectives and targets.

**Actors:** Training Manager, Training Coordinator, Department Manager, HR Administrator.

**Requirements:**
- Allow training managers to create and manage training programs.
- Allow a program to contain multiple courses and activities.
- Define training objectives and expected outcomes.
- Define target departments, positions, and employee groups.
- Support annual, quarterly, and other periodic training plans.
- Support configurable program approval workflows.
- Track planned versus completed training activities.
- Track program budgets and expenditure where enabled. `(Should)`
- Maintain program history and status changes.

**Dependencies:** CAP-02, CAP-03, CAP-06

**Open Questions:**
- Which programs and plans require approval, and what approval chains are configurable?

### CAP-05 — Training Needs Assessment

**Goal:** Identify skill and training gaps and turn approved needs into delivered training.

**Actors:** HR Administrator, Department Manager, Training Manager.

**Requirements:**
- Allow HR and managers to identify employee and departmental training needs.
- Define competencies and required proficiency levels for positions. `(Should)`
- Record employee competency assessments. `(Should)`
- Identify gaps between required and current competency levels. `(Should)`
- Prioritize training needs and convert approved needs into training plans.
- Maintain historical training needs assessments.

**Dependencies:** CAP-02, CAP-03, CAP-04

**Open Questions:**
- Is a full competency framework required in the first release, or are the competency capabilities later-scope?

### CAP-06 — Course Management

**Goal:** Author, configure, version, publish, and retire courses for online, classroom, and blended delivery.

**Actors:** Instructors (assigned), Training Manager, LMS Administrator, Training Coordinator (read).

**Requirements:**
- Allow authorized users to create and manage courses.
- Assign a unique course code to every course.
- Support course categories and subcategories.
- Support online, classroom, and blended delivery methods.
- Support multiple instructors per course. `(Should)`
- Support course modules and lessons.
- Support course prerequisites.
- Configure course completion requirements.
- Configure course enrollment limits and availability.
- Support course review and publishing approval. `(Should)`
- Maintain course version history. `(Should)`
- Prevent deletion of courses with historical learning records; allow archival instead.

**Dependencies:** CAP-01, CAP-07

**Open Questions:**
- Which courses require review before publishing, and who approves per category?

### CAP-07 — Learning Content and Curriculum Management

**Goal:** Build and maintain the lesson-level curriculum and learning materials learners consume, including uploaded video and document resources stored in object storage.

**Actors:** Instructors (assigned), LMS Administrator; all others read.

**Requirements:**
- Create, edit, reorder, and archive course modules; create lessons within modules; organize content as course → module → lesson (and optionally topic groupings within a module).
- **Upload and store video lessons** to object storage (see CAP-23 for storage, streaming, size limits, supported formats, quotas, and backup).
- **Upload and store learning materials:** PDF documents, PowerPoint presentations, Word documents, audio files, images, and other permitted material types.
- **Support downloadable and view-only materials:** each resource is flagged download-allowed or view-only, and view-only resources must not expose a direct download URL.
- **Allow instructors to update, replace, or remove learning materials**, with the previous version retained where version history applies.
- Embed external learning resources where permitted. `(Should)`
- Configure lesson availability and sequential completion rules.
- Mark lessons as mandatory or optional.
- Track learner access and lesson completion.
- Support multiple learning resources of mixed types per lesson.
- Preview content before publishing.
- Maintain content version history. `(Should)`
- Validate file types, sizes, and access permissions on upload; reject unsupported or oversized files with a deliberate 4xx.

**Dependencies:** CAP-06

**Open Questions:**
- What file-type, size, and storage limits apply per organization and per lesson? (Default formats, per-file sizes, and per-organization storage quotas are defined in CAP-23; whether they are configurable per organization remains open.)

### CAP-08 — Enrollment Management

**Goal:** Reliably enroll the right employees into the right courses through requests, nominations, direct assignment, and mandatory enrollment.

**Actors:** Employees (request), Department Managers (nominate/approve), Administrators and Training Coordinators (direct/approve).

**Requirements:**
- Allow employees to request enrollment in eligible courses.
- Allow managers to nominate employees for training.
- Allow administrators to enroll employees directly.
- Support configurable enrollment approval.
- Prevent duplicate active enrollments in the same course.
- Enforce course capacity limits.
- Validate course prerequisites before enrollment.
- Support mandatory training enrollment.
- Notify employees of enrollment decisions.
- Maintain enrollment history and status transitions.

**Dependencies:** CAP-02, CAP-06

**Open Questions:**
- Which courses require approval, and does approval flow to the manager, the training coordinator, or both?

### CAP-09 — Online Learning Experience

**Goal:** Let learners progress through online content with accurate progress, resumption, and completion tracking.

**Actors:** Employees / Learners.

**Requirements:**
- Provide a personalized learner dashboard.
- Display enrolled courses, modules, and lessons.
- Track lesson and course progress, including completed and pending lessons.
- Allow learners to learn at their own pace.
- Allow learners to resume from their last learning activity.
- Enforce configured prerequisite lesson completion.
- Display course completion requirements and deadlines.
- **Play video lessons directly inside the LMS via streamed playback** (no download required) with standard playback controls: play, pause, seek, volume, and fullscreen.
- **Remember and restore the learner's last playback position** per video lesson.
- **Track video completion and viewing progress** (percent watched / watched position) and mark a video lesson complete under the configured completion rule.
- **Support subtitles/captions and multiple video resolutions** where the source provides them.
- Record relevant learning activity timestamps.

**Dependencies:** CAP-07, CAP-08, CAP-23

**Open Questions:**
- Which completion rules (lesson completion, assessment pass, video watched %, attendance) combine into course completion per course?
- What watched-percentage or position threshold marks a video lesson complete by default?

### CAP-10 — Classroom and Instructor-Led Training

**Goal:** Schedule and deliver instructor-led sessions with correct venues, instructors, participants, and conflict prevention.

**Actors:** Training Coordinator, Instructor / Trainer, Training Manager.

**Requirements:**
- Allow coordinators to schedule classroom training sessions.
- Support multiple sessions for a course.
- Assign venues, rooms, dates, and times.
- Prevent overlapping confirmed room bookings.
- Prevent instructor scheduling conflicts.
- Enforce session capacity limits.
- Assign enrolled participants to sessions.
- Notify participants of schedules and changes.
- Support session rescheduling and cancellation.
- Record attendance for each session.
- Support virtual meeting links. `(Should)`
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
- Support multiple-choice, multiple-select, true/false, short answer, essay, fill-in, matching, and file-submission questions.
- Assign marks and configure passing scores.
- Randomize questions and answer options where configured. `(Should)`
- Configure assessment duration and availability windows.
- Configure maximum attempts and retake policies.
- Automatically grade objective questions.
- Support manual grading of subjective questions.
- Support instructor feedback and controlled result release.
- Maintain assessment attempt history.
- Record start and submission times and auto-submit on timeout.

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
- Record submission timestamps and late submissions.
- Allow instructors to grade and provide feedback.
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

### CAP-14 — Course Evaluation and Training Feedback

**Goal:** Collect learner feedback and enable course discussions and instructor interaction, and aggregate feedback to measure course and instructor effectiveness.

**Actors:** Employees / Learners (respond / discuss), Instructors (interact), Training Manager and Instructors (analyze).

**Requirements:**
- Create configurable training evaluation questionnaires.
- Support rating-scale and text-based questions.
- Support anonymous feedback where configured. `(Should)`
- **Provide per-course discussion threads where learners can post questions and feedback and instructors can reply** (instructor interaction). `(Should)`
- Aggregate course and instructor evaluation results.
- Generate course effectiveness reports. `(Should)`

**Dependencies:** CAP-06, CAP-08

**Open Questions:**
- When is feedback anonymous vs attributed, and who may view individual responses?
- Are course discussions moderated, and who can view or remove posts?

### CAP-15 — Certification Management

**Goal:** Issue, verify, and maintain certificates that trace to completion records.

**Actors:** LMS Administrator and Training Manager (configure/issue), Employees (receive/verify), Auditors (read).

**Requirements:**
- Generate certificates when configured completion criteria are met.
- Allow administrators to configure certificate templates.
- Generate unique certificate numbers and verification codes.
- Include learner, course, completion, issue, and expiry information as applicable.
- Generate downloadable PDF certificates.
- Provide certificate verification.
- Maintain certificate issuance and revocation history.
- Notify employees before certificates expire. `(Should)`

**Dependencies:** CAP-08, CAP-09, CAP-10, CAP-11, CAP-12

**Open Questions:**
- What certificate validity periods and re-issuance rules apply per course or program?

### CAP-16 — Mandatory and Compliance Training

**Goal:** Ensure required training is assigned, tracked, escalated, and reportable with auditable exemptions.

**Actors:** HR Administrator, LMS Administrator, Department Manager, Employees.

**Requirements:**
- Define mandatory training courses and requirements.
- Assign mandatory training by department, position, or employee group.
- Configure completion deadlines and recurrence intervals.
- Track employee compliance status.
- Notify employees of upcoming deadlines.
- Notify managers of overdue employees.
- Generate compliance reports.
- Support approved exemptions with reason and audit history.

**Dependencies:** CAP-06, CAP-08, CAP-17

**Open Questions:**
- Who is authorized to approve exemptions, and how is recurrence handled when an employee changes role mid-cycle?

### CAP-17 — Notifications and Communication

**Goal:** Deliver timely, reliable notifications across channels without losing or duplicating business transactions.

**Actors:** All users (recipients); administrators (templates).

**Requirements:**
- Provide in-app notifications.
- Support email notifications.
- Support SMS notifications through an integrated provider. `(Should)`
- Provide configurable notification templates.
- Track notification delivery attempts and statuses.
- Retry temporary delivery failures without duplicating business transactions.

**Dependencies:** CAP-01

**Open Questions:**
- Which events are notification-worthy by default, and which channels are enabled per organization?

### CAP-18 — Reporting and Analytics

**Goal:** Give administrators, managers, and auditors accurate, permission-scoped, exportable training and compliance insight.

**Actors:** All roles with report permissions; Auditor read-only.

**Requirements:**
- Report on employees, departments, courses, enrollments, and training activity.
- Report course progress, completion, dropout, pass, and failure rates.
- Provide employee training histories and certificate records.
- Report instructor assignments, sessions, grading, and learner performance.
- Compare planned and delivered training.
- Report mandatory training completion, overdue items, and exemptions.
- Support date, department, course, employee, and instructor filters.
- Export authorized reports to PDF and Excel.
- Enforce report-level permissions and record generation timestamps.

**Dependencies:** CAP-02, CAP-06, CAP-08, CAP-09, CAP-10, CAP-11, CAP-15, CAP-16

**Open Questions:**
- Are reports generated on demand, scheduled, or both in the first release?

### CAP-19 — Role-Specific Dashboards

**Goal:** Give each role a focused, actionable landing view of their responsibilities and status.

**Actors:** Administrators, Training Managers, Instructors, Department Managers, Employees.

**Requirements:**
- Provide role-specific dashboards.
- Show administrators system, user, course, and completion metrics.
- Show training managers plans, approvals, programs, and implementation status.
- Show instructors courses, sessions, learners, and pending grading.
- Show department managers departmental training and compliance status.
- Show employees assigned courses, progress, deadlines, and certificates.

**Dependencies:** CAP-18, CAP-09, CAP-10, CAP-11, CAP-16

**Open Questions:**
- Which metrics are authoritative on each dashboard vs. drill-down reports?

### CAP-20 — Audit and Activity Management

**Goal:** Provide a trustworthy, tamper-resistant record of consequential actions for accountability and compliance.

**Actors:** Super Administrator, Auditor / Management Viewer; all actors generate events.

**Requirements:**
- Record user creation, deactivation, and role changes.
- Record course, content, enrollment, grading, attendance, and certificate changes.
- Record critical configuration changes and compliance exemptions.
- Capture actor, action, entity, timestamp, and relevant before/after values.
- Protect audit records from modification by ordinary users.

**Dependencies:** CAP-01

**Open Questions:**
- What is the required audit retention period, and who besides auditors may inspect audit records?

### CAP-21 — System Administration and Configuration

**Goal:** Let administrators configure organization-wide settings that govern the whole product for one organization (each organization configures its own instance settings; see CAP-22 for multi-organization isolation).

**Actors:** Super Administrator, LMS Administrator.

**Requirements:**
- Configure organization name, logo, and branding.
- Configure default language, time zone, and date/time formats.
- Configure password policy and session expiration.
- Configure enrollment and approval policies.
- Configure course completion rules and assessment defaults.
- Configure attendance thresholds and certificate validity rules.
- Configure certificate and notification templates.
- Configure file upload limits, allowed extensions, and per-organization storage quotas.
- Configure training categories and training periods.
- Configure approval workflows and reminder schedules.
- Settings are organization-scoped: each organization maintains its own configuration and data isolation (see CAP-22).

**Dependencies:** CAP-17, CAP-18

**Open Questions:**
- Which settings are organization-wide vs. overridable per department, course, or program?

### CAP-22 — Multi-Organization Support

**Goal:** Support multiple organizations on one platform with isolated courses, content, people, assignments, reports, and records, while allowing an optional platform-managed shared course library.

**Actors:** Platform Administrator (shared library / cross-organization administration), and per-organization Super Administrator, LMS Administrator, and HR Administrator.

**Requirements:**
- Every course, learning material, video/document/audio asset, employee, instructor, administrator, training program, learning assignment, report, and learning record belongs to exactly one organization.
- Each organization maintains its own **courses and learning materials**, **videos and document storage**, **employees, instructors, and administrators**, **training programs and learning assignments**, and **reports and learning records**.
- Enforce tenant data isolation on every backend query and mutation; a user may only access data for organizations they are a member of. Authorization is enforced by backend services, not by navigation.
- A **Platform Administrator** may optionally curate and manage a **shared course library** that multiple organizations can access. Courses shared from the library are read-only copies or references in the consuming organization; each organization's learning records, progress, and completions remain its own.
- Organizations cannot see each other's people, content, progress, or reports unless content is explicitly shared via the shared course library.
- Organization membership and roles are administered per organization; a platform administrator's cross-organization rights are explicitly granted and audited.

**Dependencies:** CAP-01, CAP-02, CAP-06, CAP-07, CAP-08, CAP-15

**Open Questions:**
- Is multi-organization mandatory in the initial release, or a later increment layered on a single-organization deployment? (The MVP scope currently ships single-organization; this capability specifies the target requirements.)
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

## Cross-Cutting Requirements

### Authorization model

- Role-Based Access Control (RBAC); a user may hold multiple roles where authorized. Authorization is enforced by backend services; navigation visibility is not a control.
- Instructor permissions apply only to assigned courses and sessions. Resource-ownership and organizational-scope restrictions are enforced everywhere.
- Managers are limited to employees within their authorized reporting scope; employees are limited to their own records and courses for which they are authorized or enrolled.

**Module × role permission summary** (CRUD = create/read/update/delete; RU/R = read/update or read only; `Own` = own records; `Request` = request/approve actions):

| Module | Admin | HR | Training Mgr | Coordinator | Instructor | Dept. Mgr | Employee | Auditor |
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
- Initial capacity target of 1,000 concurrent users; these are acceptance targets, not guaranteed infrastructure benchmarks, and load testing establishes actual capacity.

### Security

- HTTPS for all application communications.
- Passwords hashed with Argon2id or an appropriately configured bcrypt implementation.
- Sensitive data encrypted at rest where applicable; backup files protected.
- Backend authorization using least privilege; protection against common OWASP vulnerabilities (injection, XSS, CSRF, broken access control).
- Uploaded files validated with size/type restrictions, enforced per-organization storage quotas, and restricted access; view-only materials are served without a downloadable source (see CAP-23).
- Rate-limited authentication; protected session and refresh-token handling.
- MFA supported for privileged accounts. Secrets kept outside source code; restricted database credentials.

### Availability, Reliability, and Scalability

- Target monthly availability of at least 99.5%.
- Automated database backups; failed background jobs retried per defined policy; critical failures logged and monitored; tested restoration procedures; graceful handling of temporary external-service failures.
- Support growth in employees, courses, enrollments, and multimedia content; background jobs for large imports, notifications, and reports; pagination and caching for large datasets; object storage and CDN where appropriate for large content.

### Usability and Accessibility

- Responsive desktop, tablet, and mobile-browser interfaces.
- Role-specific navigation and consistent forms; meaningful validation and error messages.
- Keyboard navigation and conformance target **WCAG 2.2 AA**.
- Configurable organizational branding.

### Backup and Disaster Recovery (initial targets)

- Daily full database backup; transaction-log backup every 15 minutes where supported.
- **Object storage / media backup:** back up uploaded videos and documents (object storage) on a defined schedule with the same encryption and restore guarantees as the database, so learning content is recoverable (see CAP-23).
- **RPO** 15 minutes; **RTO** 4 hours.
- Backup retention at least 30 days; backup encryption required; recovery tested at least quarterly.

### Data privacy and retention

- Process employee data per organizational policy and applicable law; collect only what training operations require.
- Restrict employee-profile access by role and organizational scope; record access to sensitive administrative data where required.
- Establish retention, archival, and deletion periods; support authorized correction of employee information.
- Protect assessment and certificate records from unauthorized modification; restrict bulk exports to authorized users; protect backups and document deletion procedures.
- Historical training records retained per corporate retention policy even after an employee account is deactivated.

### Integrations

- **Corporate email** — send account and training notifications (`Must`).
- **Object storage** — store learning content (`Must`).
- **HR management system** — synchronize employee and organizational records where one exists; HR remains authoritative for employment data, LMS owns training records (`Should`).
- **SMS gateway** — reminders and alerts (`Should`).
- **Identity provider** — single sign-on (`Should`).
- **Video conferencing** — virtual instructor-led training (`Should`).
- **Calendar** — synchronize training schedules (`Could`).
- **BI platform** — advanced management analytics (`Could`).
- Notification delivery tracks attempts/provider responses, retries temporary failures with controlled backoff, prevents duplicate notifications for the same event, and maintains history.

### Data import

- **Employee import:** upload XLSX/CSV; validate structure and required fields; detect duplicate employee numbers and invalid organizational references; show row-level validation errors; confirm valid records; import and report outcome; provide downloadable summary/error file.
- **Course and historical data migration:** bulk course/category creation where practical; material upload and association; import of historical training and certificate records where source data is reliable; migrated records clearly identified and not presented as newly completed LMS activity.

### Audit

- Consequential changes across identity, content, enrollment, grading, attendance, certificates, configuration, and exemptions are recorded with actor, action, entity, timestamp, and before/after values, and are protected from ordinary-user modification (see CAP-20).

## Optional / Deferred Requirements

- **Explicitly out of scope for the initial release:** payroll, salary processing, recruitment, leave management, and full HRIS functionality; external commercial course marketplace and public learner subscriptions; advanced AI tutoring and personalized recommendations; payment processing.
- **Multi-organization:** specified by CAP-22 (per-organization isolation plus an optional shared course library). Whether it is mandatory in the initial release or a later increment layered on the single-organization MVP is an open question; it is no longer treated as permanently out of scope.
- **Marked "later release" by the source MVP plan:** advanced competency analytics (`TNA` competency capabilities), AI recommendations, SCORM/xAPI, and advanced HR integration.
- **Future interoperability (not assumed in initial release):** SCORM 1.2/2004 and xAPI.
- **Priority-later capabilities to sequence with `/scope`:** multi-factor authentication and SSO (`Should`), SMS notifications (`Should`), multiple instructors per course (`Should`), course review/publishing approval and version history (`Should`), content version history (`Should`), adaptive transcoding to multiple resolutions where not present in the source (`Should`), course discussions (`Should`), virtual meeting links (`Should`), QR-code attendance (`Could`), anonymous feedback (`Should`), course effectiveness reports (`Should`), certificate expiry notifications (`Should`), assessment randomization (`Should`), assignment resubmission (`Should`), calendar and BI integrations (`Could`).

> Video playback, resume, progress tracking, and subtitle/resolution support are **core** requirements for the e-learning module (CAP-09, CAP-23), not deferred items.

## Unresolved Product Questions

- Which `Should` and `Could` requirements belong in the initial release versus a later increment? This is decided by `/scope` against the MVP boundary, but the priority defaults above should be treated as the intended product scope.
- Is a full competency framework (skills, proficiency levels, gap analysis in CAP-05) part of the first release, or deferred as "advanced competency analytics"?
- What depth of configurable approval workflows is required across plans, programs, courses, and enrollments — one shared workflow model, or per-domain chains?
- What are the organization-wide defaults for completion rules, attendance thresholds, certificate validity, retake policy, and notification events, versus per-course overrides?
- Is multi-organization (CAP-22) required in the initial release or a later increment, and when a shared-library course is adopted is it copied or referenced live?
- What are the default per-file size limits, allowed format allowlist, per-organization storage quotas, and media backup RPO/RTO (CAP-23)?
- Which organizations' retention, privacy, and branding/localization policies must the initial release encode as defaults?
