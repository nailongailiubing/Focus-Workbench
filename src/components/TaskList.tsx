import {
  Repeat2,
  ArrowDown,
  ArrowUp,
  Check,
  Pencil,
  Play,
  Trash2,
  ListTodo,
  CalendarDays,
} from 'lucide-react';
import { State, Task, localDate } from '../../core/model';
import { actualMs, formatDuration } from '../../core/stats';
export type Act = (action: string, payload?: unknown) => Promise<boolean>;
export function TaskList({
  tasks,
  state,
  act,
  onEdit,
  onDelete,
  onAdd,
  reorder = false,
}: {
  tasks: Task[];
  state: State;
  act: Act;
  onEdit: (t: Task) => void;
  onDelete: (t: Task) => void;
  onAdd: () => void;
  reorder?: boolean;
}) {
  if (!tasks.length)
    return (
      <div className="empty">
        <div className="empty-icon">
          <ListTodo size={28} />
        </div>
        <h3>暂无任务</h3>
        <button className="secondary" onClick={onAdd}>
          添加任务
        </button>
      </div>
    );
  return (
    <div className="task-list">
      {tasks.map((t, i) => {
        const cat = state.categories.find((c) => c.id === t.categoryId),
          late = t.dueDate && t.dueDate < localDate() && t.status !== 'done',
          active = state.timer?.taskId === t.id,
          actual = actualMs(state, t.id);
        return (
          <article
            key={t.id}
            className={`task-row ${t.status === 'done' ? 'completed' : ''} ${active ? 'active-task' : ''}`}
          >
            <button
              className={`check-button ${t.status === 'done' ? 'checked' : ''}`}
              aria-label={`${t.status === 'done' ? '重新打开' : '完成'} ${t.title}`}
              onClick={() => act('task.toggle', t.id)}
            >
              {t.status === 'done' && <Check size={14} />}
            </button>
            <div className="task-body">
              <button className="task-title" onClick={() => onEdit(t)}>
                {t.title}
              </button>
              <div className="task-meta">
                {t.daily && (
                  <span className="daily-badge">
                    <Repeat2 size={15} />
                    {(t.schedule ??
                    (t.seriesId && state.tasks.find((r) => r.id === t.seriesId)?.schedule))
                      ? '长期'
                      : '每天'}
                  </span>
                )}
                <span className="category-label">
                  <i style={{ background: cat?.color ?? '#8993a3' }} />
                  {cat?.name ?? '未分类'}
                </span>
                {state.settings.showPriority && t.priority && (
                  <span className={`priority ${t.priority}`}>
                    {{ low: '低', medium: '中', high: '高' }[t.priority]}优先级
                  </span>
                )}
                {t.estimateMinutes > 0 && (
                  <span>
                    {t.autoPlan ? '共' : '预计'} {t.estimateMinutes} 分钟
                    {t.autoPlan ? '（含休息）' : ''}
                  </span>
                )}
                {!t.autoPlan && t.rhythm && <span>每轮 {t.rhythm.focusMinutes} 分钟</span>}
                {t.planDate && t.planDate !== localDate() && <span>计划 {t.planDate}</span>}
                {actual > 0 && <span>已投入 {formatDuration(actual)}</span>}
                {t.dueDate && (
                  <span className={late ? 'late' : ''}>
                    <CalendarDays size={12} />
                    {`${t.dueDate.slice(5)} 截止${late ? ' · 逾期' : ''}`}
                  </span>
                )}
              </div>
            </div>
            <span className={`status ${t.status}`}>
              {active
                ? state.timer?.status === 'paused'
                  ? '已暂停'
                  : state.timer?.phase !== 'focus'
                    ? '休息中'
                    : state.timer?.status === 'ready'
                      ? '待继续'
                      : '专注中'
                : { todo: '待开始', doing: '进行中', done: '已完成' }[t.status]}
            </span>
            <div className="row-actions">
              {reorder && (
                <div className="move-buttons">
                  <button
                    aria-label={`上移 ${t.title}`}
                    disabled={i === 0}
                    onClick={() => act('task.reorder', { id: t.id, otherId: tasks[i - 1].id })}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    aria-label={`下移 ${t.title}`}
                    disabled={i === tasks.length - 1}
                    onClick={() => act('task.reorder', { id: t.id, otherId: tasks[i + 1].id })}
                  >
                    <ArrowDown size={13} />
                  </button>
                </div>
              )}
              <button
                className="icon-button"
                aria-label={`编辑 ${t.title}`}
                onClick={() => onEdit(t)}
              >
                <Pencil size={15} />
              </button>
              <button
                className="icon-button danger-hover"
                aria-label={`删除 ${t.title}`}
                onClick={() => onDelete(t)}
              >
                <Trash2 size={15} />
              </button>
              {t.status !== 'done' && (
                <button
                  className="start-task"
                  title={state.timer ? '请先结束当前计时' : '开始专注'}
                  disabled={!!state.timer}
                  aria-label={`专注 ${t.title}`}
                  onClick={() => act('timer.start', t.id)}
                >
                  <Play size={13} fill="currentColor" />
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
