import { AuditCheckItem, AuditStatus } from '../shared/auditTypes';

export const STATUS_SORT_ORDER: Record<AuditStatus, number> = {
  fail: 0,
  warning: 1,
  pass: 2,
  na: 3,
};

/** 结论列表的统一排序：红 → 黄 → 绿 → 不适用（同状态保持原顺序）。 */
export function sortChecksByStatus<T extends { status: AuditStatus }>(list: T[]): T[] {
  return [...list].sort((a, b) => STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status]);
}

/** 结论编号：图面上的编号圆点与底部结论列表使用同一份编号。 */
export function numberChecks(checks: AuditCheckItem[]): Map<string, number> {
  const map = new Map<string, number>();
  sortChecksByStatus(checks).forEach((c, i) => map.set(c.id, i + 1));
  return map;
}
