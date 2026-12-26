import { useState } from 'react';
import { History, CheckCircle2, CircleStop } from 'lucide-react';
import { State, localDate } from '../../core/model';
import { dayBounds, durationIn, formatDuration } from '../../core/stats';
export function Records({ state }: { state: State }) {
  const [date, setDate] = useState(localDate()),
    [task, setTask] = useState(''),
    [cat, setCat] = useState('');
  const [start, end] = date ? dayBounds(date) : [0, Infinity];
  const records = state.records
    .filter(
      (r) =>
        (!date || r.segments.some((s) => s.start < end && s.end > start)) &&
        (!task || r.taskId === task) &&
        (!cat || (r.categoryId ?? 'none') === cat),
    )
    .sort((a, b) => b.startedAt - a.startedAt);
  const tasks = [
      ...new Map(
        state.records.map((r) => {
          const task = state.tasks.find((t) => t.id === r.taskId);
          return [
            r.taskId,
            task?.daily ? r.taskTitle + ' · ' + task.planDate : r.taskTitle,
          ] as const;
        }),
      ).entries(),
    ],
    cats = [
      ...new Map(state.records.map((r) => [r.categoryId ?? 'none', r.categoryName])).entries(),
    ];
  return (
    <>
      <div className="filters record-filters">
        <label>
          <input
            aria-label="记录日期"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <button className="secondary" onClick={() => setDate('')}>
          全部日期
        </button>
        <select aria-label="记录任务" value={task} onChange={(e) => setTask(e.target.value)}>
          <option value="">所有任务</option>
          {tasks.map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
        <select aria-label="记录分类" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">所有分类</option>
          {cats.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="metric-grid three">
        <div className="metric">
          <span>所选日期内专注</span>
          <strong>{formatDuration(durationIn(records, start, end))}</strong>
        </div>
        <div className="metric">
          <span>完成的专注</span>
          <strong>
            {records.filter((r) => r.completed).length}
            <small> 次</small>
          </strong>
        </div>
        <div className="metric">
          <span>提前结束</span>
          <strong>
            {records.filter((r) => !r.completed).length}
            <small> 次</small>
          </strong>
        </div>
      </div>
      <section className="card">
        <div className="section-heading">
          <h2>专注记录</h2>
          <span className="muted small">{records.length} 条记录</span>
        </div>
        {records.length ? (
          <div className="record-list">
            {records.map((r) => (
              <article key={r.id} className="record-row">
                <div className={`record-icon ${r.completed ? 'success' : ''}`}>
                  {r.completed ? <CheckCircle2 size={20} /> : <CircleStop size={20} />}
                </div>
                <div className="record-body">
                  <h3>{r.taskTitle}</h3>
                  <p>
                    <span className="record-category">
                      <i className="dot" style={{ background: r.categoryColor }} />
                      {r.categoryName}
                    </span>
                    <span>
                      {new Date(r.startedAt).toLocaleDateString('zh-CN')}{' '}
                      {new Date(r.startedAt).toLocaleTimeString('zh-CN', { hour12: false })} —{' '}
                      {new Date(r.endedAt).toLocaleString('zh-CN', { hour12: false })}
                    </span>
                  </p>
                </div>
                <div className="record-duration">
                  <strong>{formatDuration(r.durationMs)}</strong>
                  <span>
                    {r.completed ? '完整专注' : '提前结束'}
                    {date && durationIn([r], start, end) !== r.durationMs
                      ? ` · 当日 ${formatDuration(durationIn([r], start, end))}`
                      : ''}
                  </span>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty">
            <History size={32} />
            <h3>暂无专注记录</h3>
            <p>完成或提前结束一轮专注后，记录会自动保存。</p>
          </div>
        )}
      </section>
    </>
  );
}
