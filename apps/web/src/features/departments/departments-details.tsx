import { useSuspenseQuery } from "@tanstack/react-query"
import { SquarePenIcon } from "lucide-react"
import { useState } from "react"
import { RecordDetails } from "@/components/record-details"
import { Button } from "@/components/ui/button"
import { Can } from "@/features/authz"
import { useI18n } from "@/features/i18n/i18n-provider"
import { SectionsTable } from "@/features/sections"
import { formatRecordDate } from "@/lib/format"
import {
  type Department,
  departmentQueryOptions,
} from "./departments-api"
import { DepartmentsForm } from "./departments-form"

export function DepartmentDetails({ departmentId }: { departmentId: string }) {
  const { data: department } = useSuspenseQuery(
    departmentQueryOptions(departmentId)
  )
  return <DepartmentDetailsView department={department} />
}

function DepartmentDetailsView({ department }: { department: Department }) {
  const { t } = useI18n()
  const [editOpen, setEditOpen] = useState(false)

  const managerLabel = department.managerName
    ? `${department.managerName}${
        department.managerEmployeeNumber
          ? ` (${department.managerEmployeeNumber})`
          : ""
      }`
    : t("No manager")

  const fields = [
    { label: t("Manager"), value: managerLabel },
    {
      label: t("Created"),
      value: formatRecordDate(department.createdAt),
    },
    {
      label: t("Updated"),
      value: formatRecordDate(department.updatedAt),
    },
  ]

  return (
    <>
      <RecordDetails
        key={department.id}
        title={department.name}
        actions={
          <Can I="update" a="Department">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditOpen(true)}
            >
              <SquarePenIcon data-icon="inline-start" />
              {t("Edit Department")}
            </Button>
          </Can>
        }
        fields={fields}
        tabs={[
          {
            value: "sections",
            label: t("Sections"),
            content: <SectionsTable departmentId={department.id} />,
          },
        ]}
      />
      <DepartmentsForm
        department={department}
        open={editOpen}
        onOpenChange={setEditOpen}
        showTrigger={false}
      />
    </>
  )
}
