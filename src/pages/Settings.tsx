import { applyColors } from '../theme';
import { useEffect, useState } from 'react';
import { Download, Upload, FolderOpen, Plus, Pencil, Trash2, Save } from 'lucide-react';
import { State, Settings, Category } from '../../core/model';
import { Act } from '../components/TaskList';
export function SettingsPage({
  state,
  act,
  dataPath,
  onDeleteCategory,
}: {
  state: State;
  act: Act;
  dataPath: string;
  onDeleteCategory: (c: Category) => void;
}) {
  const [draft, setDraft] = useState(state.settings),
    [category, setCategory] = useState<Category | null>(null),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    setDraft(state.settings);
  }, [JSON.stringify({ ...state.settings, clockStyle: undefined })]);
  useEffect(() => {
    setDraft((previous) => ({ ...previous, clockStyle: state.settings.clockStyle }));
  }, [state.settings.clockStyle]);
  useEffect(() => {
    const isDark = (theme: Settings['theme']) =>
      theme === 'dark' ||
      (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    applyColors(draft, isDark(draft.theme));
    document.documentElement.dataset.theme = isDark(draft.theme) ? 'dark' : 'light';
    return () => {
      applyColors(state.settings, isDark(state.settings.theme));
      document.documentElement.dataset.theme = isDark(state.settings.theme) ? 'dark' : 'light';
    };
  }, [
    draft.theme,
    draft.accentColor,
    draft.backgroundColor,
    state.settings.theme,
    state.settings.accentColor,
    state.settings.backgroundColor,
  ]);
  function set<K extends keyof Settings>(key: K, value: Settings[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }
  return (
    <div className="settings-layout">
      <section className="card">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            await act('settings.save', draft);
            setSaving(false);
          }}
        >
          <div className="section-heading">
            <h2>外观与显示</h2>
          </div>
          <div className="form-grid">
            <label>
              外观
              <select
                aria-label="外观"
                value={draft.theme}
                onChange={(e) => set('theme', e.target.value as Settings['theme'])}
              >
                <option value="system">跟随系统</option>
                <option value="light">浅色模式</option>
                <option value="dark">深色模式</option>
              </select>
            </label>
            <label>
              悬浮时钟
              <select
                aria-label="悬浮时钟样式"
                value={draft.clockStyle}
                onChange={(e) => set('clockStyle', e.target.value as Settings['clockStyle'])}
              >
                <option value="digital">纯数字</option>
                <option value="dial">指针表盘</option>
              </select>
            </label>
          </div>
          <div className="palette">
            <div className="colors-head">
              <h3>界面配色</h3>
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  setDraft((d) => ({ ...d, accentColor: undefined, backgroundColor: undefined }))
                }
              >
                恢复默认配色
              </button>
            </div>
            {(['accentColor', 'backgroundColor'] as const).map((key, i) => {
              const dark =
                draft.theme === 'dark' ||
                (draft.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
              const options = i
                ? dark
                  ? ['#191e26', '#101115', '#222139', '#182d2a', '#332429']
                  : ['#f7f9fc', '#faf6ee', '#f0f5fb', '#edf6f2', '#f7f0f5']
                : ['#476e9e', '#258273', '#8361b6', '#c06078', '#ff9e38'];
              const title = i ? '背景色' : '主题色';
              const value = draft[key] ?? (!i && dark ? '#a3bedf' : options[0]);
              return (
                <div key={key} className="color-row">
                  <span>{title}</span>
                  <div className="swatches">
                    {options.map((color) => (
                      <button
                        key={color}
                        type="button"
                        style={{ background: color }}
                        aria-label={title + ' ' + color}
                        aria-pressed={value === color}
                        onClick={() => set(key, color)}
                      />
                    ))}
                  </div>
                  <label className="tint-picker">
                    <input
                      type="color"
                      aria-label={title}
                      title={'自定义' + title}
                      value={value}
                      onChange={(e) => set(key, e.target.value)}
                    />
                    {value.toUpperCase()}
                  </label>
                  <button
                    type="button"
                    className="text-button"
                    aria-label={'恢复默认' + title}
                    onClick={() => set(key, undefined)}
                  >
                    默认
                  </button>
                </div>
              );
            })}
          </div>
          <div className="font-setting">
            <label>
              字体大小
              <select
                aria-label="字体大小"
                value={draft.fontSize}
                onChange={(e) => set('fontSize', Number(e.target.value) as Settings['fontSize'])}
              >
                <option value={15}>紧凑</option>
                <option value={16}>标准</option>
                <option value={18}>大</option>
                <option value={20}>特大</option>
              </select>
            </label>
            <span style={{ fontSize: draft.fontSize }}>今日计划 · 专注 25 分钟</span>
          </div>

          <div className="section-heading rhythm-heading">
            <h2>默认专注节奏</h2>
          </div>
          <div className="form-grid three-cols">
            {(
              [
                { key: 'focusMinutes', label: '专注时长（分钟）', max: 180 },
                { key: 'shortMinutes', label: '短休息（分钟）', max: 60 },
                { key: 'longMinutes', label: '长休息（分钟）', max: 120 },
                { key: 'longEvery', label: '每几轮长休息', max: 12 },
                { key: 'dailyGoalMinutes', label: '每日专注目标（分钟）', max: 1440 },
              ] as const
            ).map((f) => (
              <label key={f.key}>
                {f.label}
                <input
                  type="number"
                  min={1}
                  max={f.max}
                  required
                  value={draft[f.key]}
                  onChange={(e) => set(f.key, Number(e.target.value))}
                />
              </label>
            ))}
          </div>
          <div className="switch-list">
            {(
              [
                { key: 'notifyFocus', title: '专注结束提醒', desc: '完成专注后显示桌面通知' },
                { key: 'notifyBreak', title: '休息结束提醒', desc: '休息结束后显示桌面通知' },
                {
                  key: 'autoFocus',
                  title: '休息后自动开始专注',
                  desc: '默认关闭，准备好后点击开始下一轮；专注结束会自动开始休息',
                },
                {
                  key: 'closeToTray',
                  title: '关闭窗口后留在托盘',
                  desc: '计时继续运行；从托盘退出时自动暂停并保存',
                },
              ] as const
            ).map((f) => (
              <label className="switch-row" key={f.key}>
                <div>
                  <strong>{f.title}</strong>
                  <span>{f.desc}</span>
                </div>
                <input
                  type="checkbox"
                  role="switch"
                  checked={draft[f.key]}
                  onChange={(e) => set(f.key, e.target.checked)}
                />
              </label>
            ))}
          </div>
          <div className="settings-footer">
            <button className="primary" disabled={saving}>
              <Save size={15} />
              {saving ? '保存中…' : '保存设置'}
            </button>
          </div>
        </form>
      </section>
      <section className="card">
        <div className="section-heading">
          <h2>任务分类</h2>
          <button
            className="text-button"
            onClick={() => setCategory({ id: crypto.randomUUID(), name: '', color: '#6786ac' })}
          >
            <Plus size={16} />
            新建分类
          </button>
        </div>
        <div className="category-chips">
          {state.categories.map((c) => (
            <div key={c.id} className="category-chip">
              <i className="dot" style={{ background: c.color }} />
              <span>{c.name}</span>
              <button
                className="icon-button"
                aria-label={`修改分类 ${c.name}`}
                onClick={() => setCategory({ ...c })}
              >
                <Pencil size={14} />
              </button>
              <button
                className="icon-button danger-hover"
                aria-label={`删除分类 ${c.name}`}
                onClick={() => onDeleteCategory(c)}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        {category && (
          <form
            className="category-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act('category.save', category)) setCategory(null);
            }}
          >
            <input
              type="color"
              aria-label="分类颜色"
              value={category.color}
              onChange={(e) => setCategory({ ...category, color: e.target.value })}
            />
            <input
              autoFocus
              required
              maxLength={30}
              aria-label="分类名称"
              placeholder="分类名称"
              value={category.name}
              onChange={(e) => setCategory({ ...category, name: e.target.value })}
            />
            <button className="primary" disabled={!category.name.trim()}>
              保存分类
            </button>
            <button type="button" className="secondary" onClick={() => setCategory(null)}>
              取消
            </button>
          </form>
        )}
        <p className="muted small">删除分类后，关联任务移至「未分类」，历史专注记录保留原分类。</p>
      </section>
      <section className="card">
        <div className="section-heading">
          <h2>数据与备份</h2>
          <span className="local-badge">仅存储在这台电脑</span>
        </div>
        <div className="backup-actions">
          <button className="secondary" onClick={() => act('backup')}>
            <Download size={16} />
            备份全部数据
          </button>
          <button className="secondary" onClick={() => act('restore')}>
            <Upload size={16} />
            恢复备份
          </button>
          <button className="secondary" onClick={() => act('export', 'tasks')}>
            导出任务 CSV
          </button>
          <button className="secondary" onClick={() => act('export', 'records')}>
            导出专注记录 CSV
          </button>
        </div>
        <p className="small muted">
          备份时会暂停当前计时；恢复前自动保留现有数据副本。CSV 用于查看，不用于恢复。
        </p>
        <div className="data-location">
          <div>
            <span className="small muted">本机数据位置</span>
            <p>{dataPath}</p>
          </div>
          <button
            className="icon-button"
            aria-label="打开数据目录"
            onClick={() => act('data.open')}
          >
            <FolderOpen size={19} />
          </button>
        </div>
      </section>
    </div>
  );
}
