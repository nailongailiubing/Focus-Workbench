import { Plus, X } from 'lucide-react';
import { localDate, type Schedule, type TaskInput } from '../../core/model';
import { weekdays } from '../../core/repeat';

type Props = {
  task: TaskInput;
  defaultMinutes: string;
  onChange: (value: Schedule | undefined) => void;
};
export function ScheduleEditor({ task, defaultMinutes, onChange }: Props) {
  const { week, dates } = task.schedule ?? { week: Array<number | null>(7).fill(null), dates: [] };
  const auto = task.autoPlan;
  const start = task.planDate && task.planDate > localDate() ? task.planDate : localDate();
  const max = auto ? 1440 : 180;
  const min = auto ? 30 : 1;
  function update(next: (number | null)[], list = dates) {
    onChange(
      !list.length && next.every((v) => v === null) ? undefined : { week: next, dates: list },
    );
  }
  const toggle = (i: number) => update(week.map((v, j) => (i === j ? (v === 0 ? null : 0) : v)));
  const options = [
    { name: '每天', days: 7 },
    { name: '工作日', days: 5 },
    { name: '仅指定日期', days: 0 },
  ];
  const minutesField = (value: number | null, name: string, set: (n: number | null) => void) => (
    <input
      type="number"
      aria-label={name + '时长'}
      min={min}
      max={max}
      placeholder={defaultMinutes || '默认'}
      value={value ?? ''}
      onChange={(e) => set(e.target.value === '' ? null : Number(e.target.value) || null)}
    />
  );
  function addDate() {
    const d = new Date(start + 'T12:00:00');
    while (dates.some((row) => row.day === localDate(d))) d.setDate(d.getDate() + 1);
    const day = localDate(d);
    return [
      ...dates,
      { day: task.repeatUntil && day > task.repeatUntil ? '' : day, minutes: null },
    ];
  }
  return (
    <section className="schedule-box" aria-label="长期安排">
      <div className="schedule-top">
        <b>重复日期</b>
        <div className="segmented">
          {options.map((opt) => (
            <button
              type="button"
              key={opt.name}
              className={week.every((v, i) => (v !== 0) === i < opt.days) ? 'selected' : ''}
              onClick={() =>
                update(
                  week.map((v, i) => (i < opt.days ? v || null : 0)),
                  !opt.days && !dates.length ? addDate() : dates,
                )
              }
            >
              {opt.name}
            </button>
          ))}
        </div>
      </div>
      <div className="week-grid">
        {weekdays.map((day, i) => (
          <div key={day}>
            <button type="button" aria-pressed={week[i] !== 0} onClick={() => toggle(i)}>
              {day}
            </button>
            {week[i] !== 0 ? (
              minutesField(week[i], day, (m) => update(week.map((v, j) => (i === j ? m : v))))
            ) : (
              <span>休</span>
            )}
          </div>
        ))}
      </div>
      <div className="schedule-note">
        {auto ? '每天总时间（含休息）' : '每轮专注时间'} · 分钟，留空沿用默认值
      </div>
      {dates.map((row, i) => (
        <div className="date-rule" key={i}>
          <input
            type="date"
            aria-label={'指定日期 ' + (i + 1)}
            required
            min={start}
            readOnly={!!row.day && row.day < start}
            max={task.repeatUntil || undefined}
            value={row.day}
            onChange={(e) =>
              update(
                week,
                dates.map((v, j) => (i === j ? { ...v, day: e.target.value } : v)),
              )
            }
          />
          {minutesField(row.minutes, '指定日期 ' + (i + 1) + ' ', (m) =>
            update(
              week,
              dates.map((v, j) => (i === j ? { ...v, minutes: m } : v)),
            ),
          )}
          <span>分钟</span>
          <button
            type="button"
            className="icon-button"
            aria-label={'移除日期 ' + (i + 1)}
            onClick={() =>
              update(
                week,
                dates.filter((_, j) => i !== j),
              )
            }
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="text-button add-exception"
        onClick={() => update(week, addDate())}
      >
        <Plus size={16} />
        指定日期与时长
      </button>
    </section>
  );
}
