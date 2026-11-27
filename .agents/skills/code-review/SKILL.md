---
name: code-review
description: Review a branch, PR, or working-tree diff for correctness, repository conventions, and fit with the request or spec.
---

Review the requested diff along two axes, reported separately so one cannot mask the other:

- **Standards**: does the code conform to this repo's documented coding standards?
- **Spec**: does the code faithfully implement the originating issue / spec?

## Process

### 1. Pin the fixed point

Use the fixed point the user names. Otherwise infer it from the task: uncommitted changes for a working-tree review, the branch merge-base for a branch review. Confirm the diff is non-empty and the intended one.

### 2. Identify the spec source

Use the user's request, the linked issue, the slice in `docs/scope/scope.md`, and its design in `docs/design/`, whichever exist. If no spec exists, review the observable behavior and state that limit.

### 3. Identify the standards sources

Check `AGENTS.md` and any other relevant repository guidance. Flag a maintainability issue only when the diff gives concrete evidence of a likely cost; leave rules enforced by tooling to the tooling.

For changes to web list or detail pages, check the layout against [the main and detail page UI guide](../../../apps/web/src/components/detail-page.md).

### 4. Review

Trace changed behavior through affected callers and tests.

- **Spec**: requirements that are missing, partial, or implemented wrongly, and behavior in the diff that nobody asked for.
- **Standards**: repository-rule violations.
- **Tests**: prove they can fail. Invert one condition the change adds, expect the suite to go red, then restore it.
- **Transitions**: where the change moves a record between states, illegal and concurrent transitions are rejected at the HTTP boundary.

### 5. Report

Keep a finding only when a run or a cited line proves it. Under `## Standards` and `## Spec`, rank by severity. For each finding give location, impact, a practical fix, whether it is required or optional, and whether the change introduced it or it already existed.

State when there are no findings, and note material review limits.
