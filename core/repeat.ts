import { localDate, type Task, type State } from './model';

// A series has one base task. Only touched dates need their own stored rows.
// A deleted row is a deliberate exception and must never be re-created.
export function occurrence(root: Task, day: string): Task | undefined {
  if (
    !root.daily ||
    root.seriesId ||
    !root.planDate ||
    day <= root.planDate ||
    (root.repeatUntil && day > root.repeatUntil)
  )
    return;
  return {
    ...root,
    id: root.id + '@' + day,
    seriesId: root.id,
    planDate: day,
    status: 'todo',
    completedAt: null,
    deletedAt: null,
  };
}
export function resolveTask(state: State, id: string) {
  const stored = state.tasks.find((t) => t.id === id);
  if (stored) return stored;
  const match = /^([a-f0-9-]{36})@(\d{4}-\d\d-\d\d)$/i.exec(id);
  if (!match || localDate(new Date(match[2] + 'T12:00:00')) !== match[2]) return;
  const root = state.tasks.find((t) => t.id === match[1]);
  const item = root && occurrence(root, match[2]);
  if (item) state.tasks.push(item);
  return item;
}
export function tasksOn(state: State, days: string[]) {
  const ids = new Set(state.tasks.map((t) => t.id));
  const result = state.tasks.filter((t) => !t.deletedAt);
  for (const root of state.tasks) {
    if (!root.daily || root.seriesId) continue;
    for (const day of days) {
      const t = occurrence(root, day);
      if (t && !ids.has(t.id)) result.push(t);
    }
  }
  return result;
}
export function previousDay(day: string) {
  const d = new Date(day + 'T12:00:00');
  d.setDate(d.getDate() - 1);
  return localDate(d);
}
export function truncateSeries(s: State, task: Task, after: string, now: number) {
  const id = task.seriesId ?? task.id;
  const root = s.tasks.find((t) => t.id === id)!;
  const affected = s.tasks.filter((t) => t.seriesId === id && t.planDate! > after && !t.deletedAt);
  if (affected.some((t) => t.id === s.timer?.taskId)) throw Error('请先结束这个系列的计时');
  root.repeatUntil = after;
  for (const t of affected) t.deletedAt = now;
  for (const t of s.tasks) if (t.seriesId === id && !t.deletedAt) t.repeatUntil = after;
}
