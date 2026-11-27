---
name: to-issues
description: Publish the approved increment and its design as GitHub issues, one parent issue and one issue per slice.
disable-model-invocation: true
---

# To Issues

Publish the active increment from `docs/scope/scope.md` and its approved design in `docs/design/` as GitHub issues. The issues carry the work contract; the scope file stays the status index.

## 1. Check readiness

The increment must be approved and its design marked `**Status:** approved` with no open decisions. Otherwise route to `/scope` or `/design`.

Run `gh auth status` and confirm the target repository. Skip slices that already record an issue number.

## 2. Draft

Draft from [the issue templates](references/issue-template.md):

- one **parent issue** for the increment
- one **slice issue** per `planned` slice, in dependency order

Copy acceptance criteria verbatim from the scope. Take each slice's design notes from the design document, and link the document rather than pasting all of it.

## 3. Confirm, then create

Show the titles and the dependency order, and wait for the developer's go-ahead.

Create the parent first, then each slice with `gh issue create --body-file`, replacing `Blocked by` placeholders with real issue numbers as they are returned. Then edit the parent body so its task list links every slice issue.

## 4. Record

Add `**Issue:** #<n>` to the increment and to each slice in `docs/scope/scope.md`. Report the issue URLs.

The next step is `/implement` on one slice issue.
