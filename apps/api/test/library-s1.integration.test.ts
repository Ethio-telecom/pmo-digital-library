import assert from "node:assert/strict"
import { test } from "node:test"
import { auditLog, db, organizationStorage } from "@et/db"
import { eq } from "drizzle-orm"
import { AppModule } from "../src/app.module.js"
import {
  assignRoleByKey,
  ROLE_ADMIN,
  ROLE_LEARNER,
  seedRolesAndPermissions,
} from "../src/authz/permissions.js"
import { type MemoryStorage, STORAGE } from "../src/media/storage.js"
import { startApp } from "./start-app.js"

test("digital library S1: category and document authoring lifecycle", {
  skip: process.env.PERMISSION_INTEGRATION_TEST !== "1",
}, async () => {
  const { app, base } = await startApp(AppModule)

  async function signUp(email: string) {
    const response = await fetch(`${base}/api/v1/auth/sign-up/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        name: email,
        email,
        password: "test-password-123",
      }),
    })
    assert.equal(response.status, 200, await response.clone().text())
    const body = (await response.json()) as { user: { id: string } }
    const cookie = response.headers
      .getSetCookie()
      .map((header) => header.split(";")[0])
      .join("; ")
    assert.ok(cookie)
    return { userId: body.user.id, cookie }
  }

  function request(path: string, cookie: string, init: RequestInit = {}) {
    return fetch(`${base}${path}`, {
      ...init,
      headers: { Cookie: cookie, ...init.headers },
    })
  }

  const jsonPost = (value: unknown): RequestInit => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  })
  const jsonPatch = (value: unknown): RequestInit => ({
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  })

  try {
    await seedRolesAndPermissions()
    const admin = await signUp("admin-library-s1@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const learner = await signUp("learner-library-s1@example.invalid")
    await assignRoleByKey(learner.userId, ROLE_LEARNER)

    const deniedCategory = await request(
      "/api/v1/library/categories",
      learner.cookie,
      jsonPost({ name: "Denied category" })
    )
    assert.equal(
      deniedCategory.status,
      403,
      await deniedCategory.clone().text()
    )

    const parentResponse = await request(
      "/api/v1/library/categories",
      admin.cookie,
      jsonPost({ name: "Policies", description: "Organization policies" })
    )
    assert.equal(
      parentResponse.status,
      201,
      await parentResponse.clone().text()
    )
    const parent = (await parentResponse.json()) as {
      id: string
      name: string
      parentId: string | null
      status: string
    }
    assert.equal(parent.name, "Policies")
    assert.equal(parent.parentId, null)

    const childResponse = await request(
      "/api/v1/library/categories",
      admin.cookie,
      jsonPost({
        name: "HR Policies",
        parentId: parent.id,
      })
    )
    assert.equal(childResponse.status, 201, await childResponse.clone().text())
    const child = (await childResponse.json()) as {
      id: string
      name: string
      parentId: string
    }
    assert.equal(child.parentId, parent.id)

    const duplicateResponse = await request(
      "/api/v1/library/categories",
      admin.cookie,
      jsonPost({ name: "HR Policies", parentId: parent.id })
    )
    assert.equal(
      duplicateResponse.status,
      400,
      await duplicateResponse.clone().text()
    )

    const cycleResponse = await request(
      `/api/v1/library/categories/${parent.id}`,
      admin.cookie,
      jsonPatch({ parentId: child.id })
    )
    assert.equal(cycleResponse.status, 400, await cycleResponse.clone().text())

    const otherCategoryResponse = await request(
      "/api/v1/library/categories",
      admin.cookie,
      jsonPost({ name: "Other Policies" })
    )
    assert.equal(
      otherCategoryResponse.status,
      201,
      await otherCategoryResponse.clone().text()
    )
    const otherCategory = (await otherCategoryResponse.json()) as { id: string }

    const uploadResponse = await request(
      "/api/v1/library/documents/upload-url",
      admin.cookie,
      jsonPost({
        fileName: "leave-policy.pdf",
        contentType: "application/pdf",
        sizeBytes: 5,
      })
    )
    assert.equal(
      uploadResponse.status,
      201,
      await uploadResponse.clone().text()
    )
    const upload = (await uploadResponse.json()) as {
      uploadUrl: string
      objectKey: string
    }
    const storage = app.get(STORAGE) as MemoryStorage
    storage.seed(
      upload.objectKey,
      { contentType: "application/pdf", sizeBytes: 5 },
      Buffer.from("%PDF-")
    )

    const createdResponse = await request(
      "/api/v1/library/documents",
      admin.cookie,
      jsonPost({
        title: "Leave Policy",
        description: "Annual leave rules.",
        categoryId: parent.id,
        subcategoryId: child.id,
        author: "Human Resources",
        language: "en",
        tags: ["HR", "leave"],
        objectKey: upload.objectKey,
        fileName: "leave-policy.pdf",
        status: "draft",
      })
    )
    assert.equal(
      createdResponse.status,
      201,
      await createdResponse.clone().text()
    )
    const document = (await createdResponse.json()) as {
      id: string
      status: string
      tags: string[]
      versions: Array<{ id: string; versionNumber: string }>
    }
    assert.equal(document.status, "draft")
    assert.deepEqual(document.tags, ["HR", "leave"])
    assert.equal(document.versions.length, 1)
    assert.equal(document.versions[0]?.versionNumber, "1")

    const mismatchResponse = await request(
      `/api/v1/library/documents/${document.id}`,
      admin.cookie,
      jsonPatch({ categoryId: otherCategory.id })
    )
    assert.equal(
      mismatchResponse.status,
      400,
      await mismatchResponse.clone().text()
    )

    const learnerUpdate = await request(
      `/api/v1/library/documents/${document.id}`,
      learner.cookie,
      jsonPatch({ title: "Denied edit" })
    )
    assert.equal(learnerUpdate.status, 403, await learnerUpdate.clone().text())

    const reusedKeyResponse = await request(
      "/api/v1/library/documents",
      admin.cookie,
      jsonPost({
        title: "Reuse attempt",
        categoryId: parent.id,
        tags: [],
        objectKey: upload.objectKey,
        fileName: "leave-policy.pdf",
        status: "draft",
      })
    )
    assert.equal(
      reusedKeyResponse.status,
      400,
      await reusedKeyResponse.clone().text()
    )

    const unreservedKeyResponse = await request(
      "/api/v1/library/documents",
      admin.cookie,
      jsonPost({
        title: "Unreserved attempt",
        categoryId: parent.id,
        tags: [],
        objectKey: `library-documents/${admin.userId}/unreserved`,
        fileName: "unreserved.pdf",
        status: "draft",
      })
    )
    assert.equal(
      unreservedKeyResponse.status,
      400,
      await unreservedKeyResponse.clone().text()
    )

    const unsupportedResponse = await request(
      "/api/v1/library/documents/upload-url",
      admin.cookie,
      jsonPost({
        fileName: "archive.zip",
        contentType: "application/zip",
        sizeBytes: 5,
      })
    )
    assert.equal(
      unsupportedResponse.status,
      400,
      await unsupportedResponse.clone().text()
    )

    const oversizedResponse = await request(
      "/api/v1/library/documents/upload-url",
      admin.cookie,
      jsonPost({
        fileName: "large.pdf",
        contentType: "application/pdf",
        sizeBytes: 101 * 1024 * 1024,
      })
    )
    assert.equal(
      oversizedResponse.status,
      400,
      await oversizedResponse.clone().text()
    )

    await db
      .insert(organizationStorage)
      .values({ id: "default", quotaBytes: 1 })
      .onConflictDoUpdate({
        target: organizationStorage.id,
        set: { quotaBytes: 1 },
      })
    const quotaResponse = await request(
      "/api/v1/library/documents/upload-url",
      admin.cookie,
      jsonPost({
        fileName: "quota.pdf",
        contentType: "application/pdf",
        sizeBytes: 5,
      })
    )
    assert.equal(quotaResponse.status, 400, await quotaResponse.clone().text())

    const expiredPatch = await request(
      `/api/v1/library/documents/${document.id}`,
      admin.cookie,
      jsonPatch({ expirationDate: "2000-01-01T00:00:00.000Z" })
    )
    assert.equal(expiredPatch.status, 200, await expiredPatch.clone().text())

    const expiredPublish = await request(
      `/api/v1/library/documents/${document.id}/publish`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(
      expiredPublish.status,
      400,
      await expiredPublish.clone().text()
    )

    const clearExpiration = await request(
      `/api/v1/library/documents/${document.id}`,
      admin.cookie,
      jsonPatch({ expirationDate: null })
    )
    assert.equal(
      clearExpiration.status,
      200,
      await clearExpiration.clone().text()
    )

    const publishResponse = await request(
      `/api/v1/library/documents/${document.id}/publish`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(
      publishResponse.status,
      201,
      await publishResponse.clone().text()
    )
    assert.equal(
      ((await publishResponse.json()) as { status: string }).status,
      "published"
    )

    const learnerPublish = await request(
      `/api/v1/library/documents/${document.id}/publish`,
      learner.cookie,
      { method: "POST" }
    )
    assert.equal(
      learnerPublish.status,
      403,
      await learnerPublish.clone().text()
    )

    const learnerArchive = await request(
      `/api/v1/library/documents/${document.id}/archive`,
      learner.cookie,
      { method: "POST" }
    )
    assert.equal(
      learnerArchive.status,
      403,
      await learnerArchive.clone().text()
    )

    const unpublishResponse = await request(
      `/api/v1/library/documents/${document.id}/unpublish`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(
      unpublishResponse.status,
      201,
      await unpublishResponse.clone().text()
    )
    assert.equal(
      ((await unpublishResponse.json()) as { status: string }).status,
      "unpublished"
    )

    const archiveResponse = await request(
      `/api/v1/library/documents/${document.id}/archive`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(
      archiveResponse.status,
      201,
      await archiveResponse.clone().text()
    )
    assert.equal(
      ((await archiveResponse.json()) as { status: string }).status,
      "archived"
    )

    const restoreResponse = await request(
      `/api/v1/library/documents/${document.id}/restore`,
      admin.cookie,
      { method: "POST" }
    )
    assert.equal(
      restoreResponse.status,
      201,
      await restoreResponse.clone().text()
    )
    assert.equal(
      ((await restoreResponse.json()) as { status: string }).status,
      "unpublished"
    )

    const learnerRestore = await request(
      `/api/v1/library/documents/${document.id}/restore`,
      learner.cookie,
      { method: "POST" }
    )
    assert.equal(
      learnerRestore.status,
      403,
      await learnerRestore.clone().text()
    )

    const patched = await request(
      `/api/v1/library/documents/${document.id}`,
      admin.cookie,
      jsonPatch({
        title: "Leave Policy v2",
        isFeatured: true,
        author: "People Operations",
        tags: ["HR", "annual-leave"],
      })
    )
    assert.equal(patched.status, 200, await patched.clone().text())
    const patchedBody = (await patched.json()) as {
      title: string
      isFeatured: boolean
      tags: string[]
    }
    assert.equal(patchedBody.title, "Leave Policy v2")
    assert.equal(patchedBody.isFeatured, true)
    assert.deepEqual(patchedBody.tags, ["hr", "annual-leave"])

    const auditRows = await db
      .select({ action: auditLog.action, resourceId: auditLog.resourceId })
      .from(auditLog)
      .where(eq(auditLog.resourceId, document.id))
    assert.ok(
      auditRows.some((row) => row.action === "LIBRARY_DOCUMENT_PUBLISHED"),
      "publication is audited"
    )
    assert.ok(
      auditRows.some((row) => row.action === "LIBRARY_DOCUMENT_UPDATED"),
      "metadata changes are audited"
    )
  } finally {
    await app.close()
  }
})
