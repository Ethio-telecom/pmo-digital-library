---
name: diagnosing-bugs
description: Diagnose a hard bug or performance regression with a focused reproduction and evidence-led fix.
---

# Diagnosing Bugs

A focused loop for hard bugs. Adapt the depth to the failure.

Read `CONTEXT.md` and the ADRs for the area you are touching, when they exist.

## Redact

**Redact every secret** from commands, outputs, and captured artifacts before showing them: write `<REDACTED>` in its place. Build loops against env vars so the credential stays in the environment, and quote only the lines of an artifact that carry the signal.

If the redacted output is not enough to diagnose the bug, say so and ask the user.

## Phase 1: Build a feedback loop

Find the quickest reliable way to observe the user's exact symptom: an existing focused test, or a small HTTP, CLI, or browser reproduction, specific to the symptom and free of unrelated setup. Use [scripts/hitl-loop.template.sh](scripts/hitl-loop.template.sh) only if a human action is unavoidable.

For an intermittent failure, repeat the trigger and measure its rate before and after the fix.

Before changing code, record the reproduction command or observation and its result.

If you cannot build a loop, report what you tried and request the smallest missing artifact or access. A hypothesis formed from reading code is labeled as one, never as a verified fix.

## Phase 2: Reproduce + minimise

Confirm the reproduction matches the user's symptom, including the wrong output, error, or timing.

Reduce expensive setup or irrelevant inputs only as far as needed to identify the fault. Keep the original scenario for final verification.

## Phase 3: Hypothesise

Form a falsifiable cause from the evidence. Compare alternatives when the first explanation is uncertain; test the cheapest distinguishing prediction first.

## Phase 4: Instrument

Use a debugger, targeted log, profiler, or query plan to distinguish causes, changing one variable at a time. For performance work, compare measured before and after values under the same conditions.

## Phase 5: Fix + regression test

When a suitable public seam exists, turn the reproduction into a failing regression test before the fix. If none exists, explain how the fix was verified.

## Phase 6: Cleanup

Required before declaring done:

- The original symptom no longer reproduces under the recorded check.
- The regression test passes, or its absence is explained.
- Temporary instrumentation and throwaway artifacts are removed.
- The cause, evidence, fix, and verification limit are reported.
