---
name: domain-modeling
description: Build and sharpen a project's domain model. Use when discussing codebase terminology, writing or editing a CONTEXT.md, or recording or editing an ADR.
---

# Domain Modeling

Use this skill when the task changes domain language or records a durable design decision.

Use an existing `CONTEXT.md` or `CONTEXT-MAP.md` when present. Create a context file or ADR directory only when there is an actual term or decision to record.

## During the session

- **Challenge against the glossary**: surface a term that conflicts with it.
- **Sharpen fuzzy language**: propose precise terms for overloaded concepts.
- **Discuss concrete scenarios**: use edge cases when a relationship remains ambiguous.
- **Cross-reference with code**: check claims about existing behavior against code and surface contradictions.

## Update CONTEXT.md inline

When a term is resolved, update `CONTEXT.md` using [CONTEXT-FORMAT.md](./CONTEXT-FORMAT.md). It is a glossary and nothing else: implementation details, specs, and decisions live elsewhere.

## Offer ADRs sparingly

Record an ADR only when all three are true:

1. **Hard to reverse**: the cost of changing your mind later is meaningful
2. **Surprising without context**: a future reader will wonder "why did they do it this way?"
3. **The result of a real trade-off**: there were genuine alternatives and you picked one for specific reasons

Use the format in [ADR-FORMAT.md](./ADR-FORMAT.md).
