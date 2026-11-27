import type { ListFilterOperator } from "@et/contracts"
import {
  type AnyColumn,
  eq,
  ilike,
  not,
  type SQL,
  type SQLWrapper,
  sql,
} from "drizzle-orm"

export type ListFilterRule = {
  field: string
  operator: ListFilterOperator
  value: string
}

export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&")
}

/** Case-insensitive text predicate; `notContains` is returned un-negated with `negate: true`. */
export function textMatch(column: SQLWrapper, rule: ListFilterRule) {
  const escaped = escapeLike(rule.value)
  const predicate =
    rule.operator === "equals"
      ? eq(sql`lower(${column})`, rule.value.toLowerCase())
      : rule.operator === "startsWith"
        ? ilike(column as AnyColumn, `${escaped}%`)
        : ilike(column as AnyColumn, `%${escaped}%`)
  return { predicate, negate: rule.operator === "notContains" }
}

export function textFilter(column: SQLWrapper, rule: ListFilterRule): SQL {
  const { predicate, negate } = textMatch(column, rule)
  return negate ? not(predicate) : predicate
}

/** Compares the column's calendar date with a `YYYY-MM-DD` value. */
export function dateFilter(column: SQLWrapper, rule: ListFilterRule): SQL {
  const date = sql`${column}::date`
  const value = sql`${rule.value}::date`
  if (rule.operator === "before") return sql`${date} < ${value}`
  if (rule.operator === "after") return sql`${date} > ${value}`
  return sql`${date} = ${value}`
}

/**
 * Enum values whose stored value or display label matches the rule, so
 * `status contains "progress"` finds `in_progress`.
 */
export function matchingEnumValues<T extends string>(
  labels: Record<T, string>,
  rule: ListFilterRule
): T[] {
  const target = rule.value.toLowerCase()
  const test = (text: string) =>
    rule.operator === "equals"
      ? text === target
      : rule.operator === "startsWith"
        ? text.startsWith(target)
        : text.includes(target)
  return (Object.keys(labels) as T[]).filter((value) => {
    const texts = [value, labels[value]].map((text) => text.toLowerCase())
    return rule.operator === "notContains"
      ? texts.every((text) => !test(text))
      : texts.some(test)
  })
}

export async function paginate<T>(
  query: { page: number; perPage: number },
  rows: (window: { limit: number; offset: number }) => Promise<T[]>,
  total: () => Promise<Array<{ value: number }>>
) {
  // Sequential: the row window and the total run against the same client.
  const items = await rows({
    limit: query.perPage,
    offset: (query.page - 1) * query.perPage,
  })
  const totalRows = await total()
  return { items, total: totalRows[0]?.value ?? 0 }
}
