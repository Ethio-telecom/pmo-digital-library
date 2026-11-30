import { Conditions, UsePermision } from "@et/authz"
import {
  type CourseInput,
  type CourseListQuery,
  type CourseModuleInput,
  type CourseModuleUpdateInput,
  type CoursePrerequisitesInput,
  type CourseUpdateInput,
  courseInputSchema,
  courseListQuerySchema,
  courseModuleInputSchema,
  courseModuleUpdateInputSchema,
  coursePrerequisitesInputSchema,
  courseUpdateInputSchema,
  type LessonInput,
  type LessonUpdateInput,
  lessonInputSchema,
  lessonUpdateInputSchema,
} from "@et/contracts"
import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { SQL } from "drizzle-orm"
import { CoursesService } from "./courses.service.js"

@Controller("courses")
export class CoursesController {
  constructor(
    @Inject(CoursesService) private readonly courses: CoursesService
  ) {}

  @Get()
  @UsePermision("read", "Course")
  list(
    @Query({ schema: courseListQuerySchema }) query: CourseListQuery,
    @Conditions() conditions: SQL
  ) {
    return this.courses.list(query, conditions)
  }

  @Get(":id")
  @UsePermision("read", "Course")
  findOne(@Param("id") id: string, @Conditions() conditions: SQL) {
    return this.courses.findOne(id, conditions)
  }

  @Post()
  @UsePermision("create", "Course")
  create(
    @Session() session: UserSession,
    @Body({ schema: courseInputSchema }) body: CourseInput
  ) {
    return this.courses.create(session.user.id, body)
  }

  @Patch(":id")
  @UsePermision("update", "Course")
  update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: courseUpdateInputSchema }) body: CourseUpdateInput,
    @Conditions() conditions: SQL
  ) {
    return this.courses.update(session.user.id, id, body, conditions)
  }

  @Put(":id/prerequisites")
  @UsePermision("update", "Course")
  setPrerequisites(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: coursePrerequisitesInputSchema })
    body: CoursePrerequisitesInput,
    @Conditions() conditions: SQL
  ) {
    return this.courses.setPrerequisites(session.user.id, id, body, conditions)
  }

  @Post(":id/publish")
  @UsePermision("update", "Course")
  publish(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.courses.publish(session.user.id, id, conditions)
  }

  @Post(":id/archive")
  @UsePermision("update", "Course")
  archive(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.courses.archive(session.user.id, id, conditions)
  }

  @Post(":id/modules")
  @UsePermision("update", "Course")
  addModule(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: courseModuleInputSchema }) body: CourseModuleInput,
    @Conditions() conditions: SQL
  ) {
    return this.courses.addModule(session.user.id, id, body, conditions)
  }
}

@Controller("modules")
export class ModulesController {
  constructor(
    @Inject(CoursesService) private readonly courses: CoursesService
  ) {}

  @Patch(":id")
  @UsePermision("update", "Course")
  update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: courseModuleUpdateInputSchema })
    body: CourseModuleUpdateInput,
    @Conditions() conditions: SQL
  ) {
    return this.courses.updateModule(session.user.id, id, body, conditions)
  }

  @Delete(":id")
  @UsePermision("update", "Course")
  remove(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.courses.removeModule(session.user.id, id, conditions)
  }

  @Post(":id/lessons")
  @UsePermision("update", "Course")
  addLesson(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: lessonInputSchema }) body: LessonInput,
    @Conditions() conditions: SQL
  ) {
    return this.courses.addLesson(session.user.id, id, body, conditions)
  }
}

@Controller("lessons")
export class LessonsController {
  constructor(
    @Inject(CoursesService) private readonly courses: CoursesService
  ) {}

  @Patch(":id")
  @UsePermision("update", "Course")
  update(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Body({ schema: lessonUpdateInputSchema }) body: LessonUpdateInput,
    @Conditions() conditions: SQL
  ) {
    return this.courses.updateLesson(session.user.id, id, body, conditions)
  }

  @Delete(":id")
  @UsePermision("update", "Course")
  remove(
    @Session() session: UserSession,
    @Param("id") id: string,
    @Conditions() conditions: SQL
  ) {
    return this.courses.removeLesson(session.user.id, id, conditions)
  }
}
