import { tasksOn } from './repeat';
import { State, FocusRecord, localDate } from './model';
export function dayBounds(date: string) {
  const start = new Date(date + 'T00:00:00');
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return [+start, +end] as const;
}
export function durationIn(records: FocusRecord[], start: number, end: number) {
  return records.reduce(
    (n, r) =>
      n +
      r.segments.reduce(
        (m, s) => m + Math.max(0, Math.min(end, s.end) - Math.max(start, s.start)),
        0,
      ),
    0,
  );
}
export function summary(s: State, start: number, end: number) {
  const source =
    s.tasks.some((t) => t.daily) && Number.isFinite(start) && Number.isFinite(end)
      ? tasksOn(s, daysBetween(new Date(start), new Date(end)))
      : s.tasks;
  const planned = source.filter(
    (t) =>
      !t.deletedAt &&
      t.planDate &&
      +new Date(t.planDate + 'T00:00:00') >= start &&
      +new Date(t.planDate + 'T00:00:00') < end,
  );
  return {
    durationMs: durationIn(s.records, start, end),
    completedTasks: s.tasks.filter(
      (t) =>
        !t.deletedAt && t.completedAt !== null && t.completedAt >= start && t.completedAt < end,
    ).length,
    pomodoros: s.records.filter((r) => r.completed && r.endedAt >= start && r.endedAt < end).length,
    interrupted: s.records.filter((r) => !r.completed && r.endedAt >= start && r.endedAt < end)
      .length,
    planned: planned.length,
    donePlanned: planned.filter((t) => t.status === 'done').length,
  };
}
export function categoryStats(records: FocusRecord[], start: number, end: number) {
  const groups = new Map<string, { name: string; color: string; ms: number }>();
  for (const r of records) {
    const ms = durationIn([r], start, end);
    if (!ms) continue;
    const key = r.categoryId ?? 'uncategorized',
      old = groups.get(key);
    groups.set(key, { name: r.categoryName, color: r.categoryColor, ms: (old?.ms ?? 0) + ms });
  }
  return [...groups.values()].sort((a, b) => b.ms - a.ms);
}
export function daysBetween(start: Date, end: Date) {
  const days = [];
  for (const d = new Date(start); d < end; d.setDate(d.getDate() + 1)) days.push(localDate(d));
  return days;
}
export function actualMs(s: State, id: string) {
  return s.records.filter((r) => r.taskId === id).reduce((n, r) => n + r.durationMs, 0);
}
export function formatDuration(ms: number) {
  if (ms < 60000) return `${Math.floor(ms / 1000)} 秒`;
  const m = Math.floor(ms / 60000);
  return m < 60 ? `${m} 分钟` : `${Math.floor(m / 60)} 小时 ${m % 60} 分钟`;
}
