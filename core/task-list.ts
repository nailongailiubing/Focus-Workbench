import type { State, Task, TaskSort } from './model';
import { firstPlanned, occurrence } from './repeat';

export const sortNames: Record<TaskSort, string> = {
  plan: '计划日期 · 从早到晚',
  planDesc: '计划日期 · 从晚到早',
  due: '截止日期 · 最近优先',
  newest: '最近创建',
  oldest: '最早创建',
  priority: '优先级 · 从高到低',
  title: '任务名称',
  manual: '手动排序',
};
const byName = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
function byDate(a: string | null, b: string | null, desc = false) {
  if (!a || !b) return Number(!a) - Number(!b);
  return (desc ? -1 : 1) * a.localeCompare(b);
}
const rank = (t: Task) => (t.priority ? { high: 3, medium: 2, low: 1 }[t.priority] : 0);

function compare(a: Task, b: Task, mode: TaskSort) {
  switch (mode) {
    case 'plan':
    case 'planDesc':
      return byDate(a.planDate, b.planDate, mode === 'planDesc');
    case 'due':
      return byDate(a.dueDate, b.dueDate);
    case 'newest':
      return b.createdAt - a.createdAt;
    case 'oldest':
      return a.createdAt - b.createdAt;
    case 'priority':
      return rank(b) - rank(a);
    case 'title':
      return byName.compare(a.title, b.title);
    case 'manual':
      return 0;
  }
}

export type Filters = { query: string; category: string; priority: string; status: string };
export function taskGroups(state: State, all: Task[], today: string, filters: Filters) {
  const { category, status, priority } = filters;
  const text = filters.query.trim().toLocaleLowerCase();
  const { showPriority, taskSort } = state.settings;
  const mode = !showPriority && taskSort === 'priority' ? 'plan' : taskSort;
  // A series that first occurs in the future should still be searchable.
  const represented = new Set(all.map((t) => t.seriesId ?? t.id));
  const stored = new Set(state.tasks.map((t) => t.id));
  const tasks = all.slice();
  for (const root of state.tasks) {
    if (!root.schedule || root.deletedAt || represented.has(root.id)) continue;
    const day = firstPlanned(root, today);
    const next = day && occurrence(root, day, state.settings);
    if (next && !stored.has(next.id)) tasks.push(next);
  }
  const open: Task[] = [],
    done: Task[] = [];
  for (const t of tasks) {
    if (text && !(t.title + ' ' + t.notes).toLocaleLowerCase().includes(text)) continue;
    if (category && (t.categoryId ?? 'none') !== category) continue;
    if (showPriority && priority && (t.priority ?? 'none') !== priority) continue;
    if (
      status === 'overdue'
        ? t.status === 'done' || !t.dueDate || t.dueDate >= today
        : status === 'unplanned'
          ? !!t.planDate
          : status && t.status !== status
    )
      continue;
    (t.status === 'done' ? done : open).push(t);
  }
  const sort = (a: Task, b: Task) =>
    compare(a, b, mode) ||
    a.order - b.order ||
    byDate(a.planDate, b.planDate) ||
    a.id.localeCompare(b.id);
  return { open: open.sort(sort), done: done.sort(sort) };
}
