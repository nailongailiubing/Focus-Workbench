import { ScheduleEditor } from './ScheduleEditor';
import { scheduleError } from '../../core/repeat';
import { useState } from 'react';
import { X, Repeat2, CalendarCheck, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { Category, Task, TaskInput, Settings, Rhythm, localDate } from '../../core/model';
import { PlanPreview } from './PlanPreview';
const fields = [
  { key: 'focusMinutes', name: '每轮专注（分钟）', max: 180 },
  { key: 'shortMinutes', name: '短休息（分钟）', max: 60 },
  { key: 'longMinutes', name: '长休息（分钟）', max: 120 },
  { key: 'longEvery', name: '每几轮长休息', max: 12 },
] as const;
function values(r: Rhythm) {
  return {
    focusMinutes: String(r.focusMinutes),
    shortMinutes: String(r.shortMinutes),
    longMinutes: String(r.longMinutes),
    longEvery: String(r.longEvery),
  };
}
export function TaskEditor({
  task,
  onSeries,
  categories,
  settings,
  active,
  date,
  onClose,
  onSave,
}: {
  task?: Task;
  onSeries?: () => void;
  categories: Category[];
  settings: Settings;
  active: boolean;
  date: string | null;
  onClose: () => void;
  onSave: (data: TaskInput, id?: string) => Promise<boolean>;
}) {
  const [data, setData] = useState<TaskInput>(
    task
      ? {
          daily: task.daily,
          schedule: task.schedule,
          repeatUntil: task.repeatUntil,
          title: task.title,
          notes: task.notes,
          categoryId: task.categoryId,
          priority: task.priority,
          planDate: task.planDate,
          dueDate: task.dueDate,
          estimateMinutes: task.estimateMinutes,
          autoPlan: task.autoPlan ?? false,
          status: task.status,
        }
      : {
          title: '',
          notes: '',
          categoryId: categories[0]?.id ?? null,
          priority: null,
          planDate: date,
          dueDate: null,
          estimateMinutes: 60,
          autoPlan: true,
          status: 'todo',
        },
  );
  const series = !!data.daily && !task?.seriesId;
  const [more, setMore] = useState(!!task?.notes);
  const [saving, setSaving] = useState(false);
  const [minutes, setMinutes] = useState(String(data.estimateMinutes));
  const [manual, setManual] = useState(() => values(task?.rhythm ?? settings));
  const [custom, setCustom] = useState(!!task?.rhythm);
  const invalidField = fields.find(
    ({ key, max }) =>
      !Number.isInteger(Number(manual[key])) ||
      Number(manual[key]) < 1 ||
      Number(manual[key]) > max,
  );
  const estimate = Number(minutes);
  const scheduleProblem = data.daily ? scheduleError(data) : '';
  const problem = !data.title.trim()
    ? '请填写任务名称'
    : data.daily && (!data.planDate || (data.repeatUntil && data.repeatUntil < data.planDate))
      ? '请选择有效的重复日期'
      : scheduleProblem
        ? scheduleProblem
        : data.autoPlan
          ? !Number.isInteger(estimate) || estimate < 30 || estimate > 1440
            ? '总时间需为 30–1440 的整数'
            : ''
          : invalidField
            ? invalidField.name + '请填 1–' + invalidField.max + ' 的整数'
            : !Number.isInteger(estimate) || estimate < 0 || estimate > 100000
              ? '预计耗时需为 0–100000 的整数'
              : '';
  const today = localDate();
  const historical = !!task?.planDate && task.planDate < today && task.planDate === data.planDate;
  function set<K extends keyof TaskInput>(k: K, v: TaskInput[K]) {
    setData((d) => ({ ...d, [k]: v }));
  }
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-dialog-title"
        className={'modal task-editor' + (series ? ' has-schedule' : '')}
      >
        <header>
          <div>
            <h2 id="task-dialog-title">{task ? '编辑任务' : '新建任务'}</h2>
          </div>
          <button className="icon-button" aria-label="关闭" onClick={onClose}>
            <X size={20} />
          </button>
        </header>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (problem || saving) return;
            const rhythm =
              !data.autoPlan && custom
                ? {
                    focusMinutes: Number(manual.focusMinutes),
                    shortMinutes: Number(manual.shortMinutes),
                    longMinutes: Number(manual.longMinutes),
                    longEvery: Number(manual.longEvery),
                  }
                : undefined;
            setSaving(true);
            if (
              await onSave(
                {
                  ...data,
                  schedule: data.daily ? data.schedule : undefined,
                  rhythm,
                  estimateMinutes: estimate,
                },
                task?.id,
              )
            )
              onClose();
            setSaving(false);
          }}
        >
          <div className="editor-layout">
            <div className="editor-main">
              <div className="repeat-choice">
                <div role="group" aria-label="任务类型" className="segmented">
                  <button
                    type="button"
                    disabled={!!task?.daily}
                    aria-pressed={!data.daily}
                    className={!data.daily ? 'selected' : ''}
                    onClick={() => set('daily', false)}
                  >
                    <CalendarCheck size={16} />
                    一次性
                  </button>
                  <button
                    type="button"
                    disabled={historical && !task?.daily}
                    aria-pressed={!!data.daily}
                    className={data.daily ? 'selected' : ''}
                    onClick={() => set('daily', true)}
                  >
                    <Repeat2 size={17} />
                    长期任务
                  </button>
                </div>
                {data.daily && task?.daily && (
                  <span>
                    {task?.seriesId ? (
                      onSeries ? (
                        <button type="button" className="text-button" onClick={onSeries}>
                          编辑整个系列
                        </button>
                      ) : (
                        '只编辑当天，其他日期不变'
                      )
                    ) : (
                      '同步至还未单独操作的日期'
                    )}
                  </span>
                )}
              </div>
              <label>
                <input
                  autoFocus
                  aria-label="任务名称"
                  className="title-input"
                  required
                  maxLength={200}
                  placeholder="例如：复习概率论第三章"
                  value={data.title}
                  onChange={(e) => set('title', e.target.value)}
                />
              </label>
              <div className="form-grid">
                <label>
                  {data.daily && !task?.seriesId ? '开始日期' : '计划日期'}
                  <input
                    type="date"
                    min={historical ? undefined : today}
                    required={!task || task.planDate !== null}
                    readOnly={!task || !!task.daily}
                    value={data.planDate ?? ''}
                    onChange={(e) => set('planDate', e.target.value || null)}
                  />
                </label>
                <label>
                  {data.autoPlan
                    ? series
                      ? '默认总时间（含休息）'
                      : '总时间（含休息）'
                    : '预计耗时'}
                  <div className="minute-box">
                    <input
                      type="number"
                      aria-label={data.autoPlan ? '总时间（含休息，分钟）' : '预计耗时（分钟）'}
                      min={data.autoPlan ? 30 : 0}
                      max={data.autoPlan ? 1440 : 100000}
                      required={!!data.autoPlan}
                      placeholder={data.autoPlan ? '至少 30 分钟' : '可不填'}
                      value={minutes}
                      onChange={(e) => setMinutes(e.target.value)}
                    />
                    <span>分钟</span>
                  </div>
                </label>
                <label className={settings.showPriority ? undefined : 'whole-row'}>
                  分类
                  <select
                    aria-label="分类"
                    value={data.categoryId ?? ''}
                    onChange={(e) => set('categoryId', e.target.value || null)}
                  >
                    <option value="">未分类</option>
                    {categories.map((c) => (
                      <option value={c.id} key={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                {settings.showPriority && (
                  <label>
                    优先级（可选）
                    <select
                      aria-label="优先级"
                      value={data.priority ?? ''}
                      onChange={(e) =>
                        set('priority', (e.target.value || null) as TaskInput['priority'])
                      }
                    >
                      <option value="">不设置</option>
                      <option value="low">低优先级</option>
                      <option value="medium">中优先级</option>
                      <option value="high">高优先级</option>
                    </select>
                  </label>
                )}
              </div>{' '}
              <div className="plan-choice">
                <label>
                  <input
                    type="checkbox"
                    checked={!!data.autoPlan}
                    onChange={(e) => set('autoPlan', e.target.checked)}
                  />
                  自动安排专注和休息
                </label>
                {active && <span>下次启动生效</span>}
              </div>
              {data.autoPlan ? (
                <PlanPreview minutes={Number(minutes)} />
              ) : (
                <div className="manual-plan">
                  <div className="plan-summary">
                    <strong>{custom ? '本任务专属节奏' : '使用默认节奏'}</strong>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => {
                        setManual(values(settings));
                        setCustom(false);
                      }}
                    >
                      恢复默认
                    </button>
                  </div>
                  <div className="manual-grid">
                    {fields.map(({ key, name, max }) => (
                      <label key={key}>
                        {name}
                        <input
                          type="number"
                          min={1}
                          max={max}
                          required
                          value={manual[key]}
                          onChange={(e) => {
                            setManual({ ...manual, [key]: e.target.value });
                            setCustom(true);
                          }}
                        />
                      </label>
                    ))}
                  </div>
                  <span>按以上时长循环，预计耗时仅用于计划。</span>
                </div>
              )}
              <button
                type="button"
                aria-label="更多选项"
                aria-expanded={more}
                className="more-toggle"
                onClick={() => setMore(!more)}
              >
                <SlidersHorizontal size={16} />
                更多选项
                <span>
                  {data.daily ? data.repeatUntil || '重复截止' : data.dueDate || '截止日期'} ·{' '}
                  {{ todo: '待开始', doing: '进行中', done: '已完成' }[data.status]} ·{' '}
                  {data.notes ? '已写备注' : '备注'}
                </span>
                <ChevronDown size={17} />
              </button>
              {more && (
                <div className="editor-more">
                  <div className="form-grid">
                    {' '}
                    {data.daily ? (
                      <label>
                        重复至（可选）
                        <input
                          type="date"
                          aria-label="重复至"
                          min={data.planDate ?? today}
                          readOnly={!!task?.daily}
                          value={data.repeatUntil ?? ''}
                          onChange={(e) => set('repeatUntil', e.target.value || null)}
                        />
                      </label>
                    ) : (
                      <label>
                        截止日期
                        <input
                          type="date"
                          value={data.dueDate ?? ''}
                          onChange={(e) => set('dueDate', e.target.value || null)}
                        />
                      </label>
                    )}
                    <label>
                      状态
                      <select
                        aria-label="状态"
                        value={data.status}
                        onChange={(e) => set('status', e.target.value as TaskInput['status'])}
                      >
                        <option value="todo">待开始</option>
                        <option value="doing">进行中</option>
                        <option value="done">已完成</option>
                      </select>
                    </label>
                  </div>{' '}
                  <label>
                    备注
                    <textarea
                      rows={2}
                      maxLength={10000}
                      placeholder="记录资料、思路，或完成标准…"
                      value={data.notes}
                      onChange={(e) => set('notes', e.target.value)}
                    />
                  </label>
                  {task && (
                    <p className="muted small">
                      创建于 {new Date(task.createdAt).toLocaleString('zh-CN')}
                    </p>
                  )}
                </div>
              )}{' '}
            </div>{' '}
            {data.daily && !task?.seriesId && (
              <ScheduleEditor
                task={data}
                defaultMinutes={data.autoPlan ? minutes : manual.focusMinutes}
                onChange={(s) => set('schedule', s)}
              />
            )}
          </div>{' '}
          <footer>
            {task && !task.daily && (
              <button type="button" className="text-button" onClick={() => set('planDate', today)}>
                安排到今天
              </button>
            )}
            <span className="spacer" />
            <span className="form-problem" aria-live="polite">
              {problem}
            </span>
            <button type="button" className="secondary" onClick={onClose}>
              取消
            </button>
            <button className="primary" disabled={saving || !!problem}>
              {saving ? '保存中…' : '保存任务'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
