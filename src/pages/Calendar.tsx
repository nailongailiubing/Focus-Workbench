import { tasksOn } from '../../core/repeat';
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { State, Task, localDate } from '../../core/model';
import { Act, TaskList } from '../components/TaskList';

function offset(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export function CalendarPage({
  state,
  act,
  onEdit,
  onDelete,
  onAdd,
  selected,
  onSelect,
  today,
}: {
  state: State;
  act: Act;
  onEdit: (t: Task) => void;
  onDelete: (t: Task) => void;
  onAdd: (date: string) => void;
  selected: string;
  onSelect: (date: string) => void;
  today: string;
}) {
  const [mode, setMode] = useState<'month' | 'week'>('month');
  const cursor = new Date(selected + 'T12:00:00');
  const tomorrow = localDate(offset(new Date(today + 'T12:00:00'), 1));
  const first = new Date(cursor);
  if (mode === 'month') first.setDate(1);
  const start = offset(first, -((first.getDay() + 6) % 7));
  const days = Array.from({ length: mode === 'month' ? 42 : 7 }, (_, i) => offset(start, i));
  const tasks = tasksOn(
    state,
    days.map((d) => localDate(d)),
  ).sort((a, b) => a.order - b.order);
  const limit = mode === 'week' ? 8 : 2;
  function shift(n: number) {
    const d = new Date(cursor);
    if (mode === 'month') {
      d.setDate(1);
      d.setMonth(d.getMonth() + n);
    } else d.setDate(d.getDate() + n * 7);
    onSelect(localDate(d) < today ? today : localDate(d));
  }
  const currentPeriod =
    mode === 'month' ? selected.slice(0, 7) === today.slice(0, 7) : localDate(start) <= today;
  return (
    <>
      <div className="calendar-toolbar">
        <div className="inline">
          <button
            className="icon-button"
            disabled={currentPeriod}
            aria-label="上一周期"
            onClick={() => shift(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <h2>
            {cursor.getFullYear()} 年 {cursor.getMonth() + 1} 月
          </h2>
          <button className="icon-button" aria-label="下一周期" onClick={() => shift(1)}>
            <ChevronRight size={18} />
          </button>
          <button className="secondary" onClick={() => onSelect(today)}>
            今天
          </button>
          <button className="secondary" onClick={() => onSelect(tomorrow)}>
            明天
          </button>
        </div>
        <div className="segmented">
          <button className={mode === 'month' ? 'selected' : ''} onClick={() => setMode('month')}>
            月视图
          </button>
          <button className={mode === 'week' ? 'selected' : ''} onClick={() => setMode('week')}>
            周视图
          </button>
        </div>
      </div>
      <section className="calendar card">
        <div className="calendar-selection">
          <strong>
            {selected}
            {selected === today ? ' · 今天' : selected === tomorrow ? ' · 明天' : ''}
          </strong>
          <button className="primary" onClick={() => onAdd(selected)}>
            <Plus size={17} />
            添加任务
          </button>
        </div>
        <div className="weekdays">
          {['一', '二', '三', '四', '五', '六', '日'].map((d) => (
            <span key={d}>周{d}</span>
          ))}
        </div>
        <div className={`calendar-grid ${mode}`}>
          {days.map((d) => {
            const day = localDate(d);
            const items = tasks.filter((t) => t.planDate === day);
            const past = day < today;
            return (
              <div className="day-cell" key={day}>
                <button
                  disabled={past}
                  aria-label={`选择 ${day}`}
                  aria-pressed={selected === day}
                  className={`calendar-day ${selected === day ? 'chosen' : ''} ${day === today ? 'today' : ''} ${d.getMonth() !== cursor.getMonth() ? 'outside' : ''}`}
                  onClick={() => onSelect(day)}
                >
                  <span className="day-number">{d.getDate()}</span>
                  <span className="day-items">
                    {items.slice(0, limit).map((t) => (
                      <span
                        key={t.id}
                        className={`calendar-task ${t.status === 'done' ? 'done' : t.dueDate && t.dueDate < today ? 'overdue' : ''}`}
                      >
                        {t.status === 'done' ? '✓ ' : ''}
                        {t.daily ? '↻ ' : ''}
                        {t.title}
                      </span>
                    ))}
                    {items.length > limit && (
                      <span className="more-tasks">还有 {items.length - limit} 项</span>
                    )}
                  </span>
                </button>
                {!past && (
                  <button
                    className="day-add"
                    title={`为 ${day} 添加任务`}
                    aria-label={`为 ${day} 添加任务`}
                    onClick={() => {
                      onSelect(day);
                      onAdd(day);
                    }}
                  >
                    <Plus size={16} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <section className="card calendar-details">
        <div className="section-heading">
          <h2>{selected} 的计划</h2>
        </div>
        <TaskList
          tasks={tasks.filter((t) => t.planDate === selected)}
          state={state}
          act={act}
          onEdit={onEdit}
          onDelete={onDelete}
          onAdd={() => onAdd(selected)}
          reorder
        />
      </section>
    </>
  );
}
