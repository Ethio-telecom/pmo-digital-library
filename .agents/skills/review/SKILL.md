---
name: review
description: Review a finished slice or branch through code, security, UI/UX, and performance lenses in parallel, then fix the confirmed findings.
disable-model-invocation: true
---

# Review

Run every applicable review lens on a finished change and resolve what they find. This is the gate between `/implement` and `/pr`.

## 1. Pin the change

Use the fixed point the developer names, otherwise the merge-base with the default branch. Gather the spec sources: the slice in `docs/scope/scope.md`, its issue, and the design in `docs/design/`.

## 2. Choose lenses

| Lens | Run when the diff |
|---|---|
| [code-review](../code-review/SKILL.md) | always |
| [security-review](../security-review/SKILL.md) | touches authentication, authorization, tenancy, payments, sensitive data, secrets, uploads, privileged actions, external callbacks or APIs, deserialization, redirects, or security-relevant configuration |
| [ui-review](../ui-review/SKILL.md) | changes anything a user sees in `apps/web` |
| [performance-review](../performance-review/SKILL.md) | changes queries, list endpoints, migrations, data fetching, or dependencies |

Name each skipped lens and why.

## 3. Run in parallel

Give each lens to a fresh sub-agent with the diff range, the spec sources, and the lens's skill file. Reviewers report; they do not edit. Without sub-agents, run the lenses one at a time.

## 4. Verify

Check every finding against the code and keep only those a run or a cited line proves. Report under one heading per lens, ranked by severity within the lens and never across lenses, with the count of findings dropped. No findings is a valid result.

## 5. Fix and re-prove

Fix the required findings the change introduced. Ask the developer about optional ones, defects that already existed, and anything that would change the scope or design. Rerun the affected proof and the lens that raised each fixed finding.

Write the outcome to `.evidence/<slice-id>/review.md`: per lens, the findings fixed and those left with reasons, the lenses skipped, and limits. Report the same.

The next step is `/pr`.
