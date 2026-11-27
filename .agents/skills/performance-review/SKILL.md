---
name: performance-review
description: Review a diff for slowdowns that grow with data or usage, with measurements for anything claimed. Use when asked for a performance review of a change.
---

# Performance Review

Find costs in the diff that grow with rows, users, or requests.

## 1. Find the hot paths

From the diff, list the changed queries, endpoints, loops over data, client fetches, and added dependencies. Estimate realistic production sizes for the tables involved; the demo seed is small.

## 2. Check

- **Queries**: a query inside a loop or per row (N+1); a list without a bound; selecting columns or relations the response does not use.
- **Indexes**: a new filter, sort, join, or uniqueness check without a supporting index; a migration that locks or rewrites a large table.
- **Pagination and aggregates**: totals and dashboard figures computed in the database, not by loading rows.
- **Transactions**: slow or external work held inside a transaction.
- **Client**: query keys missing a server input; refetching on every render or keystroke; a waterfall of dependent requests that could be one; a large list rendered unpaginated.
- **Bundle**: a heavy dependency added for a small need, or imported on the initial route.

## 3. Measure what you claim

Back a finding with evidence: the query plan, a query count for one request, a timing against seeded volume, or the build's bundle size before and after. Label an unmeasured concern as a hypothesis.

## 4. Report

For each finding give severity, location, the cost and what makes it grow, the evidence, and the fix. Report only; do not edit.

If nothing is wrong, say so and list the paths covered and what was measured.
