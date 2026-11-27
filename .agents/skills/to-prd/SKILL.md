---
name: to-prd
description: Turn a new or revised requirement, as a document or plain text, into a durable, implementation-independent product requirements document.
disable-model-invocation: true
---

# To PRD

Turn the user's requirement into a durable product-level source of truth at `docs/product/prd.md`: **what the complete product is intended to do**. Selecting the next increment belongs to `/scope` and architecture to `/design`.

## 1. Read the full requirement

Read the complete requirement and any existing PRD before drafting. Inspect code only to distinguish product behavior from starter examples.

Extract the goal, actors, workflows, rules, capabilities, constraints, deferrals, and unresolved contradictions, in the requirement's own terminology.

The requirement is the original product intent. It outranks the current implementation.

## 2. Clarify only product-wide ambiguity

Ask only when the answer changes the product model, capability boundaries, actors, or global rules, or when a contradiction would discard existing requirements. Bundle related questions.

When the input is too thin to name the actors, workflows, or rules, run a `grilling` round first rather than inventing them.

Record ambiguity that can stay local under that capability's `Open Questions`; `/scope` settles slice-level behavior.

## 3. Organize the product into capabilities

Create stable capability IDs such as `CAP-01`, `CAP-02`, ...

A capability is a meaningful product area with observable behavior, not a database, API, frontend, or test layer. For each, capture its goal, actors, requirements, dependencies on other capabilities, and local open questions.

Keep requirements behavioral and product-facing. Name a file, table, endpoint, library, or architecture only when the requirement itself constrains it.

## 4. Write the PRD

Write `docs/product/prd.md` using [the PRD template](references/prd-template.md).

Include a fenced `mermaid` diagram of the primary user's end-to-end journey, from trigger through observable outcome, with actor handoffs and alternate or denied paths. For every entity that moves through states, add a state diagram: its states, who triggers each transition, and where it ends.

Diagram only behavior the requirement supports, in the terms of the written rules, and mark unresolved branches as open questions. The written text stays authoritative.

The PRD holds product intent only; delivery status and architecture live elsewhere.

When revising an existing PRD:

- preserve unchanged capability IDs
- identify meaningful additions, changes, and removals
- ask before applying ambiguous or destructive changes
- keep a requirement that is merely unimplemented

## 5. Stop for approval

Summarize the capabilities, the assumptions made, and the open questions, then end the turn. The next step, once the developer approves, is `/scope`.
