import assert from "node:assert/strict"
import { test } from "node:test"

import { AppModule } from "../src/app.module.js"
import {
  assignRoleByKey,
  ROLE_ADMIN,
  ROLE_LEARNER,
  seedRolesAndPermissions,
} from "../src/authz/permissions.js"
import { startApp } from "./start-app.js"

test("certificate issuance and verification: auto-issued once, verifiable, scoped, ineligible denied", {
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

  const json = (method: string, value: unknown): RequestInit => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  })

  type LessonSpec = {
    id: string
    title: string
    isMandatory: boolean
    requireSequential: boolean
  }

  async function makePublishedCourse(
    adminCookie: string,
    code: string,
    structure: Array<{ title: string; lessons: Array<Omit<LessonSpec, "id">> }>
  ) {
    const created = await request(
      "/api/v1/courses",
      adminCookie,
      json("POST", { code, title: `Course ${code}`, capacity: null })
    )
    assert.equal(created.status, 201, await created.clone().text())
    const courseId = ((await created.json()) as { id: string }).id

    const lessons: LessonSpec[] = []
    for (const mod of structure) {
      const modRes = await request(
        `/api/v1/courses/${courseId}/modules`,
        adminCookie,
        json("POST", { title: mod.title })
      )
      assert.equal(modRes.status, 201, await modRes.clone().text())
      const moduleId = ((await modRes.json()) as { id: string }).id
      for (const lessonSpec of mod.lessons) {
        const lessonRes = await request(
          `/api/v1/modules/${moduleId}/lessons`,
          adminCookie,
          json("POST", lessonSpec)
        )
        assert.equal(lessonRes.status, 201, await lessonRes.clone().text())
        const row = (await lessonRes.json()) as { id: string }
        lessons.push({ id: row.id, ...lessonSpec })
      }
    }

    const published = await request(
      `/api/v1/courses/${courseId}/publish`,
      adminCookie,
      { method: "POST" }
    )
    assert.equal(published.status, 201, await published.clone().text())

    return { courseId, lessons }
  }

  type CertificateRow = {
    id: string
    certificateNumber: string
    verificationCode: string
    status: string
    employeeName: string
    courseTitle: string
  }

  try {
    await seedRolesAndPermissions()

    const admin = await signUp("admin-cert@example.invalid")
    await assignRoleByKey(admin.userId, ROLE_ADMIN)
    const learnerA = await signUp("learner-cert-a@example.invalid")
    await assignRoleByKey(learnerA.userId, ROLE_LEARNER)
    const learnerB = await signUp("learner-cert-b@example.invalid")
    await assignRoleByKey(learnerB.userId, ROLE_LEARNER)

    for (const [userId, number] of [
      [learnerA.userId, "CRT-A"],
      [learnerB.userId, "CRT-B"],
    ] as const) {
      const res = await request(
        "/api/v1/employees",
        admin.cookie,
        json("POST", { employeeNumber: number, userId })
      )
      assert.equal(res.status, 201, await res.clone().text())
    }

    // Course with two mandatory sequential lessons.
    const { courseId, lessons } = await makePublishedCourse(
      admin.cookie,
      "CRT-101",
      [
        {
          title: "Module 1",
          lessons: [
            { title: "Lesson 1", isMandatory: true, requireSequential: true },
            { title: "Lesson 2", isMandatory: true, requireSequential: true },
          ],
        },
      ]
    )
    const [lesson1, lesson2] = lessons

    await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId, employeeId: learnerA.userId })
    )

    // Ineligible: before completion there is no certificate and none listed.
    const beforeList = await request("/api/v1/certificates", learnerA.cookie)
    assert.equal(beforeList.status, 200, await beforeList.clone().text())
    assert.equal(((await beforeList.json()) as { total: number }).total, 0)

    const beforeCourse = await request(
      `/api/v1/learning/courses/${courseId}`,
      learnerA.cookie
    )
    assert.equal(beforeCourse.status, 200, await beforeCourse.clone().text())
    assert.equal(
      ((await beforeCourse.json()) as { certificate: unknown }).certificate,
      null,
      "an ineligible learner has no certificate"
    )

    // Complete both mandatory lessons → completion → certificate issued.
    const done1 = await request(
      `/api/v1/learning/lessons/${lesson1!.id}/complete`,
      learnerA.cookie,
      { method: "POST" }
    )
    assert.equal(done1.status, 201, await done1.clone().text())
    const done2 = await request(
      `/api/v1/learning/lessons/${lesson2!.id}/complete`,
      learnerA.cookie,
      { method: "POST" }
    )
    assert.equal(done2.status, 201, await done2.clone().text())
    assert.equal(
      ((await done2.json()) as { completed: boolean }).completed,
      true
    )

    // Learner A sees exactly one certificate for the course.
    const listA = await request("/api/v1/certificates", learnerA.cookie)
    assert.equal(listA.status, 200, await listA.clone().text())
    const pageA = (await listA.json()) as {
      items: CertificateRow[]
      total: number
    }
    assert.equal(pageA.total, 1, "one certificate auto-issued on completion")
    const cert = pageA.items[0]!
    assert.ok(cert.certificateNumber)
    assert.ok(cert.verificationCode)
    assert.equal(cert.status, "issued")
    assert.equal(cert.courseTitle, "Course CRT-101")
    assert.equal(cert.employeeName, "learner-cert-a@example.invalid")
    assert.equal(
      "pdfObjectKey" in cert,
      false,
      "storage keys must not appear in certificate list responses"
    )

    // Learner course player now exposes the certificate.
    const afterCourse = await request(
      `/api/v1/learning/courses/${courseId}`,
      learnerA.cookie
    )
    const afterBody = (await afterCourse.json()) as {
      certificate: {
        certificateNumber: string
        verificationCode: string
      } | null
    }
    assert.ok(afterBody.certificate)
    assert.equal(
      afterBody.certificate!.certificateNumber,
      cert.certificateNumber
    )

    // Idempotent: a repeat completion is rejected and does NOT issue a second cert.
    const repeat = await request(
      `/api/v1/learning/lessons/${lesson2!.id}/complete`,
      learnerA.cookie,
      { method: "POST" }
    )
    assert.equal(repeat.status, 400, await repeat.clone().text())
    const listAgain = await request("/api/v1/certificates", learnerA.cookie)
    assert.equal(((await listAgain.json()) as { total: number }).total, 1)

    // Public verification (anonymous): valid details for a known code.
    const verify = await fetch(
      `${base}/api/v1/certificates/verify/${encodeURIComponent(cert.verificationCode)}`
    )
    assert.equal(verify.status, 200, await verify.clone().text())
    const verified = (await verify.json()) as {
      valid: boolean
      certificateNumber: string
      learnerName: string
      courseTitle: string
      status: string
      issuedAt: string
    }
    assert.equal(verified.valid, true)
    assert.equal(verified.certificateNumber, cert.certificateNumber)
    assert.equal(verified.learnerName, "learner-cert-a@example.invalid")
    assert.equal(verified.courseTitle, "Course CRT-101")
    assert.equal(verified.status, "issued")
    assert.ok(verified.issuedAt)

    // Unknown code → deliberate 404.
    const unknown = await fetch(
      `${base}/api/v1/certificates/verify/not-a-real-code`
    )
    assert.equal(unknown.status, 404, await unknown.clone().text())

    // Scoping: learner B sees none of A's certificates.
    const listB = await request("/api/v1/certificates", learnerB.cookie)
    assert.equal(listB.status, 200, await listB.clone().text())
    assert.equal(((await listB.json()) as { total: number }).total, 0)

    // Admin sees all certificates.
    const listAdmin = await request("/api/v1/certificates", admin.cookie)
    assert.equal(listAdmin.status, 200, await listAdmin.clone().text())
    assert.equal(((await listAdmin.json()) as { total: number }).total, 1)

    // Ineligible learner B: enrolled in a fresh course, no lessons complete → no cert.
    const courseB = await makePublishedCourse(admin.cookie, "CRT-102", [
      {
        title: "Module B",
        lessons: [
          { title: "Required", isMandatory: true, requireSequential: true },
        ],
      },
    ])
    await request(
      "/api/v1/enrollments",
      admin.cookie,
      json("POST", { courseId: courseB.courseId, employeeId: learnerB.userId })
    )
    const listBAfter = await request("/api/v1/certificates", learnerB.cookie)
    assert.equal(((await listBAfter.json()) as { total: number }).total, 0)

    // Certificates are immutable history: no update/delete route exists for anyone.
    const patch = await request(
      `/api/v1/certificates/${cert.id}`,
      admin.cookie,
      json("PATCH", { certificateNumber: "HACKED" })
    )
    assert.ok(
      patch.status === 404 || patch.status === 405,
      `certificate mutation must not be routable (got ${patch.status})`
    )
    const del = await request(`/api/v1/certificates/${cert.id}`, admin.cookie, {
      method: "DELETE",
    })
    assert.ok(
      del.status === 404 || del.status === 405,
      `certificate delete must not be routable (got ${del.status})`
    )

    const templateGetAdmin = await request(
      "/api/v1/certificate-template",
      admin.cookie
    )
    assert.equal(
      templateGetAdmin.status,
      200,
      await templateGetAdmin.clone().text()
    )
    const templatePutAdmin = await request(
      "/api/v1/certificate-template",
      admin.cookie,
      json("PUT", {
        title: "Certificate of Completion",
        issuerName: "Integration Test Issuer",
      })
    )
    assert.equal(
      templatePutAdmin.status,
      200,
      await templatePutAdmin.clone().text()
    )

    const templateGetLearner = await request(
      "/api/v1/certificate-template",
      learnerA.cookie
    )
    assert.equal(
      templateGetLearner.status,
      403,
      await templateGetLearner.text()
    )
    const templatePutLearner = await request(
      "/api/v1/certificate-template",
      learnerA.cookie,
      json("PUT", {
        title: "Hijacked",
        issuerName: "Hijacked",
      })
    )
    assert.equal(
      templatePutLearner.status,
      403,
      await templatePutLearner.text()
    )

    const pdfMeta = await request(
      `/api/v1/certificates/${cert.id}/pdf`,
      learnerA.cookie
    )
    assert.equal(pdfMeta.status, 200, await pdfMeta.clone().text())
    const pdfUrl = ((await pdfMeta.json()) as { url: string }).url
    assert.ok(pdfUrl)
    // Memory storage signs against WEB_ORIGIN; rewrite to this test server.
    const signed = new URL(pdfUrl)
    const apiOrigin = new URL(base)
    signed.protocol = apiOrigin.protocol
    signed.host = apiOrigin.host
    const pdfBytes = await fetch(signed)
    assert.equal(pdfBytes.status, 200, await pdfBytes.clone().text())
    const header = new Uint8Array(await pdfBytes.arrayBuffer()).slice(0, 4)
    assert.equal(
      String.fromCharCode(...header),
      "%PDF",
      "certificate download body must be a PDF"
    )

    const pdfDenied = await request(
      `/api/v1/certificates/${cert.id}/pdf`,
      learnerB.cookie
    )
    assert.ok(
      pdfDenied.status === 403 || pdfDenied.status === 404,
      `cross-learner certificate PDF must be denied (got ${pdfDenied.status})`
    )

    // Test hygiene: this suite shares one database with the other integration
    // suites, and learners see every *published* course globally. Archive the
    // courses we published so later suites (e.g. the course-authoring suite)
    // observe only the courses they create themselves.
    for (const id of [courseId, courseB.courseId]) {
      const archived = await request(
        `/api/v1/courses/${id}/archive`,
        admin.cookie,
        { method: "POST" }
      )
      assert.equal(archived.status, 201, await archived.clone().text())
    }
  } finally {
    await app.close()
  }
})
