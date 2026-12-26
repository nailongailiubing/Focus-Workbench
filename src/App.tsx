import { tasksOn, firstPlanned } from '../core/repeat';
import { taskGroups, sortNames } from '../core/task-list';
import { useCallback, useEffect, useState, useMemo } from 'react';
import {
  LayoutDashboard,
  ListTodo,
  History,
  CalendarDays,
  BarChart3,
  Settings as SettingsIcon,
  Plus,
  Search,
  ArrowDownUp,
  ChevronDown,
  CheckCircle2,
  Clock3,
  Target,
  ArrowRight,
  X,
  Leaf,
  ChevronRight,
  Pin,
  AlertCircle,
} from 'lucide-react';
import { Category, State, Task, TaskInput, elapsed, localDate } from '../core/model';
import { dayBounds, summary, formatDuration } from '../core/stats';
import { Result } from './api';
import { TaskList } from './components/TaskList';
import { TaskEditor } from './components/TaskEditor';
import { TimerPanel } from './components/TimerPanel';
import { Records } from './pages/Records';
import { CalendarPage } from './pages/Calendar';
import { Statistics } from './pages/Statistics';
import { SettingsPage } from './pages/Settings';
const routes = [
  {
    id: 'today',
    name: '今日工作台',
    icon: LayoutDashboard,
  },
  { id: 'tasks', name: '全部任务', icon: ListTodo },
  {
    id: 'records',
    name: '专注记录',
    icon: History,
  },
  {
    id: 'calendar',
    name: '日历计划',
    icon: CalendarDays,
  },
  {
    id: 'stats',
    name: '数据统计',
    icon: BarChart3,
  },
  {
    id: 'settings',
    name: '设置',
    icon: SettingsIcon,
  },
];
type Confirm = {
  title: string;
  text: string;
  action: () => Promise<boolean>;
  button?: string;
  future?: () => Promise<boolean>;
};
export default function App() {
  const [state, setState] = useState<State | null>(null),
    [clockOpen, setClockOpen] = useState(false),
    [page, setPage] = useState('today'),
    [banner, setBanner] = useState(''),
    [dataPath, setDataPath] = useState(''),
    [toast, setToast] = useState(''),
    [error, setError] = useState(''),
    [now, setNow] = useState(Date.now()),
    [editor, setEditor] = useState<{ task?: Task; date: string | null } | null>(null),
    [confirm, setConfirm] = useState<Confirm | null>(null),
    [confirmBusy, setConfirmBusy] = useState(false),
    [query, setQuery] = useState(''),
    [category, setCategory] = useState(''),
    [status, setStatus] = useState(''),
    [doneExpanded, setDoneExpanded] = useState(true),
    [priority, setPriority] = useState(''),
    [calendarDay, setCalendarDay] = useState(() => localDate());
  const [systemDark, setSystemDark] = useState(matchMedia('(prefers-color-scheme: dark)').matches);
  const openCalendar = useCallback(() => {
    setPage('calendar');
    window.scrollTo(0, 0);
  }, []);
  function addOnDate(date: string) {
    if (date < localDate()) {
      setError('请选择今天或以后的日期');
      return;
    }
    setEditor({ date });
  }
  useEffect(() => {
    document.documentElement.style.fontSize = (state?.settings.fontSize ?? 16) + 'px';
  }, [state?.settings.fontSize]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  const apply = useCallback((r: Result) => {
    setState(r.state);
    if (!r.state.settings.showPriority) setPriority('');
    setClockOpen(r.clockOpen);
    setBanner(r.banner);
    setDataPath(r.dataPath);
    if (!r.ok) setError(r.error ?? '操作失败');
    else if (r.message) setToast(r.message);
  }, []);
  useEffect(() => {
    if (!window.focusAPI) {
      setError('请在 Focus 桌面程序中打开，浏览器不具备本地数据接口。');
      return;
    }
    window.focusAPI
      .request('state')
      .then(apply)
      .catch((e) => setError(String(e)));
    return window.focusAPI.subscribe(apply);
  }, [apply]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const change = () => setSystemDark(mq.matches);
    mq.addEventListener('change', change);
    return () => {
      clearInterval(t);
      mq.removeEventListener('change', change);
    };
  }, []);
  const dark =
    state?.settings.theme === 'dark' || (state?.settings.theme === 'system' && systemDark);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
        e.preventDefault();
        if (!document.querySelector('[role="dialog"]')) {
          openCalendar();
          if (page === 'calendar') addOnDate(calendarDay < localDate() ? localDate() : calendarDay);
        }
      }
      if (e.key === 'Escape') {
        setEditor(null);
        if (!confirmBusy) setConfirm(null);
        setError('');
      }
      if (e.key === 'Tab') {
        const dialog = document.querySelector('[role="dialog"]');
        if (!dialog) return;
        const els = [
          ...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea, select'),
        ];
        const first = els[0],
          last = els.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [confirmBusy, openCalendar, page, calendarDay]);
  async function act(action: string, payload?: unknown) {
    try {
      const r = await window.focusAPI.request(action, payload);
      apply(r);
      return r.ok;
    } catch (e) {
      setError(String(e));
      return false;
    }
  }
  async function saveTask(data: TaskInput, id?: string) {
    const ok = await act('task.save', { id, data });
    if (ok) {
      const target = firstPlanned(data);
      if (page === 'calendar' && target && !id) setCalendarDay(target);
      setToast(id ? '任务已保存' : `已添加到 ${target}`);
    }
    return ok;
  }
  function delTask(t: Task) {
    setConfirm({
      title: t.daily ? '删除长期任务？' : '删除这项任务？',
      future:
        t.daily && t.planDate! >= localDate() ? () => act('task.deleteFuture', t.id) : undefined,
      text: t.daily
        ? `「${t.title}」· ${t.planDate}。已有专注记录会保留。`
        : `「${t.title}」将从任务列表中移除。已有专注记录会保留。`,
      action: () => act('task.delete', t.id),
      button: t.daily ? '仅删除当天' : '删除任务',
    });
  }
  function delCategory(c: Category) {
    setConfirm({
      title: `删除「${c.name}」分类？`,
      text: '关联任务将移至未分类；历史专注记录不受影响。',
      action: () => act('category.delete', c.id),
      button: '删除分类',
    });
  }
  function stop() {
    setConfirm({
      title: '结束当前计时？',
      text:
        state?.timer?.phase === 'focus'
          ? '已投入的时间会保存为提前结束的记录，暂停时间不会计入。'
          : '本次休息将结束，已保存的专注记录不会改变。',
      action: () => act('timer.stop'),
      button: '结束并保存',
    });
  }
  const today = localDate(new Date(now));
  const all = useMemo(
    () => (state ? tasksOn(state, [today]).sort((a, b) => a.order - b.order) : []),
    [state, today],
  );
  const groups = useMemo(
    () =>
      state && page === 'tasks'
        ? taskGroups(state, all, today, { query, category, status, priority })
        : null,
    [page, state, all, today, query, category, status, priority],
  );
  if (!state)
    return (
      <div className="boot">
        <div className="brand-mark">F</div>
        <h1>Focus 工作台</h1>
        <p>{error || '正在打开你的工作空间…'}</p>
      </div>
    );
  const route = routes.find((r) => r.id === page)!;
  const taskActions = {
    state,
    act,
    onEdit: (task: Task) => setEditor({ task, date: task.planDate }),
    onDelete: delTask,
    onAdd: openCalendar,
    reorder: state.settings.taskSort === 'manual',
  };
  const showDone = doneExpanded || !!(query || category || priority || status);
  const todayTasks = all.filter((t) => t.planDate === today),
    remaining = todayTasks.filter((t) => t.status !== 'done'),
    done = todayTasks.length - remaining.length,
    stats = summary(state, ...dayBounds(today)),
    rate = todayTasks.length ? Math.round((done / todayTasks.length) * 100) : 0,
    goal = state.settings.dailyGoalMinutes * 60000;
  let live = 0;
  if (state.timer?.phase === 'focus') {
    const t = state.timer;
    const [dayStart, dayEnd] = dayBounds(today);
    for (const seg of t.segments)
      live += Math.max(0, Math.min(dayEnd, seg.end) - Math.max(dayStart, seg.start));
    if (t.anchor !== null) {
      const validEnd =
        t.anchor +
        Math.max(0, elapsed(t, now) - t.segments.reduce((n, s) => n + s.end - s.start, 0));
      live += Math.max(0, Math.min(dayEnd, validEnd) - Math.max(dayStart, t.anchor));
    }
  }
  const overdue = all.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < today).length;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            F<span />
          </div>
          <div>
            <strong>
              Focus<span> 工作台</span>
            </strong>
          </div>
        </div>
        <button
          className="new-task"
          onClick={
            page === 'calendar'
              ? () => addOnDate(calendarDay < today ? today : calendarDay)
              : openCalendar
          }
        >
          <Plus size={17} />
          新建任务
        </button>

        <nav>
          {routes
            .filter((r) => r.id !== 'settings')
            .map((r) => (
              <button
                key={r.id}
                className={page === r.id ? 'active' : ''}
                onClick={() => setPage(r.id)}
              >
                <r.icon size={18} />
                {r.name}
                {r.id === 'today' && remaining.length > 0 && (
                  <span className="nav-count">{remaining.length}</span>
                )}
              </button>
            ))}
        </nav>
        {state.timer && page !== 'today' && (
          <TimerPanel
            compact
            state={state}
            now={now}
            act={act}
            onStop={stop}
            onPick={() => setPage('today')}
          />
        )}
        <nav className="sidebar-bottom" aria-label="偏好设置">
          <button
            className={page === 'settings' ? 'active' : ''}
            onClick={() => setPage('settings')}
          >
            <SettingsIcon size={18} /> 设置
          </button>
        </nav>
      </aside>
      <main className="main">
        <header className="page-header">
          <div>
            <h1>{route.name}</h1>
          </div>
          <div className="header-actions">
            <button
              className="secondary clock-launch"
              aria-pressed={clockOpen}
              onClick={() => act('clock.toggle')}
            >
              <Pin size={16} /> {clockOpen ? '隐藏悬浮时钟' : '悬浮时钟'}
            </button>
            <div className="header-date">
              <CalendarDays size={16} />
              {new Date(now).toLocaleDateString('zh-CN', {
                month: 'long',
                day: 'numeric',
                weekday: 'long',
              })}
            </div>
          </div>
        </header>
        {banner && (
          <div className="banner">
            <Leaf size={17} />
            <span>{banner}</span>
            <button
              className="icon-button"
              aria-label="关闭提示"
              onClick={() => act('banner.dismiss')}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {page === 'today' && (
          <>
            <div className="metric-grid">
              <div className="metric">
                <span>
                  <ListTodo size={16} />
                  今日任务
                </span>
                <strong>
                  {todayTasks.length}
                  <small> 项</small>
                </strong>
              </div>
              <div className="metric">
                <span>
                  <CheckCircle2 size={16} />
                  已经完成
                </span>
                <strong>
                  {done}
                  <small> 项</small>
                </strong>
              </div>
              <div className="metric">
                <span>
                  <Target size={16} />
                  任务完成率
                </span>
                <strong>
                  {rate}
                  <small>%</small>
                </strong>
                <div className="progress small-progress">
                  <div style={{ width: `${rate}%` }} />
                </div>
              </div>
              <div className="metric">
                <span>
                  <Clock3 size={16} />
                  今日专注
                </span>
                <strong>
                  {Math.floor((stats.durationMs + live) / 60000)}
                  <small> 分钟</small>
                </strong>
              </div>
            </div>
            <div className="today-layout">
              <div className="today-left">
                {remaining.length > 0 && !state.timer && (
                  <section className="daily-intro">
                    <div>
                      <span className="next-label">
                        <span className="dot" />
                        下一项
                      </span>
                      <h2>{remaining[0].title}</h2>
                    </div>
                    <button
                      className="next-action"
                      onClick={() => act('timer.start', remaining[0].id)}
                    >
                      开始专注 <ArrowRight size={17} />
                    </button>
                  </section>
                )}
                <section className="card today-tasks">
                  <div className="section-heading">
                    <h2>今日计划</h2>
                    <button className="text-button" onClick={openCalendar}>
                      <Plus size={15} />
                      日历添加
                    </button>
                  </div>

                  <TaskList
                    tasks={todayTasks}
                    state={state}
                    act={act}
                    onEdit={(task) => setEditor({ task, date: today })}
                    onDelete={delTask}
                    onAdd={openCalendar}
                    reorder
                  />
                </section>
                {overdue > 0 && (
                  <button
                    className="overdue-notice"
                    onClick={() => {
                      setPage('tasks');
                      setStatus('overdue');
                    }}
                  >
                    <AlertCircle size={16} />有 {overdue} 项任务已逾期 <ArrowRight size={15} />
                  </button>
                )}
              </div>
              <div className="today-right">
                <TimerPanel
                  state={state}
                  now={now}
                  act={act}
                  onStop={stop}
                  onPick={() =>
                    all.some((t) => t.status !== 'done') ? setPage('tasks') : openCalendar()
                  }
                />
                <section className="card goal-card">
                  <div className="section-heading">
                    <h2>今日专注目标</h2>
                    <button className="text-button" onClick={() => setPage('settings')}>
                      调整
                    </button>
                  </div>
                  <div className="goal-number">
                    <strong>{Math.floor((stats.durationMs + live) / 60000)}</strong>
                    <span>/ {state.settings.dailyGoalMinutes} 分钟</span>
                  </div>
                  <div className="progress">
                    <div
                      style={{
                        width: `${Math.min(100, ((stats.durationMs + live) / goal) * 100)}%`,
                      }}
                    />
                  </div>
                </section>
              </div>
            </div>
          </>
        )}
        {page === 'tasks' && groups && (
          <>
            <div className="filters">
              <div className="search-field">
                <Search size={17} />
                <input
                  aria-label="搜索任务"
                  placeholder="搜索任务名称或备注…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <select
                aria-label="筛选分类"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">全部分类</option>
                <option value="none">未分类</option>
                {state.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {state.settings.showPriority && (
                <select
                  aria-label="筛选优先级"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                >
                  <option value="">全部优先级</option>
                  <option value="high">高优先级</option>
                  <option value="medium">中优先级</option>
                  <option value="low">低优先级</option>
                  <option value="none">未设置</option>
                </select>
              )}
              <select
                aria-label="筛选状态"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">全部状态</option>
                <option value="todo">待开始</option>
                <option value="doing">进行中</option>
                <option value="done">已完成</option>
                <option value="overdue">已逾期</option>
                <option value="unplanned">未安排日期</option>
              </select>
            </div>
            <section className="card">
              <div className="section-heading">
                <label className="sort-menu">
                  <ArrowDownUp size={17} />
                  <select
                    aria-label="任务排序"
                    value={state.settings.taskSort}
                    onChange={(e) => act('tasks.sort', e.target.value)}
                  >
                    {Object.entries(sortNames)
                      .filter(([key]) => state.settings.showPriority || key !== 'priority')
                      .map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="inline">
                  <button
                    className="text-button"
                    onClick={() => {
                      setQuery('');
                      setCategory('');
                      setPriority('');
                      setStatus('');
                    }}
                  >
                    清除筛选
                  </button>
                  <button className="primary" onClick={openCalendar}>
                    <Plus size={16} />
                    新建任务
                  </button>
                </div>
              </div>
              {groups.open.length > 0 && (
                <section className="task-group open-group" aria-label="未完成任务">
                  <h2>
                    未完成 <span>{groups.open.length}</span>
                  </h2>
                  <TaskList tasks={groups.open} {...taskActions} />
                </section>
              )}
              {groups.done.length > 0 && (
                <section className="task-group done-group" aria-label="已完成任务">
                  {query || category || priority || status ? (
                    <h2>
                      已完成 <span>{groups.done.length}</span>
                    </h2>
                  ) : (
                    <button
                      className="done-toggle"
                      aria-expanded={showDone}
                      onClick={() => setDoneExpanded(!doneExpanded)}
                    >
                      <ChevronDown size={17} />
                      已完成 <span>{groups.done.length}</span>
                    </button>
                  )}
                  {showDone && <TaskList tasks={groups.done} {...taskActions} />}
                </section>
              )}
              {!groups.open.length && !groups.done.length && (
                <TaskList tasks={[]} {...taskActions} />
              )}
            </section>
          </>
        )}
        {page === 'records' && <Records state={state} />}
        {page === 'calendar' && (
          <CalendarPage
            state={state}
            act={act}
            onEdit={(task) => setEditor({ task, date: task.planDate })}
            onDelete={delTask}
            onAdd={addOnDate}
            selected={calendarDay < today ? today : calendarDay}
            today={today}
            onSelect={setCalendarDay}
          />
        )}
        {page === 'stats' && <Statistics state={state} />}
        {page === 'settings' && (
          <SettingsPage
            state={state}
            act={act}
            dataPath={dataPath}
            onDeleteCategory={delCategory}
          />
        )}
      </main>
      {editor && (
        <TaskEditor
          key={editor.task?.id}
          task={
            editor.task?.daily && !editor.task.seriesId
              ? state.tasks.find((t) => t.id === editor.task?.id)
              : editor.task
          }
          onSeries={
            editor.task?.seriesId &&
            state.tasks.some((t) => t.id === editor.task?.seriesId && !t.deletedAt)
              ? () =>
                  setEditor({
                    task: state.tasks.find((t) => t.id === editor.task?.seriesId)!,
                    date: editor.date,
                  })
              : undefined
          }
          date={editor.date}
          categories={state.categories}
          settings={state.settings}
          active={!!editor.task && editor.task.id === state.timer?.taskId}
          onClose={() => setEditor(null)}
          onSave={saveTask}
        />
      )}{' '}
      {confirm && (
        <div className="overlay">
          <section
            className="modal confirm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
          >
            <h2 id="confirm-title">{confirm.title}</h2>
            <p>{confirm.text}</p>
            <footer>
              <button
                autoFocus
                className="secondary"
                disabled={confirmBusy}
                onClick={() => setConfirm(null)}
              >
                取消
              </button>
              {confirm.future && (
                <button
                  className="secondary"
                  disabled={confirmBusy}
                  onClick={async () => {
                    setConfirmBusy(true);
                    if (await confirm.future?.()) setConfirm(null);
                    setConfirmBusy(false);
                  }}
                >
                  删除当天及以后
                </button>
              )}
              <button
                className="primary"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  if (await confirm.action()) setConfirm(null);
                  setConfirmBusy(false);
                }}
              >
                {confirmBusy ? '处理中…' : (confirm.button ?? '确认')}
              </button>
            </footer>
          </section>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={16} />
          {toast}
        </div>
      )}
      {error && (
        <div className="error-toast" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button className="icon-button" aria-label="关闭错误" onClick={() => setError('')}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
