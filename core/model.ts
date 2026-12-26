import { z } from 'zod';
import { runningPlan } from './plan';
const id = z.string().min(1).max(100);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + 'T12:00:00');
    return !isNaN(+d) && localDate(d) === s;
  }, '无效日期');
const stamp = z.number().finite().nonnegative();
export const categorySchema = z
  .object({
    id,
    name: z.string().trim().min(1).max(30),
    color: z.string().regex(/^#[\da-fA-F]{6}$/),
  })
  .strict();
export const rhythmSchema = z
  .object({
    focusMinutes: z.number().int().min(1).max(180),
    shortMinutes: z.number().int().min(1).max(60),
    longMinutes: z.number().int().min(1).max(120),
    longEvery: z.number().int().min(1).max(12),
  })
  .strict();
export type Rhythm = z.infer<typeof rhythmSchema>;
const durationOverride = z.number().int().min(1).max(1440).nullable();
// Monday through Sunday: zero skips a day, null inherits the task duration.
const scheduleSchema = z
  .object({
    week: z.array(z.union([z.literal(0), durationOverride])).length(7),
    dates: z.array(z.object({ day: date, minutes: durationOverride }).strict()).max(4096),
  })
  .strict();
export type Schedule = z.infer<typeof scheduleSchema>;
export const taskInputSchema = z
  .object({
    title: z.string().trim().min(1, '请填写任务名称').max(200),
    notes: z.string().max(10000),
    categoryId: id.nullable(),
    priority: z.enum(['low', 'medium', 'high']).nullable().default(null),
    planDate: date.nullable(),
    dueDate: date.nullable(),
    schedule: scheduleSchema.optional(),
    daily: z.boolean().optional(),
    repeatUntil: date.nullable().optional(),
    autoPlan: z.boolean().optional(),
    rhythm: rhythmSchema.optional(),
    estimateMinutes: z.number().int().min(0).max(100000),
    status: z.enum(['todo', 'doing', 'done']),
  })
  .strict();
export const taskSchema = taskInputSchema.extend({
  id,
  seriesId: z.string().uuid().optional(),
  previousRules: z
    .array(
      z
        .object({
          until: date,
          schedule: scheduleSchema.optional(),
          autoPlan: z.boolean().optional(),
          estimateMinutes: z.number().int().min(0).max(100000),
          rhythm: rhythmSchema.optional(),
        })
        .strict(),
    )
    .optional(),
  createdAt: stamp,
  completedAt: stamp.nullable(),
  order: z.number().finite(),
  deletedAt: stamp.nullable(),
});
export const taskSortSchema = z.enum([
  'plan',
  'planDesc',
  'due',
  'newest',
  'oldest',
  'priority',
  'title',
  'manual',
]);
export type TaskSort = z.infer<typeof taskSortSchema>;
export const settingsSchema = z
  .object({
    showPriority: z.boolean().default(true),
    taskSort: taskSortSchema.default('plan'),
    clockBackground: categorySchema.shape.color.optional(),
    accentColor: categorySchema.shape.color.optional(),
    backgroundColor: categorySchema.shape.color.optional(),
    fontSize: z.union([z.literal(15), z.literal(16), z.literal(18), z.literal(20)]).default(16),
    theme: z.enum(['light', 'dark', 'system']),
    ...rhythmSchema.shape,
    clockStyle: z.enum(['digital', 'dial']).default('digital'),
    dailyGoalMinutes: z.number().int().min(1).max(1440),
    notifyFocus: z.boolean(),
    notifyBreak: z.boolean(),
    autoFocus: z.boolean(),
    closeToTray: z.boolean(),
  })
  .strict()
  .transform(({ accentColor, backgroundColor, ...settings }) => ({
    ...settings,
    taskSort:
      !settings.showPriority && settings.taskSort === 'priority'
        ? ('plan' as const)
        : settings.taskSort,
    ...(settings.clockBackground || backgroundColor
      ? { clockBackground: settings.clockBackground ?? backgroundColor }
      : {}),
  }));
export const segmentSchema = z
  .object({ start: stamp, end: stamp })
  .strict()
  .refine((s) => s.end >= s.start);
const timerSchema = z
  .object({
    id,
    taskId: id,
    taskTitle: z.string().min(1).max(200),
    categoryId: id.nullable(),
    categoryName: z.string().max(30),
    categoryColor: z.string(),
    phase: z.enum(['focus', 'short', 'long']),
    status: z.enum(['running', 'paused', 'ready']),
    startedAt: stamp,
    targetMs: z.number().finite().positive().max(10800000),
    segments: z.array(segmentSchema),
    anchor: stamp.nullable(),
    checkpoint: stamp,
    planMinutes: z.number().int().min(1).max(1440).optional(),
    rhythm: rhythmSchema.optional(),
    planVersion: z.literal(2).optional(),
    cycle: z.number().int().min(0),
  })
  .strict();
const recordSchema = z
  .object({
    id,
    taskId: id,
    taskTitle: z.string().max(200),
    categoryId: id.nullable(),
    categoryName: z.string().max(30),
    categoryColor: z.string(),
    startedAt: stamp,
    endedAt: stamp,
    durationMs: z.number().finite().nonnegative(),
    completed: z.boolean(),
    segments: z.array(segmentSchema),
  })
  .strict();
export const stateSchema = z
  .object({
    schemaVersion: z.literal(1),
    revision: z.number().int().nonnegative(),
    tasks: z.array(taskSchema),
    categories: z.array(categorySchema),
    records: z.array(recordSchema),
    settings: settingsSchema,
    timer: timerSchema.nullable(),
  })
  .strict()
  .superRefine((s, c) => {
    const issue = (message: string) => c.addIssue({ code: z.ZodIssueCode.custom, message });
    for (const list of [s.tasks, s.categories, s.records])
      if (new Set(list.map((x) => x.id)).size !== list.length) issue('重复数据 ID');
    const cats = new Set(s.categories.map((x) => x.id)),
      tasks = new Set(s.tasks.map((x) => x.id));
    const roots = new Map(s.tasks.filter((t) => t.daily && !t.seriesId).map((t) => [t.id, t]));
    for (const t of s.tasks) {
      if (
        t.daily &&
        (!t.planDate || t.dueDate || (!t.seriesId && t.repeatUntil && t.repeatUntil < t.planDate))
      )
        issue('重复日期无效');
      if (t.daily && !t.seriesId && !z.string().uuid().safeParse(t.id).success)
        issue('重复任务标识无效');
      if (
        t.schedule &&
        (!t.daily ||
          t.seriesId ||
          new Set(t.schedule.dates.map((d) => d.day)).size !== t.schedule.dates.length ||
          [...t.schedule.week, ...t.schedule.dates.map((d) => d.minutes)].some(
            (m) => m && (t.autoPlan ? m < 30 : m > 180),
          ))
      )
        issue('重复时长或日期无效');
      if (t.seriesId) {
        const root = roots.get(t.seriesId);
        if (
          !root ||
          !t.daily ||
          !t.planDate ||
          t.planDate <= root.planDate! ||
          t.id !== t.seriesId + '@' + t.planDate
        )
          issue('重复任务关联无效');
      }
      if (t.autoPlan && (t.estimateMinutes < 1 || t.estimateMinutes > 1440))
        issue('无效的任务总时间');
      if (t.categoryId && !cats.has(t.categoryId)) issue('任务分类不存在');
      if ((t.status === 'done') !== (t.completedAt !== null)) issue('任务完成时间不一致');
    }
    for (const r of s.records) {
      if (!tasks.has(r.taskId)) issue('记录关联任务不存在');
      if (
        r.endedAt < r.startedAt ||
        r.segments.some(
          (seg, i) =>
            seg.start < r.startedAt ||
            seg.end > r.endedAt ||
            (i > 0 && seg.start < r.segments[i - 1].end),
        )
      )
        issue('无效记录时间段');
      if (Math.abs(sumSegments(r.segments) - r.durationMs) > 1) issue('记录时长不一致');
    }
    if (s.timer) {
      const t = s.timer;
      if (t.planVersion === 2 && (!t.planMinutes || t.planMinutes < 30))
        issue('自动计划至少需要 30 分钟');
      else if (t.planMinutes !== undefined) {
        if (t.rhythm) issue('计时方式冲突');
        const plan = runningPlan(t)!;
        const minutes = t.phase === 'focus' ? plan.focus[t.cycle] : plan.breaks[t.cycle - 1];
        if (
          !minutes ||
          t.targetMs !== minutes * 60000 ||
          (t.phase !== 'focus' && t.phase !== (minutes === 15 ? 'long' : 'short'))
        )
          issue('计时与任务安排不一致');
      }
      const task = s.tasks.find((x) => x.id === t.taskId && !x.deletedAt);
      if (!task || task.status === 'done') issue('专注任务不可用');
      if ((t.status === 'running') !== (t.anchor !== null)) issue('计时状态不一致');
      if (
        sumSegments(t.segments) > t.targetMs ||
        t.segments.some(
          (seg, i) => seg.start < t.startedAt || (i > 0 && seg.start < t.segments[i - 1].end),
        )
      )
        issue('计时时间段不一致');
      if (
        t.anchor !== null &&
        (t.anchor < t.startedAt ||
          t.anchor > t.checkpoint ||
          t.anchor < (t.segments.at(-1)?.end ?? 0))
      )
        issue('计时锚点不一致');
    }
  });
export type TaskInput = z.infer<typeof taskInputSchema>;
export type Task = z.infer<typeof taskSchema>;
export type Category = z.infer<typeof categorySchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type State = z.infer<typeof stateSchema>;
export type Timer = NonNullable<State['timer']>;
export type FocusRecord = State['records'][number];
export type Segment = z.infer<typeof segmentSchema>;
export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function sumSegments(segments: Segment[]): number {
  return segments.reduce((n, s) => n + s.end - s.start, 0);
}
export function elapsed(t: Timer, now = Date.now()): number {
  return Math.min(
    t.targetMs,
    sumSegments(t.segments) + (t.anchor === null ? 0 : Math.max(0, now - t.anchor)),
  );
}
export function initialState(): State {
  return {
    schemaVersion: 1,
    revision: 0,
    tasks: [],
    records: [],
    timer: null,
    categories: [
      ['study', '学习', '#6786ac'],
      ['project', '项目开发', '#9183ac'],
      ['work', '工作', '#6b9b91'],
      ['life', '生活', '#be9b6e'],
      ['other', '其他', '#8993a3'],
    ].map(([id, name, color]) => ({ id, name, color })),
    settings: {
      showPriority: true,
      taskSort: 'plan',
      theme: 'system',
      clockStyle: 'digital',
      fontSize: 16,
      focusMinutes: 25,
      shortMinutes: 5,
      longMinutes: 15,
      longEvery: 4,
      dailyGoalMinutes: 120,
      notifyFocus: true,
      notifyBreak: true,
      autoFocus: false,
      closeToTray: true,
    },
  };
}
