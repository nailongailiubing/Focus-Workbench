import { useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, ChevronDown, X } from 'lucide-react';
import { localDate, type Schedule, type TaskInput } from '../../core/model';
import { weekdays, weekdayIndex } from '../../core/repeat';

type Props = {
  task: TaskInput;
  defaultMinutes: string;
  onChange: (value: Schedule | undefined) => void;
};
function monthAfter(month: string, delta: number) {
  const start = new Date(month + '-01T12:00:00');
  start.setMonth(start.getMonth() + delta);
  return localDate(start).slice(0, 7);
}
function DateGrid({
  start,
  end,
  selected,
  toggle,
}: {
  start: string;
  end?: string | null;
  selected: Set<string>;
  toggle: (day: string) => void;
}) {
  const min = start.slice(0, 7),
    max = end?.slice(0, 7) || '9999-12';
  const [view, show] = useState(
    () =>
      Array.from(selected)
        .sort()
        .find((d) => d >= start)
        ?.slice(0, 7) ?? min,
  );
  const month = view < min ? min : view > max ? max : view;
  const first = month + '-01';
  const d = new Date(first + 'T12:00:00');
  const year = d.getFullYear(),
    m = d.getMonth() + 1;
  const count = new Date(year, m, 0).getDate();
  const today = localDate();
  return (
    <div className="date-picker" role="group" aria-label="选择多个日期">
      <div className="month-nav">
        <button
          type="button"
          className="icon-button"
          aria-label="上个月"
          disabled={month <= min}
          onClick={() => show(monthAfter(month, -1))}
        >
          <ChevronLeft size={18} />
        </button>
        <b aria-live="polite">
          {year} 年 {m} 月
        </b>
        <button
          type="button"
          className="icon-button"
          aria-label="下个月"
          disabled={month >= max}
          onClick={() => show(monthAfter(month, 1))}
        >
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="month-days">
        {weekdays.map((day) => (
          <span key={day}>{day.slice(1)}</span>
        ))}
        {Array.from({ length: count }, (_, i) => {
          const day = month + '-' + String(i + 1).padStart(2, '0');
          return (
            <button
              type="button"
              key={day}
              aria-label={day}
              aria-pressed={selected.has(day)}
              aria-current={day === today ? 'date' : undefined}
              disabled={
                day < start || (!!end && day > end) || (selected.size >= 4096 && !selected.has(day))
              }
              style={i === 0 ? { gridColumnStart: weekdayIndex(first) + 1 } : undefined}
              onClick={() => toggle(day)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ScheduleEditor({ task, defaultMinutes, onChange }: Props) {
  const { week, dates } = task.schedule ?? { week: Array<number | null>(7).fill(null), dates: [] };
  const only = week.every((v) => v === 0);
  const [exceptions, open] = useState(dates.length > 0);
  const [details, expand] = useState(false);
  const auto = task.autoPlan;
  const today = localDate();
  const start = task.planDate && task.planDate > today ? task.planDate : today;
  const selected = new Set(dates.map((d) => d.day));
  const invalid = dates.some(
    (d) => (d.day < start && d.day >= today) || (!!task.repeatUntil && d.day > task.repeatUntil),
  );
  const showDates = only || exceptions || invalid;
  function update(next: Schedule['week'], list = dates) {
    onChange(
      !list.length && next.every((v) => v === null) ? undefined : { week: next, dates: list },
    );
  }
  function toggle(day: string) {
    if (selected.has(day))
      update(
        week,
        dates.filter((d) => d.day !== day),
      );
    else
      update(
        week,
        [...dates, { day, minutes: null }].sort((a, b) => a.day.localeCompare(b.day)),
      );
  }
  function field(value: number | null, label: string, write: (n: number | null) => void) {
    return (
      <input
        type="number"
        aria-label={label + '时长'}
        min={auto ? 30 : 1}
        max={auto ? 1440 : 180}
        placeholder={defaultMinutes || '默认'}
        value={value ?? ''}
        onChange={(e) => write(e.target.value === '' ? null : Number(e.target.value) || null)}
      />
    );
  }
  const hint =
    (auto ? '每日总时间' : '每轮专注') + ' · 留空用默认值 ' + (defaultMinutes || '—') + ' 分钟';
  return (
    <section className="schedule-box" aria-label="长期安排">
      <b>重复日期</b>
      <div className="segmented">
        {(['每天', '工作日', '仅指定日期'] as const).map((name, index) => {
          const n = [7, 5, 0][index];
          const active = week.every((v, i) => (v !== 0) === i < n);
          return (
            <button
              type="button"
              key={name}
              className={active ? 'selected' : ''}
              aria-pressed={active}
              onClick={() => {
                update(week.map((v, i) => (i < n ? v || null : 0)));
                open(dates.length > 0);
              }}
            >
              {name}
            </button>
          );
        })}
      </div>
      {!only && (
        <>
          <div className="week-grid">
            {weekdays.map((day, i) => (
              <div key={day}>
                <button
                  type="button"
                  aria-pressed={week[i] !== 0}
                  onClick={() => update(week.map((v, j) => (i === j ? (v === 0 ? null : 0) : v)))}
                >
                  {day}
                </button>
                {week[i] === 0 ? (
                  <span>休</span>
                ) : (
                  field(week[i], day, (n) => update(week.map((v, j) => (i === j ? n : v))))
                )}
              </div>
            ))}
          </div>
          <div className="schedule-note">{hint}</div>
          <button
            type="button"
            className="text-button add-exception"
            aria-expanded={showDates}
            onClick={() => open(!exceptions)}
          >
            <CalendarPlus size={17} />
            指定日期与时长{!showDates && dates.length ? ' · ' + dates.length + ' 天' : ''}
          </button>
        </>
      )}
      {showDates && (
        <>
          <DateGrid start={start} end={task.repeatUntil} selected={selected} toggle={toggle} />
          <div className="date-summary">
            <span aria-live="polite">
              {dates.length
                ? '已选 ' +
                  dates.length +
                  ' 天' +
                  (new Set(dates.map((d) => d.day.slice(0, 7))).size > 1 ? '（跨月）' : '')
                : '点击日期，可多选'}
            </span>
            {!!dates.length && (
              <>
                <button type="button" className="text-button" onClick={() => update(week, [])}>
                  清空
                </button>
                <button
                  type="button"
                  className="text-button"
                  aria-expanded={details || invalid}
                  onClick={() => expand(!details)}
                >
                  分日时长
                  <ChevronDown size={16} />
                </button>
              </>
            )}
          </div>
          {!!dates.length && (details || invalid) && (
            <>
              <div className="schedule-note">{hint}</div>
              <div className="date-list">
                {dates.map(({ day, minutes }, i) => (
                  <div key={day} className="date-rule">
                    <span>
                      {day} · {weekdays[weekdayIndex(day)]}
                    </span>
                    {field(minutes, '指定日期 ' + (i + 1) + ' ', (n) =>
                      update(
                        week,
                        dates.map((d) => (d.day === day ? { day, minutes: n } : d)),
                      ),
                    )}
                    <span>分钟</span>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={'移除 ' + day}
                      onClick={() => toggle(day)}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
