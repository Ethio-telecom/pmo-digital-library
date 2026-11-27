---
name: scope
description: Select the next bounded product increment from docs/product/prd.md, including the first MVP, and record a few independently verifiable slices in docs/scope/scope.md.
disable-model-invocation: true
---

# Scope

Choose exactly what to build next and make it manageable. This skill owns **product alignment, increment boundaries, and vertical slicing**; technical design belongs to `/design`.

The durable product definition is `docs/product/prd.md`. The durable delivery state is `docs/scope/scope.md`. Reconstruct state from these, the code, and the user's latest priorities rather than old chat memory.

## 1. Reconstruct product and implementation state

Identify implemented behavior, remaining requirements, and any unfinished active increment. Starter demo features (Projects, Tasks, Tags) are examples, not product requirements. If the PRD is missing, ask for it or use `/to-prd` when the user supplied the requirement.

If an active increment is unfinished, ask whether to continue, revise, or abandon it before replacing it.

## 2. Select a bounded increment

Choose the smallest coherent useful end-to-end outcome, informed by user priorities and repository reality. It may combine requirements from several PRD capabilities. For the first increment, follow [First increment (MVP)](#first-increment-mvp).

Ask only what changes behavior, scope, or slice order, in one bundle. Challenge assumptions where the requirement, repository, and PRD disagree. Leave to the repository what it already governs: libraries, folders, API style, UI components.

Define the increment with: name, goal, in scope, explicitly out of scope, an observable `Done when`, and assumptions being validated. Confirm the boundary first when it is a product decision the user has not made.

## 3. Split into vertical tracer-bullet slices

1. Use the **fewest coherent slices**; one slice when the increment fits one fresh implementation context.
2. Each slice delivers observable user or business behavior across every layer it needs, never one layer alone.
3. Each slice is independently verifiable and leaves the repository working.
4. Acceptance criteria are observations that are false before the slice and true after it. Every slice answers: **what can a reviewer demo when it is done?**
5. An entity with a lifecycle slices by transition: one transition end to end per slice.
6. Declare dependencies only for real ordering constraints. Prefactoring that makes the change easy goes first as its own slice.
7. A wide mechanical change, such as a rename used across the codebase, cannot land as one vertical slice. Sequence it as expand (add the new form beside the old), migrate the callers in batches, then contract (delete the old form).

## 4. Write the living scope

Write or update `docs/scope/scope.md` from [the scope template](references/scope-template.md), keeping its structure. Statuses are `planned`, `in-progress`, `done`, `existing`, or `dropped`. Preserve released history, and list deferred capabilities by PRD ID.

Include a `mermaid` diagram of the user's end-to-end journey for this increment, from trigger to observable outcome, with handoffs and denied paths. Written criteria remain authoritative.

After writing, check that the slice dependencies form a valid path and that every acceptance and `Done when` statement can be demonstrated.

## First increment (MVP)

The first increment is the **smallest coherent end-to-end product** that tests the PRD's central value proposition. Label it `MVP`.

- Take the primary actor's shortest complete journey that delivers value and tests the riskiest assumption, with the prerequisites and PRD-wide rules that make it usable and safe. Prefer a thin but complete product over broad partial coverage.
- Map each selected behavior to its PRD capability, and record deferrals by PRD ID with a brief reason.
- When the PRD supports materially different MVPs, present the tradeoff and ask the user to choose.
- End the MVP with a slice that removes the starter demo features once the product journey is verified, following the [new-product adoption checklist](../../../docs/new-product.md).

## Stop for approval

Summarize the increment boundary, the slices, and what was deferred, then end the turn. The next step, once the developer approves, is `/design`.
