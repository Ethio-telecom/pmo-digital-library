import assert from "node:assert/strict"
import { test } from "node:test"
import { roleInputSchema } from "@et/contracts"
import { permissionInputSchema } from "../src/permissions/permission-input.js"

test("accepts custom actions and CASL conditions", () => {
  for (const action of ["approve", "grant", "revoke", "workflow:approve"]) {
    assert.equal(
      permissionInputSchema.safeParse({
        subject: "Employee",
        action,
        conditions: {
          id: "${user.id}",
          employeeNumber: { $in: ["EMP-1", "EMP-2"] },
        },
      }).success,
      true
    )
  }
})
test("rejects unsupported operators, fields, types and wildcard conditions", () => {
  for (const conditions of [
    { unknown: "x" },
    { employeeNumber: { $regex: ".*" } },
    { employeeNumber: { $in: "EMP-1" } },
    { employeeNumber: { $gt: "EMP-1" } },
    { employeeNumber: 1 },
    { $or: [{ employeeNumber: "EMP-1" }] },
  ]) {
    assert.equal(
      permissionInputSchema.safeParse({
        subject: "Employee",
        action: "read",
        conditions,
      }).success,
      false,
      JSON.stringify(conditions)
    )
  }
  assert.equal(
    permissionInputSchema.safeParse({
      subject: "all",
      action: "read",
      conditions: { id: "1" },
    }).success,
    false
  )
})
test("roles reference catalog IDs instead of defining permissions inline", () => {
  const role = {
    name: "Reviewer",
    key: "reviewer",
    permissionIds: ["permission-1"],
  }
  assert.equal(roleInputSchema.safeParse(role).success, true)
  assert.equal(
    roleInputSchema.safeParse({ ...role, permissionIds: ["same", "same"] })
      .success,
    false
  )
  assert.equal(
    roleInputSchema.safeParse({
      name: "Old",
      key: "old",
      permissions: [{ action: "read", subject: "Course" }],
    }).success,
    false
  )
})
