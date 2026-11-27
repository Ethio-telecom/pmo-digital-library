---
name: tdd
description: Use a red, green, refactor loop when the user requests test-first feature or bug work.
---

# Test-Driven Development

Use one short red → green → refactor cycle per behavior.

## Where tests go

Test at a **seam**: the narrowest public boundary that can observe the requested behavior without reaching inside. Follow the repository's existing test patterns and `AGENTS.md` verification guidance.

Mock external boundaries only when a real isolated dependency is impractical. Ask about the seam only when the request and code leave a material choice unresolved.

## Anti-patterns

- **Implementation-coupled**: mocks internal collaborators or tests private methods. The tell: the test breaks when you refactor but behavior has not changed. Use a database when persistence or permission state is the behavior being verified, as `AGENTS.md` requires.
- **Tautological**: the assertion recomputes the expected value the way the code does (`expect(add(a, b)).toBe(a + b)`), so it passes by construction. Expected values come from an independent source of truth: a known-good literal, a worked example, the spec.
- **Bulk test writing**: write one failing behavior test, implement it, then choose the next test using what the first cycle taught you.

## Rules of the loop

- **Red before green.** Write the failing test first, then only enough code to pass it.
- **Refactor after green.** Keep the behavior check passing while improving the code.
