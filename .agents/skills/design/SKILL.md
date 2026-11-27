---
name: design
description: Turn the active increment in docs/scope/scope.md into a technical design the developer approves before issues or code.
disable-model-invocation: true
---

# Design

Decide how the active increment will be built and align on it with the developer before any code. This skill owns **technical decisions**; product boundaries belong to `/scope`.

## 1. Ground in the repository

Read the active increment in `docs/scope/scope.md`, `AGENTS.md`, and for each slice the closest working implementation and its callers. If no increment is approved, route to `/scope`.

Design only what this increment adds or changes; where an existing pattern settles a choice, name the pattern and move on.

## 2. Draft the design

Write `docs/design/<increment-slug>.md` from [the design template](references/design-template.md), omitting sections that do not apply.

Describe contracts and shapes: name modules and the patterns they follow, with a snippet only for a schema, contract, or state shape. File paths and step-by-step instructions go stale.

Give every entity with a lifecycle a transition table. Transitions it does not list are rejected, and one server module enforces them.

Give every slice its touch points and the boundary where its acceptance criteria will be proven, preferring a boundary the repository already tests at.

Screen the draft for shapes the next contributor will copy wrongly: state with two writers, two ways to do one task, a list kept in sync by hand.

## 3. Align

Settle what the request, PRD, and code already answer and record it as decided. Everything else is an open decision: state the options, your recommendation, and the reason.

Present the open decisions and the proof boundaries as one `grilling` round. Ask only what the developer owns: trade-offs, irreversible choices, and anything the PRD leaves to judgment. When reading code cannot settle a decision, answer it with `prototype`. Update the document with each answer and repeat until none remain.

If an answer changes the increment boundary or a slice, route that change back to `/scope`.

Record an ADR with `domain-modeling` only when its three-part test passes.

## 4. Stop for approval

Summarize the design and the decisions made, then end the turn. Set `**Status:** approved` only when the developer approves.

The next step is `/to-issues`.
