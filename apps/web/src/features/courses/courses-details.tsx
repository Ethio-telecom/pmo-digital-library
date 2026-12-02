import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query"
import { ArchiveIcon, SendIcon, SquarePenIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { RecordDetails } from "@/components/record-details"
import { Button } from "@/components/ui/button"
import { CourseAssessments } from "@/features/assessments/course-assessments"
import { CourseAssignments } from "@/features/assignments/course-assignments"
import { Can, useAppAbility } from "@/features/authz"
import { useI18n } from "@/features/i18n/i18n-provider"
import { formatRecordDate } from "@/lib/format"
import { CourseCurriculum } from "./course-curriculum"
import { CoursePrerequisites } from "./course-prerequisites"
import { CourseStatusBadge, DeliveryTypeBadge } from "./course-values"
import {
  archiveCourse,
  type CourseDetail,
  courseQueryOptions,
  ENROLLMENT_MODE_LABELS,
  publishCourse,
} from "./courses-api"
import { CoursesForm } from "./courses-form"

export function CourseDetails({ courseId }: { courseId: string }) {
  const { data: course } = useSuspenseQuery(courseQueryOptions(courseId))
  return <CourseDetailsView course={course} />
}

function CourseDetailsView({ course }: { course: CourseDetail }) {
  const { t } = useI18n()
  const ability = useAppAbility()
  const queryClient = useQueryClient()
  const [editOpen, setEditOpen] = useState(false)
  // Instructor authoring APIs require update Course; hide those tabs otherwise
  // so a read-only viewer does not trip a 403 suspense error on the page.
  const canManageCourse = ability.can("update", "Course")

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["courses"] })

  const publish = useMutation({
    mutationFn: () => publishCourse(course.id),
    onSuccess: async () => {
      await refresh()
      toast.success(t("Course published"))
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to publish course")
      ),
  })

  const archive = useMutation({
    mutationFn: () => archiveCourse(course.id),
    onSuccess: async () => {
      await refresh()
      toast.success(t("Course archived"))
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : t("Unable to archive course")
      ),
  })

  const lessonCount = course.modules.reduce(
    (total, mod) => total + mod.lessons.length,
    0
  )

  const fields = [
    { label: t("Code"), value: course.code },
    {
      label: t("Delivery"),
      value: <DeliveryTypeBadge type={course.deliveryType} />,
    },
    {
      label: t("Enrollment"),
      value: t(ENROLLMENT_MODE_LABELS[course.enrollmentMode]),
    },
    {
      label: t("Capacity"),
      value: course.capacity != null ? String(course.capacity) : t("Unlimited"),
    },
    { label: t("Modules"), value: `${course.modules.length}` },
    { label: t("Lessons"), value: `${lessonCount}` },
    { label: t("Created"), value: formatRecordDate(course.createdAt) },
    { label: t("Updated"), value: formatRecordDate(course.updatedAt) },
  ]

  return (
    <>
      <RecordDetails
        key={course.id}
        title={course.title}
        description={course.description ?? undefined}
        badges={<CourseStatusBadge status={course.status} />}
        actions={
          <Can I="update" a="Course">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditOpen(true)}
              >
                <SquarePenIcon data-icon="inline-start" />
                {t("Edit Course")}
              </Button>
              {course.status === "draft" ? (
                <Button
                  size="sm"
                  disabled={publish.isPending}
                  onClick={() => publish.mutate()}
                >
                  <SendIcon data-icon="inline-start" />
                  {t("Publish")}
                </Button>
              ) : null}
              {course.status !== "archived" ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={archive.isPending}
                  onClick={() => archive.mutate()}
                >
                  <ArchiveIcon data-icon="inline-start" />
                  {t("Archive")}
                </Button>
              ) : null}
            </div>
          </Can>
        }
        fields={fields}
        tabs={[
          {
            value: "curriculum",
            label: t("Curriculum"),
            content: <CourseCurriculum course={course} />,
          },
          ...(canManageCourse
            ? [
                {
                  value: "assessments",
                  label: t("Assessments"),
                  content: <CourseAssessments courseId={course.id} />,
                },
                {
                  value: "assignments",
                  label: t("Assignments"),
                  content: <CourseAssignments courseId={course.id} />,
                },
              ]
            : []),
          {
            value: "prerequisites",
            label: t("Prerequisites"),
            content: <CoursePrerequisites course={course} />,
          },
        ]}
      />
      <CoursesForm course={course} open={editOpen} onOpenChange={setEditOpen} />
    </>
  )
}
