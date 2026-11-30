import { useMutation, useQueryClient } from "@tanstack/react-query"
import { CheckIcon, XIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import {
  ConfirmDeleteDialog,
  RecordName,
} from "@/components/confirm-delete-dialog"
import { Button } from "@/components/ui/button"
import { Can } from "@/features/authz"
import { useI18n } from "@/features/i18n/i18n-provider"
import {
  approveEnrollment,
  type Enrollment,
  rejectEnrollment,
} from "./enrollments-api"

/** Approve / reject controls for pending enrollment requests. */
export function EnrollmentDecisionActions({
  enrollment,
}: {
  enrollment: Enrollment
}) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const [rejectOpen, setRejectOpen] = useState(false)

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
      queryClient.invalidateQueries({ queryKey: ["learning"] }),
    ])
  }

  const approve = useMutation({
    mutationFn: () => approveEnrollment(enrollment.id),
    onSuccess: async () => {
      await refresh()
      toast.success(t("Enrollment approved"), {
        description: enrollment.courseTitle,
      })
    },
    onError: (error) =>
      toast.error(
        error instanceof Error
          ? error.message
          : t("Unable to approve enrollment")
      ),
  })

  if (enrollment.status !== "pending_approval") return null

  const busy = approve.isPending

  return (
    <Can I="update" a="Enrollment">
      <div className="flex items-center gap-1">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => approve.mutate()}
        >
          <CheckIcon data-icon="inline-start" />
          {t("Approve")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => setRejectOpen(true)}
        >
          <XIcon data-icon="inline-start" />
          {t("Reject")}
        </Button>
        <ConfirmDeleteDialog
          open={rejectOpen}
          onOpenChange={setRejectOpen}
          title={t("Reject enrollment?")}
          description={
            <>
              {t("This rejects the request for")}{" "}
              <RecordName>{enrollment.courseTitle}</RecordName>.
            </>
          }
          confirmLabel={t("Reject")}
          pendingLabel={t("Rejecting...")}
          success={t("Enrollment rejected")}
          successDescription={enrollment.courseTitle}
          failure={t("Unable to reject enrollment")}
          onConfirm={async () => {
            await rejectEnrollment(enrollment.id)
            await refresh()
          }}
        />
      </div>
    </Can>
  )
}
