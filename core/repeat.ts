import {
  localDate,
  type Task,
  type State,
  type TaskInput,
  type Schedule,
  type Settings,
} from './model';

export const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
export const weekdayIndex = (day: string) => (new Date(day + 'T12:00:00').getDay() + 6) % 7;
export function ruleOn(schedule: Schedule | undefined, day: string) {
  if (!schedule) return null;
  const special = schedule.dates.find((d) => d.day === day);
  return special ? special.minutes : schedule.week[weekdayIndex(day)];
}
export function firstPlanned(task: TaskInput, from = task.planDate) {
  if (!task.planDate || !from) return;
  const start = from > task.planDate ? from : task.planDate;
  if (!task.daily || !task.schedule) return start;
  const d = new Date(start + 'T12:00:00');
  for (let i = 0; i < 7; i++, d.setDate(d.getDate() + 1)) {
    const day = localDate(d);
    if (task.repeatUntil && day > task.repeatUntil) return;
    if (ruleOn(task.schedule, day) !== 0) return day;
  }
  return task.schedule.dates
    .map((d) => d.day)
    .filter((day) => day >= start && (!task.repeatUntil || day <= task.repeatUntil))
    .sort()[0];
}
export function scheduleError(task: TaskInput) {
  const s = task.schedule;
  if (!s) return '';
  if (!task.daily || !task.planDate) return '请先选择长期任务';
  if (
    s.dates.some(
      (d) => !d.day || d.day < task.planDate! || (task.repeatUntil && d.day > task.repeatUntil),
    )
  )
    return '指定日期需在重复范围内';
  if (new Set(s.dates.map((d) => d.day)).size !== s.dates.length) return '指定日期不能重复';
  if (
    [...s.week, ...s.dates.map((d) => d.minutes)].some(
      (m) =>
        m !== null &&
        m !== 0 &&
        (!Number.isInteger(m) || m < (task.autoPlan ? 30 : 1) || m > (task.autoPlan ? 1440 : 180)),
    )
  )
    return task.autoPlan ? '每天总时间需为 30–1440 分钟' : '每轮专注需为 1–180 分钟';
  return firstPlanned(task) ? '' : '请至少选择一个有效日期';
}
export function forDay(t: Task, settings: Settings) {
  const day=t.planDate;
  if (!day) return t;
  const past = t.previousRules?.find((rule) => rule.until >= day);
  if (past)
    t = {
      ...t,
      schedule: past.schedule,
      autoPlan: past.autoPlan,
      estimateMinutes: past.estimateMinutes,
      rhythm: past.rhythm,
    };
  if (!t.schedule) return t;
  const minutes = ruleOn(t.schedule, day);
  if (minutes === 0) return;
  if (!minutes) return t;
  if (t.autoPlan) return { ...t, estimateMinutes: minutes };
  const { shortMinutes, longMinutes, longEvery } = t.rhythm ?? settings;
  return { ...t, rhythm: { focusMinutes: minutes, shortMinutes, longMinutes, longEvery } };
}

// A series has one base task. Only touched dates need their own stored rows.
// A deleted row is a deliberate exception and must never be re-created.
export function occurrence(root: Task, day: string, settings: Settings): Task | undefined {
  if (
    !root.daily ||
    root.seriesId ||
    !root.planDate ||
    day <= root.planDate ||
    (root.repeatUntil && day > root.repeatUntil)
  )
    return;
  const view = forDay({ ...root, planDate: day }, settings);
  if (!view) return;
  return {
    ...view,
    schedule: undefined,
    previousRules: undefined,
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
  const item = root && occurrence(root, match[2], state.settings);
  if (item) state.tasks.push(item);
  return item;
}
export function tasksOn(state: State, days: string[]) {
  const ids = new Set(state.tasks.map((t) => t.id));
  const result: Task[] = [];
  for (const t of state.tasks) {
    if (t.deletedAt) continue;
    const view = forDay(t, state.settings);
    if (view) result.push(view);
  }
  for (const root of state.tasks) {
    if (!root.daily || root.seriesId) continue;
    for (const day of days) {
      const t = occurrence(root, day, state.settings);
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
  if (root.schedule) root.schedule.dates = root.schedule.dates.filter((d) => d.day <= after);
  for (const t of affected) t.deletedAt = now;
  for (const t of s.tasks) if (t.seriesId === id && !t.deletedAt) t.repeatUntil = after;
}
