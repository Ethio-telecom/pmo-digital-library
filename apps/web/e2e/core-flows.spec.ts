import { randomUUID } from "node:crypto"
import { expect, type Page, test } from "playwright/test"

/**
 * End-to-end proof of the LMS "online learning loop": an administrator authors
 * and publishes an online course, enrolls an employee, the employee completes
 * the mandatory lessons in order, a certificate is auto-issued, and anyone can
 * verify it by its code (S6 acceptance). A second scenario proves the access
 * boundary: an account with no role is denied workspace access.
 *
 * Tests run in order against one seeded database (workers: 1), so the course
 * authored in the first test is identified in the second via module scope.
 */

const courseTitle = `Site Safety ${randomUUID().slice(0, 8)}`
const courseCode = `SAFE-${randomUUID().slice(0, 6).toUpperCase()}`
let courseId = ""

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login")
  await page.getByRole("textbox", { name: "Email" }).fill(email)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Login" }).click()
  await expect(page).toHaveURL(/\/dashboard$/)
}

test("admin authors, publishes, and enrolls a learner into a new course", async ({
  page,
}) => {
  await signIn(page, "demo@example.com", "demo-password")

  // Author a fresh draft course from the Courses list.
  await page.goto("/courses")
  await expect(page.getByRole("heading", { name: "Courses" })).toBeVisible()
  await page.getByRole("button", { name: "Add Course" }).click()
  const courseDialog = page.getByRole("dialog", { name: "Add Course" })
  await courseDialog
    .getByRole("textbox", { name: "Course code" })
    .fill(courseCode)
  await courseDialog.getByRole("textbox", { name: "Title" }).fill(courseTitle)
  await courseDialog
    .getByRole("textbox", { name: "Description" })
    .fill("Authored by the browser end-to-end journey.")
  await courseDialog.getByRole("button", { name: "Add Course" }).click()

  // Open the new course's detail page and remember its id for the learner test.
  await page.getByRole("link", { name: courseCode }).click()
  await expect(page).toHaveURL(/\/courses\/[^/]+$/)
  courseId = new URL(page.url()).pathname.split("/").pop() ?? ""
  await expect(page.getByRole("heading", { name: courseTitle })).toBeVisible()

  // Build the ordered curriculum: one module with two mandatory lessons.
  await page.getByRole("tab", { name: "Curriculum" }).click()
  await page.getByRole("button", { name: "Add Module" }).click()
  const moduleDialog = page.getByRole("dialog", { name: "Add Module" })
  await moduleDialog
    .getByRole("textbox", { name: "Module title" })
    .fill("Foundations")
  await moduleDialog.getByRole("button", { name: "Add Module" }).click()
  await expect(page.getByText("Foundations")).toBeVisible()

  async function addLesson(title: string, content: string) {
    await page.getByRole("button", { name: "Add Lesson" }).click()
    const lessonDialog = page.getByRole("dialog", { name: "Add Lesson" })
    await lessonDialog
      .getByRole("textbox", { name: "Lesson title" })
      .fill(title)
    await lessonDialog.getByRole("textbox", { name: "Content" }).fill(content)
    await lessonDialog.getByRole("button", { name: "Add Lesson" }).click()
    await expect(page.getByText(title).first()).toBeVisible()
  }
  await addLesson("Wear your gear", "Helmet, gloves, and boots on every site.")
  await addLesson("Report hazards", "Log every hazard before starting work.")

  // Publish so the course becomes eligible for enrollment.
  await page.getByRole("button", { name: "Publish" }).click()
  await expect(
    page.getByText("Published", { exact: true }).first()
  ).toBeVisible()

  // Enroll the seeded learner (employee EMP-0001) into the published course.
  await page.goto("/enrollments")
  await expect(page.getByRole("heading", { name: "Enrollments" })).toBeVisible()
  await page.getByRole("button", { name: "Enroll Employee" }).click()
  const enrollDialog = page.getByRole("dialog", { name: "Enroll Employee" })
  await enrollDialog.getByRole("combobox", { name: "Course" }).click()
  await page
    .getByRole("option", { name: `${courseTitle} (${courseCode})` })
    .click()
  await enrollDialog.getByRole("combobox", { name: "Employee" }).click()
  await page.getByRole("option", { name: /EMP-0001/ }).click()
  await enrollDialog.getByRole("button", { name: "Enroll Employee" }).click()
  await expect(page.getByText(courseTitle).first()).toBeVisible()
})

test("learner completes the course, is issued a certificate, and it verifies", async ({
  page,
}) => {
  await signIn(page, "user@example.com", "user-password")

  // The enrolled course appears on the learner home.
  await page.goto("/learning")
  await expect(page.getByRole("heading", { name: "My Learning" })).toBeVisible()
  await expect(page.getByText(courseTitle).first()).toBeVisible()

  // Open the course player and complete the first mandatory lesson.
  await page.goto(`/learning/${courseId}`)
  await expect(
    page.getByRole("heading", { name: "Wear your gear" })
  ).toBeVisible()
  await page.getByRole("button", { name: "Mark complete" }).click()

  // Sequential rule: the second lesson unlocks only after the first is done.
  await page.getByRole("button", { name: "Report hazards" }).click()
  await expect(page.getByRole("button", { name: "Mark complete" })).toBeVisible(
    {
      timeout: 15_000,
    }
  )
  await page.getByRole("button", { name: "Mark complete" }).click()

  // Completing every mandatory lesson completes the enrollment and issues a
  // certificate with a verification code.
  await expect(
    page.getByText("You have completed this course", { exact: false })
  ).toBeVisible()
  await expect(
    page.getByText("Verification code", { exact: false })
  ).toBeVisible()

  // Anyone can verify the certificate by its code via the public page.
  await page.getByRole("link", { name: "Verify" }).click()
  await expect(page).toHaveURL(/\/certificates\/verify/)
  await expect(page.getByText("This certificate is valid.")).toBeVisible()
  await expect(page.getByText("Regular User").first()).toBeVisible()
  await expect(page.getByText(courseTitle).first()).toBeVisible()
})

test("an account with no role is denied workspace access", async ({ page }) => {
  await page.goto("/signup")
  await page.getByRole("textbox", { name: "Name" }).fill("New Account")
  await page
    .getByRole("textbox", { name: "Email" })
    .fill(`new-${randomUUID()}@example.com`)
  await page.getByLabel("Password").fill("signup-password")
  await page.getByRole("button", { name: "Sign Up" }).click()

  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(
    page.getByRole("heading", { name: "Access pending" })
  ).toBeVisible()
})
