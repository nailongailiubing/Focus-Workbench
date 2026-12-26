import { resolveTask, truncateSeries, previousDay, forDay, scheduleError, ruleOn } from './repeat';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  State,
  Timer,
  localDate,
  elapsed,
  sumSegments,
  taskInputSchema,
  categorySchema,
  settingsSchema,
  taskSortSchema,
  stateSchema,
} from './model';
import { runningPlan } from './plan';
export type Effect = { type: 'focus-end' | 'break-end'; message: string };
export class Engine {
  constructor(
    public state: State,
    private now: () => number = Date.now,
  ) {}
  private task(id: string) {
    const t = resolveTask(this.state, id);
    if (!t || t.deletedAt) throw Error('任务不存在');
    return t;
  }
  private seal(t: Timer, now: number) {
    if (t.anchor !== null) {
      const end =
        t.anchor +
        Math.min(Math.max(0, now - t.anchor), Math.max(0, t.targetMs - sumSegments(t.segments)));
      if (end > t.anchor) t.segments.push({ start: t.anchor, end });
      t.anchor = null;
    }
    t.checkpoint = now;
  }
  private phase(
    taskId: string,
    phase: Timer['phase'],
    cycle: number,
    now: number,
    running: boolean,
    options: Pick<Timer, 'planMinutes' | 'planVersion' | 'rhythm'>,
  ) {
    const task = this.task(taskId),
      cat = this.state.categories.find((c) => c.id === task.categoryId);
    const key =
      phase === 'focus' ? 'focusMinutes' : phase === 'short' ? 'shortMinutes' : 'longMinutes';
    const { planMinutes, planVersion, rhythm } = options;
    const plan = runningPlan(options);
    const minutes = plan
      ? phase === 'focus'
        ? plan.focus[cycle]
        : plan.breaks[cycle - 1]
      : (rhythm ?? this.state.settings)[key];
    this.state.timer = {
      ...(planMinutes ? { planMinutes, planVersion } : rhythm ? { rhythm } : {}),
      id: randomUUID(),
      taskId,
      taskTitle: task.title,
      categoryId: task.categoryId,
      categoryName: cat?.name ?? '未分类',
      categoryColor: cat?.color ?? '#8993a3',
      phase,
      status: running ? 'running' : 'ready',
      startedAt: now,
      targetMs: minutes * 60000,
      segments: [],
      anchor: running ? now : null,
      checkpoint: now,
      cycle,
    };
  }
  private record(t: Timer, completed: boolean, end: number) {
    end = Math.max(end, t.startedAt, t.segments.at(-1)?.end ?? 0);
    this.seal(t, end);
    const durationMs = sumSegments(t.segments);
    if (durationMs > 0)
      this.state.records.push({
        id: t.id,
        taskId: t.taskId,
        taskTitle: t.taskTitle,
        categoryId: t.categoryId,
        categoryName: t.categoryName,
        categoryColor: t.categoryColor,
        startedAt: t.startedAt,
        endedAt: end,
        durationMs,
        completed,
        segments: structuredClone(t.segments),
      });
  }
  advance(now = this.now()): Effect[] {
    const t = this.state.timer;
    if (!t || t.status !== 'running') return [];
    // A backward system-clock jump pauses instead of creating negative durations.
    if (now < t.checkpoint) {
      this.seal(t, t.checkpoint);
      t.status = 'paused';
      return [];
    }
    if (elapsed(t, now) < t.targetMs) return [];
    const end = (t.anchor ?? now) + Math.max(0, t.targetMs - sumSegments(t.segments));
    if (t.phase === 'focus') {
      this.record(t, true, end);
      const cycle = t.cycle + 1;
      const plan = runningPlan(t);
      if (plan && cycle === plan.focus.length) {
        this.state.timer = null;
        return [
          {
            type: 'focus-end',
            message: `「${t.taskTitle}」计划已结束，已记录 ${plan.work} 分钟专注。`,
          },
        ];
      }
      const longBreak = plan
        ? plan.breaks[cycle - 1] === 15
        : cycle % (t.rhythm ?? this.state.settings).longEvery === 0;
      this.phase(t.taskId, longBreak ? 'long' : 'short', cycle, now, true, t);
      return [{ type: 'focus-end', message: `「${t.taskTitle}」专注已记录，休息一下。` }];
    }
    this.phase(t.taskId, 'focus', t.cycle, now, this.state.settings.autoFocus, t);
    return [
      {
        type: 'break-end',
        message: this.state.settings.autoFocus
          ? '休息结束，新一轮专注已开始。'
          : '休息结束，准备好后开始下一轮。',
      },
    ];
  }
  recover() {
    const t = this.state.timer;
    if (!t || t.status !== 'running') return false;
    this.seal(t, t.checkpoint);
    t.status = 'paused';
    return true;
  }
  checkpoint() {
    const t = this.state.timer;
    if (t?.status === 'running') t.checkpoint = this.now();
  }
  pause() {
    const t = this.state.timer;
    if (t?.status === 'running') {
      this.seal(t, this.now());
      t.status = 'paused';
    }
  }
  act(action: string, payload: unknown) {
    const now = this.now();
    switch (action) {
      case 'task.save': {
        const p = z
          .object({ id: z.string().optional(), data: taskInputSchema })
          .strict()
          .parse(payload);
        const previous = p.id ? this.task(p.id) : undefined;
        if (!p.data.daily || previous?.seriesId) delete p.data.schedule;
        const problem = scheduleError(p.data);
        if (problem) throw Error(problem);
        if (
          previous?.planDate &&
          this.state.timer?.taskId === previous.id &&
          ruleOn(p.data.schedule, previous.planDate) === 0
        )
          throw Error('请先结束当前专注，再移除当天安排');
        if (
          (!previous || previous.planDate !== p.data.planDate) &&
          (!p.data.planDate || p.data.planDate < localDate(new Date(now)))
        )
          throw Error('请在日历中选择今天或以后的日期');
        if (p.data.autoPlan && (p.data.estimateMinutes < 30 || p.data.estimateMinutes > 1440))
          throw Error('自动安排需要 30 至 1440 分钟');
        if (p.data.autoPlan) delete p.data.rhythm;
        if (p.data.categoryId && !this.state.categories.some((c) => c.id === p.data.categoryId))
          throw Error('分类不存在');
        if (previous?.daily && (!p.data.daily || previous.planDate !== p.data.planDate))
          throw Error('请通过删除选项停止重复');
        if (p.data.daily) {
          const day = p.data.planDate;
          if (!day || (!previous?.daily && day < localDate(new Date(now))))
            throw Error('请选择今天或之后的开始日期');
          if (p.data.repeatUntil && p.data.repeatUntil < day)
            throw Error('重复结束日不能早于开始日');
          p.data.dueDate = null;
          if (previous?.seriesId) p.data.repeatUntil = previous.repeatUntil;
          if (previous?.daily && !previous.seriesId && previous.repeatUntil !== p.data.repeatUntil)
            throw Error('请通过删除选项调整重复范围');
        } else p.data.repeatUntil = null;
        if (previous) {
          const t = previous;
          if (this.state.timer?.taskId === t.id && p.data.status === 'done')
            throw Error('请先结束当前专注，再完成任务');
          // A change to the weekly pattern must not rewrite earlier statistics.
          if (
            t.daily &&
            !t.seriesId &&
            t.planDate! < localDate(new Date(now)) &&
            JSON.stringify(t.schedule) !== JSON.stringify(p.data.schedule)
          ) {
            const until = previousDay(localDate(new Date(now)));
            if (t.previousRules?.at(-1)?.until !== until) {
              (t.previousRules ??= []).push({
                until,
                schedule: t.schedule,
                autoPlan: t.autoPlan,
                rhythm: t.rhythm,
                estimateMinutes: t.estimateMinutes,
              });
            }
          }
          Object.assign(t, p.data, {
            schedule: p.data.schedule,
            rhythm: p.data.rhythm,
            completedAt: p.data.status === 'done' ? (t.completedAt ?? now) : null,
          });
        } else
          this.state.tasks.push({
            ...p.data,
            id: randomUUID(),
            createdAt: now,
            completedAt: p.data.status === 'done' ? now : null,
            deletedAt: null,
            order: Math.max(0, ...this.state.tasks.map((t) => t.order)) + 1,
          });
        break;
      }
      case 'task.toggle': {
        const t = this.task(z.string().parse(payload));
        if (this.state.timer?.taskId === t.id) throw Error('请先结束当前专注，再修改完成状态');
        t.status = t.status === 'done' ? 'todo' : 'done';
        t.completedAt = t.status === 'done' ? now : null;
        break;
      }
      case 'task.deleteFuture':
      case 'task.delete': {
        const t = this.task(z.string().parse(payload));
        if (this.state.timer?.taskId === t.id) throw Error('请先结束当前专注，再删除任务');
        if (action === 'task.deleteFuture' && t.daily && t.planDate) {
          if (t.planDate < localDate(new Date(now))) throw Error('请在今日或未来的日历里停止重复');
          truncateSeries(this.state, t, t.seriesId ? previousDay(t.planDate) : t.planDate, now);
        }
        t.deletedAt = now;
        break;
      }
      case 'task.reorder': {
        const p = z.object({ id: z.string(), otherId: z.string() }).strict().parse(payload);
        const a = this.task(p.id),
          b = this.task(p.otherId);
        [a.order, b.order] = [b.order, a.order];
        break;
      }
      case 'category.save': {
        const p = categorySchema.parse(payload);
        if (this.state.categories.some((c) => c.id !== p.id && c.name === p.name))
          throw Error('已有同名分类');
        const c = this.state.categories.find((c) => c.id === p.id);
        if (c) Object.assign(c, p);
        else this.state.categories.push(p);
        break;
      }
      case 'category.delete': {
        const id = z.string().parse(payload);
        this.state.categories = this.state.categories.filter((c) => c.id !== id);
        for (const t of this.state.tasks) if (t.categoryId === id) t.categoryId = null;
        break;
      }
      case 'tasks.sort': {
        const by = taskSortSchema.parse(payload);
        if (by === 'priority' && !this.state.settings.showPriority) throw Error('任务优先级已关闭');
        this.state.settings.taskSort = by;
        break;
      }
      case 'settings.save': {
        this.state.settings = settingsSchema.parse(payload);
        break;
      }
      case 'timer.start': {
        const id = z.string().parse(payload);
        if (this.state.timer) throw Error('请先结束当前计时');
        const stored = this.task(id);
        const t = forDay(stored, this.state.settings);
        if (!t) throw Error('这一天未安排任务');
        if (t.status === 'done') throw Error('已完成的任务不能开始专注');
        if (t.autoPlan && t.estimateMinutes < 30)
          throw Error('请先编辑任务：自动安排至少需要 30 分钟，也可切换为手动模式');
        stored.status = 'doing';
        this.phase(
          id,
          'focus',
          0,
          now,
          true,
          t.autoPlan ? { planMinutes: t.estimateMinutes, planVersion: 2 } : { rhythm: t.rhythm },
        );
        break;
      }
      case 'timer.pause':
        this.pause();
        break;
      case 'timer.resume': {
        const t = this.state.timer;
        if (t && t.status !== 'running') {
          if (now < Math.max(t.startedAt, t.segments.at(-1)?.end ?? 0))
            throw Error('系统时间发生回拨，请校准系统时间后继续，或结束本次计时');
          t.status = 'running';
          t.anchor = now;
          t.checkpoint = now;
          if (t.segments.length === 0) t.startedAt = now;
        }
        break;
      }
      case 'timer.stop': {
        const t = this.state.timer;
        if (t?.phase === 'focus') this.record(t, false, now);
        this.state.timer = null;
        break;
      }
      case 'timer.skip': {
        const t = this.state.timer;
        if (!t || t.phase === 'focus') throw Error('当前不是休息阶段');
        this.phase(t.taskId, 'focus', t.cycle, now, false, t);
        break;
      }
      default:
        throw Error('不支持的操作');
    }
    stateSchema.parse(this.state);
  }
}
