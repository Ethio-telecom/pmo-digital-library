---
name: ui-review
description: Review changed screens in the running app for layout conventions, states, accessibility, and responsiveness. Use when asked for a UI or UX review of a web change.
---

# UI Review

Review the changed screens as a user meets them: in the running app, not only in the diff.

## 1. Find the changed screens

From the diff, list the routes and components a user can reach, and the roles that see them differently. Take the intended behavior from the slice, issue, or design when one exists.

## 2. Exercise them

Open each screen in a browser against the local app and walk the slice's demo path. If the app cannot be run, review from code and state that limit.

Check what applies:

- **Conventions**: list and detail pages follow [the main and detail page UI guide](../../../apps/web/src/components/detail-page.md); the screen reuses existing components and matches its neighbours.
- **States**: loading, empty, error, validation failure, and permission-denied each render something deliberate.
- **Flow**: the primary action is obvious; destructive actions confirm; success and failure are visible; the URL restores the view on reload.
- **Accessibility**: every control is reachable and operable by keyboard with visible focus; inputs have labels; errors are tied to their fields; contrast holds in both themes.
- **Responsive**: usable at phone and desktop widths without horizontal scrolling.
- **Text**: user-facing strings go through the existing translations, with no hard-coded copy.

## 3. Report

For each finding give severity, screen and state, what the user experiences, a screenshot, and the fix. Separate defects from taste. Report only; do not edit.

If nothing is wrong, say so and list the screens, states, and widths covered.
