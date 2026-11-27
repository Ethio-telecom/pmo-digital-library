---
name: migrate
description: Plan the migration of an existing project, in any tech stack, onto the starter kit by inventorying its behavior and data and mapping them to the kit.
disable-model-invocation: true
---

# Migrate

Plan how a legacy project moves onto the starter kit. The legacy code is the requirement: this skill turns it into an inventory and a migration plan at `docs/migration/plan.md`, then hands off to the normal pipeline.

## 1. Read the legacy project

Ask for its path or repository and treat it as read-only. Read its routes, screens, data model, auth, roles, background jobs, integrations, and configuration. Run it when practical; observed behavior outranks what the code appears to do.

## 2. Inventory

List what the legacy system does, in product terms, each item with its evidence in the legacy code:

- **Features**: each user-visible workflow, with the actors who use it.
- **Data**: entities, relations, constraints, row volumes, and files or blobs.
- **Lifecycles**: each status field, with the transitions the legacy code allows.
- **Access**: how users sign in, the roles, and what each role may do.
- **Edges**: integrations, scheduled jobs, emails, reports, imports and exports.
- **Hidden rules**: validation, defaults, and side effects that exist only in code, triggers, or stored procedures.

## 3. Map to the starter kit

Give every item one disposition:

- **Kit**: the starter kit already provides it. Accounts, sessions, roles, and permissions always map here; map legacy roles onto kit roles and permissions.
- **Port**: rebuild it in the kit's patterns, following [the new-product guide](../../../docs/new-product.md). On a similar stack, adapt the logic module by module. On a different stack, reimplement from the observed behavior.
- **Drop**: unused, obsolete, or replaced. Give the reason.

Ask the developer about items whose disposition is a product choice, and whether each known legacy quirk or bug is preserved or fixed.

## 4. Plan the data migration and cutover

Map every legacy table and column to its target, with transforms and what has no home. Decide with the developer:

- **Identity**: whether IDs are preserved, and how users sign in afterward. Port password hashes only when the kit can verify the legacy algorithm; otherwise plan a reset.
- **Cutover**: one switch with a freeze window, or feature by feature with both systems running, and how to roll back.
- **Parity**: the legacy behavior captured as recorded requests, responses, and screens that each ported feature must reproduce; row counts and spot checks per entity; each migrated role verified against what it could do before.
- **Decommission**: when the legacy system goes read-only, when it is switched off, and what is archived.

Migration scripts are repeatable, only read the legacy source, and run first against an isolated database.

## 5. Write the plan and stop

Write `docs/migration/plan.md` with the inventory and dispositions, the role and data mappings, the cutover, rollback, and decommission, and the open questions. Summarize it and end the turn.

Once approved, run `/to-prd` with the plan as the requirement. Each ported feature then flows through `/scope` onward, with parity as its acceptance and the data migration as its own slices.
