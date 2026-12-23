import { useState } from 'react';
import { ChevronLeft, ChevronRight, TrendingUp, Clock3, CheckCircle2, Target } from 'lucide-react';
import { State, localDate } from '../../core/model';
import {
  categoryStats,
  daysBetween,
  dayBounds,
  durationIn,
  formatDuration,
  summary,
} from '../../core/stats';
export function Statistics({ state }: { state: State }) {
  const [mode, setMode] = useState<'day' | 'week' | 'month'>('week'),
    [cursor, setCursor] = useState(new Date());
  const start = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
  if (mode === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (mode === 'month') start.setDate(1);
  const end = new Date(start);
  if (mode === 'month') end.setMonth(end.getMonth() + 1);
  else end.setDate(end.getDate() + (mode === 'week' ? 7 : 1));
  const stats = summary(state, +start, +end),
    cats = categoryStats(state.records, +start, +end),
    days = daysBetween(start, end),
    values = days.map((day) => durationIn(state.records, ...dayBounds(day)) / 60000),
    max = Math.max(30, ...values);
  const priorEnd = new Date(start),
    priorStart = new Date(start);
  if (mode === 'month') priorStart.setMonth(priorStart.getMonth() - 1);
  else priorStart.setDate(priorStart.getDate() - (mode === 'week' ? 7 : 1));
  const previous = summary(state, +priorStart, +priorEnd).durationMs;
  function shift(n: number) {
    const d = new Date(start);
    if (mode === 'month') d.setMonth(d.getMonth() + n);
    else d.setDate(d.getDate() + n * (mode === 'week' ? 7 : 1));
    setCursor(d);
  }
  return (
    <>
      <div className="calendar-toolbar">
        <div className="inline">
          <button className="icon-button" aria-label="统计上一周期" onClick={() => shift(-1)}>
            <ChevronLeft size={18} />
          </button>
          <h2>
            {mode === 'month'
              ? `${start.getFullYear()} 年 ${start.getMonth() + 1} 月`
              : mode === 'day'
                ? localDate(start)
                : `${localDate(start)} — ${days.at(-1)}`}
          </h2>
          <button className="icon-button" aria-label="统计下一周期" onClick={() => shift(1)}>
            <ChevronRight size={18} />
          </button>
          <button className="text-button" onClick={() => setCursor(new Date())}>
            回到当前
          </button>
        </div>
        <div className="segmented">
          {(['day', 'week', 'month'] as const).map((m) => (
            <button key={m} className={mode === m ? 'selected' : ''} onClick={() => setMode(m)}>
              {{ day: '每日', week: '每周', month: '每月' }[m]}
            </button>
          ))}
        </div>
      </div>
      <div className="metric-grid">
        <div className="metric">
          <span>
            <Clock3 size={15} />
            累计专注
          </span>
          <strong>{formatDuration(stats.durationMs)}</strong>
          <small>
            {previous > 0
              ? `较上一周期 ${stats.durationMs >= previous ? '+' : ''}${Math.round((stats.durationMs / previous - 1) * 100)}%`
              : '上一周期暂无专注记录'}
          </small>
        </div>
        <div className="metric">
          <span>
            <CheckCircle2 size={15} />
            完成任务
          </span>
          <strong>
            {stats.completedTasks}
            <small> 项</small>
          </strong>
          <small>按实际完成日期统计</small>
        </div>
        <div className="metric">
          <span>
            <Target size={15} />
            完整番茄钟
          </span>
          <strong>
            {stats.pomodoros}
            <small> 个</small>
          </strong>
          <small>另有 {stats.interrupted} 次提前结束</small>
        </div>
        <div className="metric">
          <span>
            <TrendingUp size={15} />
            计划完成率
          </span>
          <strong>
            {stats.planned ? Math.round((stats.donePlanned / stats.planned) * 100) : 0}
            <small>%</small>
          </strong>
          <small>
            {stats.donePlanned} / {stats.planned} 项计划已完成
          </small>
        </div>
      </div>
      <div className="stats-layout">
        <section className="card">
          <div className="section-heading">
            <h2>专注时间趋势</h2>
            <span className="small muted">分钟</span>
          </div>
          <div
            className="bar-chart"
            role="img"
            aria-label={`每日专注分钟：${days.map((d, i) => `${d} ${values[i].toFixed(1)}`).join('，')}`}
          >
            <div className="chart-grid">
              <span>{Math.ceil(max)}</span>
              <span>{Math.round(max / 2)}</span>
              <span>0</span>
            </div>
            <div className="bars">
              {days.map((day, i) => (
                <div
                  className="bar-column"
                  key={day}
                  title={`${day} · ${formatDuration(values[i] * 60000)}`}
                >
                  <div className="bar-space">
                    <div
                      className={`bar ${day === localDate() ? 'current' : ''}`}
                      style={{
                        height: `${(values[i] / max) * 100}%`,
                        minHeight: values[i] > 0 ? 3 : 0,
                      }}
                    >
                      {values[i] > 0 && days.length <= 7 && (
                        <span>{values[i] < 1 ? values[i].toFixed(1) : Math.round(values[i])}</span>
                      )}
                    </div>
                  </div>
                  <small>
                    {days.length > 10
                      ? i % 5 === 0 || i === days.length - 1
                        ? day.slice(8)
                        : ''
                      : day.slice(5)}
                  </small>
                </div>
              ))}
            </div>
          </div>
          {!stats.durationMs && <p className="chart-empty">暂无专注记录</p>}
        </section>
        <section className="card">
          <div className="section-heading">
            <h2>按分类统计</h2>
          </div>
          {cats.length ? (
            <>
              <div className="distribution">
                {cats.map((c, i) => (
                  <div
                    key={i}
                    title={`${c.name}: ${formatDuration(c.ms)}`}
                    style={{ width: `${(c.ms / stats.durationMs) * 100}%`, background: c.color }}
                  />
                ))}
              </div>
              <div className="category-stats">
                {cats.map((c, i) => (
                  <div key={i}>
                    <span>
                      <i className="dot" style={{ background: c.color }} />
                      {c.name}
                    </span>
                    <strong>{formatDuration(c.ms)}</strong>
                    <small>{Math.round((c.ms / stats.durationMs) * 100)}%</small>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="empty small-empty">
              <Target size={30} />
              <p>暂无分类数据</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
