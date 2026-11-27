# Issue templates

## Parent issue

Title: `<Increment name>`

````markdown
## Goal
<Increment goal>

## Done when
<Observable end-to-end result>

## User journey
<The increment's mermaid diagram from the scope>

## Out of scope
- ...

## Design
[docs/design/<increment-slug>.md](<link>)

## Slices
- [ ] #<n> S1 — <Slice name>
- [ ] #<n> S2 — <Slice name>
````

## Slice issue

Title: `S<n> — <Slice name>`

````markdown
Part of #<parent>

## Outcome
<One observable user or business outcome>

## Acceptance
- [ ] ...
- [ ] ...

## Design notes
<This slice's data, API, access, and web decisions from the design document, and where it is proven.>

## Demo / proof
<What a reviewer can demonstrate when it is done>

## Blocked by
none | #<n>
````
