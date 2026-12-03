import assert from "node:assert/strict"
import { test } from "node:test"
import { db, department, employee, section } from "@et/db"
import { AppModule } from "../src/app.module.js"
import {
  assignRoleByKey,
  ROLE_ADMIN,
  ROLE_LEARNER,
  seedRolesAndPermissions,
} from "../src/authz/permissions.js"
import { type MemoryStorage, STORAGE } from "../src/media/storage.js"
import { startApp } from "./start-app.js"

test("digital library S2: discovery and document access policy", {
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
    const admin = await signUp("admin-library-s2@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const learnerA = await signUp("learner-a-library-s2@example.invalid")
    await assignRoleByKey(learnerA.userId, ROLE_LEARNER)
    const learnerB = await signUp("learner-b-library-s2@example.invalid")
    await assignRoleByKey(learnerB.userId, ROLE_LEARNER)

    const deptA = crypto.randomUUID()
    const deptB = crypto.randomUUID()
    await db.insert(department).values([
      { id: deptA, name: "Department A" },
      { id: deptB, name: "Department B" },
    ])
    const sectionA = crypto.randomUUID()
    const sectionB = crypto.randomUUID()
    await db.insert(section).values([
      { id: sectionA, departmentId: deptA, name: "Section A" },
      { id: sectionB, departmentId: deptB, name: "Section B" },
    ])
    await db.insert(employee).values([
      { id: learnerA.userId, employeeNumber: "L-S2-A", sectionId: sectionA },
      { id: learnerB.userId, employeeNumber: "L-S2-B", sectionId: sectionB },
    ])

    const categoryResponse = await request(
      "/api/v1/library/categories",
      admin.cookie,
      jsonPost({ name: "S2 Policies" })
    )
    assert.equal(categoryResponse.status, 201)
    const category = (await categoryResponse.json()) as { id: string }

    async function createDocument(
      title: string,
      access: unknown,
      issuingDepartmentId?: string
    ) {
      const uploadResponse = await request(
        "/api/v1/library/documents/upload-url",
        admin.cookie,
        jsonPost({
          fileName: `${title}.pdf`,
          contentType: "application/pdf",
          sizeBytes: 5,
        })
      )
      assert.equal(uploadResponse.status, 201)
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
      const createResponse = await request(
        "/api/v1/library/documents",
        admin.cookie,
        jsonPost({
          title,
          description: `${title} description`,
          categoryId: category.id,
          author: "S2 Author",
          issuingDepartmentId,
          tags: ["policy", title],
          objectKey: upload.objectKey,
          fileName: `${title}.pdf`,
          status: "draft",
          access,
        })
      )
      assert.equal(
        createResponse.status,
        201,
        await createResponse.clone().text()
      )
      const document = (await createResponse.json()) as { id: string }
      const publishResponse = await request(
        `/api/v1/library/documents/${document.id}/publish`,
        admin.cookie,
        { method: "POST" }
      )
      assert.equal(publishResponse.status, 201)
      return document
    }

    const globalDocument = await createDocument(
      "Global Handbook",
      {
        scope: "all",
        canView: true,
        canDownload: true,
        departmentIds: [],
        sectionIds: [],
        employeeIds: [],
      },
      deptB
    )
    const restrictedDocument = await createDocument(
      "Restricted HR",
      {
        scope: "department",
        canView: true,
        canDownload: false,
        departmentIds: [deptA],
        sectionIds: [],
        employeeIds: [],
      },
      deptA
    )

    const hiddenDocument = await createDocument(
      "Hidden HR",
      {
        scope: "department",
        canView: false,
        canDownload: false,
        departmentIds: [deptA],
        sectionIds: [],
        employeeIds: [],
      },
      deptA
    )

    const listA = await request("/api/v1/library/documents", learnerA.cookie)
    assert.equal(listA.status, 200)
    const pageA = (await listA.json()) as {
      items: Array<{ id: string; title: string }>
      total: number
    }
    assert.equal(
      pageA.items.some((row) => row.id === globalDocument.id),
      true
    )
    assert.equal(
      pageA.items.some((row) => row.id === restrictedDocument.id),
      true
    )
    assert.equal(
      pageA.items.some((row) => row.id === hiddenDocument.id),
      false
    )

    const listB = await request("/api/v1/library/documents", learnerB.cookie)
    assert.equal(listB.status, 200)
    const pageB = (await listB.json()) as {
      items: Array<{ id: string; title: string }>
      total: number
    }
    assert.equal(
      pageB.items.some((row) => row.id === globalDocument.id),
      true
    )
    assert.equal(
      pageB.items.some((row) => row.id === restrictedDocument.id),
      false
    )

    const detailA = await request(
      `/api/v1/library/documents/${restrictedDocument.id}`,
      learnerA.cookie
    )
    assert.equal(detailA.status, 200)
    const detailBody = (await detailA.json()) as {
      allowedActions: { view: boolean; download: boolean }
      versions: unknown[]
      coverObjectKey?: string
      issuingDepartment?: Record<string, unknown> | null
      category?: Record<string, unknown> | null
    }
    assert.deepEqual(detailBody.allowedActions, { view: true, download: false })
    assert.equal(detailBody.versions.length, 1)
    assert.equal("coverObjectKey" in detailBody, false)
    assert.equal("objectKey" in (detailBody.versions[0] as object), false)
    assert.equal(detailBody.issuingDepartment?.id, deptA)
    assert.equal(detailBody.issuingDepartment?.name, "Department A")
    assert.equal("managerId" in (detailBody.issuingDepartment ?? {}), false)
    assert.equal("createdAt" in (detailBody.issuingDepartment ?? {}), false)
    assert.equal(detailBody.category?.id, category.id)
    assert.equal(detailBody.category?.name, "S2 Policies")
    assert.equal("createdAt" in (detailBody.category ?? {}), false)

    const hiddenDetail = await request(
      `/api/v1/library/documents/${hiddenDocument.id}`,
      learnerA.cookie
    )
    assert.equal(hiddenDetail.status, 404)

    const updateTargets = await request(
      `/api/v1/library/documents/${restrictedDocument.id}`,
      admin.cookie,
      jsonPatch({
        access: {
          scope: "department",
          canView: true,
          canDownload: false,
          departmentIds: [deptB],
          sectionIds: [],
          employeeIds: [],
        },
      })
    )
    assert.equal(updateTargets.status, 200, await updateTargets.clone().text())

    const oldDepartmentList = await request(
      "/api/v1/library/documents",
      learnerA.cookie
    )
    assert.equal(oldDepartmentList.status, 200)
    const oldDepartmentPage = (await oldDepartmentList.json()) as {
      items: Array<{ id: string }>
    }
    assert.equal(
      oldDepartmentPage.items.some((row) => row.id === restrictedDocument.id),
      false
    )

    const newDepartmentDetail = await request(
      `/api/v1/library/documents/${restrictedDocument.id}`,
      learnerB.cookie
    )
    assert.equal(newDepartmentDetail.status, 200)

    const deniedDetail = await request(
      `/api/v1/library/documents/${restrictedDocument.id}`,
      learnerA.cookie
    )
    assert.equal(deniedDetail.status, 404)

    const search = await request(
      "/api/v1/library/documents?search=Restricted&filter=category:equals:S2%20Policies",
      learnerA.cookie
    )
    assert.equal(search.status, 200)
    const searchPage = (await search.json()) as {
      items: Array<{ title: string }>
      total: number
    }
    assert.equal(searchPage.total, 0)

    const departmentSearch = await request(
      "/api/v1/library/documents?search=Department%20A",
      learnerA.cookie
    )
    assert.equal(departmentSearch.status, 200)
    const departmentPage = (await departmentSearch.json()) as {
      items: Array<{ title: string }>
      total: number
    }
    assert.equal(
      departmentPage.items.some((row) => row.title === "Restricted HR"),
      false
    )

    const departmentFilter = await request(
      "/api/v1/library/documents?filter=issuingDepartment:equals:Department%20B",
      learnerA.cookie
    )
    assert.equal(departmentFilter.status, 200)
    const departmentFilterPage = (await departmentFilter.json()) as {
      items: Array<{ title: string }>
      total: number
    }
    assert.equal(
      departmentFilterPage.items.some((row) => row.title === "Global Handbook"),
      true
    )

    const mimeFilter = await request(
      "/api/v1/library/documents?filter=mimeType:equals:application/pdf",
      learnerA.cookie
    )
    assert.equal(mimeFilter.status, 200)

    const categoryExcludes = await request(
      "/api/v1/library/documents?filter=category:notContains:Other",
      learnerA.cookie
    )
    assert.equal(categoryExcludes.status, 200)
    const categoryExcludesPage = (await categoryExcludes.json()) as {
      items: Array<{ title: string }>
      total: number
    }
    assert.equal(categoryExcludesPage.total, 1)

    const mimeExcludes = await request(
      "/api/v1/library/documents?filter=mimeType:notContains:text/plain",
      learnerA.cookie
    )
    assert.equal(mimeExcludes.status, 200)

    const unauthorizedCategory = await request(
      "/api/v1/library/documents?search=Restricted",
      learnerB.cookie
    )
    assert.equal(unauthorizedCategory.status, 200)
    const unauthorizedPage = (await unauthorizedCategory.json()) as {
      items: Array<{ title: string }>
      total: number
    }
    assert.equal(
      unauthorizedPage.items.some((row) => row.title === "Restricted HR"),
      true
    )
  } finally {
    await app.close()
  }
})
