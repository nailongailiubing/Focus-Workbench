import { Pause, Play, Square, SkipForward, Coffee, Target, ArrowRight } from 'lucide-react';
import { State, elapsed } from '../../core/model';
import { runningPlan } from '../../core/plan';
import { Act } from './TaskList';
export function TimerPanel({
  state,
  now,
  act,
  onStop,
  onPick,
  compact = false,
}: {
  state: State;
  now: number;
  act: Act;
  onStop: () => void;
  onPick: () => void;
  compact?: boolean;
}) {
  const t = state.timer,
    ms = t ? Math.max(0, t.targetMs - elapsed(t, now)) : state.settings.focusMinutes * 60000;
  const seconds = Math.ceil(ms / 1000),
    label = t
      ? t.phase === 'focus'
        ? '正在专注'
        : t.phase === 'short'
          ? '短休息'
          : '长休息'
      : '未开始';
  const plan = t ? runningPlan(t) : undefined;
  const progress = t ? elapsed(t, now) / t.targetMs : 0;
  if (compact)
    return (
      <div className="mini-timer">
        <div>
          <span className="live-dot" /> {t?.status === 'paused' ? '已暂停' : label}
        </div>
        <strong>
          {String(Math.floor(seconds / 60)).padStart(2, '0')}:
          {String(seconds % 60).padStart(2, '0')}
        </strong>
        <p>{t?.taskTitle}</p>
        <button
          className="secondary"
          onClick={() => act(t?.status === 'running' ? 'timer.pause' : 'timer.resume')}
        >
          {t?.status === 'running' ? <Pause size={14} /> : <Play size={14} />}{' '}
          {t?.status === 'running' ? '暂停' : '继续'}
        </button>
        <button className="icon-button" aria-label="结束当前计时" onClick={onStop}>
          <Square size={14} />
        </button>
      </div>
    );
  return (
    <section
      className={`timer-card ${t && t.phase !== 'focus' ? 'resting' : ''} ${t?.status === 'running' ? 'is-running' : ''}`}
    >
      <div className="section-heading">
        <h2>{t && t.phase !== 'focus' ? <Coffee size={17} /> : <Target size={17} />} 专注计时</h2>
        {t && plan ? (
          <span className="small">
            第 {t.cycle + (t.phase === 'focus' ? 1 : 0)} / {plan.focus.length} 轮
          </span>
        ) : (
          t && t.cycle > 0 && <span className="small">已完成 {t.cycle} 轮</span>
        )}
      </div>
      <div
        className="timer-ring"
        style={{ '--progress': `${progress * 360}deg` } as React.CSSProperties}
      >
        <div>
          <span className="timer-phase">
            {t?.status === 'paused' ? '计时已暂停' : t?.status === 'ready' ? '等待开始' : label}
          </span>
          <strong>
            {String(Math.floor(seconds / 60)).padStart(2, '0')}
            <b>:</b>
            {String(seconds % 60).padStart(2, '0')}
          </strong>
        </div>
      </div>
      {t && (
        <div className="timer-task">
          <h3>{t.taskTitle}</h3>
          {plan && (
            <p className="next-phase">
              {t.phase === 'focus'
                ? plan.breaks[t.cycle]
                  ? `接下来休息 ${plan.breaks[t.cycle]} 分钟`
                  : '本轮结束后停止计时'
                : `下一轮专注 ${plan.focus[t.cycle]} 分钟`}
            </p>
          )}
        </div>
      )}
      {t ? (
        <>
          <button
            className="primary wide"
            onClick={() => act(t.status === 'running' ? 'timer.pause' : 'timer.resume')}
          >
            {t.status === 'running' ? <Pause size={16} /> : <Play size={16} />}{' '}
            {t.status === 'running' ? '暂停计时' : t.status === 'ready' ? '开始下一轮' : '继续计时'}
          </button>
          <div className="timer-secondary">
            {t.phase !== 'focus' && (
              <button onClick={() => act('timer.skip')}>
                <SkipForward size={14} />
                跳过休息
              </button>
            )}
            <button onClick={onStop}>
              <Square size={12} />
              {t.phase === 'focus' ? '提前结束' : '结束计时'}
            </button>
          </div>
        </>
      ) : (
        <button className="primary wide" onClick={onPick}>
          选择任务 <ArrowRight size={16} />
        </button>
      )}
    </section>
  );
}
