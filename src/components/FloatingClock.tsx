import { useEffect, useState, useRef } from 'react';
import {
  Bell,
  Grip,
  ArrowUpRight,
  Pause,
  Play,
  X,
  Clock3,
  Binary,
  Plus,
  Minus,
} from 'lucide-react';
import { localDate, elapsed } from '../../core/model';
import type { ClockResult } from '../api';
import { edges, type Edge, type Resize } from '../../core/clock-size';
import { readable } from '../theme';
import './floating-clock.css';

export function FloatingClock() {
  const [resizing, setResizing] = useState(false);
  const [state, setState] = useState<ClockResult>();
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const unsubscribe = window.clockAPI.subscribe(setState);
    window.clockAPI
      .request('clock.state')
      .then(setState)
      .catch(() => setError('无法读取计时'));
    const interval = setInterval(() => setNow(Date.now()), 250);
    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, []);

  async function request(action: string) {
    setBusy(true);
    setError('');
    try {
      const result = await window.clockAPI.request(action);
      setState(result);
      if (result.error) setError(result.error);
    } catch {
      setError('操作失败，请重试');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    document.documentElement.style.fontSize = (state?.fontSize ?? 16) + 'px';
  }, [state?.fontSize]);
  const grip = useClockResize(setResizing, () => setError('缩放失败'));
  const timer = state?.timer;
  const running = timer?.status === 'running';
  const phase = timer
    ? { focus: '专注', short: '短休息', long: '长休息' }[timer.phase]
    : '当前时间';
  const seconds = timer ? Math.ceil(Math.max(0, timer.targetMs - elapsed(timer, now)) / 1000) : 0;
  const date = new Date(now);
  const time = (
    timer ? [Math.floor(seconds / 60), seconds % 60] : [date.getHours(), date.getMinutes()]
  )
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
  const toggleLabel = running ? '暂停计时' : timer?.status === 'ready' ? '开始下一轮' : '继续计时';
  const dial = state?.clockStyle === 'dial';
  const changeLabel = dial ? '切换为纯数字' : '切换为指针表盘';
  const label = timer ? '剩余时间' : '当前时间';
  const status =
    timer?.status === 'paused' ? '已暂停' : timer?.status === 'ready' ? '待开始' : phase;
  const left = timer ? Math.max(0, timer.targetMs - elapsed(timer, now)) : 0;
  const finish = new Date(now + left);
  const ending =
    (localDate(finish) !== localDate(date) ? '明天 ' : '') +
    finish.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

  const bg = state?.backgroundColor ?? '#101115';
  useEffect(() => {
    document.documentElement.style.backgroundColor = bg;
    document.body.style.backgroundColor = bg;
  }, [bg]);
  const ink = readable(bg);
  const faceColor = timer && timer.phase !== 'focus' ? '#5cdcb0' : '#ff9e38';
  return (
    <main
      className={'floating-clock ' + (dial ? 'dial' : 'digits') + (resizing ? ' resizing' : '')}
      title={timer?.taskTitle}
      style={
        {
          '--clock-bg': bg,
          '--ink': ink,
          '--glow': readable(bg, faceColor, 3),
        } as React.CSSProperties
      }
    >
      <div className="clock-mover" {...grip('move')} />
      <header>
        <button
          disabled={busy}
          aria-label={changeLabel}
          title={changeLabel}
          onClick={() => request('clock.switchStyle')}
        >
          {dial ? (
            <>
              <Binary size={15} />
              数字
            </>
          ) : (
            <>
              <Clock3 size={15} />
              表盘
            </>
          )}
        </button>
        <button aria-label="缩小悬浮时钟" title="缩小" onClick={() => request('clock.smaller')}>
          <Minus size={16} />
        </button>
        <button aria-label="放大悬浮时钟" title="放大" onClick={() => request('clock.larger')}>
          <Plus size={16} />
        </button>
        {timer && (
          <button
            disabled={busy}
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={() => request(running ? 'timer.pause' : 'timer.resume')}
          >
            {running ? <Pause size={16} /> : <Play size={16} />}
          </button>
        )}
        <button
          aria-label="打开工作台"
          title="打开工作台"
          onClick={() => request('clock.showMain')}
        >
          <ArrowUpRight size={17} />
        </button>
        <button
          aria-label="隐藏悬浮时钟"
          title="隐藏悬浮时钟"
          onClick={() => request('clock.hide')}
        >
          <X size={17} />
        </button>
      </header>
      {dial && !timer ? (
        <Face date={date} />
      ) : (
        <div className={'countdown' + (seconds >= 6000 ? ' wide-time' : '')}>
          {dial && timer && (
            <>
              <svg className="clock-face" viewBox="0 0 200 200" aria-hidden="true">
                <circle
                  cx="100"
                  cy="100"
                  r="94"
                  fill="none"
                  stroke="currentColor"
                  opacity=".12"
                  strokeWidth="4.5"
                />
                <circle
                  cx="100"
                  cy="100"
                  r="94"
                  pathLength="1"
                  fill="none"
                  stroke="var(--glow)"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray="1"
                  strokeDashoffset={1 - left / timer.targetMs}
                  transform="rotate(-90 100 100)"
                />
              </svg>
              <div className="finish" aria-label="预计结束时间">
                {running ? (
                  <>
                    <Bell fill="currentColor" />
                    {ending}
                  </>
                ) : (
                  status
                )}
              </div>
            </>
          )}
          <strong aria-label={label}>{time}</strong>
          {dial && timer && (
            <div className="total" aria-label="本轮总时长">
              {phase} · {timer.targetMs / 60000} 分钟
            </div>
          )}
        </div>
      )}
      <div className={'floating-detail' + (error ? ' failed' : '')}>
        {error ||
          (timer
            ? (dial ? '' : status + ' · ') + timer.taskTitle
            : date.toLocaleDateString('zh-CN', {
                month: 'long',
                day: 'numeric',
                weekday: 'short',
              }))}
      </div>
      {edges.map((edge) => (
        <div
          key={edge}
          data-edge={edge}
          className={'clock-edge' + (edge === 'se' ? ' clock-grip' : '')}
          {...grip(edge)}
        >
          {edge === 'se' && <Grip size={16} aria-hidden="true" />}
        </div>
      ))}
    </main>
  );
}
// Coalesce moves to one per animation frame, with at most one resize IPC
// outstanding. A new pointer press always establishes a fresh anchor.
function useClockResize(setResizing: (v: boolean) => void, failed: () => void) {
  const queue = useRef<{
    pointer?: { id: number; x: number; y: number };
    pending?: Resize;
    busy: boolean;
    frame: number;
  }>({ busy: false, frame: 0 });
  const q = queue.current;
  const schedule = () => {
    if (q.busy || q.frame || !q.pending) return;
    q.frame = requestAnimationFrame(() => {
      q.frame = 0;
      const move = q.pending;
      if (!move) return;
      q.pending = undefined;
      q.busy = true;
      window.clockAPI
        .request('clock.resize', move)
        .then((r) => {
          if (r.error) failed();
        })
        .catch(failed)
        .finally(() => {
          q.busy = false;
          schedule();
        });
    });
  };
  useEffect(
    () => () => {
      cancelAnimationFrame(q.frame);
      q.pending = undefined;
    },
    [q],
  );
  return (edge: Edge | 'move') => {
    const move = (e: React.PointerEvent) => {
      const start = q.pointer;
      if (!start || e.pointerId !== start.id) return;
      q.pending = {
        edge,
        begin: q.pending?.begin,
        dx: e.screenX - start.x,
        dy: e.screenY - start.y,
      };
      schedule();
    };
    const finish = (e: React.PointerEvent) => {
      if (e.pointerId !== q.pointer?.id) return;
      q.pointer = undefined;
      setResizing(false);
    };
    return {
      onPointerDown(e: React.PointerEvent) {
        if (e.button !== 0 || q.pointer) return;
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        q.pointer = { id: e.pointerId, x: e.screenX, y: e.screenY };
        q.pending = { edge, begin: true, dx: 0, dy: 0 };
        setResizing(true);
        schedule();
      },
      onPointerMove: move,
      onPointerUp(e: React.PointerEvent) {
        move(e);
        finish(e);
      },
      onPointerCancel: finish,
      onLostPointerCapture: finish,
    };
  };
}
function Face({ date }: { date: Date }) {
  const seconds = date.getSeconds(),
    minutes = date.getMinutes() + seconds / 60,
    hours = (date.getHours() % 12) + minutes / 60;
  return (
    <svg
      className="clock-face analog"
      role="img"
      aria-label={'指针时钟 ' + date.toLocaleTimeString('zh-CN', { hour12: false })}
      viewBox="-100 -100 200 200"
    >
      <circle
        r="98"
        fill="currentColor"
        fillOpacity=".035"
        stroke="currentColor"
        strokeOpacity=".12"
      />
      {Array.from({ length: 60 }, (_, i) => (
        <line
          key={i}
          transform={'rotate(' + i * 6 + ')'}
          y1="-91"
          y2={i % 5 ? -87 : -81}
          stroke={i === 0 ? 'var(--glow)' : 'currentColor'}
          opacity={i % 5 ? 0.36 : 1}
          strokeWidth={i % 5 ? 1 : 2.4}
          strokeLinecap="round"
        />
      ))}
      {[12, 3, 6, 9].map((v, i) => (
        <text
          key={i}
          x={[0, 66, 0, -66][i]}
          y={[-66, 0, 66, 0][i]}
          fontSize="16"
          fontWeight="500"
          textAnchor="middle"
          dominantBaseline="central"
          fill="currentColor"
        >
          {v}
        </text>
      ))}
      <text
        x="0"
        y="-37"
        fill="currentColor"
        opacity=".58"
        textAnchor="middle"
        fontSize="8"
        letterSpacing="1.8"
      >
        FOCUS
      </text>
      <rect x="-14" y="31" width="28" height="17" rx="5" fill="currentColor" opacity=".09" />
      <text
        x="0"
        y="40"
        fill="currentColor"
        fontSize="11"
        fontWeight="600"
        textAnchor="middle"
        dominantBaseline="central"
      >
        {String(date.getDate()).padStart(2, '0')}
      </text>
      <g strokeLinecap="round" stroke="currentColor">
        <line transform={'rotate(' + hours * 30 + ')'} y1="5" y2="-46" strokeWidth="6.2" />
        <line transform={'rotate(' + minutes * 6 + ')'} y1="6" y2="-73" strokeWidth="3.8" />
        <line
          transform={'rotate(' + seconds * 6 + ')'}
          y1="16"
          y2="-82"
          stroke="var(--glow)"
          strokeWidth="1.4"
        />
      </g>
      <circle r="4.3" fill="var(--glow)" />
      <circle r="1.7" fill="var(--clock-bg)" />
    </svg>
  );
}
