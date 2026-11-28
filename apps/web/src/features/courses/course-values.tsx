import { BookOpenIcon, GlobeIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { useI18n } from "@/features/i18n/i18n-provider"
import type { CourseStatus, DeliveryType } from "./courses-api"
import { COURSE_STATUS_LABELS, DELIVERY_TYPE_LABELS } from "./courses-api"

const STATUS_CLASS: Record<CourseStatus, string> = {
  draft: "text-muted-foreground",
  published: "text-emerald-600 dark:text-emerald-400",
  archived: "text-amber-600 dark:text-amber-400",
}

const STATUS_ICON = {
  draft: BookOpenIcon,
  published: BookOpenIcon,
  archived: BookOpenIcon,
}

export function CourseStatusBadge({ status }: { status: CourseStatus }) {
  const { t } = useI18n()
  const Icon = STATUS_ICON[status]
  return (
    <Badge variant="outline">
      <Icon data-icon="inline-start" className={STATUS_CLASS[status]} />
      {t(COURSE_STATUS_LABELS[status])}
    </Badge>
  )
}

export function DeliveryTypeBadge({ type }: { type: DeliveryType }) {
  const { t } = useI18n()
  return (
    <Badge variant="outline">
      <GlobeIcon data-icon="inline-start" className="text-sky-600" />
      {t(DELIVERY_TYPE_LABELS[type])}
    </Badge>
  )
}
