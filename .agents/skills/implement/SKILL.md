---
name: implement
description: Implement ready slices from the approved scope in docs/scope/scope.md and verify their observable behavior. One slice by default; the whole increment when asked.
disable-model-invocation: true
---

# Implement

Implement ready vertical slices from `docs/scope/scope.md`: one slice by default, or [the whole increment](#whole-increment) when asked.

## 1. Select a ready slice

Use the slice or issue the user names. Otherwise take the next `planned` slice whose dependencies are `done` or `existing`. If the slice is not ready, stop and report the unmet dependency.

Read the slice, its issue when it has one, the design in `docs/design/`, `AGENTS.md`, and the closest implementation and callers. The slice's outcome, acceptance criteria, and demo/proof, with the approved design, are the implementation contract.

For web list or detail pages, follow [the main and detail page UI guide](../../../apps/web/src/components/detail-page.md).

## 2. Gate on missing load-bearing decisions

When a material business rule, data source, integration contract, or architecture choice is unresolved, stop and state the missing decision precisely. Route product-boundary questions to `/scope` and technical ones to `/design`.

## 3. Branch and capture the baseline

Work on a branch for the slice, cut from the current default branch and named for its issue or slice ID. Mark the slice `in-progress`.

Before the first edit, record how the behavior works today in `.evidence/<slice-id>/before/`: a screenshot of each affected screen along the demo path, or the request and response of each affected endpoint. For behavior that does not exist yet, the baseline is its acceptance check failing.

## 4. Build in verifiable steps

Advance in the smallest steps that can be checked, running the smallest relevant check after each. Use TDD when requested or when a behavior test is the clearest proof.

## 5. Prove the real behavior

Prove the slice's demo path at the best practical boundary, using an existing harness when one fits, and state any limit. For internal slices, explain why the selected checks are the highest useful proof.

Capture the same screens, requests, and checks as the baseline into `.evidence/<slice-id>/after/`.

## 6. Finish

Check the final diff against the acceptance criteria, the design, and repository guidance. Report any place the implementation departed from the design and why.

Mark the slice `done` after verification, and the increment `done` when it was the last one. Correct any `AGENTS.md` line the change made stale, editing only that line. Commit to the slice branch.

Report fresh evidence: the slice, the checks, the behavior proof, and the commit. The next steps are `/review`, then `/pr`.

## Whole increment

Implement every active slice in dependency order, applying steps 1–6 to each.

- **Start:** if the scope or design is missing, unapproved, contradictory, or has no ready path, route it back to `/scope` or `/design`. Preserve pre-existing user changes. Create one integration branch for the increment; slice branches are cut from it and merge back into it.
- **Parallelism:** run slices in parallel only when their dependencies are independent and their files, schema, policy, and shared configuration are disjoint, each in its own worktree. Each worker gets one ready slice and returns its slice ID, changes, evidence, and any blocker; only the coordinator edits the scope file.
- **Frontier:** run [the review skill](../review/SKILL.md) on each slice, then merge verified slices one at a time, rerunning the affected check. Newly unblocked slices become eligible once the integration branch is green.
- **Blocked:** stop on a missing decision, inconsistent dependency, semantic conflict, or persistent verification failure, and report completed, blocked, and remaining slices.
- **Done:** prove the increment's `Done when` end to end, not from slice tests alone, then mark the increment `done`. Report the slices completed, integration proof, and blockers. `/pr` opens from the integration branch.
