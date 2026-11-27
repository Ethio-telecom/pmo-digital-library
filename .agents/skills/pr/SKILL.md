---
name: pr
description: Open a pull request for a reviewed slice with before and after evidence for each acceptance criterion.
disable-model-invocation: true
---

# PR

Open a pull request a reviewer can approve from its description alone.

## 1. Check readiness

- The work is committed on a slice or integration branch and `/review` has run on the current diff.
- The repository checks pass on the final commit, run now.
- Each acceptance criterion is proven.

If any of these fails, stop and say which.

## 2. Assemble the evidence

Pair every acceptance criterion with its proof from `.evidence/<slice-id>/`:

- **User-facing**: the `before/` and `after/` screenshots of the same screen and state.
- **API or rule**: the request with its before and after response, including a denied path where access changed.
- **New behavior**: its acceptance check failing before and passing after.
- **Performance**: before and after numbers under the same conditions, only when a gain is claimed.

Redact secrets and personal data from everything shown.

## 3. Write the description

Fill [the pull request template](../../../.github/pull_request_template.md) in short sentences, by behavior rather than file by file.

- **Title**: the slice outcome in imperative form. Link the issue with `Closes #<n>`.
- **Scope**: what the change covers and what it deliberately leaves out.
- **Merge danger**: whether the merge is a two-way door, cheap to roll back, or a one-way door such as a destructive migration or a published contract, with the rollback path. Blast radius: who and what it touches beyond the slice.
- **Review**: the outcome from `.evidence/<slice-id>/review.md`.

## 4. Confirm, then open

Show the title and description, and wait for the developer's go-ahead. Then push the branch and run `gh pr create --body-file`.

`gh` cannot upload images. List the screenshot paths for the developer to drag into the description, and leave their placeholders in the Evidence table.

Report the PR URL.
