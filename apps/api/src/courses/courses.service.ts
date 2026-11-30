import { AuthzService, an } from "@et/authz"
import {
  COURSE_STATUS_LABELS,
  type CourseInput,
  type CourseListQuery,
  type CourseModuleInput,
  type CourseModuleUpdateInput,
  type CoursePrerequisitesInput,
  type CourseUpdateInput,
  DELIVERY_TYPE_LABELS,
  type LessonInput,
  type LessonUpdateInput,
} from "@et/contracts"
import {
  course,
  courseModule,
  coursePrerequisite,
  courseResource,
  type DatabaseTransaction,
  db,
  enrollment,
  lesson,
  lessonVideo,
  lessonVideoCaption,
  lessonVideoRendition,
} from "@et/db"
import { HttpStatus, Inject, Injectable } from "@nestjs/common"
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm"
import {
  type AuditRecorder,
  auditChanges,
  InjectAudit,
} from "../common/audit.port.js"
import {
  dateFilter,
  escapeLike,
  type ListFilterRule,
  matchingEnumValues,
  paginate,
  textFilter,
} from "../common/list-query.js"
import { apiError } from "../http/api-error.js"

const courseSortColumns = {
  code: course.code,
  title: course.title,
  status: course.status,
  createdAt: course.createdAt,
  updatedAt: course.updatedAt,
} as const

function enumFilter(
  column: typeof course.status | typeof course.deliveryType,
  values: string[]
): SQL {
  return values.length > 0 ? inArray(column, values as never[]) : sql`false`
}

function courseFilter(rule: ListFilterRule): SQL {
  switch (rule.field) {
    case "title":
      return textFilter(course.title, rule)
    case "status":
      return enumFilter(
        course.status,
        matchingEnumValues(COURSE_STATUS_LABELS, rule)
      )
    case "delivery":
      return enumFilter(
        course.deliveryType,
        matchingEnumValues(DELIVERY_TYPE_LABELS, rule)
      )
    case "createdAt":
      return dateFilter(course.createdAt, rule)
    default:
      return textFilter(course.code, rule)
  }
}

/** Lesson columns the authoring detail needs; content is included deliberately. */
const lessonColumns = {
  id: true,
  moduleId: true,
  title: true,
  content: true,
  isMandatory: true,
  requireSequential: true,
  position: true,
  createdAt: true,
  updatedAt: true,
} as const

const moduleColumns = {
  id: true,
  courseId: true,
  title: true,
  position: true,
  createdAt: true,
  updatedAt: true,
} as const

@Injectable()
export class CoursesService {
  constructor(
    @Inject(AuthzService) private readonly authz: AuthzService,
    @InjectAudit() private readonly audit?: AuditRecorder
  ) {}

  /**
   * Courses visible to the actor. Anyone who can read every `Course` (admins,
   * authors) sees all statuses; actors without that grant (learners) only ever
   * see published courses — a draft is never learner-visible.
   */
  async list(query: CourseListQuery, conditions: SQL) {
    const filters: SQL[] = [conditions]

    if (query.search) {
      const like = `%${escapeLike(query.search)}%`
      filters.push(or(ilike(course.code, like), ilike(course.title, like))!)
    }

    filters.push(...query.filter.map(courseFilter))

    const where = and(...filters)
    const order = query.sort.direction === "asc" ? asc : desc

    return await paginate(
      query,
      async (window) =>
        await db.query.course.findMany({
          where,
          orderBy: [
            order(courseSortColumns[query.sort.field]),
            order(course.id),
          ],
          ...window,
        }),
      () => db.select({ value: count() }).from(course).where(where)
    )
  }

  async findOne(id: string, conditions: SQL) {
    const row = await db.query.course.findFirst({
      where: and(conditions, eq(course.id, id)),
      with: {
        modules: {
          columns: moduleColumns,
          orderBy: (module, { asc: ascOp }) => [ascOp(module.position)],
          with: {
            lessons: {
              columns: lessonColumns,
              orderBy: (lessonTable, { asc: ascOp }) => [
                ascOp(lessonTable.position),
              ],
            },
          },
        },
      },
    })

    if (!row) {
      apiError(HttpStatus.NOT_FOUND, "Course not found")
    }

    const [enrolled] = await db
      .select({ value: count() })
      .from(enrollment)
      .where(eq(enrollment.courseId, id))

    // Attach resources per lesson (separate query avoids a circular schema join).
    const lessonIds = row.modules.flatMap((module) =>
      module.lessons.map((lessonRow) => lessonRow.id)
    )
    const resourceRows = await db
      .select()
      .from(courseResource)
      .where(
        lessonIds.length > 0
          ? inArray(courseResource.lessonId, lessonIds)
          : sql`false`
      )
      .orderBy(asc(courseResource.createdAt))
    const resources = resourceRows.map((resource) => ({
      id: resource.id,
      lessonId: resource.lessonId,
      kind: resource.kind,
      title: resource.title,
      mimeType: resource.mimeType,
      sizeBytes: resource.sizeBytes,
      downloadAllowed: resource.downloadAllowed,
      createdAt: resource.createdAt,
    }))
    const resourcesByLesson = new Map<string, typeof resources>()
    for (const resource of resources) {
      const list = resourcesByLesson.get(resource.lessonId) ?? []
      list.push(resource)
      resourcesByLesson.set(resource.lessonId, list)
    }

    // Attach the single lesson video (with caption/rendition summary) per lesson.
    const videoRows =
      lessonIds.length > 0
        ? await db
            .select()
            .from(lessonVideo)
            .where(inArray(lessonVideo.lessonId, lessonIds))
        : []
    const captionsByVideo = new Map<string, number>()
    const renditionsByVideo = new Map<
      string,
      Array<{ id: string; label: string; heightPx: number }>
    >()
    const videoIds = videoRows.map((row) => row.id)
    if (videoIds.length > 0) {
      const captionRows = await db
        .select({ videoId: lessonVideoCaption.videoId })
        .from(lessonVideoCaption)
        .where(inArray(lessonVideoCaption.videoId, videoIds))
      for (const caption of captionRows) {
        captionsByVideo.set(
          caption.videoId,
          (captionsByVideo.get(caption.videoId) ?? 0) + 1
        )
      }
      const renditionRows = await db
        .select({
          id: lessonVideoRendition.id,
          videoId: lessonVideoRendition.videoId,
          label: lessonVideoRendition.label,
          heightPx: lessonVideoRendition.heightPx,
        })
        .from(lessonVideoRendition)
        .where(inArray(lessonVideoRendition.videoId, videoIds))
        .orderBy(asc(lessonVideoRendition.heightPx))
      for (const rendition of renditionRows) {
        const list = renditionsByVideo.get(rendition.videoId) ?? []
        list.push({
          id: rendition.id,
          label: rendition.label,
          heightPx: rendition.heightPx,
        })
        renditionsByVideo.set(rendition.videoId, list)
      }
    }
    const videoByLesson = new Map<
      string,
      {
        id: string
        mimeType: string
        sizeBytes: number
        durationSeconds: number | null
        completionThresholdPercent: number
        captionCount: number
        renditions: Array<{ id: string; label: string; heightPx: number }>
      }
    >()
    for (const row of videoRows) {
      videoByLesson.set(row.lessonId, {
        id: row.id,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
        durationSeconds: row.durationSeconds,
        completionThresholdPercent: row.completionThresholdPercent,
        captionCount: captionsByVideo.get(row.id) ?? 0,
        renditions: renditionsByVideo.get(row.id) ?? [],
      })
    }

    const prereqRows = await db.query.coursePrerequisite.findMany({
      where: eq(coursePrerequisite.courseId, id),
      with: {
        prerequisiteCourse: {
          columns: { id: true, code: true, title: true, status: true },
        },
      },
    })

    return {
      ...row,
      modules: row.modules.map((module) => ({
        ...module,
        lessons: module.lessons.map((lessonRow) => ({
          ...lessonRow,
          resources: resourcesByLesson.get(lessonRow.id) ?? [],
          video: videoByLesson.get(lessonRow.id) ?? null,
        })),
      })),
      enrollmentCount: enrolled?.value ?? 0,
      prerequisites: prereqRows.map((item) => ({
        id: item.prerequisiteCourse.id,
        code: item.prerequisiteCourse.code,
        title: item.prerequisiteCourse.title,
        status: item.prerequisiteCourse.status,
      })),
    }
  }

  async create(userId: string, input: CourseInput) {
    const candidate = {
      id: crypto.randomUUID(),
      code: input.code,
      title: input.title,
      description: input.description,
      deliveryType: "online" as const,
      status: "draft" as const,
      enrollmentMode: input.enrollmentMode,
      capacity: input.capacity,
      createdBy: userId,
      archivedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    await this.authz.assert(userId, "create", an("Course", candidate), [
      ...Object.keys(input),
    ])

    return await db.transaction(async (tx) => {
      const existing = await tx.query.course.findFirst({
        columns: { id: true },
        where: (table, { eq: eqOp }) => eqOp(table.code, input.code),
      })

      if (existing) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "A course with this code already exists."
        )
      }

      const [row] = await tx
        .insert(course)
        .values({
          id: candidate.id,
          code: candidate.code,
          title: candidate.title,
          description: candidate.description,
          deliveryType: candidate.deliveryType,
          status: candidate.status,
          enrollmentMode: candidate.enrollmentMode,
          capacity: candidate.capacity,
          createdBy: candidate.createdBy,
          createdAt: candidate.createdAt,
          updatedAt: candidate.updatedAt,
        })
        .returning()

      if (!row) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to create course")
      }

      await this.audit?.record(
        {
          actorId: userId,
          actorType: "USER",
          action: "COURSE_CREATED",
          resourceType: "course",
          resourceId: row.id,
          newValues: {
            code: row.code,
            title: row.title,
            status: row.status,
            enrollmentMode: row.enrollmentMode,
          },
        },
        tx
      )

      return row
    })
  }

  async update(
    userId: string,
    id: string,
    input: CourseUpdateInput,
    conditions: SQL
  ) {
    const updated = await db.transaction(async (tx) => {
      const existing = await this.lockCourse(tx, id, conditions)

      await this.authz.assert(
        userId,
        "update",
        an("Course", { ...existing, ...input }),
        Object.keys(input)
      )

      if (input.capacity != null) {
        const [open] = await tx
          .select({ value: count() })
          .from(enrollment)
          .where(
            and(
              eq(enrollment.courseId, id),
              inArray(enrollment.status, ["active", "pending_approval"])
            )
          )
        if ((open?.value ?? 0) > input.capacity) {
          apiError(
            HttpStatus.BAD_REQUEST,
            `Capacity cannot be below the ${open?.value ?? 0} open enrollment(s).`
          )
        }
      }

      const [row] = await tx
        .update(course)
        .set({
          title: input.title,
          description: input.description,
          capacity: input.capacity,
          enrollmentMode: input.enrollmentMode,
        })
        .where(and(conditions, eq(course.id, id)))
        .returning()

      if (!row) return null

      const changes = auditChanges(
        {
          title: existing.title,
          description: existing.description,
          capacity: existing.capacity,
          enrollmentMode: existing.enrollmentMode,
        },
        {
          title: row.title,
          description: row.description,
          capacity: row.capacity,
          enrollmentMode: row.enrollmentMode,
        }
      )
      if (changes)
        await this.audit?.record(
          {
            actorId: userId,
            actorType: "USER",
            action: "COURSE_UPDATED",
            resourceType: "course",
            resourceId: row.id,
            ...changes,
          },
          tx
        )

      return row
    })

    if (!updated) apiError(HttpStatus.NOT_FOUND, "Course not found")
    return updated
  }

  /**
   * Replaces the prerequisite course set for a course. Rejects self-reference
   * and simple cycles (A requires B requires A).
   */
  async setPrerequisites(
    userId: string,
    id: string,
    input: CoursePrerequisitesInput,
    conditions: SQL
  ) {
    return await db.transaction(async (tx) => {
      const existing = await this.lockCourse(tx, id, conditions)
      await this.authz.assert(userId, "update", an("Course", existing), [
        "prerequisites",
      ])

      if (input.prerequisiteCourseIds.includes(id)) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "A course cannot require itself as a prerequisite."
        )
      }

      if (input.prerequisiteCourseIds.length > 0) {
        const found = await tx
          .select({ id: course.id })
          .from(course)
          .where(inArray(course.id, input.prerequisiteCourseIds))
        if (found.length !== input.prerequisiteCourseIds.length) {
          apiError(HttpStatus.BAD_REQUEST, "Prerequisite course not found.")
        }

        await this.assertNoPrerequisiteCycle(
          tx,
          id,
          input.prerequisiteCourseIds
        )
      }

      await tx
        .delete(coursePrerequisite)
        .where(eq(coursePrerequisite.courseId, id))

      if (input.prerequisiteCourseIds.length > 0) {
        await tx.insert(coursePrerequisite).values(
          input.prerequisiteCourseIds.map((prerequisiteCourseId) => ({
            id: crypto.randomUUID(),
            courseId: id,
            prerequisiteCourseId,
          }))
        )
      }

      await this.audit?.record(
        {
          actorId: userId,
          actorType: "USER",
          action: "COURSE_PREREQUISITES_SET",
          resourceType: "course",
          resourceId: id,
          newValues: { prerequisiteCourseIds: input.prerequisiteCourseIds },
        },
        tx
      )

      const prereqRows = await tx.query.coursePrerequisite.findMany({
        where: eq(coursePrerequisite.courseId, id),
        with: {
          prerequisiteCourse: {
            columns: { id: true, code: true, title: true, status: true },
          },
        },
      })

      return prereqRows.map((item) => ({
        id: item.prerequisiteCourse.id,
        code: item.prerequisiteCourse.code,
        title: item.prerequisiteCourse.title,
        status: item.prerequisiteCourse.status,
      }))
    })
  }

  /**
   * Rejects when any proposed prerequisite already requires `courseId`
   * (directly or transitively), which would form a cycle.
   */
  private async assertNoPrerequisiteCycle(
    tx: DatabaseTransaction,
    courseId: string,
    prerequisiteCourseIds: string[]
  ) {
    const all = await tx
      .select({
        courseId: coursePrerequisite.courseId,
        prerequisiteCourseId: coursePrerequisite.prerequisiteCourseId,
      })
      .from(coursePrerequisite)

    const edges = new Map<string, string[]>()
    for (const row of all) {
      if (row.courseId === courseId) continue
      const list = edges.get(row.courseId) ?? []
      list.push(row.prerequisiteCourseId)
      edges.set(row.courseId, list)
    }
    for (const prereqId of prerequisiteCourseIds) {
      const list = edges.get(courseId) ?? []
      list.push(prereqId)
      edges.set(courseId, list)
    }

    const visiting = new Set<string>()
    const visited = new Set<string>()
    const walk = (node: string): boolean => {
      if (visiting.has(node)) return true
      if (visited.has(node)) return false
      visiting.add(node)
      for (const next of edges.get(node) ?? []) {
        if (walk(next)) return true
      }
      visiting.delete(node)
      visited.add(node)
      return false
    }

    if (walk(courseId)) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "Prerequisite courses cannot form a cycle."
      )
    }
  }

  async publish(userId: string, id: string, conditions: SQL) {
    return await db.transaction(async (tx) => {
      const existing = await this.lockCourse(tx, id, conditions)

      await this.authz.assert(
        userId,
        "update",
        an("Course", { ...existing, status: "published" }),
        ["status"]
      )

      if (existing.status === "archived") {
        apiError(
          HttpStatus.BAD_REQUEST,
          "An archived course cannot be published."
        )
      }
      if (existing.status === "published") {
        return existing
      }

      const [mandatory] = await tx
        .select({ value: count() })
        .from(lesson)
        .innerJoin(courseModule, eq(lesson.moduleId, courseModule.id))
        .where(and(eq(courseModule.courseId, id), eq(lesson.isMandatory, true)))

      if ((mandatory?.value ?? 0) === 0) {
        apiError(
          HttpStatus.BAD_REQUEST,
          "Add at least one mandatory lesson before publishing."
        )
      }

      const [row] = await tx
        .update(course)
        .set({ status: "published" })
        .where(and(conditions, eq(course.id, id)))
        .returning()

      if (!row) return existing

      await this.audit?.record(
        {
          actorId: userId,
          actorType: "USER",
          action: "COURSE_PUBLISHED",
          resourceType: "course",
          resourceId: row.id,
          oldValues: { status: existing.status },
          newValues: { status: row.status },
        },
        tx
      )

      return row
    })
  }

  async archive(userId: string, id: string, conditions: SQL) {
    return await db.transaction(async (tx) => {
      const existing = await this.lockCourse(tx, id, conditions)

      await this.authz.assert(
        userId,
        "update",
        an("Course", { ...existing, status: "archived" }),
        ["status"]
      )

      if (existing.status === "archived") {
        return existing
      }

      const [row] = await tx
        .update(course)
        .set({ status: "archived", archivedAt: new Date() })
        .where(and(conditions, eq(course.id, id)))
        .returning()

      if (!row) return existing

      await this.audit?.record(
        {
          actorId: userId,
          actorType: "USER",
          action: "COURSE_ARCHIVED",
          resourceType: "course",
          resourceId: row.id,
          oldValues: { status: existing.status },
          newValues: { status: row.status },
        },
        tx
      )

      return row
    })
  }

  async addModule(
    userId: string,
    courseId: string,
    input: CourseModuleInput,
    conditions: SQL
  ) {
    return await db.transaction(async (tx) => {
      const courseRow = await this.lockCourse(tx, courseId, conditions)
      await this.authz.assert(
        userId,
        "update",
        an("Course", courseRow),
        Object.keys(input)
      )

      await this.assertStructureEditable(tx, courseId)

      const [last] = await tx
        .select({ position: courseModule.position })
        .from(courseModule)
        .where(eq(courseModule.courseId, courseId))
        .orderBy(desc(courseModule.position))
        .limit(1)

      const [row] = await tx
        .insert(courseModule)
        .values({
          id: crypto.randomUUID(),
          courseId,
          title: input.title,
          position: (last?.position ?? 0) + 1,
        })
        .returning()

      if (!row) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to add module")
      }

      await this.audit?.record(
        {
          actorId: userId,
          actorType: "USER",
          action: "COURSE_MODULE_CREATED",
          resourceType: "course",
          resourceId: courseId,
          newValues: { moduleId: row.id, title: row.title },
        },
        tx
      )

      return row
    })
  }

  async updateModule(
    userId: string,
    moduleId: string,
    input: CourseModuleUpdateInput,
    conditions: SQL
  ) {
    return await db.transaction(async (tx) => {
      const current = await tx.query.courseModule.findFirst({
        where: (table, { eq: eqOp }) => eqOp(table.id, moduleId),
      })
      if (!current) apiError(HttpStatus.NOT_FOUND, "Module not found")

      const courseRow = await this.lockCourse(tx, current.courseId, conditions)
      await this.authz.assert(
        userId,
        "update",
        an("Course", courseRow),
        Object.keys(input)
      )

      if (input.position !== current.position) {
        await this.assertStructureEditable(tx, current.courseId)
      }

      const [row] = await tx
        .update(courseModule)
        .set({ title: input.title })
        .where(eq(courseModule.id, moduleId))
        .returning()

      if (!row) apiError(HttpStatus.NOT_FOUND, "Module not found")

      if (input.position !== current.position) {
        const ordered = await tx
          .select({ id: courseModule.id })
          .from(courseModule)
          .where(eq(courseModule.courseId, current.courseId))
          .orderBy(asc(courseModule.position))
        const ids = ordered
          .map((item) => item.id)
          .filter((id) => id !== moduleId)
        const target = Math.min(Math.max(input.position - 1, 0), ids.length)
        ids.splice(target, 0, moduleId)
        await applyModuleOrder(tx, ids)
      }

      await this.audit?.record(
        {
          actorId: userId,
          actorType: "USER",
          action: "COURSE_MODULE_UPDATED",
          resourceType: "course",
          resourceId: current.courseId,
          newValues: { moduleId: row.id, title: row.title },
        },
        tx
      )

      return await tx.query.courseModule.findFirst({
        where: (table, { eq: eqOp }) => eqOp(table.id, moduleId),
      })
    })
  }

  async removeModule(userId: string, moduleId: string, conditions: SQL) {
    return await db.transaction(async (tx) => {
      const current = await tx.query.courseModule.findFirst({
        where: (table, { eq: eqOp }) => eqOp(table.id, moduleId),
      })
      if (!current) apiError(HttpStatus.NOT_FOUND, "Module not found")

      const courseRow = await this.lockCourse(tx, current.courseId, conditions)
      await this.authz.assert(userId, "update", an("Course", courseRow))

      await this.assertStructureEditable(tx, current.courseId)

      await tx.delete(courseModule).where(eq(courseModule.id, moduleId))

      const remaining = await tx
        .select({ id: courseModule.id })
        .from(courseModule)
        .where(eq(courseModule.courseId, current.courseId))
        .orderBy(asc(courseModule.position))
      await applyModuleOrder(
        tx,
        remaining.map((item) => item.id)
      )

      await this.audit?.record(
        {
          actorId: userId,
          actorType: "USER",
          action: "COURSE_MODULE_DELETED",
          resourceType: "course",
          resourceId: current.courseId,
          oldValues: { moduleId, title: current.title },
        },
        tx
      )

      return { ok: true as const }
    })
  }

  async addLesson(
    userId: string,
    moduleId: string,
    input: LessonInput,
    conditions: SQL
  ) {
    return await db.transaction(async (tx) => {
      const parent = await tx.query.courseModule.findFirst({
        where: (table, { eq: eqOp }) => eqOp(table.id, moduleId),
      })
      if (!parent) apiError(HttpStatus.NOT_FOUND, "Module not found")

      const courseRow = await this.lockCourse(tx, parent.courseId, conditions)
      await this.authz.assert(
        userId,
        "update",
        an("Course", courseRow),
        Object.keys(input)
      )

      await this.assertStructureEditable(tx, parent.courseId)

      const [last] = await tx
        .select({ position: lesson.position })
        .from(lesson)
        .where(eq(lesson.moduleId, moduleId))
        .orderBy(desc(lesson.position))
        .limit(1)

      const [row] = await tx
        .insert(lesson)
        .values({
          id: crypto.randomUUID(),
          moduleId,
          title: input.title,
          content: input.content,
          isMandatory: input.isMandatory,
          requireSequential: input.requireSequential,
          position: (last?.position ?? 0) + 1,
        })
        .returning()

      if (!row) {
        apiError(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to add lesson")
      }

      await this.audit?.record(
        {
          actorId: userId,
          actorType: "USER",
          action: "LESSON_CREATED",
          resourceType: "course",
          resourceId: parent.courseId,
          newValues: { lessonId: row.id, title: row.title },
        },
        tx
      )

      return row
    })
  }

  async updateLesson(
    userId: string,
    lessonId: string,
    input: LessonUpdateInput,
    conditions: SQL
  ) {
    return await db.transaction(async (tx) => {
      const current = await tx.query.lesson.findFirst({
        where: (table, { eq: eqOp }) => eqOp(table.id, lessonId),
      })
      if (!current) apiError(HttpStatus.NOT_FOUND, "Lesson not found")

      const parent = await tx.query.courseModule.findFirst({
        where: (table, { eq: eqOp }) => eqOp(table.id, current.moduleId),
      })
      if (!parent) apiError(HttpStatus.NOT_FOUND, "Module not found")

      const courseRow = await this.lockCourse(tx, parent.courseId, conditions)
      await this.authz.assert(
        userId,
        "update",
        an("Course", courseRow),
        Object.keys(input)
      )

      if (
        input.position !== current.position ||
        input.isMandatory !== current.isMandatory ||
        input.requireSequential !== current.requireSequential
      ) {
        await this.assertStructureEditable(tx, parent.courseId)
      }

      const [row] = await tx
        .update(lesson)
        .set({
          title: input.title,
          content: input.content,
          isMandatory: input.isMandatory,
          requireSequential: input.requireSequential,
        })
        .where(eq(lesson.id, lessonId))
        .returning()

      if (!row) apiError(HttpStatus.NOT_FOUND, "Lesson not found")

      if (input.position !== current.position) {
        const ordered = await tx
          .select({ id: lesson.id })
          .from(lesson)
          .where(eq(lesson.moduleId, current.moduleId))
          .orderBy(asc(lesson.position))
        const ids = ordered
          .map((item) => item.id)
          .filter((id) => id !== lessonId)
        const target = Math.min(Math.max(input.position - 1, 0), ids.length)
        ids.splice(target, 0, lessonId)
        await applyLessonOrder(tx, ids)
      }

      await this.audit?.record(
        {
          actorId: userId,
          actorType: "USER",
          action: "LESSON_UPDATED",
          resourceType: "course",
          resourceId: parent.courseId,
          newValues: { lessonId: row.id, title: row.title },
        },
        tx
      )

      return await tx.query.lesson.findFirst({
        where: (table, { eq: eqOp }) => eqOp(table.id, lessonId),
      })
    })
  }

  async removeLesson(userId: string, lessonId: string, conditions: SQL) {
    return await db.transaction(async (tx) => {
      const current = await tx.query.lesson.findFirst({
        where: (table, { eq: eqOp }) => eqOp(table.id, lessonId),
      })
      if (!current) apiError(HttpStatus.NOT_FOUND, "Lesson not found")

      const parent = await tx.query.courseModule.findFirst({
        where: (table, { eq: eqOp }) => eqOp(table.id, current.moduleId),
      })
      if (!parent) apiError(HttpStatus.NOT_FOUND, "Module not found")

      const courseRow = await this.lockCourse(tx, parent.courseId, conditions)
      await this.authz.assert(userId, "update", an("Course", courseRow))

      await this.assertStructureEditable(tx, parent.courseId)

      await tx.delete(lesson).where(eq(lesson.id, lessonId))

      const remaining = await tx
        .select({ id: lesson.id })
        .from(lesson)
        .where(eq(lesson.moduleId, current.moduleId))
        .orderBy(asc(lesson.position))
      await applyLessonOrder(
        tx,
        remaining.map((item) => item.id)
      )

      await this.audit?.record(
        {
          actorId: userId,
          actorType: "USER",
          action: "LESSON_DELETED",
          resourceType: "course",
          resourceId: parent.courseId,
          oldValues: { lessonId, title: current.title },
        },
        tx
      )

      return { ok: true as const }
    })
  }

  /** Loads and row-locks a course within the actor's update conditions or 404s. */
  private async lockCourse(
    tx: DatabaseTransaction,
    id: string,
    conditions: SQL
  ) {
    const [row] = await tx
      .select()
      .from(course)
      .where(and(conditions, eq(course.id, id)))
      .for("update")

    if (!row) apiError(HttpStatus.NOT_FOUND, "Course not found")
    return row
  }

  /**
   * BR-014: once a course has any enrollment its structure is frozen — modules
   * cannot be added/removed/reordered and lessons cannot be added/removed nor
   * have their mandatory/sequential flags changed. Lesson body text and module
   * names stay editable; the course becomes archive-only. This never silently
   * changes completion requirements for active learners (BR-017).
   */
  private async assertStructureEditable(
    tx: DatabaseTransaction,
    courseId: string
  ) {
    const [row] = await tx
      .select({ value: count() })
      .from(enrollment)
      .where(eq(enrollment.courseId, courseId))
    if ((row?.value ?? 0) > 0) {
      apiError(
        HttpStatus.BAD_REQUEST,
        "This course has enrollments, so its structure is locked. Archive the course instead of changing its modules or lessons."
      )
    }
  }
}

/**
 * Renumbers modules to a stable 1..n order. Positions are assigned in two
 * passes (negated, then final) so the (courseId, position) unique index never
 * sees duplicate values mid-update.
 */
async function applyModuleOrder(tx: DatabaseTransaction, ids: string[]) {
  for (let index = 0; index < ids.length; index++) {
    await tx
      .update(courseModule)
      .set({ position: -(index + 1) })
      .where(eq(courseModule.id, ids[index]!))
  }
  for (let index = 0; index < ids.length; index++) {
    await tx
      .update(courseModule)
      .set({ position: index + 1 })
      .where(eq(courseModule.id, ids[index]!))
  }
}

/** Renumbers lessons within a module to a stable 1..n order (two-pass). */
async function applyLessonOrder(tx: DatabaseTransaction, ids: string[]) {
  for (let index = 0; index < ids.length; index++) {
    await tx
      .update(lesson)
      .set({ position: -(index + 1) })
      .where(eq(lesson.id, ids[index]!))
  }
  for (let index = 0; index < ids.length; index++) {
    await tx
      .update(lesson)
      .set({ position: index + 1 })
      .where(eq(lesson.id, ids[index]!))
  }
}
