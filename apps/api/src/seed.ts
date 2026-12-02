import {
  certificateTemplate,
  closeDb,
  course,
  courseModule,
  db,
  employee,
  enrollment,
  lesson,
  organizationSettings,
  organizationStorage,
} from "@et/db"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { auth } from "./auth.js"

import {
  assignRoleByKey,
  ROLE_ADMIN,
  ROLE_LEARNER,
  seedRolesAndPermissions,
} from "./authz/permissions.js"

const SEED_COURSE = {
  id: "seed-course-onboarding",
  code: "ONB-101",
  title: "Welcome to the Team",
  description:
    "A short onboarding course covering our mission, values, and first-week expectations.",
  modules: [
    {
      id: "seed-module-welcome",
      title: "Getting Started",
      lessons: [
        {
          id: "seed-lesson-mission",
          title: "Our Mission and Values",
          content:
            "Learn what we stand for and how our values shape everyday decisions.",
          isMandatory: true,
          requireSequential: true,
        },
        {
          id: "seed-lesson-tools",
          title: "Your First-Week Checklist",
          content:
            "Set up your accounts, meet your team, and finish your first-week checklist.",
          isMandatory: true,
          requireSequential: true,
        },
      ],
    },
  ],
} as const

/**
 * Demo seed for the LMS: one admin author and one learner employee, plus a
 * published sample course the learner is enrolled in, so the learner home,
 * dashboard counts, and navigation show real product data on first sign-in.
 * Account, session, role, and permission infrastructure is reused as-is.
 */
async function seedSampleCourse() {
  const now = new Date()

  await db
    .insert(course)
    .values({
      id: SEED_COURSE.id,
      code: SEED_COURSE.code,
      title: SEED_COURSE.title,
      description: SEED_COURSE.description,
      deliveryType: "online",
      status: "published",
      capacity: null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: course.id,
      set: {
        code: sql`excluded.code`,
        title: sql`excluded.title`,
        description: sql`excluded.description`,
        status: sql`excluded.status`,
        updatedAt: now,
      },
    })

  for (const [moduleIndex, courseModuleSeed] of SEED_COURSE.modules.entries()) {
    await db
      .insert(courseModule)
      .values({
        id: courseModuleSeed.id,
        courseId: SEED_COURSE.id,
        title: courseModuleSeed.title,
        position: moduleIndex + 1,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: courseModule.id,
        set: { title: sql`excluded.title`, updatedAt: now },
      })

    for (const [
      lessonIndex,
      lessonSeed,
    ] of courseModuleSeed.lessons.entries()) {
      await db
        .insert(lesson)
        .values({
          id: lessonSeed.id,
          moduleId: courseModuleSeed.id,
          title: lessonSeed.title,
          content: lessonSeed.content,
          isMandatory: lessonSeed.isMandatory,
          requireSequential: lessonSeed.requireSequential,
          position: lessonIndex + 1,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: lesson.id,
          set: {
            title: sql`excluded.title`,
            content: sql`excluded.content`,
            isMandatory: sql`excluded.is_mandatory`,
            requireSequential: sql`excluded.require_sequential`,
            updatedAt: now,
          },
        })
    }
  }

  console.log(
    `Seeded ${SEED_COURSE.code} with ${SEED_COURSE.modules.length} module and ${SEED_COURSE.modules[0].lessons.length} lessons`
  )
}

const seedAdmin = z
  .object({
    name: z.string().trim().min(1).default("Demo Admin"),
    email: z.string().trim().email().default("demo@example.com"),
    password: z.string().min(8).default("demo-password"),
  })
  .parse({
    name: process.env.SEED_USER_NAME,
    email: process.env.SEED_USER_EMAIL,
    password: process.env.SEED_USER_PASSWORD,
  })

const seedLearner = z
  .object({
    name: z.string().trim().min(1).default("Demo Learner"),
    email: z.string().trim().email().default("user@example.com"),
    password: z.string().min(8).default("user-password"),
  })
  .parse({
    name: process.env.SEED_MEMBER_NAME,
    email: process.env.SEED_MEMBER_EMAIL,
    password: process.env.SEED_MEMBER_PASSWORD,
  })

async function ensureUser(input: {
  name: string
  email: string
  password: string
}) {
  const email = input.email.toLowerCase()
  const existingUser = await db.query.user.findFirst({
    columns: { id: true },
    where: (user, { eq }) => eq(user.email, email),
  })

  if (existingUser) {
    console.log(`Seed user already exists: ${email}`)
    return existingUser.id
  }

  const created = await auth.api.signUpEmail({
    body: {
      name: input.name,
      email,
      password: input.password,
    },
  })

  console.log(`Created seed user: ${email}`)
  return created.user.id
}

/** Links a learner identity to an employee profile and enrolls them once. */
async function seedLearnerEnrollment(learnerId: string) {
  await db
    .insert(employee)
    .values({ id: learnerId, employeeNumber: "EMP-0001" })
    .onConflictDoUpdate({
      target: employee.id,
      set: { employeeNumber: "EMP-0001" },
    })

  await db
    .insert(enrollment)
    .values({
      id: "seed-enrollment-onboarding",
      employeeId: learnerId,
      courseId: SEED_COURSE.id,
      status: "active",
      enrolledAt: new Date(),
    })
    .onConflictDoNothing({ target: enrollment.id })

  console.log(
    `Enrolled ${seedLearner.email.toLowerCase()} in ${SEED_COURSE.code}`
  )
}

async function seed() {
  await seedRolesAndPermissions()
  console.log("Seeded admin and learner role definitions")

  await db
    .insert(organizationStorage)
    .values({
      id: "default",
      quotaBytes: Number(
        process.env.STORAGE_QUOTA_BYTES ?? 50 * 1024 * 1024 * 1024
      ),
    })
    .onConflictDoNothing({ target: organizationStorage.id })
  console.log("Seeded default organization storage quota")

  await db
    .insert(certificateTemplate)
    .values({
      id: "default",
      title: "Certificate of Completion",
      issuerName: "Learning Management System",
    })
    .onConflictDoNothing({ target: certificateTemplate.id })
  console.log("Seeded default certificate template")

  await db
    .insert(organizationSettings)
    .values({
      id: "default",
      assignmentReminderHoursBefore: 24,
    })
    .onConflictDoNothing({ target: organizationSettings.id })
  console.log("Seeded default organization settings")

  const adminId = await ensureUser(seedAdmin)
  const learnerId = await ensureUser(seedLearner)
  await assignRoleByKey(adminId, ROLE_ADMIN)
  console.log(`Assigned admin role to ${seedAdmin.email.toLowerCase()}`)
  await assignRoleByKey(learnerId, ROLE_LEARNER)
  console.log(`Assigned learner role to ${seedLearner.email.toLowerCase()}`)

  await seedSampleCourse()
  await seedLearnerEnrollment(learnerId)
}

try {
  if (
    process.env.ALLOW_DEMO_SEED !== "true" ||
    process.env.NODE_ENV === "production"
  ) {
    throw new Error(
      "Demo seeding requires ALLOW_DEMO_SEED=true and a non-production environment"
    )
  }
  await seed()
} finally {
  await closeDb()
}
