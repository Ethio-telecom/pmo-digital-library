import { describe, expect, it } from "vitest"

import { createAppAbility, subject } from "./ability"
import {
  canAccessPage,
  canReadSubject,
  requirePageAbility,
} from "./page-ability"

describe("app ability", () => {
  it("lets admins manage every subject", () => {
    const ability = createAppAbility([{ action: "manage", subject: "all" }])

    expect(ability.can("create", "Course")).toBe(true)
    expect(ability.can("delete", "Enrollment")).toBe(true)
    expect(
      ability.can("create", subject("Course", { authorId: "someone-else" }))
    ).toBe(true)
  })

  it("lets users create only enrollments tied to them", () => {
    const userId = "user-1"
    const ability = createAppAbility([
      {
        action: "create",
        subject: "Enrollment",
        conditions: { employeeId: userId },
      },
      { action: "read", subject: "Course" },
      { action: "read", subject: "Enrollment" },
    ])

    expect(ability.can("create", "Enrollment")).toBe(true)
    expect(
      ability.can("create", subject("Enrollment", { employeeId: userId }))
    ).toBe(true)
    expect(
      ability.can(
        "create",
        subject("Enrollment", { employeeId: "someone-else" })
      )
    ).toBe(false)
    expect(ability.can("read", "Course")).toBe(true)
    expect(ability.can("read", "Enrollment")).toBe(true)
    expect(ability.can("read", "Certificate")).toBe(false)
    expect(ability.can("read", "User")).toBe(false)
    expect(ability.can("read", "Role")).toBe(false)
    expect(ability.can("create", "Course")).toBe(false)
    expect(ability.can("update", "Enrollment")).toBe(false)
  })
})

describe("page ability", () => {
  it("always allows pages without a subject", () => {
    const ability = createAppAbility([])

    expect(canAccessPage(ability)).toBe(true)
    expect(canAccessPage(ability, null)).toBe(true)
  })

  it("gates sidebar pages on read access", () => {
    const ability = createAppAbility([
      { action: "read", subject: "Course" },
      { action: "create", subject: "Course" },
    ])

    expect(canAccessPage(ability, { action: "read", subject: "Course" })).toBe(
      true
    )
    expect(
      canAccessPage(ability, { action: "read", subject: "Employee" })
    ).toBe(false)
    expect(canAccessPage(ability, { action: "read", subject: "User" })).toBe(
      false
    )
    expect(
      canReadSubject([{ action: "read", subject: "Course" }], "Course")
    ).toBe(true)
    expect(
      canReadSubject([{ action: "read", subject: "Course" }], "Certificate")
    ).toBe(false)
  })

  it("lets manage-all rules open every sidebar page", () => {
    const ability = createAppAbility([{ action: "manage", subject: "all" }])

    expect(canAccessPage(ability, { action: "read", subject: "Course" })).toBe(
      true
    )
    expect(canAccessPage(ability, { action: "read", subject: "User" })).toBe(
      true
    )
    expect(canAccessPage(ability, { action: "read", subject: "Role" })).toBe(
      true
    )
  })

  it("redirects away from pages the user cannot read", () => {
    expect(() => requirePageAbility([], "read", "Course")).toThrow()
    expect(() =>
      requirePageAbility(
        [{ action: "read", subject: "Course" }],
        "read",
        "Course"
      )
    ).not.toThrow()
  })

  it("gates audit logs independently of other settings permissions", () => {
    const rules = [{ action: "read" as const, subject: "Role" as const }]
    expect(canReadSubject(rules, "AuditLog")).toBe(false)
    expect(() => requirePageAbility(rules, "read", "AuditLog")).toThrow()
    expect(() =>
      requirePageAbility(
        [{ action: "read", subject: "AuditLog" }],
        "read",
        "AuditLog"
      )
    ).not.toThrow()
  })
})
