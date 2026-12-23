import { useEffect, useState } from 'react';
import { ArrowUpRight, Pause, Play, X, Clock3, Binary } from 'lucide-react';
import { elapsed } from '../../core/model';
import type { ClockResult } from '../api';
import './floating-clock.css';

export function FloatingClock() {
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
  return (
    <main className={'floating-clock ' + (dial ? 'dial' : 'digits')} title={timer?.taskTitle}>
      <header>
        <button
          disabled={busy}
          aria-label={changeLabel}
          title={changeLabel}
          onClick={() => request('clock.switchStyle')}
        >
          {dial ? <Binary size={18} /> : <Clock3 size={17} />}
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
          aria-label="关闭悬浮时钟"
          title="关闭悬浮时钟"
          onClick={() => request('clock.hide')}
        >
          <X size={17} />
        </button>
      </header>
      {dial ? (
        <Face
          date={date}
          fraction={timer ? 1 - elapsed(timer, now) / timer.targetMs : undefined}
          rest={!!timer && timer.phase !== 'focus'}
        />
      ) : null}
      <div className="floating-time-row">
        {dial && timer && <span>{status}</span>}
        <strong aria-label={label}>{time}</strong>
      </div>
      <div className={'floating-detail' + (error ? ' failed' : '')} title={timer?.taskTitle}>
        {error ||
          (timer
            ? (dial ? '' : status + ' · ') + timer.taskTitle
            : date.toLocaleDateString('zh-CN', {
                month: 'long',
                day: 'numeric',
                weekday: 'short',
              }))}
      </div>
    </main>
  );
}

function Face({ date, fraction, rest }: { date: Date; fraction?: number; rest: boolean }) {
  const sec = date.getSeconds();
  const min = date.getMinutes() + sec / 60;
  const hours = (date.getHours() % 12) + min / 60;
  const accent = rest ? '#8adab8' : '#9ac9ff';
  return (
    <svg
      className="clock-face"
      role="img"
      aria-label={'指针时钟 ' + date.toLocaleTimeString('zh-CN', { hour12: false })}
      viewBox="-100 -100 200 200"
    >
      <circle r="96" fill="#192e47" stroke="#435c77" strokeWidth="4" />
      {fraction !== undefined && (
        <circle
          r="96"
          stroke={accent}
          fill="none"
          strokeWidth="4"
          pathLength={100}
          strokeDasharray={String(fraction * 100) + ' 100'}
          transform="rotate(-90)"
        />
      )}
      {Array.from({ length: 60 }, (_, i) => (
        <line
          key={i}
          transform={'rotate(' + i * 6 + ')'}
          y1="-88"
          y2={i % 5 === 0 ? -79 : -85}
          stroke={i % 5 === 0 ? '#f4f7fa' : '#728ca7'}
          strokeWidth={i % 5 === 0 ? 2.4 : 1.2}
          strokeLinecap="round"
        />
      ))}
      {[12, 3, 6, 9].map((h, i) => (
        <text
          key={h}
          x={[0, 64, 0, -64][i]}
          y={[-63, 0, 63, 0][i]}
          fill="#dfebfa"
          fontSize="17"
          textAnchor="middle"
          dominantBaseline="central"
        >
          {h}
        </text>
      ))}
      <g strokeLinecap="round">
        <line
          transform={'rotate(' + hours * 30 + ')'}
          y1="4"
          y2="-41"
          stroke="#fff"
          strokeWidth="7"
        />
        <line
          transform={'rotate(' + min * 6 + ')'}
          y1="5"
          y2="-67"
          stroke={accent}
          strokeWidth="4.5"
        />
        <line
          transform={'rotate(' + sec * 6 + ')'}
          y1="12"
          y2="-74"
          stroke="#ffb78a"
          strokeWidth="1.8"
        />
      </g>
      <circle r="4" fill="#ffb78a" />
    </svg>
  );
}
