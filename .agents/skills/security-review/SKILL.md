---
name: security-review
description: Review a security-sensitive change across its trust boundaries before merge or release.
disable-model-invocation: true
---

# Security Review

A risk-first, evidence-based gate for security-sensitive work, run alongside normal code review.

## 1. Establish scope

Identify the diff/fixed point and the originating spec/ticket. Read `AGENTS.md`, any existing project security guidance, and the changed code with its direct callers and callees.

Classify changed surfaces as high, medium, or low risk and spend depth on the risky paths.

## 2. Identify trust boundaries

Trace changed input, identity, and state through the actual entry points and affected trust boundaries.

## 3. Review the change

Check applicable failure modes: bypassed authorization, cross-account access, unsafe input handling, injection, secret or sensitive-data exposure, unsafe external callbacks, and races around privileged or irreversible state changes.

Inspect history when the diff removes or relaxes a security check.

Check that tests exercise the security property itself, including denied and cross-boundary paths.

## 4. Findings

Report only actionable findings, each with:

- severity: Critical / High / Medium / Low
- file/location or affected surface
- concrete security property that fails
- short exploit or failure scenario
- evidence from the diff/code
- specific remediation
- verification needed to prove the fix

Separate confirmed findings from assumptions and coverage limits. If no material issue is found, say so and state the areas covered and meaningful limits.

Report only; edit product code when the user asks for fixes.
