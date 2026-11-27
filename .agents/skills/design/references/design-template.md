# Design template

````markdown
# Design: <Increment name>

**Status:** draft | approved
**Scope:** [<increment>](../scope/scope.md)

## Approach
<Two or three sentences: how the increment fits the existing architecture and which existing feature it follows.>

## Data model
<New or changed tables, columns, relations, constraints, indexes. Migration and backfill notes.>

## API
| Route | Input | Response | Errors | Permission |
|---|---|---|---|---|
| `POST /…` | <writable fields, bounds> | <shape> | <expected 4xx> | <action on subject> |

## States
```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> submitted: submit
```

| From | Event | Guard | To | Permission | Side effect |
|---|---|---|---|---|---|
| draft | submit | <condition> | submitted | <action on subject> | <notification, audit> |

## Access
<New subjects, actions, and conditions; which roles get them; related data checked separately.>

## Web
<Routes and screens; loading, empty, error, and denied states; query keys and invalidation.>

## Slices
| Slice | Touches | Proven at |
|---|---|---|
| S1 | <modules and layers> | <HTTP test, E2E path, or other boundary> |

## Risks
- <What could go wrong and how the design contains it>

## Decisions
- <Decision> — <reason>

## Open decisions
- **<Question>** — options: <A>, <B>. Recommend <A> because <reason>.
````

Omit a section the increment does not touch. `Open decisions` is empty before approval.
